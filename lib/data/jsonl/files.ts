/**
 * Low-level plain-text file helpers. The only module in the jsonl adapter that
 * touches `fs`.
 *
 * Concurrency model: one Node process (see the plan). Writes to the same path
 * are put in order by an in-process lock, so concurrent joins cannot interleave
 * bytes. Running several server processes on one data directory is NOT supported.
 */
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

// On globalThis so that every bundle that imports this module (Next.js may load
// it more than once, e.g. across hot reloads) shares one lock table.
const LOCKS_KEY = Symbol.for("group-maker-pro.jsonl.locks");
const globalLocks = globalThis as { [LOCKS_KEY]?: Map<string, Promise<unknown>> };
const locks = (globalLocks[LOCKS_KEY] ??= new Map<string, Promise<unknown>>());

/** Runs `fn` after every earlier `withLock` call on the same path has settled. */
export function withLock<T>(path: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(path) ?? Promise.resolve();
  const run = previous.then(fn, fn);
  const tail = run.catch(() => undefined);
  locks.set(path, tail);
  void tail.then(() => {
    if (locks.get(path) === tail) locks.delete(path);
  });
  return run;
}

const isMissing = (e: unknown): boolean => (e as NodeJS.ErrnoException).code === "ENOENT";

/** Creates `dir` (and parents). Resolves false if it already existed. */
export async function createDirExclusive(dir: string): Promise<boolean> {
  await mkdir(dirname(dir), { recursive: true });
  try {
    await mkdir(dir);
    return true;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw e;
  }
}

export async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, "utf8")) as unknown;
  } catch (e) {
    if (isMissing(e) || e instanceof SyntaxError) return null;
    throw e;
  }
}

/** Write to a temp file, then rename over the target: readers see the old or the new file, never half of one. */
export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  const tmp = `${path}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
  await rename(tmp, path);
}

/** Appends one JSON record as a line. Call inside `withLock(path, …)`. */
export async function appendJsonLine(path: string, value: unknown): Promise<void> {
  const handle = await open(path, "a+");
  try {
    // If a previous append was cut off mid-line (crash), start on a fresh line so
    // this record does not get glued onto the torn one.
    const { size } = await handle.stat();
    let prefix = "";
    if (size > 0) {
      const last = Buffer.alloc(1);
      await handle.read(last, 0, 1, size - 1);
      if (last.toString("utf8") !== "\n") prefix = "\n";
    }
    await handle.appendFile(prefix + JSON.stringify(value) + "\n", "utf8");
  } finally {
    await handle.close();
  }
}

/** Every complete line that parses as JSON. Torn or corrupt lines are skipped. */
export async function readJsonLines(path: string): Promise<unknown[]> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if (isMissing(e)) return [];
    throw e;
  }
  const lines = text.split("\n");
  lines.pop(); // after the last "\n": "" normally, or a torn final line
  const out: unknown[] = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    try {
      out.push(JSON.parse(line));
    } catch {
      // corrupt line: skip, never crash the event
    }
  }
  return out;
}
