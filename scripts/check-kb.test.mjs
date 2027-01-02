import assert from "node:assert/strict";
import { test } from "node:test";
import { findProblems } from "./check-kb.mjs";

const concept = (extra = "") =>
  `---\ntype: gotcha\ntitle: Locks\ndescription: How the lock works.\n${extra}---\nBody.\n`;

const bundle = (changes = {}) =>
  new Map(
    Object.entries({
      "index.md":
        '---\nokf_version: "0.3"\n---\n## Types\n\n| Type | Meaning |\n|---|---|\n| gotcha | Bites |\n\n## Contents\n\n* [Gotchas](gotchas/index.md) - what bites\n',
      "gotchas/index.md": "# Gotchas\n\n* [Locks](locks.md) - How the lock works.\n",
      "gotchas/locks.md": concept(),
      ...changes,
    }).filter(([, text]) => text !== null),
  );

const only = (changes, pattern) => {
  const problems = findProblems(bundle(changes));
  assert.equal(problems.length, 1, problems.join("\n"));
  assert.match(problems[0], pattern);
};

test("accepts a conformant bundle", () => {
  const extra =
    "sources:\n  - resource: https://example.com/1\ngenerated:\n  by: claude-code/x\n  at: 2026-11-02T18:00:00-05:00\n";
  assert.deepEqual(findProblems(bundle({ "gotchas/locks.md": concept(extra) })), []);
});

test("rejects frontmatter that does not parse or lacks required keys", () => {
  only({ "gotchas/locks.md": concept("tags: a: b\n") }, /does not parse/);
  only({ "gotchas/locks.md": "Body.\n" }, /no frontmatter/);
  only({ "gotchas/locks.md": concept().replace("type: gotcha", "type: runbook") }, /Types table/);
});

test("rejects values OKF consumers ignore", () => {
  only({ "gotchas/locks.md": concept('sources: ["#1"]\n') }, /resource/);
  only({ "gotchas/locks.md": concept("status: active\n") }, /status/);
  only({ "gotchas/locks.md": concept("generated:\n  by: claude\n") }, /generated\.by/);
  only({ "gotchas/locks.md": concept("verified:\n  by: human:a\n  at: yesterday\n") }, /verified/);
});

test("rejects an index that drifted from its concepts", () => {
  only({ "gotchas/index.md": "# Gotchas\n" }, /not listed/);
  only({ "gotchas/index.md": "* [Locks](locks.md) - An old description.\n" }, /not listed/);
  assert.match(findProblems(bundle({ "gotchas/index.md": null })).join("\n"), /index\.md is missing/);
  only({ "index.md": '---\nokf_version: "0.3"\n---\n## Types\n\n| gotcha | Bites |\n' }, /does not link/);
});

test("rejects reserved-file and version mistakes", () => {
  only({ "gotchas/index.md": "---\ntype: index\n---\n* [Locks](locks.md) - How the lock works.\n" }, /frontmatter/);
  only({ "index.md": bundle().get("index.md").replace('"0.3"', '"0.2"') }, /okf_version/);
});

test("rejects a broken link inside the bundle, and ignores code and outside links", () => {
  only({ "gotchas/locks.md": concept() + "See [x](gone.md).\n" }, /gone\.md/);
  const fine = "`[x](gone.md)`\n```\n[x](gone.md)\n```\n[y](../../agents/a.md) [z](https://example.com) [s](#part)\n<!-- [c](gone.md) -->\n";
  assert.deepEqual(findProblems(bundle({ "gotchas/locks.md": concept() + fine })), []);
});
