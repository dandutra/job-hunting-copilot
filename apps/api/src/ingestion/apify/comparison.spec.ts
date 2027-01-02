import { Logger } from "@nestjs/common";
import { openTestDb, resetTestDb } from "../../../test/test-db";
import { titlePasses } from "../../jev/title-filter";
import { PrismaService } from "../../prisma/prisma.service";
import { ApifyApi } from "./apify-api";
import { FakeApify, item } from "./apify-fake";
import { ApifySearchClient } from "./apify-search";
import { Report, runComparison } from "./comparison";
import { mapLinkedinRows } from "./linkedin-mapper";

const NOW = new Date("2027-01-02T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 60 * 60 * 1000);

const request = (searchKey: string) => ({
  searchKey,
  keywords: '"software developer"',
  location: "Toronto, ON",
  limit: 50,
});

describe("mapLinkedinRows", () => {
  it("keeps unique rows that agree and pass the app's filters", () => {
    const mapped = mapLinkedinRows(
      [
        item("1"),
        item("1"),
        item("2", { url: "https://www.linkedin.com/jobs/view/999" }),
        item("3", { url: "https://linkedin.com.evil.example/jobs/view/3" }),
        item("4", { companyName: " " }),
        item("5", { id: "abc" }),
        item("6", { location: "Vancouver, BC" }),
        item("7", { title: "Senior Software Developer" }),
        item("8", { location: "Canada" }),
        item("9", { title: "Software Developer (Remote)", location: "Canada" }),
        item("10", { url: "https://www.linkedin.com/jobs/view/10/" }),
        null,
      ],
      titlePasses,
    );
    expect(mapped).toMatchObject({
      rows: 12,
      duplicates: 1,
      rejected: {
        "missing-field": 3,
        "id-url-mismatch": 2,
        "outside-area": 2,
        title: 1,
      },
    });
    expect(mapped.eligible.map((r) => r.listingKey)).toEqual([
      "linkedin:1",
      "linkedin:9",
      "linkedin:10",
    ]);
  });
});

describe("runComparison", () => {
  let prisma: PrismaService;
  let fake: FakeApify;
  let emitted: Report[];

  const client = () =>
    new ApifySearchClient(
      prisma,
      new ApifyApi("secret-token", fake.fetch),
      {
        token: "secret-token",
        maxRunMicroUsd: 50_000,
        cycleBudgetMicroUsd: 1_000_000,
        cycleDay: 1,
      },
      { now: () => NOW, sleep: async () => {} },
    );
  const compare = (...keys: string[]) =>
    runComparison(prisma, client(), keys.map(request), titlePasses, (r) =>
      emitted.push(r),
    );

  const seen = async (id: string, first: number, last: number) => {
    const company = await prisma.company.create({ data: { name: `Co ${id}` } });
    const fields = {
      companyId: company.id,
      title: "Software Developer",
      location: "Toronto, ON",
      description: "",
      descriptionKind: "none",
    };
    await prisma.posting.create({
      data: {
        ...fields,
        postedAt: hoursAgo(first),
        sightings: {
          create: {
            ...fields,
            jobSource: "jobspy-linkedin",
            listingKey: `linkedin:${id}`,
            url: `https://www.linkedin.com/jobs/view/${id}`,
            reportedAt: hoursAgo(first),
            companyName: `Co ${id}`,
            firstSeenAt: hoursAgo(first),
            lastSeenAt: hoursAgo(last),
          },
        },
      },
    });
  };

  const discoveryState = async () => ({
    sightings: await prisma.sighting.findMany({ orderBy: { id: "asc" } }),
    postings: await prisma.posting.findMany({ orderBy: { id: "asc" } }),
    cursors: await prisma.ingestCursor.findMany(),
    judgements: await prisma.jevJudgement.count(),
  });

  beforeAll(async () => {
    prisma = await openTestDb();
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await resetTestDb(prisma);
    fake = new FakeApify();
    emitted = [];
  });

  it("compares ids with recent and older Sightings in both directions", async () => {
    await seen("1", 2, 1); // new to the app within the window
    await seen("2", 100, 1); // resurfaced, still seen
    await seen("3", 100, 90); // resurfaced, not seen lately
    await seen("4", 3, 2); // recent, not returned
    await seen("5", 200, 190); // old, not returned
    await prisma.ingestCursor.create({
      data: { adapter: "jobspy-linkedin", lastPollAt: hoursAgo(1) },
    });
    fake.items = ["1", "2", "3", "6"].map((id) => item(id));
    fake.items.push(item("7", { description: "" }), item("1"));
    const before = await discoveryState();

    const report = await compare("toronto");

    expect(await discoveryState()).toEqual(before);
    expect(emitted).toEqual([report]);
    expect(report.places.toronto).toMatchObject({
      rows: 6,
      duplicates: 1,
      validIds: 5,
      eligibleIds: 5,
      descriptions: { available: 4, short: 0, medianChars: 500 },
      runSeconds: 30,
      chargeUsd: 0.0014,
      usdPerEligibleId: 0.00028,
      overlap: {
        window: {
          from: hoursAgo(24).toISOString(),
          to: NOW.toISOString(),
        },
        sightingsSeen: {
          from: hoursAgo(2).toISOString(),
          to: hoursAgo(1).toISOString(),
        },
        apifyEligible: 5,
        sightingsRecent: 3,
        sightingsEver: 5,
        foundInRecent: 2,
        foundEver: 3,
        recentMissedByApify: 1,
        everMissedByApify: 2,
        newIds: 2,
        resurfacedIds: 2,
      },
    });
    expect((await prisma.apifyRun.findFirstOrThrow()).closedAt).not.toBeNull();
  });

  it("counts an id once across places and reports a place that failed", async () => {
    await compare("london");
    const [row] = await prisma.apifyRun.findMany();
    // A held launch from an earlier invocation.
    await prisma.apifyRun.create({
      data: {
        ...row,
        id: undefined,
        runId: null,
        searchKey: "halifax",
        closedAt: null,
      },
    });

    const report = await compare("toronto", "london", "halifax");

    expect(report.places.halifax).toEqual({
      error: expect.stringMatching(/unconfirmed launch/),
    });
    expect(report.total).toMatchObject({
      searches: "2 of 3",
      rows: 2,
      eligibleIds: 1,
      chargeUsd: 0.0028,
    });
  });

  it("keeps the token, job data and run references out of logs and the report", async () => {
    const logged: unknown[] = [];
    const spies = [
      ...(["log", "warn", "error"] as const).map((m) =>
        jest.spyOn(console, m).mockImplementation((...a) => {
          logged.push(a);
        }),
      ),
      ...(["log", "warn", "error"] as const).map((m) =>
        jest
          .spyOn(Logger.prototype, m)
          .mockImplementation((...a: unknown[]) => {
            logged.push(a);
          }),
      ),
    ];
    const report = await compare("toronto");
    fake.launch = 500;
    const failed = await compare("london");
    spies.forEach((s) => s.mockRestore());

    const output = JSON.stringify([logged, report, failed]);
    for (const secret of [
      "secret-token",
      "Example Co",
      "Software Developer",
      "linkedin.com",
      "run-1",
      "dataset-1",
      "secret detail",
    ])
      expect(output).not.toContain(secret);
  });
});
