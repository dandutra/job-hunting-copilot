---
type: decision
status: draft
title: Interactive resume tailoring in the app
description: This deferred proposal explores one-click drafting, optional line and section approvals, and ranked alternatives backed by profile evidence.
tags: [tailoring, review, rendering, privacy]
generated:
  by: openai:codex
  at: 2027-01-02T14:19:26-05:00
sources:
  - resource: https://github.com/dandutra/job-hunting-copilot/pull/164
    title: Phase B local tailoring workflow
  - resource: https://help.tealhq.com/en/articles/9519206-using-ai-bullets
    title: Teal AI bullet suggestions and reversion
  - resource: https://www.microsoft.com/en-us/research/blog/guidelines-for-human-ai-interaction-design/
    title: Guidelines for human-AI interaction
  - resource: https://www.cs.cmu.edu/afs/cs.cmu.edu/academic/class/15381-s01/public/www/lec/ir/jgc-ir-handout.pdf
    title: Diversity-based ranking and maximal marginal relevance
  - resource: https://platform.claude.com/docs/en/build-with-claude/structured-outputs
  - resource: https://platform.claude.com/docs/en/about-claude/pricing
---

# Interactive resume tailoring in the app

**Deferred for discussion after other app work.** No implementation, provider, data transfer or change to the Word requirement has been approved. Recheck the merged state of Phase B and the Jev work before planning.

## Start the next session here

The applicant wants to press **Tailor** on a Posting, read a complete first draft (v0) on a new screen, approve individual lines or sections and get the next best suggestion whenever a line falls short. The model prepares alternatives for each section based on the Posting's priorities. The goal is to spend less active time per application while keeping every claim defensible.

Start by walking through one Posting from Tailor to download. Try accepting v0 unchanged, replacing a Highlight that supplies a Skill's only evidence, and rewriting a locked section. Use those cases to discuss three open decisions.

1. **Which file defines a successful one-page fit?** Keep Word as the authority with a Mac worker, or validate a hosted PDF-first workflow with editable DOCX as a separate export?
2. **Where may generation and blind review run?** Decide what each model may see, retention limits and spend before choosing a provider or worker location.
3. **What is the smallest useful release?** Compare one-click verified v0 with a first release that also includes preverified swaps. Decide which actions may change unlocked content automatically.

## Proposed experience

1. **Tailor** starts or resumes a saved session. Show posting analysis, drafting, claim checks and layout progress. Allow a return to the feed while generation runs. Ask for full text if the Posting is too thin.
2. **Read v0** as soon as the selected content passes review and fits. Prepare more alternatives in the background. Show the resume prominently, with an optional side panel for posting priorities, why a line was chosen, its cited Facts, gaps and page status.
3. **Review by exception.** A good draft should take one final approval. Line and section approvals are optional locks. Requiring a click on every line would reintroduce the work removed in [Phase B](../../research/tailor-phase-b.md).
4. **Approve and download** freezes the exact reviewed selection and its files. Offer the resume, optional cover letter and copy-ready form answers. The applicant checks autofill and submits.

| Action | Expected result |
|---|---|
| Keep line or section | Lock the wording and selection against automatic changes until unlocked. |
| Next | Offer the best remaining achievement for this location. Remember dismissals within this session. |
| Rewrite | Keep the achievement and evidence, change the wording, then verify the new claim. |
| Edit | Allow direct text edits, invalidate the changed verdict and reconcile citations. |
| Remove | Recalculate skills, coverage and layout. Show consequential changes together. |
| Undo or redo | Restore the whole selection, including dependent changes and locks. |

Apply simple swaps immediately with undo. Explain any lost coverage or dependent skill removal. If a change would disturb a lock, offer a compatible choice or ask before unlocking. When no supported alternative exists, offer to keep, shorten or remove the line. Never fill a gap by inventing experience.

## How to choose the next suggestion

Keep a **bank of verified candidates** separate from the **current selection**. Analyse the Posting once per text revision. Identify primary and secondary themes, distinguish requirements from preferences and alternatives, then map them to direct evidence, adjacent evidence or gaps. Jev can provide context when versions match. Tailoring owns its editorial choices and budget independently.

Each candidate needs a stable ID, section, parent Entry, text, cited Fact IDs, supported Skills, theme matches, evidence strength, length estimate and review state. Group wording variants by achievement. Keep contact details, dates, titles and education deterministic. Use only approved variants for fixed Experiences.

