import { ApifyRun, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { ACTOR_ID, ApifyApi, ApifyError, ApifyRunInfo } from "./apify-api";
import { ApifyConfig, cycleStart, toMicroUsd } from "./apify-config";
import { worstCaseMicroUsd } from "./apify-pricing";

const APIFY_LOCK_ID = 161_001;
const RUN_TIMEOUT_SECS = 300;
const MEMORY_MBYTES = 1024;
// Covers the Actor's own timeout plus queueing.
const MAX_WAIT_MS = 6 * 60 * 1000;
const POLL_PAUSE_MS = 5_000;
// Apify's charge figures are preliminary for about this long after a run ends.
const SETTLE_PAUSE_MS = 10_000;
const PAGE_SIZE = 25;
const TERMINAL = new Set(["SUCCEEDED", "FAILED", "TIMED-OUT", "ABORTED"]);

export interface Clock {
  now(): Date;
  sleep(ms: number): Promise<void>;
}

const systemClock: Clock = {
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface SearchRequest {
  // At most one run per key is open at a time.
  searchKey: string;
  keywords: string;
  location: string;
  limit: number;
}

export interface SearchResult {
  runRow: number;
  // True when an earlier invocation launched the run, so this one spent nothing new.
  resumed: boolean;
  launchedAt: Date;
  limit: number;
  // The Apify status, or PENDING when the wait ended first.
  status: string;
  items: unknown[];
  // Null until Apify reports it; the reservation counts against the budget meanwhile.
  chargedMicroUsd: number | null;
  runMs: number | null;
  // Every way the result may be less than the whole search.
  gaps: string[];
}

export class HeldRunError extends Error {
  constructor(readonly runRow: number) {
    super(
      `run row ${runRow} has an unconfirmed launch; check the Apify console and resolve it before searching again`,
    );
  }
}

// A paid search that never launches twice for one request: spend is reserved first, and a known run is resumed.
export class ApifySearchClient {
  constructor(
    private readonly prisma: PrismaService,
    private readonly api: ApifyApi,
    private readonly config: ApifyConfig,
    private readonly clock: Clock = systemClock,
  ) {}

  // Leaves the run open until `complete`, so a crash before the caller is done reads it again for free.
  async search(request: SearchRequest): Promise<SearchResult> {
    const open = await this.openRun(this.prisma, request.searchKey);
    if (open) {
      if (!open.runId) throw new HeldRunError(open.id);
      return this.collect(open, open.runId, true);
    }
    const row = await this.reserve(request);
    const runId = await this.launch(row, request);
    return this.collect(row, runId, false);
  }

  // A run whose charge is still unknown, or that has not finished, stays open.
  async complete(result: SearchResult): Promise<void> {
    if (!TERMINAL.has(result.status) || result.chargedMicroUsd === null) return;
    await this.prisma.apifyRun.update({
      where: { id: result.runRow },
      data: { closedAt: this.clock.now() },
    });
  }

  // For an open row the app cannot settle alone: attach the run the console shows, or close it at the charge the console shows (0 if none started).
  async resolve(
    runRow: number,
    how: { runId: string } | { chargedUsd: number },
  ): Promise<void> {
    if ("chargedUsd" in how && !(how.chargedUsd >= 0))
      throw new Error("the charge must be 0 or more");
    const { count } = await this.prisma.apifyRun.updateMany({
      where: { id: runRow, closedAt: null },
      data:
        "runId" in how
          ? { runId: how.runId }
          : {
              chargedMicroUsd: toMicroUsd(how.chargedUsd),
              closedAt: this.clock.now(),
            },
    });
    if (count === 0) throw new Error(`run row ${runRow} is not open`);
  }

  private openRun(
    db: Prisma.TransactionClient,
    searchKey: string,
  ): Promise<ApifyRun | null> {
    return db.apifyRun.findFirst({ where: { searchKey, closedAt: null } });
  }

  private async reserve(request: SearchRequest): Promise<ApifyRun> {
    const now = this.clock.now();
    const worst = worstCaseMicroUsd(
      await this.api.pricingInfos(),
      request.limit,
      now,
    );
    if (worst > this.config.maxRunMicroUsd)
      throw new Error(
        `a run can cost ${worst} micro-USD, above the per-run cap of ${this.config.maxRunMicroUsd}`,
      );
    const start = cycleStart(now, this.config.cycleDay);

    return this.prisma.$transaction(async (tx) => {
      // Held to the end of the transaction, so two processes cannot both fit under the budget.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${APIFY_LOCK_ID}::bigint)`;
      const open = await this.openRun(tx, request.searchKey);
      if (open) throw new HeldRunError(open.id);
      const rows = await tx.apifyRun.findMany({
        where: { cycleStart: start },
        select: { reservedMicroUsd: true, chargedMicroUsd: true },
      });
      const spent = rows.reduce(
        (sum, r) => sum + (r.chargedMicroUsd ?? r.reservedMicroUsd),
        0,
      );
      if (spent + worst > this.config.cycleBudgetMicroUsd)
        throw new Error(
          `insufficient budget: ${spent} of ${this.config.cycleBudgetMicroUsd} micro-USD is spent or reserved this cycle, and a run can cost ${worst}`,
        );
      return tx.apifyRun.create({
        data: {
          searchKey: request.searchKey,
          limit: request.limit,
          cycleStart: start,
          reservedMicroUsd: worst,
          launchedAt: now,
        },
      });
    });
  }

  // One attempt only. Without an answer that names the run or refuses it, the row stays open and held.
  private async launch(row: ApifyRun, request: SearchRequest): Promise<string> {
    let run: ApifyRunInfo;
    try {
      run = await this.api.startRun(
        {
          keywords: request.keywords,
          location: request.location,
          datePosted: "r86400",
          limit: request.limit,
        },
        {
          timeoutSecs: RUN_TIMEOUT_SECS,
          memoryMbytes: MEMORY_MBYTES,
          maxTotalChargeUsd: row.reservedMicroUsd / 1_000_000,
        },
      );
    } catch (err) {
      if (!(err instanceof ApifyError) || !err.refused)
        throw new HeldRunError(row.id);
      await this.resolve(row.id, { chargedUsd: 0 });
      throw err;
    }
    await this.resolve(row.id, { runId: run.id });
    return run.id;
  }

  private async collect(
    row: ApifyRun,
    runId: string,
    resumed: boolean,
  ): Promise<SearchResult> {
    const result: SearchResult = {
      runRow: row.id,
      resumed,
      launchedAt: row.launchedAt,
      limit: row.limit,
      status: "PENDING",
      items: [],
      chargedMicroUsd: null,
      runMs: null,
      gaps: [],
    };
    let run = await this.waitFor(runId);
    if (!run) {
      result.gaps.push(
        "the run had not finished when the wait ended; run the command again to resume it",
      );
      return result;
    }
    await this.clock.sleep(SETTLE_PAUSE_MS);
    run = await this.api.getRun(runId, 0);

    result.status = run.status;
    if (run.status !== "SUCCEEDED")
      result.gaps.push(`the run ended ${run.status}, so its rows are partial`);
    if (run.finishedAt)
      result.runMs = Date.parse(run.finishedAt) - Date.parse(run.startedAt);

    if (typeof run.usageTotalUsd === "number") {
      result.chargedMicroUsd = toMicroUsd(run.usageTotalUsd);
      await this.prisma.apifyRun.update({
        where: { id: row.id },
        data: { chargedMicroUsd: result.chargedMicroUsd },
      });
      if (result.chargedMicroUsd > row.reservedMicroUsd)
        result.gaps.push("the charge is above the amount reserved");
    } else {
      result.gaps.push(
        "Apify reported no charge yet, so the reservation still counts and the run stays open",
      );
    }

    result.items = await this.readDataset(run.defaultDatasetId, row.limit);
    if (result.items.length >= row.limit)
      result.gaps.push(
        `the run reached the ${row.limit} row cap, so more listings may exist`,
      );
    return result;
  }

  // Null when the run is still going at the deadline. A failed status read is retried until then.
  private async waitFor(runId: string): Promise<ApifyRunInfo | null> {
    const deadline = this.clock.now().getTime() + MAX_WAIT_MS;
    for (;;) {
      const left = deadline - this.clock.now().getTime();
      if (left <= 0) return null;
      try {
        const run = await this.api.getRun(
          runId,
          Math.min(60, Math.ceil(left / 1000)),
        );
        if (run.actId !== ACTOR_ID)
          throw new Error("the stored run belongs to another Actor");
        if (TERMINAL.has(run.status)) return run;
      } catch (err) {
        if (!(err instanceof ApifyError)) throw err;
        // A 429 is worth waiting out; any other refusal will not change.
        if (err.refused && err.status !== 429) throw err;
      }
      await this.clock.sleep(POLL_PAUSE_MS);
    }
  }

  private async readDataset(
    datasetId: string,
    limit: number,
  ): Promise<unknown[]> {
    const items: unknown[] = [];
    // One page past the cap is enough to notice an Actor that ignored it.
    while (items.length <= limit) {
      const page = await this.api.datasetPage(
        datasetId,
        items.length,
        PAGE_SIZE,
      );
      items.push(...page.items);
      if (page.items.length === 0 || items.length >= page.total) break;
    }
    return items;
  }
}
