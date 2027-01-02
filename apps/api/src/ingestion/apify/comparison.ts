import { PrismaService } from "../../prisma/prisma.service";
import { ApifySearchClient, SearchRequest, SearchResult } from "./apify-search";
import { LinkedinRow, mapLinkedinRows, MappedRows } from "./linkedin-mapper";

const DAY_MS = 24 * 60 * 60 * 1000;
// Shorter than this is a teaser, not a description.
const SHORT_CHARS = 200;

interface SeenSighting {
  firstSeenAt: Date;
  lastSeenAt: Date;
}

// What the app already holds for one LinkedIn id, over all its Sightings.
type Known = Map<string, SeenSighting>;

export interface Overlap {
  // The Apify search's window; the app's side is every Sighting last seen in it.
  window: { from: string; to: string };
  // When those Sightings were last seen. Null means the app saw nothing in the window, so the recent figures compare nothing.
  sightingsSeen: { from: string; to: string } | null;
  // Apify eligible ids that the app holds, seen inside the window or ever.
  apifyEligible: number;
  sightingsRecent: number;
  sightingsEver: number;
  foundInRecent: number;
  foundEver: number;
  // The other direction: ids the app holds that Apify did not return as eligible.
  recentMissedByApify: number;
  everMissedByApify: number;
  newIds: number;
  // Held ids first seen before the window, which Apify lists as posted within it.
  resurfacedIds: number;
}

function overlap(
  keys: Set<string>,
  known: Known,
  from: Date,
  to: Date,
): Overlap {
  const held = [...known].filter(([, s]) => s.firstSeenAt <= to);
  const recent = held.filter(([, s]) => s.lastSeenAt >= from);
  const foundEver = held.filter(([key]) => keys.has(key));
  const foundInRecent = recent.filter(([key]) => keys.has(key)).length;
  const lastSeen = recent.map(([, s]) => s.lastSeenAt.getTime());
  return {
    window: { from: from.toISOString(), to: to.toISOString() },
    sightingsSeen: lastSeen.length
      ? {
          from: new Date(Math.min(...lastSeen)).toISOString(),
          to: new Date(Math.max(...lastSeen)).toISOString(),
        }
      : null,
    apifyEligible: keys.size,
    sightingsRecent: recent.length,
    sightingsEver: held.length,
    foundInRecent,
    foundEver: foundEver.length,
    recentMissedByApify: recent.length - foundInRecent,
    everMissedByApify: held.length - foundEver.length,
    newIds: keys.size - foundEver.length,
    resurfacedIds: foundEver.filter(([, s]) => s.firstSeenAt < from).length,
  };
}

function descriptions(rows: LinkedinRow[]) {
  const lengths = rows
    .map((r) => r.description.length)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  return {
    available: lengths.length,
    short: lengths.filter((n) => n < SHORT_CHARS).length,
    medianChars: lengths[Math.floor(lengths.length / 2)] ?? 0,
  };
}

const usd = (micro: number) => micro / 1_000_000;

function placeReport(result: SearchResult, mapped: MappedRows, known: Known) {
  const eligible = new Set(mapped.eligible.map((r) => r.listingKey));
  const charge = result.chargedMicroUsd;
  return {
    status: result.status,
    resumed: result.resumed,
    cap: result.limit,
    rows: mapped.rows,
    duplicates: mapped.duplicates,
    rejected: mapped.rejected,
    validIds: mapped.validKeys.size,
    eligibleIds: eligible.size,
    descriptions: descriptions(mapped.eligible),
    runSeconds: result.runMs === null ? null : result.runMs / 1000,
    chargeUsd: charge === null ? null : usd(charge),
    usdPerEligibleId:
      charge === null || eligible.size === 0
        ? null
        : usd(charge) / eligible.size,
    overlap: overlap(
      eligible,
      known,
      new Date(result.launchedAt.getTime() - DAY_MS),
      result.launchedAt,
    ),
    gaps: result.gaps,
  };
}

async function knownLinkedinIds(prisma: PrismaService): Promise<Known> {
  const sightings = await prisma.sighting.findMany({
    where: { listingKey: { startsWith: "linkedin:" } },
    select: { listingKey: true, firstSeenAt: true, lastSeenAt: true },
  });
  const known: Known = new Map();
  for (const s of sightings) {
    const seen = known.get(s.listingKey);
    known.set(s.listingKey, {
      firstSeenAt:
        seen && seen.firstSeenAt < s.firstSeenAt
          ? seen.firstSeenAt
          : s.firstSeenAt,
      lastSeenAt:
        seen && seen.lastSeenAt > s.lastSeenAt ? seen.lastSeenAt : s.lastSeenAt,
    });
  }
  return known;
}

// Reads Sightings and writes nothing but the client's run rows. `emit` gets aggregates only; the runs close after it returns.
export async function runComparison(
  prisma: PrismaService,
  client: ApifySearchClient,
  requests: SearchRequest[],
  titlePasses: (title: string) => boolean,
  emit: (report: Report) => void,
): Promise<Report> {
  const known = await knownLinkedinIds(prisma);
  const results: SearchResult[] = [];
  const eligible: LinkedinRow[] = [];
  const places: Report["places"] = {};

  for (const request of requests) {
    let result: SearchResult;
    try {
      result = await client.search(request);
    } catch (err) {
      // A Prisma message can quote a query's values, which include the run reference.
      const error = (err as Error).name.startsWith("PrismaClient")
        ? "the database call failed; check that the apify_run migration is applied there"
        : (err as Error).message;
      places[request.searchKey] = { error };
      continue;
    }
    const mapped = mapLinkedinRows(result.items, titlePasses);
    results.push(result);
    eligible.push(...mapped.eligible);
    places[request.searchKey] = placeReport(result, mapped, known);
  }

  const unique = new Map(eligible.map((r) => [r.listingKey, r]));
  const charged = results.reduce((s, r) => s + (r.chargedMicroUsd ?? 0), 0);
  const chargesKnown = results.every((r) => r.chargedMicroUsd !== null);
  const launches = results.map((r) => r.launchedAt.getTime());
  const report: Report = {
    places,
    total: results.length
      ? {
          searches: `${results.length} of ${requests.length}`,
          rows: results.reduce((s, r) => s + r.items.length, 0),
          eligibleIds: unique.size,
          descriptions: descriptions([...unique.values()]),
          chargeUsd: chargesKnown ? usd(charged) : null,
          usdPerEligibleId:
            chargesKnown && unique.size ? usd(charged) / unique.size : null,
          // Sightings do not record a place, so the app's side covers every place even when Apify searched fewer.
          overlap: overlap(
            new Set(unique.keys()),
            known,
            new Date(Math.min(...launches) - DAY_MS),
            new Date(Math.max(...launches)),
          ),
        }
      : null,
  };
  emit(report);
  for (const result of results) await client.complete(result);
  return report;
}

export interface Report {
  places: Record<string, { error: string } | ReturnType<typeof placeReport>>;
  total: {
    searches: string;
    rows: number;
    eligibleIds: number;
    descriptions: ReturnType<typeof descriptions>;
    chargeUsd: number | null;
    usdPerEligibleId: number | null;
    overlap: Overlap;
  } | null;
}
