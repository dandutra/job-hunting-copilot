import { createServer, IncomingMessage, Server } from "node:http";
import { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { openTestDb, resetTestDb } from "../../test/test-db";
import { TypeSafeJevClient } from "./jev-client";
import { JevRunner } from "./jev-runner";
import { CAP_NAMES, QUESTION_SET_VERSION } from "./question-set";

const SENTINEL = "zq-profile-sentinel-3317";
const DAY = 24 * 60 * 60 * 1000;

function profileYaml(extra = ""): string {
  return `sources: [user]
contact:
  name: Sam Sample
  city: Exampleton
  email: sam@example.com
experiences:
  - id: E1
    employer: Northwind Example Inc.
    titles: [Developer]
    start: 2022-01
    location: Exampleton
    type: employment
facts:
  - id: F1
    parent: E1
    text: Built a nightly report ${SENTINEL}.
    tags: [back-end]
    ownership: solo
    sources: [user]
    use: [resume]
skills:
  - id: S1
    name: TypeScript
    evidence: [F1]
${extra}`;
}

function validAnswers() {
  const answers: Record<string, unknown> = {
    skills_covered: { type: "score", score: 2.4 },
    level_match: { type: "score", score: 1.1 },
    role_family: { type: "choice", choice: "back_end", confidence: 0.8 },
    ai_assisted: { type: "choice", choice: "explicit" },
    ai_product: { type: "choice", choice: "integration" },
    work_arrangement: { type: "choice", choice: "hybrid", confidence: 0.6 },
  };
  for (const name of CAP_NAMES) answers[name] = { type: "noul", noul: 0.05 };
  return answers;
}

type Reply = { status: number; body: unknown };
type SentBody = {
  model: string;
  state: {
    posting: { title: string; location: string; description: string };
    master_profile: string;
  };
  questions: Record<string, unknown>;
};

describe("JevRunner", () => {
  let prisma: PrismaService;
  let server: Server;
  let baseURL: string;
  let requests: { auth?: string; body: SentBody }[];
  let replies: ((req: number) => Reply)[];
  let runner: JevRunner;
  let companyId: number;
  let seq = 0;

  const ok = (): Reply => ({
    status: 200,
    body: {
      model: "jev-1.14.0",
      answers: validAnswers(),
      usage: { input_tokens: 321, output_tokens: 9 },
    },
  });

  beforeAll(async () => {
    prisma = await openTestDb();
    server = createServer((req: IncomingMessage, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        requests.push({
          auth: req.headers.authorization,
          body: JSON.parse(raw),
        });
        const reply = (replies.shift() ?? ok)(requests.length);
        res.writeHead(reply.status, { "content-type": "application/json" });
        res.end(JSON.stringify(reply.body));
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    server.close();
    await resetTestDb(prisma);
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await resetTestDb(prisma);
    requests = [];
    replies = [];
    const client = new TypeSafeJevClient({
      apiKey: "test-key",
      model: "jev-1.14.0",
      baseURL,
      backoffInitialMs: 1,
    });
    runner = new JevRunner(prisma, client);
    companyId = (await prisma.company.create({ data: { name: "Acme" } })).id;
  });

  async function addProfile(extra = "", createdAt = new Date()) {
    const raw = profileYaml(extra);
    const id = createHash("sha256").update(raw).digest("hex");
    await prisma.masterProfileVersion.create({
      data: { id, rawYaml: raw, createdAt },
    });
    return id;
  }

  async function addPosting(
    descriptionKind = "full",
    sighting: { lastSeenAt?: Date; closedAt?: Date; watched?: boolean } = {},
    postedAt = new Date(),
    title = `Developer ${seq + 1}`,
  ) {
    seq++;
    const posting = await prisma.posting.create({
      data: {
        companyId,
        title,
        location: "Toronto, ON",
        description: descriptionKind === "none" ? "" : `Build things ${seq}`,
        descriptionKind,
        postedAt,
      },
    });
    await prisma.sighting.create({
      data: {
        postingId: posting.id,
        jobSource: "test",
        listingKey: `test:${seq}`,
        url: "https://example.com",
        reportedAt: new Date(),
        companyId,
        companyName: "Acme",
        title: posting.title,
        location: posting.location,
        description: posting.description,
        descriptionKind,
        watchedCompanyId: sighting.watched ? companyId : null,
        firstSeenAt: new Date(),
        lastSeenAt: sighting.lastSeenAt ?? new Date(),
        closedAt: sighting.closedAt ?? null,
      },
    });
    return posting;
  }

  const judgementsOf = (postingId: number) =>
    prisma.jevJudgement.findMany({ where: { postingId } });

  it("sends one request per Posting and stores the raw answers with model and versions", async () => {
    const profileId = await addProfile();
    const posting = await addPosting();

    await runner.run();

    expect(requests).toHaveLength(1);
    const { auth, body } = requests[0];
    expect(auth).toBe("Bearer test-key");
    expect(body.model).toBe("jev-1.14.0");
    expect(Object.keys(body.questions)).toEqual([
      "skills_covered",
      "level_match",
      "role_family",
      "ai_assisted",
      "ai_product",
      "work_arrangement",
      ...CAP_NAMES,
    ]);
    expect(body.state.posting).toEqual({
      title: posting.title,
      location: "Toronto, ON",
      description: posting.description,
    });
    expect(body.state.master_profile).toContain("TypeScript");
    expect(body.state.master_profile).toContain(SENTINEL);
    expect(body.state.master_profile).not.toContain("sam@example.com");

    const [row] = await judgementsOf(posting.id);
    expect(row).toMatchObject({
      profileVersionId: profileId,
      questionSetVersion: QUESTION_SET_VERSION,
      descriptionKind: "full",
      model: "jev-1.14.0",
      inputTokens: 321,
      outputTokens: 9,
      answers: validAnswers(),
    });
  });

  it("judges nothing twice when nothing changed", async () => {
    await addProfile();
    const posting = await addPosting();
    await runner.run();
    await runner.run();
    expect(requests).toHaveLength(1);
    expect(await judgementsOf(posting.id)).toHaveLength(1);
  });

  it("reruns when a description moves from snippet to full, not from full to full", async () => {
    await addProfile();
    const snippet = await addPosting("snippet");
    const full = await addPosting("full");
    await runner.run();
    expect(requests).toHaveLength(2);

    await prisma.posting.update({
      where: { id: snippet.id },
      data: { descriptionKind: "full", description: "Now the whole text" },
    });
    await prisma.posting.update({
      where: { id: full.id },
      data: { description: "A longer full description" },
    });
    await runner.run();

    expect(requests).toHaveLength(3);
    expect(requests[2].body.state.posting.description).toBe(
      "Now the whole text",
    );
    expect(await judgementsOf(snippet.id)).toHaveLength(2);
    expect(await judgementsOf(full.id)).toHaveLength(1);
  });

  it("rejudges Postings that are not Closed or Stale when a new profile version arrives", async () => {
    const first = await addProfile();
    const open = await addPosting("full");
    const closed = await addPosting("full", {
      watched: true,
      lastSeenAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      closedAt: new Date(Date.now() - 60 * 60 * 1000),
    });
    const stale = await addPosting("full", {
      lastSeenAt: new Date(Date.now() - 40 * DAY),
    });
    // Judged while open, before they closed.
    for (const { id } of [closed, stale])
      await prisma.jevJudgement.create({
        data: {
          postingId: id,
          profileVersionId: first,
          questionSetVersion: QUESTION_SET_VERSION,
          descriptionKind: "full",
          model: "jev-1.14.0",
          answers: validAnswers() as object,
        },
      });
    await runner.run();
    expect(requests).toHaveLength(1);

    const second = await addProfile(
      "  - id: S2\n    name: Go\n    evidence: [F1]\n",
      new Date(Date.now() + 1000),
    );
    await runner.run();

    expect(requests).toHaveLength(2);
    const rows = await judgementsOf(open.id);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.profileVersionId)).toContain(second);
    expect(await judgementsOf(closed.id)).toHaveLength(1);
    expect(await judgementsOf(stale.id)).toHaveLength(1);
  });

  it.each([
    [
      "a legacy response to current questions",
      {
        status: 200,
        body: {
          model: "jev-1.14.0",
          answers: {
            ...validAnswers(),
            ai_product: undefined,
            ai_assisted: undefined,
          },
          usage: {},
        },
      },
    ],
    ["a 500", { status: 500, body: { detail: "boom" } }],
    ["a malformed body", { status: 200, body: { nope: true } }],
    [
      "an out-of-range answer",
      {
        status: 200,
        body: {
          model: "jev-1.14.0",
          answers: { ...validAnswers(), skills_covered: { score: 9 } },
          usage: {},
        },
      },
    ],
  ])(
    "stores nothing after %s and retries on the next run",
    async (_n, reply) => {
      await addProfile();
      const posting = await addPosting();
      replies = [() => reply];

      const first = await runner.run();
      expect(first).toMatchObject({ judged: 0, failed: 1 });
      expect(await judgementsOf(posting.id)).toHaveLength(0);

      await runner.run();
      expect(await judgementsOf(posting.id)).toHaveLength(1);
    },
  );

  it("retries a 429 and then stores the judgement", async () => {
    await addProfile();
    const posting = await addPosting();
    replies = [() => ({ status: 429, body: { detail: "slow down" } })];

    await runner.run();

    expect(requests).toHaveLength(2);
    expect(await judgementsOf(posting.id)).toHaveLength(1);
  });

  it("stores nothing when 429 never clears", async () => {
    await addProfile();
    const posting = await addPosting();
    replies = Array.from({ length: 4 }, () => () => ({
      status: 429,
      body: { detail: "slow down" },
    }));

    const counts = await runner.run();

    expect(counts.failed).toBe(1);
    expect(await judgementsOf(posting.id)).toHaveLength(0);
  });

  it("does not stop the batch when one Posting fails through its own fault", async () => {
    await addProfile();
    const a = await addPosting();
    const b = await addPosting();
    replies = [() => ({ status: 400, body: { detail: "bad" } })];

    const counts = await runner.run();

    expect(counts).toMatchObject({ found: 2, judged: 1, failed: 1 });
    // Newest ID first among equal Posted at, so b goes first and fails.
    expect(await judgementsOf(b.id)).toHaveLength(0);
    expect(await judgementsOf(a.id)).toHaveLength(1);
  });

  it("stops between Postings on shutdown and leaves the rest for the next poll", async () => {
    await addProfile();
    await addPosting();
    await addPosting();
    let calls = 0;

    const counts = await runner.run({ shouldStop: () => calls++ > 0 });

    expect(counts).toMatchObject({ found: 2, judged: 1, failed: 0 });
    expect(await runner.run()).toMatchObject({ found: 1, judged: 1 });
  });

  it("stops when the run's time budget is spent", async () => {
    await addProfile();
    await addPosting();

    const counts = await runner.run({ budgetMs: 0 });

    expect(counts).toMatchObject({ found: 1, judged: 0 });
    expect(requests).toHaveLength(0);
  });

  it("judges nothing without a profile version", async () => {
    await addPosting();
    const counts = await runner.run();
    expect(counts.found).toBe(0);
    expect(requests).toHaveLength(0);
  });

  describe("window, cap and failures", () => {
    const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
    const addJudgements = async (postingId: number, n: number) => {
      const profileVersionId = (
        await prisma.masterProfileVersion.findFirstOrThrow()
      ).id;
      await prisma.jevJudgement.createMany({
        data: Array.from({ length: n }, () => ({
          postingId,
          profileVersionId,
          questionSetVersion: QUESTION_SET_VERSION,
          descriptionKind: "full",
          model: "jev-1.14.0",
          answers: validAnswers() as object,
        })),
      });
    };

    it("judges a Posting posted 13 days ago and not one posted 15 days ago", async () => {
      await addProfile();
      const recent = await addPosting("full", {}, daysAgo(13));
      const old = await addPosting("full", {}, daysAgo(15));
      await runner.run();
      expect(await judgementsOf(recent.id)).toHaveLength(1);
      expect(await judgementsOf(old.id)).toHaveLength(0);
    });

    it("applies the window to a description that moved to full and to a new profile", async () => {
      await addProfile();
      const snippet = await addPosting("snippet", {}, daysAgo(13));
      await runner.run();
      await prisma.posting.update({
        where: { id: snippet.id },
        data: { descriptionKind: "full", postedAt: daysAgo(15) },
      });
      await addProfile(
        "  - id: S2\n    name: Go\n    evidence: [F1]\n",
        new Date(Date.now() + 1000),
      );
      const counts = await runner.run();
      expect(counts.found).toBe(0);
      expect(await judgementsOf(snippet.id)).toHaveLength(1);
    });

    it("does not judge a Closed or Stale Posting that has no judgement", async () => {
      await addProfile();
      const closed = await addPosting("full", {
        watched: true,
        lastSeenAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        closedAt: new Date(Date.now() - 60 * 60 * 1000),
      });
      const stale = await addPosting("full", { lastSeenAt: daysAgo(40) });
      await runner.run();
      expect(requests).toHaveLength(0);
      expect(await judgementsOf(closed.id)).toHaveLength(0);
      expect(await judgementsOf(stale.id)).toHaveLength(0);
    });

    it("judges 150 of 151 due Postings, newest first", async () => {
      await addProfile();
      const oldest = await addPosting("full", {}, daysAgo(10));
      for (let i = 0; i < 150; i++) await addPosting("full", {}, daysAgo(1));
      const counts = await runner.run();
      expect(counts).toMatchObject({ found: 151, judged: 150, capped: 1 });
      expect(requests).toHaveLength(150);
      expect(await judgementsOf(oldest.id)).toHaveLength(0);
    });

    it("judges nothing with 150 calls in the last 24 hours and one with 149", async () => {
      await addProfile();
      const done = await addPosting("full", {}, daysAgo(1));
      await addJudgements(done.id, 150);
      const a = await addPosting("full", {}, daysAgo(2));
      expect(await runner.run()).toMatchObject({
        found: 1,
        judged: 0,
        capped: 1,
      });
      expect(requests).toHaveLength(0);

      await prisma.jevJudgement.deleteMany({
        where: { id: (await prisma.jevJudgement.findFirstOrThrow()).id },
      });
      await runner.run();
      expect(await judgementsOf(a.id)).toHaveLength(1);
    });

    it("counts a stored failure toward the cap, and ignores calls older than 24 hours", async () => {
      await addProfile();
      const done = await addPosting("full", {}, daysAgo(1));
      await addJudgements(done.id, 149);
      await prisma.jevFailure.create({
        data: { postingId: done.id, kind: "invalid" },
      });
      await addPosting("full", {}, daysAgo(2));
      expect(await runner.run()).toMatchObject({ judged: 0, capped: 1 });

      await prisma.jevJudgement.updateMany({
        data: { createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
      });
      expect(await runner.run()).toMatchObject({ judged: 1 });
    });

    it("stores a failure for an invalid answer and stops calling the Posting after the third", async () => {
      await addProfile();
      const posting = await addPosting();
      const bad = () => ({
        status: 200,
        body: {
          model: "jev-1.14.0",
          answers: { ...validAnswers(), skills_covered: { score: 9 } },
          usage: {},
        },
      });
      replies = [() => bad(), () => bad(), () => bad()];
      for (let i = 0; i < 3; i++) await runner.run();
      expect(
        await prisma.jevFailure.findMany({ where: { postingId: posting.id } }),
      ).toMatchObject([
        { kind: "invalid", status: null },
        { kind: "invalid", status: null },
        { kind: "invalid", status: null },
      ]);
      const counts = await runner.run();
      expect(counts.found).toBe(0);
      expect(requests).toHaveLength(3);
    });

    it("records a 4xx other than 429 as the Posting's fault, with no error text", async () => {
      await addProfile();
      const posting = await addPosting();
      replies = [() => ({ status: 422, body: { detail: SENTINEL } })];
      await runner.run();
      const rows = await prisma.jevFailure.findMany({
        where: { postingId: posting.id },
      });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: "http", status: 422 });
      expect(JSON.stringify(rows)).not.toContain(SENTINEL);
    });

    // A revoked key, a used-up quota or a retired model pin is not the Posting's fault.
    it.each([503, 500, 401, 402, 403, 404])(
      "ends the run after one call on a %s and stores nothing",
      async (status) => {
        await addProfile();
        for (let i = 0; i < 3; i++) await addPosting();
        replies = [() => ({ status, body: { detail: "down" } })];
        const counts = await runner.run();
        expect(requests).toHaveLength(1);
        expect(counts).toMatchObject({ judged: 0, failed: 1 });
        expect(await prisma.jevJudgement.count()).toBe(0);
        expect(await prisma.jevFailure.count()).toBe(0);
      },
    );

    it.each([400, 413])(
      "records a %s as the Posting's fault and goes on",
      async (status) => {
        await addProfile();
        for (let i = 0; i < 2; i++) await addPosting();
        replies = [() => ({ status, body: { detail: "bad" } })];
        const counts = await runner.run();
        expect(counts).toMatchObject({ judged: 1, failed: 1 });
        expect(await prisma.jevFailure.findMany()).toMatchObject([
          { kind: "http", status },
        ]);
      },
    );

    it("ends the run on a reply with no model and stores nothing", async () => {
      await addProfile();
      for (let i = 0; i < 2; i++) await addPosting();
      replies = [() => ({ status: 200, body: { answers: validAnswers() } })];
      const counts = await runner.run();
      expect(requests).toHaveLength(1);
      expect(counts).toMatchObject({ judged: 0, failed: 1 });
      expect(await prisma.jevFailure.count()).toBe(0);
    });

    it("ends the run when 429 never clears", async () => {
      await addProfile();
      await addPosting();
      await addPosting();
      replies = Array.from({ length: 4 }, () => () => ({
        status: 429,
        body: { detail: "slow" },
      }));
      await runner.run();
      expect(requests).toHaveLength(4);
      expect(await prisma.jevFailure.count()).toBe(0);
    });

    it("judges exactly the given Postings, ignoring the window and a used-up cap", async () => {
      await addProfile();
      const done = await addPosting("full", {}, daysAgo(1));
      await addJudgements(done.id, 150);
      const old = await addPosting("full", {}, daysAgo(30));
      const other = await addPosting("full", {}, daysAgo(1));
      const counts = await runner.run({ postingIds: [old.id] });
      expect(counts).toMatchObject({ found: 1, judged: 1, capped: 0 });
      expect(await judgementsOf(old.id)).toHaveLength(1);
      expect(await judgementsOf(other.id)).toHaveLength(0);
    });
  });

  it("makes no call for a filtered title, including through postingIds", async () => {
    await addProfile();
    const senior = await addPosting("full", {}, new Date(), "Senior Developer");
    const plain = await addPosting();
    const counts = await runner.run();
    expect(counts).toMatchObject({ found: 1, judged: 1, filtered: 1 });
    expect(await judgementsOf(senior.id)).toHaveLength(0);
    expect(await judgementsOf(plain.id)).toHaveLength(1);
    requests = [];
    const sample = await runner.run({ postingIds: [senior.id] });
    expect(sample).toMatchObject({ found: 0, judged: 0, filtered: 1 });
    expect(requests).toHaveLength(0);
  });

  it("makes no call for a title that fails only the include list", async () => {
    await addProfile();
    const account = await addPosting(
      "full",
      {},
      new Date(),
      "Account Executive",
    );
    const plain = await addPosting();
    const counts = await runner.run();
    expect(counts).toMatchObject({ found: 1, judged: 1, filtered: 1 });
    expect(await judgementsOf(account.id)).toHaveLength(0);
    expect(await judgementsOf(plain.id)).toHaveLength(1);
  });

  it("never logs Master profile content", async () => {
    const lines: string[] = [];
    const spies = (["log", "warn", "error", "debug", "verbose"] as const).map(
      (level) =>
        jest
          .spyOn(Logger.prototype, level)
          .mockImplementation(
            (...args: unknown[]) => void lines.push(String(args[0])),
          ),
    );
    try {
      await addProfile();
      await addPosting();
      replies = [() => ({ status: 500, body: { detail: SENTINEL } })];
      await runner.run();
      await runner.run();
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join("\n")).not.toContain(SENTINEL);
    expect(lines.join("\n")).not.toContain("TypeScript");
  });
});

describe("TypeSafeJevClient", () => {
  it("refuses an alias that moves", () => {
    expect(
      () => new TypeSafeJevClient({ apiKey: "k", model: "jev-latest" }),
    ).toThrow(/pinned/);
  });
});
