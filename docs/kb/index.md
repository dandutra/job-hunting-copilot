---
okf_version: "0.2"
---

# Job hunting copilot knowledge base

An OKF v0.2 bundle. Links are relative so they resolve the same on GitHub and in Obsidian (open `docs/kb/` as a vault with "Use markdown links" on).

Glossary: [glossary.md](glossary.md)

## Types

| Type | Meaning | When to use |
|---|---|---|
| glossary | The project's vocabulary | The one glossary file |
| decision | A choice made against real alternatives | Hard to reverse, surprising, a real trade-off |
| gotcha | Behaviour that bites if you don't know it | A bug or near-miss someone would repeat |
| job-source | One place Postings come from | Its access method, date semantics, rate limits and ToS risk; `resource` holds the endpoint |
| runbook | Steps to operate something | The ingest process, re-auth, recovery |

## Decisions

- [KB follows the OKF spec](decisions/kb-follows-okf-spec.md): this bundle follows OKF v0.2, not agent-workflow's KB-FORMAT.md, where the two differ.
- [Scraped boards are a job source](decisions/scraped-boards-are-a-job-source.md): JobSpy covers LinkedIn and Indeed, with the ToS risk accepted, next to ATS boards, alert emails and Adzuna.
- [Form filling adopts Simplify](decisions/form-filling-adopts-simplify.md): no autofill of our own; the app hands over files, form answers come from `/tailor` sessions, Simplify fills the form.
- [TypeScript stack with a Python worker](decisions/typescript-stack-with-python-worker.md): React, NestJS and Postgres, plus a Python worker for JobSpy.
- [Ingestion lives in NestJS](decisions/ingestion-lives-in-nestjs.md): one NestJS module polls every Job source through adapters and matches Sightings; Python only runs JobSpy behind `POST /scrape`.
- [Merges need certain evidence](decisions/merges-need-certain-evidence.md): two Sightings merge automatically only on an exact key or near-identical text; anything weaker stays apart as a Lookalike, and every automatic merge is logged; exact-key merges arrive reviewed, the rest wait for review.
- [Prisma over TypeORM](decisions/prisma-over-typeorm.md): Prisma for schema, client and migrations, chosen for readability over closeness to Spring Data JPA.
- [App runs in the cloud](decisions/app-runs-in-the-cloud.md): the API, its ingest process, the JobSpy service, the UI and Postgres deploy with Docker Compose to a DigitalOcean Droplet.
- [The app has no public address](decisions/app-has-no-public-address.md): the Mac reaches the app over Tailscale, the Droplet accepts no inbound traffic, and the API rejects any request without the user's Tailscale identity.
- [Personal data stays out of git](decisions/personal-data-stays-out-of-git.md): the repo is public, so profile, resumes, emails and labels live in the database and a gitignored `data/`.
- [Master profile is a versioned YAML file](decisions/master-profile-is-a-versioned-yaml-file.md): one gitignored YAML file in our own schema with permanent Entry IDs; Postgres stores an immutable version of each import.
- [Tiers are calibrated on blind Labels](decisions/tiers-are-calibrated-on-blind-labels.md): only Labels from the Label queue, with the Tier hidden and Postings picked across every Tier, count toward tuning and the pass marks.
- [Resumes render with Typst and docx](decisions/resumes-render-with-typst-and-docx.md): one typed model feeds the Typst CLI for PDF and the `docx` package for DOCX, with no Chromium or LibreOffice; no real ATS has tested the output yet.
- [Tailoring is gated by the API](decisions/tailoring-is-gated-by-the-api.md): the `/tailor` skill writes only reworded text and Entry choices, the API's Trace check gates every stored draft, and the Claim review never sees the Posting; a draft the user edits, even in a rendered file, is a new draft that is checked again. A local `/tailor` run stores nothing and runs the same Trace check on the Mac (amendment 2026-11-26).
- [Resumes follow Canadian conventions](decisions/resumes-follow-canadian-conventions.md): one page in Word with no text below 11 pt, a bulleted Highlights of Qualifications, plain-language bullets in action, how, result form, an order set by the Posting's main theme, and the Workday form outputs.
- [Only boards close a Posting](decisions/only-boards-close-a-posting.md): a Posting is Closed only on a Watched company board's evidence; any other Posting goes Stale after 30 days with no report and no board listing it, and both leave the feed without touching an Application.
- [Postings stay inside the Search area](decisions/postings-stay-inside-the-search-area.md): every adapter drops rows outside Toronto, the GTA and remote-Canada before matching, so out-of-area jobs are never stored and a job that moves out of the area closes.
- [Jev judges a narrow set of Postings](decisions/jev-judges-a-narrow-set.md): only open Postings posted in the last 14 days whose title passes the Title filter, newest first, at most 150 calls a day; a filtered Posting gets no Tier and leaves the feed.
- [Titles are filtered at ingestion](decisions/titles-are-filtered-at-ingestion.md): every adapter's rows must hold an include phrase and no exclude word from `config/title-filter.json`, checked in the scheduler after the full read, so a failing row is never stored, a retitled board job closes, and AI-assisted development is evaluated separately across Role families.
- [Boards are found, not only curated](decisions/boards-are-found-not-only-curated.md): a Company with no board gets one from a stored apply link after each poll, so the polled boards grow past the curated CSV; a verified CSV row outranks a found board, and the seed never clears a found one.
- [Tickets name their risks when written](decisions/tickets-name-their-risks.md): a ticket lists its risks with their checks, a live check and a review tier at planning time, because the late risks on #31, #35, #37, #38 and #73 could have been foreseen then.

