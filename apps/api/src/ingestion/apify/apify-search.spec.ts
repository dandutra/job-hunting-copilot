import { openTestDb, resetTestDb } from "../../../test/test-db";
import { PrismaService } from "../../prisma/prisma.service";
import { ApifyApi, ApifyError } from "./apify-api";
import { ApifyConfig, apifyConfigFromEnv, cycleStart } from "./apify-config";
import { FakeApify, item, PRICING } from "./apify-fake";
import { worstCaseMicroUsd } from "./apify-pricing";
import { ApifySearchClient, Clock, HeldRunError } from "./apify-search";

const NOW = new Date("2027-01-02T12:00:00Z");
// One start at $0.001 and 50 rows at $0.0004.
const WORST = 21_000;

const request = (searchKey = "toronto") => ({
  searchKey,
  keywords: '"software developer"',
  location: "Toronto, ON",
  limit: 50,
});

describe("ApifySearchClient", () => {
  let prisma: PrismaService;
  let fake: FakeApify;
  let now: Date;
  const clock: Clock = {
    now: () => now,
    sleep: async (ms) => {
      now = new Date(now.getTime() + ms);
    },
  };
  const client = (over: Partial<ApifyConfig> = {}) =>
    new ApifySearchClient(
      prisma,
      new ApifyApi("secret-token", fake.fetch),
      {
        token: "secret-token",
        maxRunMicroUsd: 50_000,
        cycleBudgetMicroUsd: 1_000_000,
        cycleDay: 1,
        ...over,
      },
      clock,
    );
  const rows = () => prisma.apifyRun.findMany({ orderBy: { id: "asc" } });

  beforeAll(async () => {
    prisma = await openTestDb();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await resetTestDb(prisma);
    fake = new FakeApify();
    now = NOW;
  });

  it("launches under a charge cap, reads every page and records the final charge", async () => {
    fake.items = Array.from({ length: 30 }, (_, i) => item(String(i + 1)));
    const result = await client().search(request());
    await client().complete(result);

    expect(result.items).toHaveLength(30);
    expect(result).toMatchObject({
      status: "SUCCEEDED",
      chargedMicroUsd: 1_400,
      runMs: 30_000,
      gaps: [],
    });
    expect(fake.launches).toHaveLength(1);
    expect(fake.launches[0].input).toEqual({
      keywords: '"software developer"',
      location: "Toronto, ON",
      datePosted: "r86400",
      limit: 50,
    });
    expect(Object.fromEntries(fake.launches[0].url.searchParams)).toMatchObject(
      {
        maxTotalChargeUsd: "0.021",
        memory: "1024",
        timeout: "300",
        restartOnError: "false",
      },
    );
    expect(fake.requests.every((r) => r.auth === "Bearer secret-token")).toBe(
      true,
    );
    expect(fake.requests.some((r) => r.url.href.includes("secret-token"))).toBe(
      false,
    );
    expect(await rows()).toMatchObject([
      { runId: "run-1", reservedMicroUsd: WORST, chargedMicroUsd: 1_400 },
    ]);
    expect((await rows())[0].closedAt).not.toBeNull();
  });

  it("waits out a slow run and failed status reads", async () => {
    fake.statuses = ["RUNNING", "RUNNING", "SUCCEEDED"];
    fake.failingReads = 2;
    const result = await client().search(request());
    expect(result.status).toBe("SUCCEEDED");
    expect(fake.launches).toHaveLength(1);
  });

  it("stops waiting at the deadline and resumes the same run later", async () => {
    fake.statuses = ["RUNNING"];
    const pending = await client().search(request());
    await client().complete(pending);
    expect(pending).toMatchObject({ status: "PENDING", items: [] });
    expect(pending.gaps[0]).toMatch(/had not finished/);
    expect(now.getTime() - NOW.getTime()).toBeLessThanOrEqual(7 * 60 * 1000);

    fake.statuses = ["SUCCEEDED"];
    const result = await client().search(request());
    expect(result).toMatchObject({ resumed: true, launchedAt: NOW });
    expect(result.items).toHaveLength(1);
    expect(fake.launches).toHaveLength(1);
  });

  it("reads a run again, without launching, when the dataset read failed", async () => {
    fake.failingDataset = 1;
    await expect(client().search(request())).rejects.toThrow(
      "Apify dataset read answered 500",
    );
    const result = await client().search(request());
    expect(result.resumed).toBe(true);
    expect(fake.launches).toHaveLength(1);
  });

  it("holds a lost launch across restarts, then lets it be resolved", async () => {
    fake.launch = "lost";
    await expect(client().search(request())).rejects.toThrow(HeldRunError);
    fake.launch = "ok";
    await expect(client().search(request())).rejects.toThrow(HeldRunError);
    expect(fake.launches).toHaveLength(1);
    const [row] = await rows();
    expect(row).toMatchObject({ runId: null, closedAt: null });

    await client().resolve(row.id, { runId: "run-1" });
    const result = await client().search(request());
    expect(result.resumed).toBe(true);
    expect(fake.launches).toHaveLength(1);
  });

  it("closes a held row at the charge the console shows", async () => {
    fake.launch = "lost";
    await expect(client().search(request())).rejects.toThrow(HeldRunError);
    const [row] = await rows();
    await client().resolve(row.id, { chargedUsd: 0 });
    await expect(client().resolve(row.id, { chargedUsd: 0 })).rejects.toThrow(
      "not open",
    );
    fake.launch = "ok";
    await client().search(request());
    expect(fake.launches).toHaveLength(2);
  });

  it.each([500, 502])("holds a launch answered %i", async (status) => {
    fake.launch = status;
    await expect(client().search(request())).rejects.toThrow(HeldRunError);
  });

  it("releases the reservation of a refused launch and keeps the body out of the error", async () => {
    fake.launch = 402;
    const error = await client()
      .search(request())
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApifyError);
    expect((error as Error).message).toBe("Apify launch answered 402");
    expect(await rows()).toMatchObject([{ chargedMicroUsd: 0 }]);
    expect((await rows())[0].closedAt).not.toBeNull();
  });

  it("never reserves past the cycle budget when searches run at once", async () => {
    const budget = { cycleBudgetMicroUsd: WORST * 2 };
    const outcomes = await Promise.allSettled(
      ["toronto", "london", "halifax", "a", "b"].map((key) =>
        client(budget).search(request(key)),
      ),
    );
    // A finished run frees the difference from its reservation, so count launches against what was reserved at once.
    const refused = outcomes.filter((o) => o.status === "rejected");
    expect(fake.launches.length + refused.length).toBe(5);
    expect(refused.length).toBeGreaterThan(0);
    const spent = (await rows()).reduce(
      (sum, r) => sum + (r.chargedMicroUsd ?? r.reservedMicroUsd),
      0,
    );
    expect(spent).toBeLessThanOrEqual(budget.cycleBudgetMicroUsd);
  });

  it("launches once when the same search is asked twice at once", async () => {
    await Promise.allSettled([
      client().search(request()),
      client().search(request()),
    ]);
    expect(fake.launches).toHaveLength(1);
  });

  it("counts an unsettled reservation until the billing cycle rolls over", async () => {
    const budget = { cycleBudgetMicroUsd: WORST, cycleDay: 15 };
    now = new Date("2027-01-14T23:00:00Z");
    fake.charge = null;
    const first = await client(budget).search(request("london"));
    await client(budget).complete(first);
    expect((await rows())[0].closedAt).toBeNull();
    await expect(client(budget).search(request())).rejects.toThrow(
      "insufficient budget",
    );

    now = new Date("2027-01-15T00:00:00Z");
    await client(budget).search(request());
    expect(fake.launches).toHaveLength(2);
  });

  it("refuses a run that can cost more than the per-run cap", async () => {
    await expect(
      client({ maxRunMicroUsd: WORST - 1 }).search(request()),
    ).rejects.toThrow("per-run cap");
    expect(fake.launches).toHaveLength(0);
  });

  it("launches nothing when the price changed", async () => {
    fake.pricing = [{ ...PRICING[0], isPPEPlatformUsagePaidByUser: true }];
    await expect(client().search(request())).rejects.toThrow(
      "unexpected Apify pricing",
    );
    expect(fake.launches).toHaveLength(0);
    expect(await rows()).toHaveLength(0);
  });

  it("reports a partial run and a reached cap", async () => {
    fake.statuses = ["TIMED-OUT"];
    fake.items = Array.from({ length: 50 }, (_, i) => item(String(i + 1)));
    const result = await client().search(request());
    expect(result.gaps).toEqual([
      "the run ended TIMED-OUT, so its rows are partial",
      "the run reached the 50 row cap, so more listings may exist",
    ]);
  });

  it("returns an empty dataset", async () => {
    fake.items = [];
    const result = await client().search(request());
    expect(result).toMatchObject({ items: [], gaps: [] });
  });

  it("refuses a resolved run of another Actor", async () => {
    fake.actId = "someone-else";
    await expect(client().search(request())).rejects.toThrow("another Actor");
  });
});

