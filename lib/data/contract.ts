/**
 * The DataStore contract. Every adapter runs this exact suite, which is what
 * makes adapters interchangeable: a new datastore is done when this passes.
 *
 *   runStoreContract("my adapter", async () => ({ store, cleanup }));
 */
import { afterEach, describe, expect, it } from "vitest";
import type { GroupingRecord } from "../domain/grouping-record";
import type { Participant } from "../domain/participant";
import type { Session } from "../domain/session";
import { SessionExistsError, SessionNotFoundError, type DataStore } from "./ports";

export type StoreFactory = () => Promise<{ store: DataStore; cleanup?: () => Promise<void> }>;

export const session = (code: string, overrides: Partial<Session> = {}): Session => ({
  code,
  createdAt: "2026-12-01T10:00:00.000Z",
  hostKey: "host-secret",
  status: "open",
  groupSize: 4,
  balanceBy: ["gender"],
  ...overrides,
});

const person = (id: string, attributes: Participant["attributes"] = {}): Participant => ({ id, attributes });

const grouping = (seed: number): GroupingRecord => ({
  seed,
  createdAt: "2026-12-01T10:05:00.000Z",
  groups: [
    { number: 1, memberIds: ["a", "b"] },
    { number: 2, memberIds: ["c"] },
  ],
});

export function runStoreContract(name: string, makeStore: StoreFactory): void {
  describe(`DataStore contract: ${name}`, () => {
    let cleanup: (() => Promise<void>) | undefined;
    const fresh = async (): Promise<DataStore> => {
      const made = await makeStore();
      cleanup = made.cleanup;
      return made.store;
    };
    afterEach(async () => {
      await cleanup?.();
      cleanup = undefined;
    });

    describe("sessions", () => {
      it("returns null for an unknown session", async () => {
        const store = await fresh();
        expect(await store.sessions.get("ABCDEF")).toBeNull();
      });

      it("round-trips a session", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        expect(await store.sessions.get("ABCDEF")).toEqual(session("ABCDEF"));
      });

      it("rejects a duplicate code", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        await expect(store.sessions.create(session("ABCDEF", { hostKey: "other" }))).rejects.toThrow(
          SessionExistsError,
        );
        expect((await store.sessions.get("ABCDEF"))?.hostKey).toBe("host-secret");
      });

      it("rejects a malformed code", async () => {
        const store = await fresh();
        await expect(store.sessions.create(session("../etc"))).rejects.toThrow();
        expect(await store.sessions.get("../etc")).toBeNull();
      });

      it("updates status", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        await store.sessions.setStatus("ABCDEF", "grouped");
        expect(await store.sessions.get("ABCDEF")).toEqual(session("ABCDEF", { status: "grouped" }));
      });

      it("setStatus on an unknown session throws", async () => {
        const store = await fresh();
        await expect(store.sessions.setStatus("ABCDEF", "grouped")).rejects.toThrow(SessionNotFoundError);
      });

      it("returns a copy, not the stored object", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        const got = await store.sessions.get("ABCDEF");
        got!.balanceBy.push("major");
        expect((await store.sessions.get("ABCDEF"))?.balanceBy).toEqual(["gender"]);
      });
    });

    describe("participants", () => {
      it("is empty for a new or unknown session", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        expect(await store.participants.list("ABCDEF")).toEqual([]);
        expect(await store.participants.count("ABCDEF")).toBe(0);
        expect(await store.participants.list("ZZZZZZ")).toEqual([]);
        expect(await store.participants.count("ZZZZZZ")).toBe(0);
      });

      it("lists everyone added, in join order, with their attributes", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        const people = [
          person("a", { gender: "F", yearLevel: 2 }),
          person("b", {}),
          person("c", { age: 21, major: "CS" }),
        ];
        for (const p of people) await store.participants.add("ABCDEF", p);
        expect(await store.participants.list("ABCDEF")).toEqual(people);
        expect(await store.participants.count("ABCDEF")).toBe(3);
      });

      it("adding to an unknown session throws", async () => {
        const store = await fresh();
        await expect(store.participants.add("ABCDEF", person("a"))).rejects.toThrow(SessionNotFoundError);
      });

      it("keeps sessions isolated", async () => {
        const store = await fresh();
        await store.sessions.create(session("AAAAAA"));
        await store.sessions.create(session("BBBBBB"));
        await store.participants.add("AAAAAA", person("a"));
        expect(await store.participants.list("BBBBBB")).toEqual([]);
      });

      it("survives 200 concurrent joins with nothing lost or corrupted", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        await Promise.all(
          Array.from({ length: 200 }, (_, i) =>
            store.participants.add("ABCDEF", person(`p${i}`, { gender: i % 2 ? "M" : "F", age: 20 })),
          ),
        );
        const listed = await store.participants.list("ABCDEF");
        expect(listed).toHaveLength(200);
        expect(new Set(listed.map((p) => p.id)).size).toBe(200);
        expect(await store.participants.count("ABCDEF")).toBe(200);
      });

      it("returns copies, not the stored objects", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        const original = person("a", { gender: "F" });
        await store.participants.add("ABCDEF", original);
        original.attributes.gender = "M";
        const [got] = await store.participants.list("ABCDEF");
        expect(got?.attributes.gender).toBe("F");
        got!.attributes.gender = "M";
        expect((await store.participants.list("ABCDEF"))[0]?.attributes.gender).toBe("F");
      });
    });

    describe("groupings", () => {
      it("is null before any grouping", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        expect(await store.groupings.get("ABCDEF")).toBeNull();
      });

      it("round-trips a grouping, and save replaces the previous one", async () => {
        const store = await fresh();
        await store.sessions.create(session("ABCDEF"));
        await store.groupings.save("ABCDEF", grouping(1));
        expect(await store.groupings.get("ABCDEF")).toEqual(grouping(1));
        await store.groupings.save("ABCDEF", grouping(2));
        expect(await store.groupings.get("ABCDEF")).toEqual(grouping(2));
      });

      it("saving for an unknown session throws", async () => {
        const store = await fresh();
        await expect(store.groupings.save("ABCDEF", grouping(1))).rejects.toThrow(SessionNotFoundError);
      });
    });
  });
}
