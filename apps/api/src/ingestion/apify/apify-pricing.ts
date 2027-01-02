import { toMicroUsd } from "./apify-config";

// The most each event may cost, from the Actor's price record of 2026-05-16 (highest tier). A higher price, a new event or a new pricing model stops the launch.
const CEILINGS_MICRO_USD: Record<string, number> = {
  "apify-actor-start": 1_000,
  "apify-default-dataset-item": 400,
};

interface PriceRecord {
  startedAt?: string;
  pricingModel?: string;
  isPPEPlatformUsagePaidByUser?: boolean | null;
  pricingPerEvent?: {
    actorChargeEvents?: Record<
      string,
      {
        eventPriceUsd?: number;
        eventTieredPricingUsd?: Record<
          string,
          { tieredEventPriceUsd?: number }
        >;
      }
    >;
  };
}

// The most one run of `limit` rows with 1 GB of memory can be charged, at the price in force at `now`.
export function worstCaseMicroUsd(
  pricingInfos: unknown,
  limit: number,
  now: Date,
): number {
  const fail = (why: string): never => {
    throw new Error(`unexpected Apify pricing: ${why}`);
  };
  const current = (
    Array.isArray(pricingInfos) ? (pricingInfos as PriceRecord[]) : []
  )
    .filter((r) => Date.parse(r.startedAt ?? "") <= now.getTime())
    .sort((a, b) => Date.parse(b.startedAt!) - Date.parse(a.startedAt!))[0];
  if (!current) fail("no price record is in force");
  if (current.pricingModel !== "PAY_PER_EVENT") fail("not pay per event");
  if (current.isPPEPlatformUsagePaidByUser)
    fail("platform usage is billed on top");

  const events = current.pricingPerEvent?.actorChargeEvents ?? {};
  const names = Object.keys(events);
  const expected = Object.keys(CEILINGS_MICRO_USD);
  if (
    names.length !== expected.length ||
    !expected.every((n) => names.includes(n))
  )
    fail("the charged events changed");

  const price = (name: string): number => {
    const event = events[name];
    const prices = event.eventTieredPricingUsd
      ? Object.values(event.eventTieredPricingUsd).map(
          (t) => t.tieredEventPriceUsd,
        )
      : [event.eventPriceUsd];
    const highest = toMicroUsd(Math.max(...prices.map((p) => p ?? NaN)));
    if (!(highest >= 0 && highest <= CEILINGS_MICRO_USD[name]))
      fail("a price is missing or above the expected one");
    return highest;
  };
  return (
    price("apify-actor-start") + limit * price("apify-default-dataset-item")
  );
}
