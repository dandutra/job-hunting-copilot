import type { Profile } from "./schema";

// Explicit allowlist for the remote judge. Keep free-form ownership notes private.
export function fitSummary(profile: Profile): string {
  const facts = profile.facts.filter(
    (f) => !f.retired && f.use.includes("resume"),
  );
  const visible = new Set(facts.map((f) => f.id));
  const skills = profile.skills
    .filter((s) => !s.retired && s.evidence.some((id) => visible.has(id)))
    .map((s) =>
      s.aliases.length ? `${s.name} (${s.aliases.join(", ")})` : s.name,
    );
  const lines = [`Skills: ${skills.join(", ")}`];
  // Match the complete rendered line, including ownership. Keep each kind
  // separate so identical course and employment evidence retain their scope.
  function sections<T extends { id: string; retired: boolean }>(
    parents: T[],
    label: string,
    heading: (parent: T) => string,
  ) {
    const live = parents.filter((p) => !p.retired);
    const byLine = new Map<string, Set<string>>();
    for (const parent of live) {
      for (const f of facts) {
        if (f.parent !== parent.id) continue;
        const line = `- [${f.ownership}] ${f.text}`;
        const ids = byLine.get(line) ?? new Set<string>();
        ids.add(parent.id);
        byLine.set(line, ids);
      }
    }
    // Parent order is stable even when the Facts appear in a different order.
    const groups = new Map<string, string[]>();
    for (const [line, ids] of byLine) {
      const key = [...ids].join(",");
      const bullets = groups.get(key) ?? [];
      bullets.push(line);
      groups.set(key, bullets);
    }
    for (const [key, bullets] of groups) {
      const ids = key.split(",");
      lines.push("");
      if (ids.length > 1) lines.push(`Shared by all listed ${label}:`);
      lines.push(
        ...live.filter((p) => ids.includes(p.id)).map(heading),
        ...bullets,
      );
    }
  }
  sections(
    profile.experiences,
    "roles",
    (e) =>
      `${e.type === "volunteer" ? "Volunteer" : "Employment"}: ${e.titles.join(" / ")} at ${e.employer} (${e.start} to ${e.end ?? "present"})`,
  );
  sections(profile.projects, "projects", (p) => `Personal project: ${p.name}`);
  sections(
    profile.education,
    "programs",
    (d) =>
      `Education: ${d.program}, ${d.school} (${d.start} to ${d.end ?? "present"})`,
  );
  return lines.join("\n");
}
