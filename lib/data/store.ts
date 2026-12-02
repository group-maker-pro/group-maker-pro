/**
 * PROTOTYPE DATA LAYER — in-memory.
 *
 * This is the only module that owns state, standing in for Supabase. It keeps
 * everything in a process-local Map, which means:
 *   - state is lost when the dev server restarts
 *   - it will NOT work deployed to serverless (each lambda gets its own memory)
 *
 * Swapping in Supabase means rewriting this file and nothing above it: the API
 * routes only touch the exported functions.
 */

import { createGroups, explainGroups, type ParticipantAttributes } from "@/lib/logic/grouping";
import type { JoinedParticipant, PublishedGroup, Session, SessionRules } from "@/lib/types";

/**
 * Held on globalThis, not a module-level `const`. Next's dev server re-evaluates
 * modules on hot reload, which would otherwise drop every live session mid-test.
 */
const globalForStore = globalThis as typeof globalThis & {
  __groupMakerSessions?: Map<string, Session>;
};

const sessions: Map<string, Session> = (globalForStore.__groupMakerSessions ??= new Map());

/** No 0/O/1/I/L — these get read aloud and typed in by hand off a projector. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 4;

function randomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    const index = Math.floor(Math.random() * CODE_ALPHABET.length);
    code += CODE_ALPHABET[index];
  }
  return code;
}

export const DEFAULT_RULES: SessionRules = {
  groupSize: 4,
  criteria: [{ kind: "size" }, { kind: "attribute", key: "gender", mode: "spread" }],
};

export function createSession(): Session {
  let code = randomCode();
  while (sessions.has(code)) code = randomCode();

  const session: Session = {
    code,
    createdAt: Date.now(),
    participants: [],
    groups: null,
    outcomes: null,
    rules: { ...DEFAULT_RULES, criteria: [...DEFAULT_RULES.criteria] },
  };
  sessions.set(code, session);
  return session;
}

export function getSession(code: string): Session | undefined {
  return sessions.get(code.toUpperCase());
}

/**
 * Adds a participant and returns them. Joining after groups are published
 * clears the groups: the host has to re-run so the newcomer is placed, rather
 * than silently being in the roster but in no group.
 */
export function addParticipant(
  code: string,
  name: string,
  attributes: ParticipantAttributes,
): JoinedParticipant | undefined {
  const session = getSession(code);
  if (session === undefined) return undefined;

  const participant: JoinedParticipant = {
    id: `p${String(session.participants.length + 1).padStart(3, "0")}`,
    name,
    attributes,
  };
  session.participants.push(participant);
  session.groups = null;
  session.outcomes = null;
  return participant;
}

/**
 * Runs the grouping and stores the result.
 *
 * A fresh seed each time, so re-pressing "Create groups" reshuffles. That is a
 * prototype decision (R9 in PLAN-grouping.md); making it idempotent means
 * persisting the seed on the session.
 */
export function publishGroups(code: string, rules: SessionRules): PublishedGroup[] | undefined {
  const session = getSession(code);
  if (session === undefined) return undefined;

  const rng = mulberry32(Date.now() >>> 0);
  const groups = createGroups(session.participants, rules, rng);

  // createGroups preserves object identity, so these members are the same
  // JoinedParticipant objects that went in — names included.
  session.groups = groups as PublishedGroup[];
  session.outcomes = explainGroups(groups, rules);
  session.rules = { ...rules, criteria: [...rules.criteria] };
  return session.groups;
}

/** Seeded PRNG so a run is reproducible from its seed. */
function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
