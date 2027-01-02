import { inSearchArea } from "../search-area";

// JobSpy's LinkedIn remote test (title and location, no description), so both providers judge the Search area alike. The Actor sends no remote flag.
const REMOTE_WORDS = ["remote", "work from home", "wfh"];

export interface LinkedinRow {
  // Matches a Sighting's listingKey: "linkedin:<numeric id>".
  listingKey: string;
  description: string;
}

export type Rejection =
  "missing-field" | "id-url-mismatch" | "outside-area" | "title";

export interface MappedRows {
  rows: number;
  // Rows repeating an id already seen.
  duplicates: number;
  rejected: Record<Rejection, number>;
  // Unique ids with a URL that agrees and the fields a Posting needs.
  validKeys: Set<string>;
  // Valid rows that also pass the Search area and the Title filter.
  eligible: LinkedinRow[];
}

const text = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";

function urlId(url: string): string | undefined {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostname !== "linkedin.com" && !hostname.endsWith(".linkedin.com"))
      return undefined;
    return /^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/.exec(pathname)?.[1];
  } catch {
    return undefined;
  }
}

export function mapLinkedinRows(
  items: unknown[],
  titlePasses: (title: string) => boolean,
): MappedRows {
  const mapped: MappedRows = {
    rows: items.length,
    duplicates: 0,
    rejected: {
      "missing-field": 0,
      "id-url-mismatch": 0,
      "outside-area": 0,
      title: 0,
    },
    validKeys: new Set(),
    eligible: [],
  };
  for (const item of items) {
    const row = (item ?? {}) as Record<string, unknown>;
    const id = text(row.id);
    const url = text(row.url);
    const title = text(row.title);
    if (!/^\d+$/.test(id) || !url || !title || !text(row.companyName)) {
      mapped.rejected["missing-field"]++;
      continue;
    }
    if (urlId(url) !== id) {
      mapped.rejected["id-url-mismatch"]++;
      continue;
    }
    const listingKey = `linkedin:${id}`;
    if (mapped.validKeys.has(listingKey)) {
      mapped.duplicates++;
      continue;
    }
    mapped.validKeys.add(listingKey);

    const location = text(row.location);
    const described = `${title} ${location}`.toLowerCase();
    const remote = REMOTE_WORDS.some((word) => described.includes(word));
    if (!inSearchArea([remote ? `Remote, ${location}` : location])) {
      mapped.rejected["outside-area"]++;
    } else if (!titlePasses(title)) {
      mapped.rejected.title++;
    } else {
      mapped.eligible.push({ listingKey, description: text(row.description) });
    }
  }
  return mapped;
}
