---
type: runbook
title: Compare Apify's LinkedIn search with JobSpy
description: How to run the opt-in, billed Apify comparison from the Mac, what it counts, what it costs and stores, and how to recover a held run.
tags: [ingestion, ops, job-source]
sources:
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/161
  - resource: https://apify.com/valig/linkedin-jobs-scraper
  - resource: https://docs.apify.com/account/api-tokens/limited-permissions.md
generated:
  by: claude-code/claude-sonnet-5-6
  at: 2027-01-02T15:00:00-05:00
---

`pnpm --filter api apify:compare` searches LinkedIn through the `valig/linkedin-jobs-scraper` Actor and compares the ids with the Sightings the app already holds. It is off unless someone runs it. `ingest` never calls it, and it writes only `apify_run` rows: no Sighting, Posting, cursor or Jev judgement.

## Provider access and terms risk

- The Actor is a third party's LinkedIn scraper run on Apify. LinkedIn's terms forbid automated access, and paying someone else to do it does not change that. [Scraped boards are a job source](../decisions/scraped-boards-are-a-job-source.md) accepts this risk for JobSpy. Apify's terms make the account holder responsible for what an Actor extracts.
- Create a [scoped token](https://docs.apify.com/account/api-tokens/limited-permissions.md) with only the **Run** permission on this Actor, and set its run permission mode to **Restricted access**. A token can read the runs and datasets it creates.
- Also set a monthly usage limit on the Apify account. The app's budget only counts what the app launched.

## Settings

Set in the root `.env` on the Mac. All four are required, and a missing one stops the command before it launches anything. No container or deploy reads them.

| Name | Meaning |
|---|---|
| `APIFY_TOKEN` | The scoped token. Keep it in the password manager too. |
| `APIFY_MAX_RUN_CHARGE_USD` | The most one place's run may cost, for example `0.03`. |
| `APIFY_CYCLE_BUDGET_USD` | The most all runs may cost in one billing cycle. |
| `APIFY_BILLING_CYCLE_DAY` | The day of the month the Apify cycle starts (Console, Billing), counted in UTC. |

## Pricing check

Before each launch the client reads the Actor's public price record. On 2027-01-02 it was pay per event: at most USD 0.001 per start at 1 GB and USD 0.0004 per row, so 50 rows cost at most USD 0.021 a place and USD 0.063 for three. The launch is refused if the record has another pricing model, an event added or removed, a higher or missing price, or platform usage billed on top. Read the new price on the Actor's page, then change the ceilings in `apify-pricing.ts` on purpose.

The worst case is reserved in `apify_run` under a database lock and sent as the run's `maxTotalChargeUsd`. The final charge replaces it once Apify reports one, and until then the reservation counts against the budget.

The budget lives in one database. Runs recorded in the local database are unknown to production, so use one of them.

## Run it

The comparison is only as good as the Sightings it reads, so point it at production's, through the tunnel in [Seed the production database](seed-production.md#2-open-a-tunnel), after the Deploy that added `apify_run` has finished:

```sh
DATABASE_URL='postgresql://copilot:<POSTGRES_PASSWORD>@localhost:15432/copilot' \
  pnpm --filter api apify:compare --place toronto
```

Without `--place` it searches Toronto, London and Halifax. It asks for 50 rows from the last 24 hours, with the quoted OR query and places that [JobSpy](../gotchas/jobspy-scrape-service.md) uses. It exits non-zero when a place failed or did not succeed, or when no rows came back.

For the first live run, count `sighting`, `posting`, `ingest_cursor` and `jev_judgement` before and after with `ingest` between ticks, and compare the status and charge with the run in the Apify Console.

## Read the report

The report holds counts only, per place and in total.

- `eligibleIds` are unique ids that pass the [Search area](../decisions/postings-stay-inside-the-search-area.md) and the Title filter. `rejected` and `duplicates` count the rest. The Actor sends no remote flag, so a row is remote when its title or location says so, as JobSpy judges LinkedIn.
- `overlap.window` is the 24 hours before launch. `sightingsRecent` are ids the app saw in it, from any source, and `sightingsSeen` is when. `newIds` are ids the app has never held. `resurfacedIds` were first seen before the window, so the board is listing them again.
- Sightings record no place, so the `everMissedByApify` and `recentMissedByApify` figures for one place count every place's ids. Compare that direction only in the total of a three-place run.
- `gaps` names every way a result is partial: a run that did not succeed or did not finish within the 6-minute wait, a reached row cap, or a charge not reported yet.

## Data handling

Rows, descriptions and the recruiter fields the Actor returns stay in memory for the report and are never stored or printed. `apify_run` keeps the place, row cap, Apify run id, times and amounts. Apify keeps the dataset under its own [retention rules](https://docs.apify.com/storage.md#data-retention). Errors name only the call and HTTP status. Keep a real report private, because the repo is public.

## Recover a run

Run the same command again. A place with a known run id is read again without a new launch or charge, including after a crash or a timeout.

A place with an **unconfirmed launch** stays held, because the answer to the launch was lost and the run may exist. Find it in the Apify Console by its start time, then do one of:

```sh
pnpm --filter api apify:compare --resolve <run row> --run <Apify run id>   # it started
pnpm --filter api apify:compare --resolve <run row> --charged 0            # it never started
```

`--charged <usd>` also closes a run Apify has deleted, at the charge the Console or the invoice shows. Use the same `DATABASE_URL` as the run that failed.
