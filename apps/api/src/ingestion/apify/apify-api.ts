// The four Apify calls a search makes. Messages name only the call and the status: a URL holds a run reference and a body can hold job data.

const BASE_URL = "https://api.apify.com/v2";
const REQUEST_TIMEOUT_MS = 30_000;

export const ACTOR = "valig~linkedin-jobs-scraper";
export const ACTOR_ID = "RIGGeqD6RqKmlVoQU";

// Statuses that answer a launch without creating a run. Anything else may have started one.
const REFUSALS = new Set([400, 401, 402, 403, 404, 405, 413, 415, 429]);

export class ApifyError extends Error {
  constructor(
    operation: string,
    readonly status?: number,
  ) {
    super(
      status === undefined
        ? `Apify ${operation} failed with no usable answer`
        : `Apify ${operation} answered ${status}`,
    );
  }

  get refused(): boolean {
    return this.status !== undefined && REFUSALS.has(this.status);
  }
}

export interface ApifyRunInfo {
  id: string;
  actId: string;
  status: string;
  startedAt: string;
  finishedAt?: string | null;
  defaultDatasetId: string;
  usageTotalUsd?: number | null;
}

export interface RunInput {
  keywords: string;
  location: string;
  datePosted: "r86400";
  limit: number;
}

export interface RunOptions {
  timeoutSecs: number;
  memoryMbytes: number;
  maxTotalChargeUsd: number;
}

export class ApifyApi {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  // The Actor's price records, each effective from its startedAt.
  async pricingInfos(): Promise<unknown> {
    const { body } = await this.call("price check", `/acts/${ACTOR}`);
    return (body as { data?: { pricingInfos?: unknown } }).data?.pricingInfos;
  }

  async startRun(input: RunInput, options: RunOptions): Promise<ApifyRunInfo> {
    const query = new URLSearchParams({
      timeout: String(options.timeoutSecs),
      memory: String(options.memoryMbytes),
      maxTotalChargeUsd: String(options.maxTotalChargeUsd),
      restartOnError: "false",
    });
    const { body } = await this.call("launch", `/acts/${ACTOR}/runs?${query}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    return this.runFrom("launch", body);
  }

  async getRun(runId: string, waitSecs: number): Promise<ApifyRunInfo> {
    const { body } = await this.call(
      "status read",
      `/actor-runs/${encodeURIComponent(runId)}?waitForFinish=${waitSecs}`,
      {},
      waitSecs * 1000 + REQUEST_TIMEOUT_MS,
    );
    return this.runFrom("status read", body);
  }

  async datasetPage(
    datasetId: string,
    offset: number,
    limit: number,
  ): Promise<{ items: unknown[]; total: number }> {
    const { body, headers } = await this.call(
      "dataset read",
      `/datasets/${encodeURIComponent(datasetId)}/items?offset=${offset}&limit=${limit}`,
    );
    const total = Number(headers.get("x-apify-pagination-total") ?? NaN);
    if (!Array.isArray(body) || !Number.isInteger(total))
      throw new ApifyError("dataset read");
    return { items: body, total };
  }

  private runFrom(operation: string, body: unknown): ApifyRunInfo {
    const run = (body as { data?: ApifyRunInfo }).data;
    if (!run?.id || !run.status || !run.defaultDatasetId)
      throw new ApifyError(operation);
    return run;
  }

  private async call(
    operation: string,
    path: string,
    init: RequestInit = {},
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<{ body: unknown; headers: Headers }> {
    let res: Response;
    let body: unknown;
    try {
      res = await this.fetcher(`${BASE_URL}${path}`, {
        ...init,
        headers: {
          ...init.headers,
          authorization: `Bearer ${this.token}`,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new ApifyError(operation, res.status);
      body = await res.json();
    } catch (err) {
      // The original error is dropped, because its message or cause can carry the URL.
      throw err instanceof ApifyError ? err : new ApifyError(operation);
    }
    if (typeof body !== "object" || body === null)
      throw new ApifyError(operation);
    return { body, headers: res.headers };
  }
}
