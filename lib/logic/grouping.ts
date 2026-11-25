/**
 * Pure group-sorting logic. No React, Next.js or Supabase imports — ever.
 *
 * See PLAN-grouping.md for the design rationale behind the type shape and the
 * round-robin deal.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Gender = "M" | "F" | "Other";

/** Likert 1–5, 1 = most introverted. */
export type Extroversion = 1 | 2 | 3 | 4 | 5;

/** 1–4 undergrad, 5 = postgrad, 6 = staff/other. */
export type YearLevel = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Everything the questionnaire can ask. Every key is optional: a participant
 * may skip a question, and a question added mid-event leaves earlier rows
 * without it. Grouping never assumes a value is present.
 *
 * TO ADD AN ATTRIBUTE:
 *   1. add the key here
 *   2. add its entry to BUCKETERS below  (compiler-enforced)
 *   3. narrow it from the DB row in lib/logic/validation.ts  (not enforced)
 *   4. add the question to the join form  (not enforced)
 */
export type ParticipantAttributes = {
  gender?: Gender;
  extroversion?: Extroversion;
  yearLevel?: YearLevel;
  age?: number;
  major?: string;
};

export type AttributeKey = keyof ParticipantAttributes;

export type Participant = {
  id: string;
  attributes: ParticipantAttributes;
};

export type Rules = {
  /** Target members per group (not a maximum). Must be an integer >= 1. */
  groupSize: number;
  /**
   * Attributes to balance across groups. Omit or pass [] for a pure random
   * split. Several keys are balanced jointly via composite buckets; the order
   * of the array is not significant (it is normalised internally).
   */
  balanceBy?: AttributeKey[];
};

export type Group = {
  /** 1-based, for display: "You're in Group 4". */
  number: number;
  members: Participant[];
};

/** Uniform random in [0, 1), same contract as Math.random. Injected so that
 *  grouping is reproducible from a seed. */
export type Rng = () => number;

/** Thrown when `rules` could not have come from a validated host input. */
export class InvalidRulesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidRulesError";
  }
}

// ---------------------------------------------------------------------------
// Bucket keys — the one place individual attributes are known about
// ---------------------------------------------------------------------------

/** Width of an `age` bucket, in years. Continuous values must be banded or
 *  every distinct age would form its own bucket. */
export const AGE_BAND_YEARS = 5;

/** Bucket key for a participant who skipped the question. The leading space
 *  cannot collide with a normalised answer. */
export const UNKNOWN_BUCKET = " unknown";

/** Separator between the parts of a composite bucket key. */
const KEY_SEPARATOR = "|";

type Bucketer<V> = (value: V) => string;

/**
 * Maps each attribute value to a bucket key. Mapped over `AttributeKey`, so
 * adding a key to `ParticipantAttributes` without adding a bucketer here is a
 * compile error. This is the extension point: `createGroups` below never
 * mentions a specific attribute.
 *
 * @internal exported for unit tests
 */
export const BUCKETERS: {
  [K in AttributeKey]: Bucketer<NonNullable<ParticipantAttributes[K]>>;
} = {
  gender: (v) => v,
  // Five discrete levels, so the exact value works as a key.
  extroversion: (v) => String(v),
  yearLevel: (v) => String(v),
  age: (v) => String(Math.floor(v / AGE_BAND_YEARS)),
  // Normalised, so "CS", "cs" and " CS " are one bucket.
  major: (v) => v.trim().toLowerCase(),
};

/** Declaration order of the attributes, used to canonicalise `balanceBy`. */
const CANONICAL_KEY_ORDER = Object.keys(BUCKETERS) as AttributeKey[];

/**
 * De-duplicates `balanceBy` and puts it in a fixed order, so that
 * `["gender", "yearLevel"]` and `["yearLevel", "gender"]` produce the same
 * grouping for the same seed. Array order carries no meaning to the caller, and
 * leaving it significant would be a silent source of irreproducibility.
 *
 * @internal exported for unit tests
 */
export function normalizeBalanceBy(balanceBy: readonly AttributeKey[] | undefined): AttributeKey[] {
  if (balanceBy === undefined || balanceBy.length === 0) return [];
  const unique = new Set(balanceBy);
  return CANONICAL_KEY_ORDER.filter((key) => unique.has(key));
}

