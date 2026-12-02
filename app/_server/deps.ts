/**
 * Composition root for the app: wires the real world into ServiceDeps.
 * Pages, actions and route handlers call services with `getDeps()` and never
 * touch a store directly.
 */
import "server-only";
import { randomUUID } from "node:crypto";
import { getStore } from "@/lib/data";
import type { ServiceDeps } from "@/lib/services/deps";

export function getDeps(): ServiceDeps {
  return {
    store: getStore(),
    newId: randomUUID,
    now: () => new Date(),
    random: Math.random,
  };
}
