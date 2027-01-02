# Gotchas

Behaviour that bites if you don't know it. Read the ones for the area you touch.

## Tooling and operations

* [Toolchain version pins](toolchain-version-pins.md) - NestJS, TypeScript and Prisma are held below their newest release, Node stays on 22 and Corepack is not used, each because the newer choice breaks the scaffold.
* [Production Compose stack](production-compose-stack.md) - Details of the production images and deploy/compose.prod.yaml that look wrong but are needed, such as the migrate restart policy, the file-based ingest health check and the nginx upstream lookup.
* [API contract pipeline](api-contract-pipeline.md) - How the committed OpenAPI specs and generated types stay in step, and where the pipeline bends around the pinned toolchain.
* [Tailnet identity guard](tailnet-identity-guard.md) - How the global API guard decides who gets in, and what a change to nginx, Serve or the routes would break.
* [Backups](backups.md) - Details of backup.sh, restore-drill.sh and their test that look odd or would break a change, such as the signed curl upload, the test server that skips signature checks and the pre-deploy dump's volume check.

## Ingestion and matching

* [Company names and Watched boards](company-names-and-watched-boards.md) - Name normalization strips "Canada" even from "Royal Bank of Canada", so such a name needs a seed alias, only five ATSes count as pollable, and a found board survives the seed unless a verified CSV row claims its pair.
* [Exact-key matching rules](exact-key-matching.md) - Where the exact-key matcher departs from a plain key lookup: the board veto, the Workday suffix strip, the 30-day window with no unique key, and where Posting fields come from.
* [Text merges and Lookalikes](text-matching.md) - How rule 3 and the Lookalike cases behave in the matcher, including the conservative choices the resolution left open and the guesses no real data has tested.
* [JobSpy scrape service](jobspy-scrape-service.md) - What POST /scrape promises and where JobSpy surprises it: errors by board, no descriptions on LinkedIn, proxies from the environment, and fixtures that were not recorded from a run.
* [Ingest scheduler](ingest-scheduler.md) - How the hourly ingest poll stays safe to kill and rerun, and where its lock, drain and window rules would surprise a change.
* [Merge review API](merge-review-api.md) - How splits, "not the same" pairs, hand merges and the reviewed flag behave, and what the review screen must know.

## Tiers, Labels and the web app

* [Jev judgement of a Posting](jev-judgement.md) - How the Jev runner decides what to judge, which window, cap and failure rules limit it, what it stores, and what never reaches the log.
* [Tier scoring and recompute](tier-scoring.md) - How a stored judgement becomes a Tier, what the config may not break, and what pnpm tier:recompute does and refuses.
* [Web app shell and Tier colors](web-shell.md) - How routing, deep links and the Tier color tokens work in apps/web, and what a screen ticket must reuse.
* [Feed and Posting detail](feed-and-posting-detail.md) - What GET /postings and GET /postings/:id return and leave out (including `metros` and `entryLevel`), how the feed screen handles the Location and Entry level filters, Feed corrections, Lookalikes and Closed Postings, and where it bends the ticket.
* [Label queue and Feed correction API](label-queue-api.md) - How the queue draws, what a batch is, when undo works, and where the phase dates and the Feed correction alert live.
* [Label queue screen](label-queue-screen.md) - How the Label queue screen counts a batch, handles undo, keys and API errors, and what it never renders.

## Master profile, tailoring and resumes

* [Master profile schema package](master-profile-schema-package.md) - How packages/master-profile validates, what it reports before it stops, and what fitSummary leaves out.
* [Master profile import](master-profile-import.md) - How PUT /master-profile and pnpm profile:import decide what to store, and what they leave unchecked.
* [Tailoring API](tailoring-api.md) - How the draft endpoints store, supersede, approve, render and reject Tailored resumes, what rule 6 does on approve, and which routes return the posting text and the rendered files.
* [The /tailor skill](tailor-skill.md) - How the default local /tailor flow and its tailor.mjs subcommands check the profile, the draft and the saved .docx, what bites in them, and what stays in --api mode.
* [Resume render package and Typst](resume-render-typst.md) - Installing the pinned Typst, how CI checks it, and what packages/resume-render does that its code does not explain, for the resume and the cover letter.
* [Workday resume parsing](workday-resume-parsing.md) - What Workday's "Autofill with Resume" got wrong on a real application, and how the profile and rendered resumes avoid it.