/**
 * The composite bucket key for one participant, e.g. `"F|2"`.
 *
 * @internal exported for unit tests
 */
export function bucketKeyFor(participant: Participant, keys: readonly AttributeKey[]): string {
  return keys
    .map((key) => {
      const value = participant.attributes[key];
      if (value === undefined || value === null) return UNKNOWN_BUCKET;
      // The union of bucketers has no single callable signature; `key` and
      // `value` are correlated by construction.
      return (BUCKETERS[key] as Bucketer<never>)(value as never);
    })
    .join(KEY_SEPARATOR);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Fisher–Yates on a copy. One `rng()` call per iteration in a fixed order, so
 * the result is identical for an identical seed. Does not touch `items`.
 *
 * @internal exported for unit tests
 */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Partitions participants by composite bucket key. An empty `keys` puts
 * everyone in one bucket, which is what makes the unbalanced split just a
 * degenerate case of the balanced one.
 *
 * @internal exported for unit tests
 */
export function bucketBy(
  people: readonly Participant[],
  keys: readonly AttributeKey[],
): Map<string, Participant[]> {
  const buckets = new Map<string, Participant[]>();
  for (const person of people) {
    const key = bucketKeyFor(person, keys);
    const bucket = buckets.get(key);
    if (bucket === undefined) buckets.set(key, [person]);
    else bucket.push(person);
  }
  return buckets;
}

function assertValidRules(rules: Rules): void {
  const { groupSize } = rules;
  if (!Number.isInteger(groupSize) || groupSize < 1) {
    throw new InvalidRulesError(
      `groupSize must be an integer >= 1, received ${String(groupSize)}. ` +
        `Host input should have been checked by validation.ts first.`,
    );
  }
}

/** Compares by id so that bucket contents start from a canonical order rather
 *  than the order people happened to join in. Without this, the same roster and
 *  seed would shuffle differently depending on join order. */
function byId(a: Participant, b: Participant): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Largest bucket first, ties broken by key. Never `Map` insertion order — that
 *  is join order, which must not affect the result. */
function byBucketSizeThenKey(
  [keyA, membersA]: [string, Participant[]],
  [keyB, membersB]: [string, Participant[]],
): number {
  if (membersA.length !== membersB.length) return membersB.length - membersA.length;
  return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
}

// ---------------------------------------------------------------------------
// createGroups
// ---------------------------------------------------------------------------

/**
 * Sorts participants into groups of roughly `rules.groupSize`, spreading the
 * `rules.balanceBy` attributes evenly.
 *
 * Guarantees, for a given roster, rules and seed:
 * - every participant appears in exactly one group
 * - group sizes differ by at most 1
 * - the per-group count of any one bucket differs by at most 1
 * - the result is identical across calls, and independent of the order
 *   `people` arrives in
 *
 * `people` is never mutated. The returned `members` hold the *same* Participant
 * object references as the input — this is not a deep clone.
 *
 * Returns `[]` for an empty roster (zero participants means zero groups, not
 * one empty group). Throws {@link InvalidRulesError} for an unusable
 * `groupSize`; see PLAN-grouping.md §3 for why that is a throw and an empty
 * roster is not.
 */
export function createGroups(
  people: readonly Participant[],
  rules: Rules,
  rng: Rng = Math.random,
): Group[] {
  assertValidRules(rules);
  if (people.length === 0) return [];

  const numGroups = Math.ceil(people.length / rules.groupSize);
  const keys = normalizeBalanceBy(rules.balanceBy);

  // Deterministic bucket order, then shuffle each bucket from a canonical start.
  const buckets = [...bucketBy(people, keys).entries()].sort(byBucketSizeThenKey);
  const dealOrder = buckets.flatMap(([, members]) => shuffle([...members].sort(byId), rng));

  const groups: Group[] = Array.from({ length: numGroups }, (_, i) => ({
    number: i + 1,
    members: [],
  }));

  // The deal index is continuous across bucket boundaries — it is never reset
  // per bucket. That carry is what spreads each bucket into the groups the
  // previous bucket under-filled; resetting it would pile every bucket's first
  // members into group 1 and destroy the balance.
  dealOrder.forEach((person, i) => {
    groups[i % numGroups]!.members.push(person);
  });

  return groups;
}
