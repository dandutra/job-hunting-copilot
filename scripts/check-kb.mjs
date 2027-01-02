// Keeps docs/kb conformant with OKF v0.3 and its indexes in step with the concepts, because agents
// read only the indexes to pick a concept. Run from the repo root; exits 1 on any problem.
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";

const ROOT = "docs/kb";
const STATUSES = ["draft", "stable", "deprecated"];
const ACTOR = /^([^\s/:]+\/\S+|[A-Za-z][A-Za-z0-9+.-]*:\S+)$/;
const TIMESTAMP = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;

const split = (text) => {
  const m = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  return m ? { block: m[1], body: m[2] } : { block: null, body: text };
};

const typesTable = (body) => {
  const section = body.match(/^## Types\n([\s\S]*?)(?=^## |(?![\s\S]))/m)?.[1] ?? "";
  return new Set([...section.matchAll(/^\| *([a-z][a-z-]*) *\|/gm)].map((m) => m[1]));
};

const links = (body) => {
  const prose = body.replace(/<!--[\s\S]*?-->/g, "").replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, "");
  return [...prose.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
};

function conceptProblems(meta, types) {
  const problems = [];
  if (!types.has(meta.type)) problems.push(`type ${meta.type} is not in the root index's Types table`);
  for (const key of ["title", "description"])
    if (typeof meta[key] !== "string" || !meta[key]) problems.push(`${key} is missing or not a string`);
  for (const source of [meta.sources ?? []].flat())
    if (!source?.resource) problems.push(`a sources entry has no resource: ${JSON.stringify(source)}`);
  if (meta.status !== undefined && !STATUSES.includes(meta.status))
    problems.push(`status ${meta.status} is not one of ${STATUSES.join(", ")}`);
  if (meta.generated !== undefined) {
    if (!ACTOR.test(meta.generated?.by ?? "")) problems.push("generated.by is not <producer>/<version> or <scheme>:<id>");
    if (meta.generated?.at !== undefined && !TIMESTAMP.test(meta.generated.at))
      problems.push("generated.at is not an RFC 3339 timestamp");
  }
  for (const event of [meta.verified ?? []].flat())
    if (!ACTOR.test(event?.by ?? "") || !TIMESTAMP.test(event?.at ?? ""))
      problems.push("a verified entry needs an actor in by and an RFC 3339 timestamp in at");
  return problems;
}

// files maps a path relative to the bundle root to the file's text.
export function findProblems(files) {
  const problems = [];
  const root = split(files.get("index.md") ?? "");
  const types = typesTable(root.body);

  for (const [path, text] of files) {
    const fail = (message) => problems.push(`${path}: ${message}`);
    const name = posix.basename(path);
    const directory = posix.dirname(path);
    const { block, body } = split(text);

    for (const link of links(body)) {
      const target = posix.normalize(posix.join(directory, link.split("#")[0]));
      // A link with a scheme or one that leaves the bundle is external to OKF.
      if (link.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(link) || target.startsWith("..")) continue;
      if (!files.has(target)) fail(`broken link ${link}`);
    }

    let meta = null;
    if (block !== null) {
      try {
        meta = parse(block);
      } catch (error) {
        fail(`frontmatter does not parse: ${error.message.split("\n")[0]}`);
        continue;
      }
    }

    if (name === "index.md") {
      if (path === "index.md") {
        if (meta?.okf_version !== "0.3") fail('the root index needs okf_version: "0.3"');
      } else if (block !== null) {
        fail("only the root index may have frontmatter");
      }
      if (path !== "index.md" && !links(root.body).includes(path)) fail("the root index does not link it");
    } else if (name !== "log.md") {
      if (!meta) {
        fail("no frontmatter");
        continue;
      }
      for (const message of conceptProblems(meta, types)) fail(message);
      const index = posix.join(directory, "index.md");
      const entry = `[${meta.title}](${name}) - ${meta.description}`;
      if (!files.has(index)) fail(`${index} is missing`);
      else if (!files.get(index).split("\n").some((line) => line.slice(2) === entry))
        fail(`not listed in ${index} with its current title and description: * ${entry}`);
    }
  }
  return problems;
}

function main() {
  const paths = readdirSync(ROOT, { recursive: true })
    .map((p) => p.replaceAll("\\", "/"))
    // OKF leaves dot-paths out of the bundle, which covers .inbox.md.
    .filter((p) => p.endsWith(".md") && !p.split("/").some((part) => part.startsWith(".")))
    .sort();
  const files = new Map(paths.map((p) => [p, readFileSync(posix.join(ROOT, p), "utf8")]));

  const concepts = paths.filter((p) => !["index.md", "log.md"].includes(posix.basename(p))).length;
  const problems = findProblems(files);
  if (concepts === 0) problems.push(`no concepts found under ${ROOT}`);

  for (const p of problems) console.error(`FAIL: ${p}`);
  console.log(`kb: files=${files.size} concepts=${concepts} problems=${problems.length}`);
  if (problems.length > 0) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
