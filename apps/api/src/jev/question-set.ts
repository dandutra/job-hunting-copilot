import type { Posting } from "@prisma/client";

// Bump when any question or level is reworded; stored with every judgement.
export const QUESTION_SET_VERSION = "3";

// Descending preference order, enforced by loadTierConfig.
export const ROLE_FAMILIES = [
  "back_end",
  "full_stack",
  "reliability",
  "cloud_ops",
  "front_end",
  "support",
  "other",
] as const;
export const WORK_ARRANGEMENTS = [
  "hybrid",
  "remote",
  "on_site",
  "not_stated",
] as const;

// One Noul per Tier cap; each asks whether the text states the cap, so a short text can't trigger it.
export const CAP_QUESTIONS = {
  closed_to_juniors:
    "Does `posting` explicitly describe the vacancy itself as senior (including Sr.) or require at least five years of experience (5+ or higher) on every accepted qualification route? Ignore references to senior colleagues or supervisors and employer age. For experience use the lowest required minimum across accepted routes. Exclude preferred years, ranges starting below five such as 2–5 and requirements with an alternative allowing fewer years.",
  // The key keeps its old name, because a rename would reach tier-config.json, the feed DTO, the OpenAPI spec and the web types for no change in behaviour. It means "outside the Search area".
  outside_gta:
    "Does `posting` say the work must be done at a place outside the Greater Toronto Area, London (Ontario) and Halifax (Nova Scotia), with no remote option inside Canada?",
  us_only:
    "Does `posting` say it is open only to people in the United States or authorized to work in the United States?",
  security_clearance:
    "Does `posting` say it requires a government security clearance?",
  requires_french: "Does `posting` say it requires French?",
} as const;

export const SCORE_LEVELS = {
  skills_covered: [
    "Little or no evidence of the core skills",
    "Some relevant skills, but a core requirement lacks support",
    "Most core skills demonstrated, with minor gaps or transferable equivalents",
    "Direct evidence covers all core skills or accepted alternatives, even if optional extras are missing",
  ],
  level_match: [
    "`posting` asks for a level far above what `master_profile` shows",
    "`posting` asks for somewhat more experience than `master_profile` shows",
    "Comparable scope with some uncertainty, or the posting states no level and responsibility is unclear",
    "The demonstrated level clearly meets the requirements or the role explicitly welcomes that level",
  ],
} as const;

export const SCORE_NAMES = Object.keys(SCORE_LEVELS) as ScoreName[];
export const CAP_NAMES = Object.keys(CAP_QUESTIONS) as CapName[];
export type ScoreName = keyof typeof SCORE_LEVELS;
export type CapName = keyof typeof CAP_QUESTIONS;

export function questions() {
  return {
    skills_covered: {
      type: "score",
      instructions:
        "How well does `master_profile` demonstrate the skills in `posting`? Prioritize core requirements over preferences. Accept any listed alternative. Credit demonstrated tasks and ownership across personal projects, volunteer work and employment. Consider the depth of academic work. Names and aliases alone are weak evidence. Credit transferable activities only within their demonstrated scope. Using coding agents or integrating models does not demonstrate model training.",
      criteria: SCORE_LEVELS.skills_covered,
    },
    level_match: {
      type: "score",
      instructions:
        "Compare required scope, autonomy, scale and responsibility in `posting` with `master_profile`. Require direct evidence for paid tenure, production ownership and on-call duties. Project duration cannot establish paid tenure. Count equivalent experience when allowed. Treat preferred years as optional. Missing level information alone cannot justify the highest score.",
      criteria: SCORE_LEVELS.level_match,
    },
    role_family: {
      type: "choice",
      instructions:
        "What is the main engineering discipline in `posting` based on duties? An AI Engineer or Forward Deployed Engineer title alone does not determine the discipline.",
      criteria: {
        full_stack: "Works across the front end and the back end",
        back_end: "Server-side services, APIs and data",
        front_end: "Browser or mobile user interfaces",
        reliability:
          "Site reliability, platform engineering or production resilience",
        cloud_ops: "Infrastructure, cloud operations, deployment or DevOps",
        support: "Technical or application support",
        other: "None of the above",
      },
    },
    ai_assisted: {
      type: "choice",
      instructions:
        "Does `posting` explicitly describe engineers using AI to develop software? Ignore AI product features, the title alone, marketing and AI used to screen applicants.",
      criteria: {
        explicit:
          "The engineer uses or is encouraged to use coding assistants or agents for specification, implementation, testing, debugging or code review",
        unstated: "No explicit use of AI in the engineering workflow",
      },
    },
    ai_product: {
      type: "choice",
      instructions:
        "What AI work does `posting` ask the engineer to deliver in the product? Consider this independently of coding tools.",
      criteria: {
        integration:
          "Builds AI features, agent workflows or integrations using existing models",
        training: "Trains or fine-tunes models",
        both: "Both integration and model training are part of the job",
        unstated: "No clear product responsibility for AI",
      },
    },
    work_arrangement: {
      type: "choice",
      instructions: "Where does `posting` say the work happens?",
      criteria: {
        hybrid: "Part on-site and part remote",
        remote: "Fully remote",
        on_site: "Fully on-site",
        not_stated: "`posting` does not say",
      },
    },
    ...Object.fromEntries(
      Object.entries(CAP_QUESTIONS).map(([name, instructions]) => [
        name,
        { type: "noul", instructions },
      ]),
    ),
  } as const;
}

const AI_CHOICES = {
  ai_assisted: Object.keys(questions().ai_assisted.criteria),
  ai_product: Object.keys(questions().ai_product.criteria),
};

// Only the fit summary of the profile goes to Jev; see the Master profile schema gotcha.
export function judgementState(
  posting: Pick<Posting, "title" | "location" | "description">,
  fitSummary: string,
) {
  return {
    posting: {
      title: posting.title,
      location: posting.location,
      description: posting.description,
    },
    master_profile: fitSummary,
  };
}

export interface Usage {
  inputTokens: number | null;
  outputTokens: number | null;
}

export interface JevResponse {
  model: string;
  answers: Record<string, unknown>;
  usage: Usage;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function isNumberIn(v: unknown, min: number, max: number): boolean {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

// Returns the first problem found, or null. Never echoes a value, since answers can quote the Posting.
export function invalidAnswers(
  answers: unknown,
  mode: "stored" | "incoming" = "stored",
): string | null {
  if (!isObject(answers)) return "answers is not an object";
  for (const name of SCORE_NAMES) {
    const a = answers[name];
    if (!isObject(a) || !isNumberIn(a.score, 0, SCORE_LEVELS[name].length - 1))
      return `${name} is not a Score in range`;
  }
  // Older stored judgements predate both AI questions. Never accept a partial pair.
  const current =
    mode === "incoming" || "ai_assisted" in answers || "ai_product" in answers;

  const choices = {
    ...(current ? AI_CHOICES : {}),
    role_family: ROLE_FAMILIES,
    work_arrangement: WORK_ARRANGEMENTS,
  } as const;
  for (const [name, labels] of Object.entries(choices)) {
    const a = answers[name];
    if (
      !isObject(a) ||
      typeof a.choice !== "string" ||
      !(labels as readonly string[]).includes(a.choice)
    )
      return `${name} is not one of its labels`;
  }
  for (const name of CAP_NAMES) {
    const a = answers[name];
    if (!isObject(a) || !isNumberIn(a.noul, 0, 1))
      return `${name} is not a probability`;
  }
  return null;
}
