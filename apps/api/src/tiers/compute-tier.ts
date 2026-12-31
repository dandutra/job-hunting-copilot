import { CAP_NAMES, CapName, invalidAnswers } from "../jev/question-set";
import { scoreFactors } from "./breakdown";
import { TierConfig } from "./tier-config";

export type Tier = "A" | "B" | "C";

export interface TierResult {
  tier: Tier;
  total: number;
  capsApplied: CapName[];
}

type Obj = Record<string, Record<string, unknown>>;

// The total before caps. A Posting held at C still has its total, so tuning can see how strong it was.
export function computeTotal(answers: unknown, config: TierConfig): number {
  const problem = invalidAnswers(answers);
  if (problem) throw new Error(problem);
  return scoreFactors(answers, config).total;
}

export function capsApplied(answers: unknown, config: TierConfig): CapName[] {
  const a = answers as Obj;
  return CAP_NAMES.filter(
    (name) => (a[name].noul as number) >= config.capThresholds[name],
  );
}

export function computeTier(answers: unknown, config: TierConfig): TierResult {
  const total = computeTotal(answers, config);
  const caps = capsApplied(answers, config);
  const tier: Tier =
    caps.length > 0
      ? "C"
      : total >= config.thresholds.a
        ? "A"
        : total >= config.thresholds.b
          ? "B"
          : "C";
  return { tier, total, capsApplied: caps };
}

// Thin is not stored: it follows the Posting's description kind.
export const isThin = (posting: { descriptionKind: string }) =>
  posting.descriptionKind !== "full";
