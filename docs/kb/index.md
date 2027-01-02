---
okf_version: "0.3"
title: Job hunting copilot knowledge base
description: Vocabulary, decisions, gotchas, job sources and runbooks for the Job hunting copilot app. Use it before changing or operating the app.
---

# Job hunting copilot knowledge base

An OKF v0.3 bundle. Every directory has an `index.md` that lists its concepts with their `description`, so read this file first and then only the directory index you need. Links are relative so they resolve the same on GitHub and in Obsidian (open `docs/kb/` as a vault with "Use markdown links" on).

Glossary: [glossary.md](glossary.md)

## Types

| Type | Meaning | When to use |
|---|---|---|
| glossary | The project's vocabulary | The one glossary file |
| decision | A choice made against real alternatives | Hard to reverse, surprising, a real trade-off |
| gotcha | Behaviour that bites if you don't know it | A bug or near-miss someone would repeat |
| job-source | One place Postings come from | Its access method, date semantics, rate limits and ToS risk; `resource` holds the endpoint |
| runbook | Steps to operate something | The ingest process, re-auth, recovery |

## Contents

* [Glossary](glossary.md) - The project's vocabulary, one word per concept.
* [Decisions](decisions/index.md) - choices about the stack, hosting, ingestion, Tiers and tailoring, with what was rejected
* [Gotchas](gotchas/index.md) - what bites in tooling and operations, ingestion and matching, Tiers and the web app, and tailoring and resumes
* [Job sources](job-sources/index.md) - the Greenhouse, Lever, Ashby, Workday, SmartRecruiters and Google Jobs access methods
* [Runbooks](runbooks/index.md) - provisioning, deploying, seeding, backup and restore, and the Apify comparison
