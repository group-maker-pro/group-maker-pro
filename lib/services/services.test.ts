import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../data/memory/store";
import { createGroups } from "../logic/grouping";
import { mulberry32 } from "../logic/rng";
import type { ServiceDeps } from "./deps";
import { getMyGroup, runGrouping } from "./groups";
import { joinSession } from "./participants";
import { createSession, getSessionStatus, isHost } from "./sessions";

function testDeps(seed = 1): ServiceDeps {
  let next = 0;
  return {
    store: createMemoryStore(),
    newId: () => `id${next++}`,
    now: () => new Date("2026-12-01T10:00:00.000Z"),
    random: mulberry32(seed),
  };
}

async function setup(deps: ServiceDeps, groupSize = 3) {
  const created = await createSession(deps, { groupSize, balanceBy: ["gender"] });
  if (!created.ok) throw new Error("setup failed");
  return created.value;
}

async function join(deps: ServiceDeps, code: string, answers: Record<string, unknown> = {}) {
  const r = await joinSession(deps, code, answers);
  if (!r.ok) throw new Error(`join failed: ${JSON.stringify(r.error)}`);
  return r.value.participantId;
}

describe("createSession", () => {
  it("creates an open session with a valid code and host key", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    expect(code).toMatch(/^[A-Z2-9]{6}$/);
    expect(await isHost(deps, code, hostKey)).toBe(true);
    expect(await isHost(deps, code, "wrong")).toBe(false);
    expect(await isHost(deps, code, undefined)).toBe(false);
  });

  it("rejects an invalid group size", async () => {
    const r = await createSession(testDeps(), { groupSize: "0", balanceBy: [] });
    expect(r.ok).toBe(false);
  });

  it("retries when the generated code is taken", async () => {
    // Same seed → the second session's first code attempt clashes with the first session's code.
    const store = createMemoryStore();
    const a = await createSession({ ...testDeps(5), store }, { groupSize: 3, balanceBy: [] });
    const b = await createSession({ ...testDeps(5), store }, { groupSize: 3, balanceBy: [] });
    expect(a.ok && b.ok && a.value.code !== b.value.code).toBe(true);
  });
});

describe("joinSession", () => {
  it("adds a participant with parsed answers", async () => {
    const deps = testDeps();
    const { code } = await setup(deps);
    const id = await join(deps, code, { gender: "F", age: "20" });
    expect(await deps.store.participants.list(code)).toEqual([{ id, attributes: { gender: "F", age: 20 } }]);
  });

  it("rejects an unknown session", async () => {
    expect(await joinSession(testDeps(), "ZZZZZZ", {})).toEqual({ ok: false, error: { kind: "not-found" } });
  });

  it("rejects invalid answers without storing anything", async () => {
    const deps = testDeps();
    const { code } = await setup(deps);
    const r = await joinSession(deps, code, { gender: "male" });
    expect(r.ok === false && r.error.kind).toBe("invalid");
    expect(await deps.store.participants.count(code)).toBe(0);
  });

  it("turns away late joiners once groups exist", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    await join(deps, code);
    await runGrouping(deps, code, hostKey);
    expect(await joinSession(deps, code, {})).toEqual({ ok: false, error: { kind: "closed" } });
  });
});

describe("getSessionStatus", () => {
  it("reports count and how many answered each balance attribute", async () => {
    const deps = testDeps();
    const { code } = await setup(deps);
    await join(deps, code, { gender: "F" });
    await join(deps, code, {});
    const r = await getSessionStatus(deps, code);
    expect(r).toEqual({
      ok: true,
      value: { status: "open", count: 2, groupSize: 3, balanceBy: ["gender"], answered: { gender: 1 }, groupCount: null },
    });
  });
});

describe("runGrouping and getMyGroup", () => {
  it("requires the host key", async () => {
    const deps = testDeps();
    const { code } = await setup(deps);
    await join(deps, code);
    expect(await runGrouping(deps, code, "wrong")).toEqual({ ok: false, error: "forbidden" });
    expect(await runGrouping(deps, code, undefined)).toEqual({ ok: false, error: "forbidden" });
  });

  it("refuses to group nobody and leaves the session open", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    expect(await runGrouping(deps, code, hostKey)).toEqual({ ok: false, error: "no-participants" });
    expect((await deps.store.sessions.get(code))?.status).toBe("open");
  });

  it("is waiting before grouping, then every participant gets exactly one group", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push(await join(deps, code, { gender: i % 2 ? "M" : "F" }));

    expect(await getMyGroup(deps, code, ids[0])).toEqual({ ok: true, value: { status: "waiting" } });
    expect(await runGrouping(deps, code, hostKey)).toEqual({ ok: true, value: { groupCount: 3 } });

    const numbers = [];
    for (const id of ids) {
      const r = await getMyGroup(deps, code, id);
      if (!r.ok || r.value.status !== "grouped") throw new Error("not grouped");
      numbers.push(r.value.number);
    }
    expect(new Set(numbers)).toEqual(new Set([1, 2, 3]));
    expect(await getMyGroup(deps, code, "stranger")).toEqual({ ok: true, value: { status: "missed" } });
  });

  it("stores a seed that reproduces the grouping", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    for (let i = 0; i < 10; i++) await join(deps, code, { gender: i % 3 ? "M" : "F" });
    await runGrouping(deps, code, hostKey);

    const record = (await deps.store.groupings.get(code))!;
    const people = await deps.store.participants.list(code);
    const replay = createGroups(people, { groupSize: 3, balanceBy: ["gender"] }, mulberry32(record.seed));
    expect(replay.map((g) => g.members.map((m) => m.id))).toEqual(record.groups.map((g) => g.memberIds));
  });

  it("re-running replaces the grouping with a new seed", async () => {
    const deps = testDeps();
    const { code, hostKey } = await setup(deps);
    for (let i = 0; i < 6; i++) await join(deps, code);
    await runGrouping(deps, code, hostKey);
    const first = (await deps.store.groupings.get(code))!.seed;
    await runGrouping(deps, code, hostKey);
    expect((await deps.store.groupings.get(code))!.seed).not.toBe(first);
  });
});
