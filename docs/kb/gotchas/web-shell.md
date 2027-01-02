---
type: gotcha
title: Web app shell and Tier colors
description: How routing, deep links and the Tier color tokens work in apps/web, and what a screen ticket must reuse.
tags: [web, tiers]
sources:
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/61
  - resource: https://github.com/dandutra/job-hunting-copilot/issues/43
generated:
  by: claude-code/claude-sonnet-5-5
  at: 2026-11-19T12:00:00-05:00
---

`App` holds the routes and the top bar. `main.tsx` wraps it in `BrowserRouter`, and tests wrap it in `MemoryRouter`, so `App` never creates a router itself.

- Routes: `/` feed, `/postings/:id`, `/labels`, `/merges`, `/resumes/:id` (Tailored resume review, in `src/review/`). A screen ticket replaces its `Placeholder` in `App.tsx`; `/resumes/:id` no longer has one.
- The review screen's header says "Trace check passed" as a fixed string. That is true because submit rejects a failing draft, so no stored draft fails the check. It lists volunteer Experiences under Experience, while the rendered file prints them under their own heading.
- A deep link such as `/postings/42` survives a reload because `nginx.conf` falls back to `/index.html` for any path that is not a file. Vite's dev server does the same.
- Tier colors are the `--tier-{a,b,c}`, `-ink` and `-tint` tokens in `src/tiers.css`. Use `TierBadge` for the letter and `tier-tint-A|B|C` for group headers. `main.tsx` loads that file, so the tint classes work without a `TierBadge` on the page. Do not copy hex values into a screen.
- Tier B uses dark text on its yellow, because white on that yellow fails contrast.
- `TierBadge` reads "Tier A" to a screen reader through a visually hidden prefix. An `aria-label` on a plain `span` is not announced.
- Testing Library does not clean up between tests here (no vitest globals), so each test file calls `afterEach(cleanup)`.
