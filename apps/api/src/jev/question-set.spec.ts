import { CAP_QUESTIONS, questions, QUESTION_SET_VERSION } from "./question-set";

describe("CAP_QUESTIONS", () => {
  // The Search area is the GTA, London (Ontario) and Halifax (Nova Scotia), so the location cap must not name only the GTA, or Noul would cap a Posting there.
  it("names every Search-area place in the location cap", () => {
    const question = CAP_QUESTIONS.outside_gta;
    expect(question).toContain("Greater Toronto Area");
    expect(question).toContain("London (Ontario)");
    expect(question).toContain("Halifax (Nova Scotia)");
  });
});

it("limits the seniority question to the vacancy or a mandatory five-year floor", () => {
  const q = CAP_QUESTIONS.closed_to_juniors;
  for (const term of [
    "vacancy itself",
    "5+",
    "2–5",
    "preferred",
    "senior colleagues",
    "alternative",
  ])
    expect(q).toContain(term);
});

it("distinguishes capability, tenure, uncertainty and AI product responsibilities in v3", () => {
  const q = questions();
  expect(QUESTION_SET_VERSION).toBe("3");
  expect(q.skills_covered.instructions).toMatch(
    /core requirements.*alternative.*personal projects.*volunteer.*employment/,
  );
  expect(q.level_match.instructions).toMatch(
    /paid tenure.*production ownership.*on-call/,
  );
  expect(q.level_match.criteria[2]).toContain("no level");
  expect(q.level_match.criteria[3]).not.toContain("no level");
  expect(q.ai_assisted.instructions).toContain("screen applicants");
  expect(q.ai_product.criteria.training).toContain("fine-tunes");
  expect(q.role_family.criteria.reliability).toContain("platform");
});
