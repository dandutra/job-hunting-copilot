---
type: gotcha
title: Master profile schema package
description: How packages/master-profile validates, what it reports before it stops, and what fitSummary leaves out.
tags: [tailoring, privacy]
sources:
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/26
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/82
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/27
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/59
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/154
generated:
  by: claude-code/claude-sonnet-5-5
  at: 2026-11-04T08:40:00-05:00
---

`packages/master-profile` owns the schema (zod), `validateProfile(text)`, `fitSummary(profile)` and `traceCheck(profile, draft)`. The API import and the Tailoring code are meant to depend on it.

- Validation runs in two passes. The schema pass reports bad shapes, tags and empty evidence. The cross-check pass (duplicate IDs, unknown or Do-not-claim references, retired citations, unlisted sources) runs only when the schema pass is clean, so fixing a tag can reveal a duplicate ID.
- A `parent` must be an Experience, Project or Education. `related` and Skill `evidence` must be Facts. A retired Entry may cite retired Entries, but a live one may not.
- `fitSummary` groups live résumé Facts by employment or volunteering (employer, titles and dates), personal project (name) and education (program, school and dates). Only groups with visible evidence appear. The judge receives ownership categories, plus Skill names and aliases supported by at least one visible Fact. Contact fields, locations, links, repo fields, sources, tags, rules, Do-not-claims and free-form ownership notes stay out. Put essential qualifications in the Fact text. A formatting change alone does not schedule a new judgement.
- The package builds to CommonJS in `dist/` (`pnpm --filter master-profile build`), because the API compiles to CommonJS and cannot import TypeScript source. `main` and `types` point at `dist/`, so a fresh clone must build it before the API typechecks or tests. Root `pnpm generate` and `pnpm check` do that, and the API Dockerfile builds it. The API imports `validateProfile`; #57 can import `traceCheck` the same way.
- `pnpm profile:check` exits 1 on a missing `data/master-profile.yaml`. That is the expected result on a fresh clone.
- TypeScript stays on 6 here too. `pnpm add -D typescript` installs 7.
- `traceCheck(profile, draft)` takes a `TailoredDraft` and returns a pass or every failing line with its rule (1 to 5). Rule 6 (latest profile version) stays with the caller.
- A failure holds a location and, for a known Entry, its ID. An unknown ID is draft text that may be prose, so it is reported as "an unknown ID". Failures are safe to log.
- `traceCheck` takes `unknown` and parses it with `TailoredDraftSchema` itself, so it never throws. A malformed draft fails with rule `"shape"`, and the detail is the zod issue code alone, because zod messages can quote the bad value. The schema is strict, so #57 extends it for its request DTO and strips the profile version field before calling `traceCheck`.
- A bullet may cite only Facts. Citing an Experience, Project, Education or Skill from a bullet fails rule 3. The summary and the cover letter may cite any live Entry.
- A fixed Experience must be listed in the draft with no bullets. Any bullet under it counts as rewording (rule 5), and leaving it out counts as dropping it.
- `related` holds Fact IDs, so for rule 3 a Fact from another Entry is allowed when its `related` names a Fact under the bullet's own Entry.
- A Do-not-claim retires with `retired: true`, like any other Entry. The import refuses an ID that disappears, so deleting one fails. A retired Do-not-claim leaves the Tailoring input, the draft view, and the IDs a verdict or reject line may name.
- `contact.phone` is optional and must be written as `416-555-0100`, the form the Canadian career-centre samples use.