## Gotchas

- [Toolchain version pins](gotchas/toolchain-version-pins.md): NestJS 11, TypeScript 6, Prisma 7.10.1, Node 22 and no Corepack, each for a named reason; `prisma generate` is a manual step after install.
- [Company names and Watched boards](gotchas/company-names-and-watched-boards.md): "Canada" is stripped from every name, so aliases carry the long forms; only five ATSes count as pollable; some CSV slugs arrive percent-encoded; a found board survives the seed, and a verified CSV row outranks it; board identity is `boardKey`, and EU hosts give no board.
- [Exact-key matching rules](gotchas/exact-key-matching.md): the board veto, the Workday suffix strip, the 30-day window without a unique key, and field precedence.
- [Text merges and Lookalikes](gotchas/text-matching.md): the 0.9 merge bar, the untuned 0.5 veto, which descriptions count as evidence, how titles and metros normalize (metro is judged per ";" entry, London and Halifax need their province, and `metroOf` is the first of `metrosOf`), the ATS tie rule, and what waits for the split and Application tickets.
- [Production Compose stack](gotchas/production-compose-stack.md): `prisma` is a runtime dependency, `migrate` never restarts, `ingest` is healthy by file, CI checks images for `data/` and `.env`, and on the Droplet every command needs `--env-file .env` and values are single-quoted.
- [JobSpy scrape service](gotchas/jobspy-scrape-service.md): `errors` is keyed by board, LinkedIn descriptions stay off, proxies come only from `JOBSPY_PROXIES`, both boards take one quoted OR query of the search terms (live check, LinkedIn 429s without a proxy), London and Halifax live checks keep few of JobSpy's radius rows, and the fixtures are trimmed research samples.
- [Master profile schema package](gotchas/master-profile-schema-package.md): validation runs in two passes, `fitSummary` groups résumé evidence by parent, `traceCheck` reports a bad draft shape as a failure and lets bullets cite only Facts, and the package builds to CommonJS `dist/` for the API, so a fresh clone must build it first.
- [Master profile import](gotchas/master-profile-import.md): the JSON body is hashed as sent, an empty file and a vanished ID are rejected, "latest" is the newest `created_at` (decided in three places, with no tie-break), and errors reach the caller but not the log.
- [API contract pipeline](gotchas/api-contract-pipeline.md): `pnpm generate` rewrites both specs and the generated types, `pnpm check` fails on drift, and the spec script needs ts-node, not tsx.
- [Ingest scheduler](gotchas/ingest-scheduler.md): the lock needs its own connection and an error listener, the drain runs in `onModuleDestroy`, `minIntervalMs` paces each adapter from `last_attempt_at`, a 404 board alerts once a day, a window advances only after a poll with no blocked or fault error, `/scrape` has no paging and a scrape of exactly `JOBSPY_RESULTS_WANTED` rows warns of a lost tail, six JobSpy adapters (a board and a place each) poll in a fixed order with their own cursors and one `searchTerms` query each, an `incomplete` board report can come from a drain or, for Workday, a 429 earlier in the poll, which leaves later tenants unread and silent, only a complete board listing closes a Sighting, after a 24-hour grace and never from an empty listing, and the scheduler drops failing titles before matching and closing, so a board whose rows all fail still closes its gone Sightings.
- [Tailnet identity guard](gotchas/tailnet-identity-guard.md): the global guard 401s without the user's `Tailscale-User-Login`, 403s a state-changing request whose `Origin` host differs from `Host`, exempts only `@Public()` routes, and depends on nginx forwarding both headers.
- [Tailoring API](gotchas/tailoring-api.md): rule 6 runs on submit and approve against the latest profile version, a submit supersedes only open drafts, verdicts and reject lines name lines by location, `postingText` is stored and returned only by its own route, the GET carries the Do-not-claims and Fact ownership for `/tailor-review`, a review post replaces all verdicts and accepts a partial list, and approve renders before its transaction, so a failed render leaves the draft open, and then serves the four files.
- [Workday resume parsing](gotchas/workday-resume-parsing.md): Workday read the "(CPP)" in a program name as the college, never fills Skills from a resume, hyphenated line breaks extract joined, and every autofilled field needs a manual check.
- [The /tailor skill](gotchas/tailor-skill.md): local `/tailor` is the default and `--api` the old flow; `tailor.mjs hash` exits 3 on a profile mismatch, `build` re-runs the Trace and `fixed.md` checks but not the blind review, `draft.json` takes `skillGroups` not `skills` and `readDraft` strips its local fields, `fixed.md` is copied not derived, `tailor.test.mjs` must run after the master-profile build, `orphans` reads the saved `.docx` back, `data/tailor-examples/` is gitignored, `summary` is one line per Highlight, and `/tailor` passes its API base to the forked review.
- [Backups](gotchas/backups.md): `backup.sh` signs uploads itself and needs the payload hash, the test server skips signature checks, the pre-deploy dump keys off the `copilot_pgdata` volume, and the drill counts only listed tables.
- [Jev judgement of a Posting](gotchas/jev-judgement.md): the runner reads the tables after each poll, judges open Postings from the last 14 days newest first at 150 calls a day, never judges a Posting whose title fails `titlePasses` (the lists, the display-only `entryLevel` list and the JobSpy `searchTerms` are in `config/title-filter.json`, read once per process, so a change needs an `ingest` and an API restart), records a Posting's own failures, ends the run on a Jev outage, stores raw answers with the returned model, retries only 429 and 529, logs no profile content, and keeps the `outside_gta` key for "outside the Search area" with its 0.5 threshold unchecked on the new wording.
- [Tier scoring and recompute](gotchas/tier-scoring.md): the total, caps that hold a Posting at C, the config order check and SHA-256 version, no row for an unjudged or Title-filtered Posting, the hourly in-ingest recompute, and `tier:recompute` with `--seed-thresholds`.
- [Web app shell and Tier colors](gotchas/web-shell.md): `App` takes its router from `main.tsx`, deep links rely on the nginx fallback, Tier colors are tokens plus `TierBadge`, the badge names its Tier through visually hidden text, tests need an explicit `cleanup`, and the review screen at `/resumes/:id` shows a fixed "Trace check passed".
- [Feed and Posting detail](gotchas/feed-and-posting-detail.md): the feed leaves out untiered Postings, "Why" is computed from the config as it is now, the API image carries `config/`, a Feed correction toggle-off only clears the mark in the browser, `metros` lists every Search-area place a Posting names and drives the browser-side Location filter, `entryLevel` comes from the title and drives the Entry level checkbox (three empty messages, and an untiered entry-level title never shows), a focused select swallows `j` and `k`, and screens take their client from `useApi()`.
- [Merge review API](gotchas/merge-review-api.md): a split or a dismissal records a "not the same" pair between Postings that absorbs carry forward, only text merges wait for review, a Lookalike merge across two Companies joins them into one and carries the hand-clear marker, and a split Posting starts with no judgement.
- [Label queue and Feed correction API](gotchas/label-queue-api.md): phase dates sit in code, `label_draw` keeps the Posting on screen, a batch is 10 slot-filling Labels, a test-phase `cant_tell` does not fill its slot, undo works only in the open batch, the third C-to-A correction alerts once per 7 days, and a timed-out e2e test leaves its writes running, so the next tests fail on `label_posting_id_fkey` in `resetTestDb` (the API test timeout is 20 s).
- [Label queue screen](gotchas/label-queue-screen.md): the progress count is browser-side and resets on reload, only `batchDone` opens the done screen, a failed `next` is an error, keys read the card from refs, and nothing Tier-derived renders.
- [Resume render package and Typst](gotchas/resume-render-typst.md): install the pinned Typst locally, CI checks its sha256, resume and cover letter renderers read fields by name, must stay `async function`, the letter template mirrors the resume's rules by hand, the package needs `src/resume.typ`, `src/letter.typ`, `fonts/` and `typst-version` beside `dist/`, Highlights now print, Project bullets do not, the API image installs the pinned Typst from a checksummed `typst` stage that builds only on x86_64, CI's `smoke` job renders from the built image, and the render measurements are dated.