- Filter first by live evidence, allowed use, correct parent, ownership, profile restrictions, Trace and independent Claim review. Keep the reviewer blind to the Posting and writer rationale.
- Rank eligible candidates against the **remaining document after taking out the selected line**. Reward direct matches, important uncovered themes, concrete outcomes and efficient use of space. Penalize repeated stories. This adapts [maximal marginal relevance](https://www.cs.cmu.edu/afs/cs.cmu.edu/academic/class/15381-s01/public/www/lec/ir/jgc-ir-handout.pdf) to resume selection.
- Experiment with 30% requirement relevance, 20% theme alignment, 20% evidence strength, 15% additional coverage, 10% specificity and 5% space efficiency. Compare against a simpler ranking before adopting weights. Try 25–40 candidates per Posting, prioritizing distinct achievements over paraphrases.
- Recheck the whole selection after each swap. A valid sentence can still duplicate a story, create a misleading combination, orphan a Skill or push Education onto a second page. Recompute dependent form answers and flag stale letter content.

For example, on a reliability Posting, if the resume already demonstrates automation and deployment, evidence of diagnosing failures might add more than another automation bullet. If replacing a line removes the only evidence for Terraform, prefer a comparable replacement that retains that evidence. Otherwise show the proposed Skill removal. Respect a locked Skills section.

## Existing foundation and gaps

Recheck these findings against the target branch when work resumes.

| Existing component | What needs attention |
|---|---|
| [Posting detail](../../../apps/web/src/feed/PostingDetail.tsx) and [review screen](../../../apps/web/src/review/ReviewScreen.tsx) | Extend the copy-command entry point, clickable lines, evidence view, history and download controls. Keep local `/tailor` as a fallback. |
| [Trace check](../../../packages/master-profile/src/trace-check.ts) and [tailoring service](../../../apps/api/src/tailoring/tailoring.service.ts) | Current approval checks Trace and profile freshness but permits incomplete claim verdicts. Require exactly one current pass per claim, including the chosen fixed bullet. |
| [Resume model builder](../../../apps/api/src/tailoring/resume-files.ts) and [renderers](../../../packages/resume-render/src/) | The app drops project bullets, expands all eligible fixed Facts, flattens grouped Skills and uses 10.5 pt body text. Reconcile with the [Canadian resume decision](../decisions/resumes-follow-canadian-conventions.md) before relying on preview or export. |
| [Draft storage](../../../apps/api/prisma/schema.prisma) and [API lifecycle](../gotchas/tailoring-api.md) | Current line positions shift on deletion. Use permanent selection and candidate IDs, mapping to positional Trace locations at validation time. Autosave a mutable session separately from approved snapshots. |

One selected document model should feed the editor, PDF, DOCX and form answers. Compare extracted text, order, one-page fit and the 11 pt floor against representative local outputs. A one-page PDF does not establish Word pagination. If overflow persists, offer shorter verified wording or a lower-priority cut while protecting locks.

## Architecture to evaluate

The leading option is a dedicated NestJS worker using the existing React app and PostgreSQL. Create or resume a session keyed to the Posting, posting text and profile version. Persist background jobs, posting analysis, candidates, selections, locks and revision history. Report progress through polling or server-sent events. Make retries idempotent and reject stale edits or generation results. Avoid adding a separate queue service or vector database until measurements justify it.

Use [structured model output](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) for candidates. Validate the result in code. Reuse a verdict only for unchanged text, evidence, ownership, context and review rules. Recheck the latest profile and exact selected revision at finalization. Preserve the [blind review boundary](../decisions/tailoring-is-gated-by-the-api.md).

| Worker option | Trade-off |
|---|---|
| Hosted model API | Available with the Mac asleep. Requires an approved data policy, token budget and a solution for Word-specific pagination. |
| Mac worker | Reuses local tooling and Word. Requires an available Mac, reliable unattended operation and suitable authentication terms. |
| Hybrid | Hosted drafting with optional Mac verification. Adds coordination, failure handling and waiting when the Mac is offline. |

Existing [Jev disclosure choices](../decisions/master-profile-is-a-versioned-yaml-file.md) cover a specific purpose. Define separate minimum inputs for writer and reviewer, especially ownership notes, restricted projects and Do-not-claims. Keep contact details out of prompts, treat Posting text as untrusted data, keep provider credentials server-side and exclude private content from logs and git. Decide retention and deletion for unused candidates.

## Possible delivery order and evaluation

1. Establish rendering parity, stable IDs, complete review checks and safe handling of stale revisions.
2. Deliver one-click verified v0 with progress, resume after interruption and manual final approval.
3. Add ranked swaps, locks, direct edits, undo, automatic dependency checks and preview refresh.
4. Add optional cover letters, form answers and consistent application downloads.
5. Evaluate editing preferences privately before adapting rankings. Distinguish a one-off rejection from a lasting preference. Treat interview outcomes as observational evidence with many confounding factors.

Compare the historical guided flow, autonomous Phase B and the editor on the same mix of Postings. Separate active review time from generation latency. Initial targets for discussion are zero routine conversation turns, under 90 seconds of median active review, at most three median changes, 95% first-pass page fit and 90% of swaps without another model call. Check for zero unsupported claims and orphaned Skills in approved samples.

Test 20–45 seconds to verified v0, under 150 ms for a prepared swap and under US$0.30 per resume as hypotheses. The initial illustrative estimate was about US$0.18 for 43,000 input and 9,000 output tokens at US$2 and US$10 per million respectively. Recheck [provider prices](https://platform.claude.com/docs/en/about-claude/pricing) and measure actual retries, letters and infrastructure separately. No timing, spend or recruiter outcome has been established for the proposed editor.
