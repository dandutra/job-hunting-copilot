# Job Hunting Copilot

I built Job Hunting Copilot to help me decide which jobs to apply for. It brings company career pages, LinkedIn, and Indeed into one ranked feed. When I find a promising role, I can draft a résumé using the same career profile that helped rank it.

My search focuses on software roles in the Greater Toronto Area, London (Ontario), Halifax, and remote positions across Canada.

## How I use it

```mermaid
flowchart LR
    A[Company career pages] --> C[Group duplicate listings]
    B[LinkedIn and Indeed] --> C
    C --> D[Rank by fit]
    P[My career profile] --> D
    D --> E[I choose a job]
    E --> F[Draft a résumé]
    P --> F
```

**1. Check for duplicates.** A company might advertise two “Software Developer” openings in Toronto. Merging them on title, employer, and city alone could hide a real opportunity. The app [looks for stronger evidence](docs/kb/decisions/merges-need-certain-evidence.md), such as a shared posting ID or nearly identical descriptions. I can review uncertain matches in the feed.

**2. Decide what to read first.** The feed groups jobs into tiers A, B, and C, with A first. I can open a posting to see [how it earned its score](docs/kb/gotchas/tier-scoring.md). For example, a job that matches my skills can still land in C if it requires a minimum of five years of experience.

**3. Tailor my résumé.** I give the [`/tailor` command](docs/kb/gotchas/tailor-skill.md) in Claude Code a posting ID or a pasted job description. It drafts a résumé, checks claims against facts in my profile, and produces an editable Word document. I review the draft and submit the application myself.

## Under the hood

- **Collection.** A [NestJS API](apps/api) polls company boards and uses a [Python service](apps/jobspy) to search LinkedIn and Indeed. PostgreSQL stores postings and their sources.
- **Ranking.** The API sends [eligible postings](docs/kb/decisions/jev-judges-a-narrow-set.md) and a profile summary to the Jev AI model. [Scoring rules](config/tier-config.json) weigh skills, experience, role type, work arrangement and explicit use of AI in software development. I can change the weights and recalculate tiers without calling the model again. I can also [evaluate postings with the recommendations hidden](https://github.com/dandutra/job-hunting-copilot/blob/main/docs/kb/decisions/tiers-are-calibrated-on-blind-labels.md) to measure how often the system agrees with my own judgement.
- **Access.** The [React app](apps/web) and API run on a [private network](docs/kb/decisions/app-has-no-public-address.md) through Tailscale. My profile and drafts stay out of Git.

The [knowledge base](docs/kb/index.md) covers design decisions, job sources, and deployment.