## Job sources

- [Greenhouse board API](job-sources/greenhouse.md): `boards-api.greenhouse.io`, escaped HTML descriptions, `first_published`, no documented rate limit.
- [Lever postings API](job-sources/lever.md): `api.lever.co`, `createdAt` in epoch ms, the description spread over three fields, EU boards not reached.
- [Ashby job board API](job-sources/ashby.md): `api.ashbyhq.com`, `publishedAt` resets on republish, `workplaceType` over `isRemote`, `isListed` rows skipped.
- [Workday career-site API](job-sources/workday.md): a POST list that pages at 20 and wraps past the total, a detail call for dates, a 3-hour rate, the 2000 cap, a poll that stops at its first 429, Cloudflare answering Node's `fetch` with 429 while curl gets 200 (so the adapter reads through `node:https` and a live check goes through its own client), and the RBC robots.txt risk.
- [SmartRecruiters posting API](job-sources/smartrecruiters.md): `api.smartrecruiters.com`, a paged list at 100 plus a detail call, the Search area read from `fullLocation` not `country`, an unknown slug answers 200 with no rows.
- [Google Jobs through JobSpy](job-sources/google-jobs.md): not polled; Google serves JobSpy a JavaScript-only page, so every search returns no rows from the Mac and the Droplet, and JobSpy 1.5.0 has the same Google code.

## Runbooks

- [Provision the server](runbooks/provision.md): build, check, rebuild and recover the Droplet, firewall, Tailscale policy and backups bucket with Terraform from the Mac.
- [Deploy, roll back and rotate secrets](runbooks/deploy.md): how a push to `main` reaches the Droplet, the rollback run, the migration rule, the one-time GitHub and Tailscale settings (JobSpy search terms are in the repo, not a variable), and secret rotation.
- [Seed the production database](runbooks/seed-production.md): no deploy runs the seed, so it runs from the Mac through an SSH tunnel, after the seed names are checked against the Companies JobSpy already made.
- [Back up, run the restore drill and restore](runbooks/restore.md): nightly and pre-deploy encrypted dumps, the drill on the Mac, and a full restore onto a new Droplet.
