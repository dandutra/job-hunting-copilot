import { describe, expect, it } from "vitest";
import { fitSummary } from "./fit-summary";
import { validRaw, yamlOf, type Raw } from "./fixtures";
import { validateProfile } from "./validate";

function profileWith(mutate: (raw: Raw) => void) {
  const raw = validRaw();
  mutate(raw);
  const result = validateProfile(yamlOf(raw));
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.profile;
}

const SECRETS = [
  "SECRET-CONTACT-EMAIL@example.com",
  "SECRET-CONTACT-NAME",
  "555-555-0199",
  "SECRET-CITY",
  "SECRET-SKILL",
  "SECRET-SOURCE",
  "SECRET-DONOTCLAIM",
  "SECRET-RETIRED-FACT",
  "SECRET-NO-RESUME-FACT",
  "SECRET-PROJECT",
  "SECRET-RETIRED-SKILL",
  "SECRET-RULE",
  "SECRET-NOTE",
];

describe("fitSummary", () => {
  const profile = profileWith((raw) => {
    raw.sources = ["SECRET-SOURCE"];
    raw.contact = {
      name: "SECRET-CONTACT-NAME",
      city: "SECRET-CITY",
      email: "SECRET-CONTACT-EMAIL@example.com",
      phone: "555-555-0199",
      links: [],
    };
    raw.rules = ["SECRET-RULE"];
    raw.experiences = [
      {
        id: "E1",
        employer: "Example Company",
        titles: ["Developer"],
        start: "2020-01",
        location: "SECRET-CITY",
        type: "employment",
      },
    ];
    const base = {
      parent: "E1",
      tags: ["back-end"],
      ownership: "solo",
      sources: ["SECRET-SOURCE"],
    };
    raw.facts = [
      {
        ...base,
        id: "F1",
        text: "Built a nightly report.",
        ownership_note: "SECRET-NOTE",
      },
      { ...base, id: "F2", text: "SECRET-RETIRED-FACT", retired: true },
      {
        ...base,
        id: "F3",
        text: "SECRET-NO-RESUME-FACT",
        use: ["cover-letter", "interview"],
      },
      { ...base, id: "F4", text: "Wrote the deploy scripts.", use: ["resume"] },
    ];
    raw.projects = [{ id: "P1", name: "SECRET-PROJECT" }];
    raw.skills = [
      { id: "S3", name: "SECRET-SKILL", evidence: ["F3"] },
      {
        id: "S1",
        name: "TypeScript",
        aliases: ["TS"],
        evidence: ["F1"],
      },
      {
        id: "S2",
        name: "SECRET-RETIRED-SKILL",
        evidence: ["F1"],
        retired: true,
      },
    ];
    raw.do_not_claims = [{ id: "X1", text: "SECRET-DONOTCLAIM" }];
  });
  const summary = fitSummary(profile);

  it("lists Skill names and the text of resume Facts", () => {
    expect(summary).toContain("TypeScript (TS)");
    expect(summary).toContain(
      "Employment: Developer at Example Company (2020-01 to present)",
    );
    expect(summary).toContain("[solo] Built a nightly report.");
    expect(summary).toContain("Built a nightly report.");
    expect(summary).toContain("Wrote the deploy scripts.");
  });

  it.each(SECRETS)("leaves out %s", (secret) => {
    expect(summary).not.toContain(secret);
  });

  it("uses the default surfaces, which include resume", () => {
    expect(summary).toContain("Built a nightly report.");
  });
});

it("groups evidence by parent without exposing links, repositories or locations", () => {
  const p = profileWith(() => {});
  p.experiences[0].type = "volunteer";
  const f = p.facts[0];
  p.facts.push(
    {
      ...f,
      id: "F2",
      parent: "P1",
      ownership: "paired",
      text: "Created a widget.",
    },
    { ...f, id: "F3", parent: "D1", text: "Studied databases." },
  );
  p.projects[0].links = ["https://example.com/private"];
  const s = fitSummary(p);
  expect(s).toContain(
    "Volunteer: Developer at Acme Widgets (2020-01 to 2021-06)",
  );
  expect(s).toContain(
    "Personal project: Widget Tool\n- [paired] Created a widget.",
  );
  expect(s).toContain(
    "Education: BSc, Test U (2016-09 to present)\n- [solo] Studied databases.",
  );
  expect(s).not.toMatch(/example.com|x\/y|Testville/);
});

it("prints identical responsibilities once under exactly the roles that share them", () => {
  const p = profileWith(() => {});
  const e = p.experiences[0];
  p.experiences.push(
    { ...e, id: "E2", employer: "Second", start: "2022-01", end: undefined },
    { ...e, id: "E3", employer: "Third" },
  );
  const f = p.facts[0];
  p.facts.push(
    { ...f, id: "F2", parent: "E2" },
    { ...f, id: "F3", parent: "E3", ownership: "team" },
    { ...f, id: "F4", parent: "E3", use: ["interview"] },
    { ...f, id: "F5", parent: "E2", text: "Built a weekly report." },
    { ...f, id: "F6", parent: "E3", retired: true },
    { ...f, id: "F7", parent: "E2" },
  );
  p.skills[0].evidence = ["F2"];
  const original = structuredClone(p);
  const s = fitSummary(p);
  expect(s).toContain("Skills: TypeScript");
  expect(s.match(/\[solo\] Built a report\./g)).toHaveLength(1);
  expect(s).toContain(
    "Shared by all listed roles:\nEmployment: Developer at Acme Widgets (2020-01 to 2021-06)\nEmployment: Developer at Second (2022-01 to present)\n- [solo] Built a report.",
  );
  expect(s).toContain("Third (2020-01 to 2021-06)\n- [team] Built a report.");
  expect(s).toContain(
    "Second (2022-01 to present)\n- [solo] Built a weekly report.",
  );
  expect(p).toEqual(original);
});
