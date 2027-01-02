---
type: decision
title: KB follows the OKF spec
description: This bundle follows OKF v0.3 where it differs from agent-workflow's KB-FORMAT.md, and lists its concepts in one index per directory.
tags: [kb, okf, agent-workflow]
generated:
  by: claude-code/claude-sonnet-5-6
  at: 2027-01-02T12:00:00-03:00
sources:
  - resource: https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md
    title: OKF v0.3 specification
---

agent-workflow's `skills/domain-modeling/KB-FORMAT.md` differs from OKF in five places. In KB-FORMAT, `index.md` carries `type` and `title` frontmatter, the glossary has none, `status` uses `active | superseded`, `verified` and `stale_after` are bare dates, and `sources` are bare strings. OKF v0.3 keeps `type` off an index, which may carry only bundle metadata on the root and nothing below it. It skips a file with no `type` as a non-concept, uses `draft | stable | deprecated` with `superseded_by`, records actors as `{by, at}`, and ignores a `sources` entry with no `resource`.

This bundle follows the spec, at v0.3 because the v0.2 repository is deprecated. The root `index.md` holds only the Types table and one line per directory, and each directory's `index.md` lists its concepts by title and `description`, so an agent opens only the area it needs. A concept's `description` and its index line change together, and `scripts/check-kb.mjs`, part of `pnpm check`, fails when they don't. The Types table stays in the root, under `## Types`, because `hooks/kb-capture.sh` parses it there. KB-FORMAT.md gets fixed in a separate agent-workflow PR. Concepts Claude or Jev drafts carry `generated.by`. A concept counts as human-reviewed only after the user adds `verified: {by: human:dandutra, at: ...}`.
