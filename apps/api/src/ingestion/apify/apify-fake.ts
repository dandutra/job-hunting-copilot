// A fake of the four Apify calls, for specs. Synthetic data only.
import { ACTOR_ID } from "./apify-api";

export const PRICING = [
  {
    startedAt: "2026-05-16T16:04:00.517Z",
    pricingModel: "PAY_PER_EVENT",
    pricingPerEvent: {
      actorChargeEvents: {
        "apify-actor-start": {
          eventTieredPricingUsd: {
            FREE: { tieredEventPriceUsd: 0.001 },
            GOLD: { tieredEventPriceUsd: 0.0007 },
          },
        },
        "apify-default-dataset-item": {
          eventTieredPricingUsd: {
            FREE: { tieredEventPriceUsd: 0.0004 },
            GOLD: { tieredEventPriceUsd: 0.00028 },
          },
        },
      },
    },
  },
];

export const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  url: `https://ca.linkedin.com/jobs/view/software-developer-at-example-${id}`,
  title: "Software Developer",
  location: "Toronto, ON",
  companyName: "Example Co",
  description: "x".repeat(500),
  ...over,
});

export class FakeApify {
  launches: { url: URL; input: unknown }[] = [];
  requests: { url: URL; method: string; auth: string | null }[] = [];
  pricing: unknown = PRICING;
  items: unknown[] = [item("1")];
  // Statuses the run reports on successive reads; the last one repeats.
  statuses = ["SUCCEEDED"];
  charge: number | null = 0.0014;
  actId = ACTOR_ID;
  // "lost" starts the run and drops the answer; a number refuses with that status.
  launch: "ok" | "lost" | number = "ok";
  // Fail this many status or dataset reads with a 500.
  failingReads = 0;
  failingDataset = 0;

  readonly fetch: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    this.requests.push({
      url,
      method,
      auth: new Headers(init?.headers).get("authorization"),
    });
    const json = (body: unknown, status = 200, headers = {}) =>
      new Response(JSON.stringify(body), { status, headers });
    const path = url.pathname.replace("/v2", "");

    if (method === "POST") {
      this.launches.push({ url, input: JSON.parse(String(init?.body)) });
      if (this.launch === "lost") throw new TypeError("socket hang up");
      if (typeof this.launch === "number")
        return json({ error: { message: "secret detail" } }, this.launch);
      return json({ data: this.run("READY") }, 201);
    }
    if (path.startsWith("/acts/"))
      return json({ data: { pricingInfos: this.pricing } });
    if (path.startsWith("/actor-runs/")) {
      if (this.failingReads-- > 0) return json({}, 500);
      const status =
        this.statuses.length > 1 ? this.statuses.shift()! : this.statuses[0];
      return json({ data: this.run(status) });
    }
    if (this.failingDataset-- > 0) return json({}, 500);
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit"));
    return json(this.items.slice(offset, offset + limit), 200, {
      "x-apify-pagination-total": String(this.items.length),
    });
  };

  private run(status: string) {
    return {
      id: `run-${this.launches.length}`,
      actId: this.actId,
      status,
      startedAt: "2027-01-02T12:00:00.000Z",
      finishedAt: "2027-01-02T12:00:30.000Z",
      defaultDatasetId: "dataset-1",
      usageTotalUsd: this.charge,
    };
  }
}
