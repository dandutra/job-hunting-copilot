---
type: decision
title: Tailoring is gated by the API
description: The /tailor skill writes only reworded text and Entry choices, the API's Trace check is the only gate on what gets stored, a local run stores nothing and runs the same check on the Mac, and the Claim review never sees the Posting; a draft the user edits is a new draft and is checked again.
tags: [tailoring, privacy]
sources:
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/15
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/59
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/149
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/150
generated:
  by: claude-code/claude-opus-5-5
  at: 2026-11-04T12:00:00-05:00
---

A Tailored resume must never say something the Master profile doesn't support. The writer is a model reading a Posting it is trying to match, so it is the part least able to judge its own lines. We split the work three ways to keep each check independent of the writer.

**The model writes only what has to be reworded.** A draft holds the summary, the bullets, the cover letter's paragraphs and the IDs of the Entries chosen. The API fills employer, titles, dates, location, education, contact and every `fixed: true` Experience from the profile, and a Skills line must be a Skill's exact name or alias. Letting the model write whole files would have been simpler. It was rejected because a misspelled employer or a shifted date would pass any citation check.

**The API is the only Trace check.** The skill runs on the Mac and could check its own draft. But `POST /postings/:id/tailored-resumes` is a trust boundary, so the API checks every submit and again on approval, and a failing draft stores nothing. The rules are: every line cites existing, unretired Entries whose `use` allows the surface; a bullet cites Facts under its own Experience or Project unless `related` links them; Skills strings are exact; fixed Experiences are untouched; and the draft names the latest profile version. The cost is a round trip per failed submit. Bullets under the wrong employer is the rule most likely to bounce a draft, and it was kept because that mistake is the worst one and the easiest to miss.

**The Claim review never sees the Posting.** A trace can't catch overstatement. `/tailor-review` reads only the lines, their cited Fact text and the Do-not-claims, in a forked context, so nothing tempts it to excuse a line because it matches a keyword. A reviewer inside the writer's conversation was rejected for that reason. Its verdicts are advisory. The user reads every draft beside its cited Facts and is the final review, and approval stays in the app.

**The user may edit any draft, and an edited draft is checked again.** The user's edits are a normal part of the process, and they skip no rule. An edit to a draft's lines makes a new draft, which must pass the Trace check before it is stored or used. Each changed line also goes to the Claim review. An edit made in a rendered file is copied back into the draft first, because only the draft carries citations. A line the user writes with no citation fails the check like any other, and the fix is to cite the Fact behind it or add that Fact to the Master profile. The rule was "edits only in the Claude Code conversation" until 2026-11-06. It changed because the user edited a rendered resume by hand, and one edited line credited a project with languages its Facts don't name. Nothing caught it until the user read the file again.

A move to tailoring inside the app, through the Claude API, keeps all three rules. It would be a fresh effort after v1.

## Amendment 2026-11-26: local runs

The default `/tailor` run (#149) stores nothing: it writes `draft.json`, `draft.md` and a `.docx` under `data/tailored/`, and the user cuts lines in Word to fit one page. A draft that is never stored never reaches the API's check, so the same `traceCheck` from `packages/master-profile` runs on the Mac, in `tailor.mjs trace` and again inside `build`. It runs only against a `data/master-profile.yaml` whose SHA-256 matches the latest stored version, so the local rule 6 holds the same way. The Claim review still reads a local packet and never sees the Posting. Approval and storage happen in the app, and only with `--api`.

The reason is fewer moving parts and fewer tokens. A submit, a round trip and a page-count loop per draft cost more than the user's own cuts for length. The Trace check and the review blind to the Posting are kept, and nothing else of the three rules changed. The API's check still gates every draft submitted with `--api`, and every draft the app stores.

## Phase B local workflow

The [Phase B evaluation](../../research/tailor-phase-b.md) updates the local handoff described above. Choose a concise first draft, measure a disposable Word preview and resolve overflow before blind review. Routine cuts to a new draft are automatic. Use `--guided` for approval at each checkpoint. Preserve prior user edits. Keep one page, 11 pt minimum, four or more Highlights, the live profile, Trace, blind review and final human review. Local finish checks the verdicts and saved resume text. The API flow is unchanged.
