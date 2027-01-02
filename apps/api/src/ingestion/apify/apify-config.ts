export interface ApifyConfig {
  token: string;
  maxRunMicroUsd: number;
  cycleBudgetMicroUsd: number;
  // The day of the month the Apify billing cycle starts.
  cycleDay: number;
}

export const toMicroUsd = (usd: number) => Math.round(usd * 1_000_000);

// Every value is required, with no default, so nothing is spent that was not asked for.
export function apifyConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): ApifyConfig {
  const required = (name: string) => {
    const value = env[name]?.trim();
    if (!value) throw new Error(`${name} is empty`);
    return value;
  };
  const usd = (name: string) => {
    const value = Number(required(name));
    if (!Number.isFinite(value) || value <= 0 || value > 1000)
      throw new Error(`${name} must be an amount in US dollars up to 1000`);
    return toMicroUsd(value);
  };
  const token = required("APIFY_TOKEN");
  const cycleDay = Number(required("APIFY_BILLING_CYCLE_DAY"));
  if (!Number.isInteger(cycleDay) || cycleDay < 1 || cycleDay > 31)
    throw new Error("APIFY_BILLING_CYCLE_DAY must be a day from 1 to 31");
  return {
    token,
    maxRunMicroUsd: usd("APIFY_MAX_RUN_CHARGE_USD"),
    cycleBudgetMicroUsd: usd("APIFY_CYCLE_BUDGET_USD"),
    cycleDay,
  };
}

// Midnight UTC on the cycle day; a month that is too short starts on its last day.
export function cycleStart(now: Date, cycleDay: number): Date {
  const startIn = (month: number) => {
    const year = now.getUTCFullYear();
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(cycleDay, lastDay)));
  };
  const thisMonth = startIn(now.getUTCMonth());
  return thisMonth <= now ? thisMonth : startIn(now.getUTCMonth() - 1);
}
