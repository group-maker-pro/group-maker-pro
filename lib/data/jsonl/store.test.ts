import { appendFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runStoreContract, session } from "../contract";
import { createJsonlStore } from "./store";

const tempDir = () => mkdtemp(join(tmpdir(), "gmp-jsonl-"));

runStoreContract("jsonl", async () => {
  const dir = await tempDir();
  return { store: createJsonlStore(dir), cleanup: () => rm(dir, { recursive: true, force: true }) };
});

describe("jsonl adapter specifics", () => {
  let dir: string;
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("persists across adapter instances (a server restart)", async () => {
    dir = await tempDir();
    const first = createJsonlStore(dir);
    await first.sessions.create(session("ABCDEF"));
    await first.participants.add("ABCDEF", { id: "a", attributes: { gender: "F" } });
    await first.groupings.save("ABCDEF", { seed: 7, createdAt: "x", groups: [{ number: 1, memberIds: ["a"] }] });

    const second = createJsonlStore(dir);
    expect(await second.sessions.get("ABCDEF")).toEqual(session("ABCDEF"));
    expect(await second.participants.list("ABCDEF")).toEqual([{ id: "a", attributes: { gender: "F" } }]);
    expect((await second.groupings.get("ABCDEF"))?.seed).toBe(7);
  });

  it("writes one human-readable JSON line per participant", async () => {
    dir = await tempDir();
    const store = createJsonlStore(dir);
    await store.sessions.create(session("ABCDEF"));
    await store.participants.add("ABCDEF", { id: "a", attributes: {} });
    await store.participants.add("ABCDEF", { id: "b", attributes: { age: 20 } });
    const text = await readFile(join(dir, "sessions", "ABCDEF", "participants.jsonl"), "utf8");
    expect(text).toBe('{"id":"a","attributes":{}}\n{"id":"b","attributes":{"age":20}}\n');
  });

  it("ignores a torn final line, and the next append does not glue onto it", async () => {
    dir = await tempDir();
    const store = createJsonlStore(dir);
    await store.sessions.create(session("ABCDEF"));
    await store.participants.add("ABCDEF", { id: "a", attributes: {} });
    await appendFile(join(dir, "sessions", "ABCDEF", "participants.jsonl"), '{"id":"torn","attr');

    expect((await store.participants.list("ABCDEF")).map((p) => p.id)).toEqual(["a"]);
    await store.participants.add("ABCDEF", { id: "b", attributes: {} });
    expect((await store.participants.list("ABCDEF")).map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("drops stored attribute values that are no longer valid, keeping the person", async () => {
    dir = await tempDir();
    const store = createJsonlStore(dir);
    await store.sessions.create(session("ABCDEF"));
    await appendFile(
      join(dir, "sessions", "ABCDEF", "participants.jsonl"),
      '{"id":"a","attributes":{"gender":"male","extroversion":7,"age":21}}\n{"no":"id"}\n',
    );
    expect(await store.participants.list("ABCDEF")).toEqual([{ id: "a", attributes: { age: 21 } }]);
  });

  it("never touches the filesystem for a malformed code", async () => {
    dir = await tempDir();
    const store = createJsonlStore(dir);
    await expect(store.sessions.create(session("../../x"))).rejects.toThrow();
    await expect(store.participants.add("../x", { id: "a", attributes: {} })).rejects.toThrow();
    expect(await readdir(dir)).toEqual([]);
  });
});