describe("worstCaseMicroUsd", () => {
  const events = PRICING[0].pricingPerEvent.actorChargeEvents;
  const priced = (actorChargeEvents: unknown) => [
    { ...PRICING[0], pricingPerEvent: { actorChargeEvents } },
  ];

  it("takes the highest tier of the record in force", () => {
    const future = { ...PRICING[0], startedAt: "2028-01-01T00:00:00Z" };
    expect(worstCaseMicroUsd([...PRICING, future], 50, NOW)).toBe(WORST);
  });

  it.each([
    ["no records", undefined],
    ["another model", [{ ...PRICING[0], pricingModel: "FREE" }]],
    ["a new event", priced({ ...events, extra: { eventPriceUsd: 0 } })],
    [
      "a higher price",
      priced({ ...events, "apify-actor-start": { eventPriceUsd: 0.002 } }),
    ],
    ["a missing price", priced({ ...events, "apify-actor-start": {} })],
  ])("rejects %s", (_name, pricing) => {
    expect(() => worstCaseMicroUsd(pricing, 50, NOW)).toThrow(
      "unexpected Apify pricing",
    );
  });
});

describe("apify config", () => {
  const env = {
    APIFY_TOKEN: "t",
    APIFY_MAX_RUN_CHARGE_USD: "0.05",
    APIFY_CYCLE_BUDGET_USD: "1",
    APIFY_BILLING_CYCLE_DAY: "15",
  };

  it("reads the four values", () => {
    expect(apifyConfigFromEnv(env)).toEqual({
      token: "t",
      maxRunMicroUsd: 50_000,
      cycleBudgetMicroUsd: 1_000_000,
      cycleDay: 15,
    });
  });

  it.each(Object.keys(env))("fails closed without %s", (name) => {
    expect(() => apifyConfigFromEnv({ ...env, [name]: "" })).toThrow(name);
  });

  it("starts a cycle on the last day of a short month", () => {
    expect(cycleStart(new Date("2027-03-01T00:00:00Z"), 31)).toEqual(
      new Date("2027-02-28T00:00:00Z"),
    );
    expect(cycleStart(new Date("2027-01-02T00:00:00Z"), 15)).toEqual(
      new Date("2026-12-15T00:00:00Z"),
    );
  });
});
