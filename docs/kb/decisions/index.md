# Decisions

A decision earns a file only when it is hard to reverse, surprising without context and the result of a real trade-off.

## Knowledge base and workflow

* [KB follows the OKF spec](kb-follows-okf-spec.md) - This bundle follows OKF v0.3 where it differs from agent-workflow's KB-FORMAT.md, and lists its concepts in one index per directory.
* [Tickets name their risks when written](tickets-name-their-risks.md) - A build ticket lists what its seam tests would not catch, the live check it needs and its review tier at planning time, because the risks that surfaced late on #31, #35, #37, #38 and #73 could all have been foreseen then.

## Stack, hosting and privacy

* [TypeScript stack with a Python worker](typescript-stack-with-python-worker.md) - React (Vite), NestJS and Postgres, plus a Python worker because JobSpy is a Python library.
* [Prisma over TypeORM](prisma-over-typeorm.md) - The API uses Prisma for its schema, client and migrations, although TypeORM is closer to the Spring Data JPA the stack decision aims at.
* [App runs in the cloud](app-runs-in-the-cloud.md) - The API, its ingest process, the JobSpy service, the UI and Postgres deploy with Docker Compose to a small cloud host, reachable only from the user's Mac over Tailscale.
* [The app has no public address](app-has-no-public-address.md) - The UI and API are reachable only over Tailscale from the user's Mac, the Droplet accepts no inbound traffic, and the API rejects any request without the user's Tailscale identity.
* [Personal data stays out of git](personal-data-stays-out-of-git.md) - The repo is public from the first commit, so the Master profile, Tailored resumes, alert emails and Jev labels live only in the database and a gitignored data/ folder.

## Ingestion and feed

* [Scraped boards are a job source](scraped-boards-are-a-job-source.md) - JobSpy covers LinkedIn and Indeed with the ToS risk accepted, next to ATS boards, alert emails and Adzuna.
* [Ingestion lives in NestJS](ingestion-lives-in-nestjs.md) - One NestJS ingestion module polls every Job source through adapters and matches Sightings; the Python part only runs JobSpy behind POST /scrape.
* [Merges need certain evidence](merges-need-certain-evidence.md) - Two Sightings merge automatically only on an exact key or near-identical text; anything weaker stays apart as a Lookalike, and every automatic merge is logged, with only the non-exact ones waiting for review.
* [Only boards close a Posting](only-boards-close-a-posting.md) - A Posting is Closed only on a Watched company board's evidence; any other Posting goes Stale after 30 days with no report and no board listing it, and both drop out of the feed without touching an Application.
* [Postings stay inside the Search area](postings-stay-inside-the-search-area.md) - Every Job source adapter drops rows outside the Search area before matching, so out-of-area jobs are never stored, and a board job that leaves the area counts as missing.
* [Titles are filtered at ingestion](titles-are-filtered-at-ingestion.md) - Every adapter's rows pass the Title filter, an include list and an exclude list in config/title-filter.json, before matching, after the full listing is read; a failing row is never stored, and a stored Posting that fails loses its Tier.
* [Boards are found, not only curated](boards-are-found-not-only-curated.md) - A Company with no board gets one from a stored apply link, so the polled boards grow past the curated CSV; a curated row outranks a found board, and the seed never clears a found one.

## Tiers

* [Tiers are calibrated on blind Labels](tiers-are-calibrated-on-blind-labels.md) - Only Labels from the Label queue, with the Tier hidden and the Postings picked by the app across every Tier, count toward tuning and the pass marks; corrections made in the feed never do.
* [Jev judges a narrow set of Postings](jev-judges-a-narrow-set.md) - Jev judges only open Postings posted in the last 14 days whose title passes the Title filter, newest first and at most 150 calls a day; a filtered Posting gets no Tier and leaves the feed.

## Tailoring and applying

* [Form filling adopts Simplify](form-filling-adopts-simplify.md) - No autofill of our own; the app hands over files, form answers come from `/tailor` sessions, and the Simplify extension fills the form.
* [Master profile is a versioned YAML file](master-profile-is-a-versioned-yaml-file.md) - The Master profile is one gitignored YAML file in our own schema with permanent Entry IDs; Postgres stores an immutable version of each import.
* [Resumes render with Typst and docx](resumes-render-with-typst-and-docx.md) - One typed model feeds two small renderers, the Typst CLI for PDF and the docx npm package for DOCX; Chromium and LibreOffice stay out, and no real ATS has tested the output yet.
* [Tailoring is gated by the API](tailoring-is-gated-by-the-api.md) - The /tailor skill writes only reworded text and Entry choices, the API's Trace check is the only gate on what gets stored, a local run stores nothing and runs the same check on the Mac, and the Claim review never sees the Posting; a draft the user edits is a new draft and is checked again.
* [Resumes follow Canadian conventions](resumes-follow-canadian-conventions.md) - A Tailored resume is one page in Word with no text below 11 pt, with a bulleted Highlights of Qualifications, plain-language bullets in action, how, result form, and an order set by the Posting's main theme.
* [Interactive resume tailoring in the app](interactive-resume-tailoring.md) - This deferred proposal explores one-click drafting, optional line and section approvals, and ranked alternatives backed by profile evidence.
