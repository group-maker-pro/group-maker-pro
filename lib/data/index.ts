/**
 * Composition root for persistence: the ONLY module that names a concrete
 * adapter. Everything else depends on the DataStore port.
 *
 *   DATA_STORE=jsonl (default) | memory
 *   DATA_DIR=./data             (jsonl only)
 *
 * To add a datastore: implement DataStore, pass runStoreContract, add a case here.
 */
import "server-only";
import { resolve } from "node:path";
import { createJsonlStore } from "./jsonl/store";
import { createMemoryStore } from "./memory/store";
import type { DataStore } from "./ports";

const ADAPTERS: Record<string, () => DataStore> = {
  // DATA_DIR is runtime config, not a source path: keep the bundler from tracing it.
  jsonl: () => createJsonlStore(resolve(/* turbopackIgnore: true */ process.env.DATA_DIR ?? "data")),
  memory: () => createMemoryStore(),
};

const STORE_KEY = Symbol.for("group-maker-pro.store");
const cache = globalThis as { [STORE_KEY]?: DataStore };

/** One store per process (survives Next.js dev hot reloads). */
export function getStore(): DataStore {
  if (!cache[STORE_KEY]) {
    const name = process.env.DATA_STORE ?? "jsonl";
    const make = ADAPTERS[name];
    if (!make) throw new Error(`Unknown DATA_STORE "${name}". Expected one of: ${Object.keys(ADAPTERS).join(", ")}`);
    cache[STORE_KEY] = make();
  }
  return cache[STORE_KEY];
}
