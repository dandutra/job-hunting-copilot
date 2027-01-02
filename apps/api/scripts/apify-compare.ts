// Opt-in comparison of Apify's LinkedIn search with the Sightings JobSpy stored. Nothing in `ingest` calls it, and each new run is billed.
// Usage: pnpm --filter api apify:compare [--place toronto|london|halifax]...
//        pnpm --filter api apify:compare --resolve <run row> (--run <Apify run id> | --charged <usd>)
// Setup and recovery: docs/kb/runbooks/apify-comparison.md
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { ApifyApi } from "../src/ingestion/apify/apify-api";
import { apifyConfigFromEnv } from "../src/ingestion/apify/apify-config";
import { ApifySearchClient } from "../src/ingestion/apify/apify-search";
import { runComparison } from "../src/ingestion/apify/comparison";
import {
  jobspyConfigFromEnv,
  orQuery,
} from "../src/ingestion/jobspy/jobspy-adapter";
import { getSearchTerms, titlePasses } from "../src/jev/title-filter";
import { PrismaService } from "../src/prisma/prisma.service";

const PLACES = ["toronto", "london", "halifax"] as const;
const ROWS_PER_PLACE = 50;

async function main() {
  if (existsSync("../../.env")) process.loadEnvFile("../../.env");
  const { values } = parseArgs({
    // pnpm passes a leading "--" through.
    args: process.argv.slice(2).filter((a) => a !== "--"),
    options: {
      place: { type: "string", multiple: true },
      resolve: { type: "string" },
      run: { type: "string" },
      charged: { type: "string" },
    },
  });
  const places = values.place ?? [...PLACES];
  const unknown = places.filter(
    (p) => !(PLACES as readonly string[]).includes(p),
  );
  if (unknown.length) throw new Error(`unknown place: ${unknown.join(", ")}`);

  const config = apifyConfigFromEnv();
  const prisma = new PrismaService();
  try {
    const client = new ApifySearchClient(
      prisma,
      new ApifyApi(config.token),
      config,
    );
    if (values.resolve !== undefined) {
      if ((values.run === undefined) === (values.charged === undefined))
        throw new Error("--resolve takes exactly one of --run and --charged");
      await client.resolve(
        Number(values.resolve),
        values.run !== undefined
          ? { runId: values.run }
          : { chargedUsd: Number(values.charged?.trim() || NaN) },
      );
      console.log(`Resolved run row ${values.resolve}`);
      return;
    }

    const terms = getSearchTerms();
    const report = await runComparison(
      prisma,
      client,
      places.map((place) => ({
        searchKey: place,
        keywords: orQuery(terms),
        location: jobspyConfigFromEnv(
          "linkedin",
          process.env,
          terms,
          place === "toronto" ? undefined : (place as "london" | "halifax"),
        ).location,
        limit: ROWS_PER_PLACE,
      })),
      titlePasses,
      (r) => console.log(JSON.stringify(r, null, 2)),
    );
    const results = Object.values(report.places);
    const incomplete = results.filter(
      (p) => "error" in p || p.status !== "SUCCEEDED",
    ).length;
    const rows = report.total?.rows ?? 0;
    console.log(
      `places=${results.length} incomplete=${incomplete} rows=${rows} eligible=${report.total?.eligibleIds ?? 0}`,
    );
    if (incomplete > 0 || rows === 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
