import type { DataStore } from "../data/ports";
import type { Rng } from "../logic/grouping";

/**
 * Everything a service needs from the outside world, passed in explicitly.
 * Tests pass fixed values; lib/data/index.ts builds the real one. Services hold
 * no module-level state.
 */
export type ServiceDeps = {
  store: DataStore;
  /** Unique id for participants and host keys. */
  newId: () => string;
  now: () => Date;
  /** Source for session codes and grouping seeds. */
  random: Rng;
};
