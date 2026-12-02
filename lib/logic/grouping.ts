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

/**
 * How many groups to make, expressed either way round. Exactly one of the two
 * must be given — the union makes passing both, or neither, a compile error.
 *
 * These are NOT interchangeable, and a caller must not convert one into the
 * other: `groupSize = ceil(n / numGroups)` does not round-trip. 12 people into
 * 5 groups gives a size of 3, and `ceil(12 / 3)` is 4 groups, not 5. So the
 * target has to reach `createGroups` intact.
 */
export type GroupTarget =
  /** Target members per group (not a maximum). Must be an integer >= 1. */
  | { groupSize: number; numGroups?: undefined }
  /**
   * Exactly how many groups to make. Must be an integer >= 1. Clamped to the
   * number of participants, since a group with nobody in it is never useful.
   */
  | { numGroups: number; groupSize?: undefined };

/**
 * What to do with an attribute.
 *
 * - `spread` — put people with the *same* value in *different* groups
 *   (one woman per group, mix the year levels).
 * - `cluster` — put people with the same value *together*
 *   (an all-first-year group, a women-only group).
 *
 * These are opposites, so two criteria can genuinely conflict and the priority
 * order decides which one yields.
 */
export type CriterionMode = "spread" | "cluster";

/**
 * One thing the host cares about. `size` is the group-size / group-count target
 * itself, so it can be ranked against the attribute criteria and outranked by
 * them — "keep the women together even if that makes the groups uneven".
 */
export type Criterion =
  | { kind: "attribute"; key: AttributeKey; mode: CriterionMode }
  | { kind: "size" };

export type Rules = GroupTarget & {
  /**
   * The host's criteria, **most important first**. Omit for a pure random split.
   *
   * If `size` is not listed it is treated as the highest priority, which keeps
   * the historic "sizes differ by at most 1" guarantee. Rank it lower to let
   * clustering pull the sizes apart.
   */
  criteria?: Criterion[];
  /**
   * @deprecated Use `criteria`. Equivalent to `size` first, then each key as a
   * `spread` criterion — i.e. exactly the old behaviour.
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

// ---------------------------------------------------------------------------
// Criteria: turning a priority order into a placement plan
// ---------------------------------------------------------------------------

export type NormalizedCriteria = {
  /** De-duplicated criteria, highest priority first, with `size` guaranteed present. */
  ordered: Criterion[];
  /**
   * Cluster keys ranked *above* `size`. These get whole groups to themselves,
   * which is what allows group sizes to come out uneven.
   */
  hardCluster: AttributeKey[];
  /**
   * Everything else, in priority order. Applied *within* a block of groups,
   * where sizes stay even.
   */
  rest: { key: AttributeKey; mode: CriterionMode }[];
};

/**
 * Resolves `criteria` (or legacy `balanceBy`) into a placement plan.
 *
 * The one structural decision: **a cluster criterion ranked above `size` is
 * handled differently from one ranked below it.** Above, the attribute's values
 * get whole groups allocated to them and sizes are free to drift. Below, groups
 * stay even and clustering is best-effort within that. There is no way to have
 * both, so the host's ordering picks.
 *
 * @internal exported for unit tests
 */
export function normalizeCriteria(rules: Rules): NormalizedCriteria {
  const source: Criterion[] =
    rules.criteria ??
    [
      { kind: "size" } as Criterion,
      ...normalizeBalanceBy(rules.balanceBy).map(
        (key): Criterion => ({ kind: "attribute", key, mode: "spread" }),
      ),
    ];

  // First mention of an attribute wins; a repeat is the host contradicting
  // themselves at a lower priority, which by definition loses.
  const seenKeys = new Set<AttributeKey>();
  let seenSize = false;
  const ordered: Criterion[] = [];

  for (const criterion of source) {
    if (criterion.kind === "size") {
      if (seenSize) continue;
      seenSize = true;
      ordered.push(criterion);
      continue;
    }
    if (seenKeys.has(criterion.key)) continue;
    seenKeys.add(criterion.key);
    ordered.push(criterion);
  }

  // Unlisted `size` ranks first, preserving the even-sizes guarantee for every
  // caller that never asked about it.
  if (!seenSize) ordered.unshift({ kind: "size" });

  const sizeIndex = ordered.findIndex((c) => c.kind === "size");
  const hardCluster: AttributeKey[] = [];
  const rest: { key: AttributeKey; mode: CriterionMode }[] = [];

  ordered.forEach((criterion, index) => {
    if (criterion.kind === "size") return;
    // A *spread* above `size` needs no special handling: spreading is already
    // compatible with even groups, so it never has to fight the size target.
    if (index < sizeIndex && criterion.mode === "cluster") {
      hardCluster.push(criterion.key);
    } else {
      rest.push({ key: criterion.key, mode: criterion.mode });
    }
  });

  return { ordered, hardCluster, rest };
}

function assertValidRules(rules: Rules): void {
  const suffix = "Host input should have been checked by validation.ts first.";

  // The type union prevents both-or-neither at compile time, but these rules
  // arrive from a JSON request body at runtime, where the types are a promise
  // rather than a guarantee.
  if (rules.groupSize !== undefined && rules.numGroups !== undefined) {
    throw new InvalidRulesError(`Pass either groupSize or numGroups, not both. ${suffix}`);
  }

  const [field, value] =
    rules.numGroups !== undefined
      ? (["numGroups", rules.numGroups] as const)
      : (["groupSize", rules.groupSize] as const);

  if (!Number.isInteger(value) || (value as number) < 1) {
    throw new InvalidRulesError(
      `${field} must be an integer >= 1, received ${String(value)}. ${suffix}`,
    );
  }
}

/**
 * How many groups to actually build.
 *
 * `numGroups` is clamped to the roster size: asking for 10 groups from 3 people
 * yields 3, not 7 empty ones. Over-asking is a host mistake worth absorbing
 * rather than throwing on stage.
 */
function groupCountFor(rules: Rules, headcount: number): number {
  if (rules.numGroups !== undefined) {
    return Math.min(rules.numGroups, headcount);
  }
  return Math.ceil(headcount / rules.groupSize);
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
// Placement
// ---------------------------------------------------------------------------

/** Group sizes that differ by at most 1 and sum to `headcount`. */
function evenCapacities(headcount: number, groupCount: number): number[] {
  const base = Math.floor(headcount / groupCount);
  const extra = headcount % groupCount;
  return Array.from({ length: groupCount }, (_, i) => base + (i < extra ? 1 : 0));
}

/** A set of people who must not share groups with any other block. */
type Block = { keys: string[]; members: Participant[] };

/**
 * Splits people into blocks that each own whole groups.
 *
 * When there are more distinct values than groups — 18 majors across 5 groups —
 * the two smallest blocks are merged repeatedly until they fit. Merging beats
 * abandoning the criterion: most groups still come out pure, and every block is
 * guaranteed at least one group.
 */
function clusterBlocks(
  people: readonly Participant[],
  keys: readonly AttributeKey[],
  groupCount: number,
): Block[] {
  const blocks: Block[] = [...bucketBy(people, keys).entries()]
    .sort(byBucketSizeThenKey)
    .map(([key, members]) => ({ keys: [key], members }));

  while (blocks.length > groupCount) {
    const smallest = blocks.pop();
    const nextSmallest = blocks.pop();
    if (smallest === undefined || nextSmallest === undefined) break;
    blocks.push({
      keys: [...nextSmallest.keys, ...smallest.keys],
      members: [...nextSmallest.members, ...smallest.members],
    });
    blocks.sort(
      (a, b) =>
        b.members.length - a.members.length || (a.keys[0]! < b.keys[0]! ? -1 : 1),
    );
  }

  return blocks;
}

/**
 * Hands out `groupCount` groups among blocks, proportionally to their size.
 *
 * Every block starts with one group, then each spare group goes to whichever
 * block currently has the most people per group. That equalises group sizes
 * across blocks as far as whole groups allow.
 *
 * A block never gets more groups than it has members, so no group comes out
 * empty. That can leave spare groups unallocated, which means clustering has
 * *reduced* the group count — correct, since these cluster keys outrank `size`.
 */
function allocateGroups(sizes: readonly number[], groupCount: number): number[] {
  const alloc = sizes.map(() => 1);
  let remaining = groupCount - sizes.length;

  while (remaining > 0) {
    let best = -1;
    let bestLoad = -Infinity;
    for (let i = 0; i < sizes.length; i++) {
      if (alloc[i]! >= sizes[i]!) continue; // would create an empty group
      const load = sizes[i]! / alloc[i]!;
      if (load > bestLoad) {
        bestLoad = load;
        best = i;
      }
    }
    if (best === -1) break; // nothing can absorb another group
    alloc[best] = alloc[best]! + 1;
    remaining--;
  }

  return alloc;
}

/**
 * Deterministic member order: composite buckets over `keys` (largest first,
 * ties by key), each bucket sorted by id and then shuffled.
 *
 * An empty `keys` yields one bucket holding everyone, so an unordered random
 * split is just the degenerate case.
 */
function orderMembers(
  members: readonly Participant[],
  keys: readonly AttributeKey[],
  rng: Rng,
): Participant[] {
  return [...bucketBy(members, keys).entries()]
    .sort(byBucketSizeThenKey)
    .flatMap(([, bucket]) => shuffle([...bucket].sort(byId), rng));
}

/**
 * Places one block's members into that block's groups.
 *
 * The highest-priority remaining criterion picks the dealing strategy, because
 * spreading and clustering need opposite mechanics:
 *
 * - **spread** → round-robin, with the deal index continuous across bucket
 *   boundaries. That carry is what lands each bucket in the groups the previous
 *   bucket under-filled; resetting it per bucket would pile every bucket's first
 *   members into group 1 and destroy the balance.
 * - **cluster** → sequential fill against even capacities. Because members are
 *   ordered bucket-contiguously, a run of same-value people fills group 1, then
 *   group 2, and only the group straddling a boundary comes out mixed. That is
 *   the fewest mixed groups possible while sizes stay within 1.
 *
 * Lower-priority criteria still matter: they extend the composite sort key, so
 * they order members *within* each higher-priority bucket.
 */
function placeBlock(
  members: readonly Participant[],
  groupIndices: readonly number[],
  groups: Group[],
  rest: readonly { key: AttributeKey; mode: CriterionMode }[],
  rng: Rng,
): void {
  const ordered = orderMembers(
    members,
    rest.map((criterion) => criterion.key),
    rng,
  );

  if (rest[0]?.mode === "cluster") {
    const capacities = evenCapacities(members.length, groupIndices.length);
    let slot = 0;
    let used = 0;
    for (const person of ordered) {
      while (used >= capacities[slot]!) {
        slot++;
        used = 0;
      }
      groups[groupIndices[slot]!]!.members.push(person);
      used++;
    }
    return;
  }

  ordered.forEach((person, i) => {
    groups[groupIndices[i % groupIndices.length]!]!.members.push(person);
  });
}

// ---------------------------------------------------------------------------
// createGroups
// ---------------------------------------------------------------------------

/**
 * Sorts participants into groups according to `rules.criteria`, in priority
 * order.
 *
 * Size the result either way round: `{ groupSize }` for "about 4 per group", or
 * `{ numGroups }` for "exactly 6 groups". Exactly one of the two.
 *
 * Always true, for a given roster, rules and seed:
 * - every participant appears in exactly one group
 * - no group is empty
 * - the result is identical across calls, and independent of the order
 *   `people` arrives in
 *
 * True only when no `cluster` criterion outranks `size`:
 * - group sizes differ by at most 1
 * - the per-group count of any one bucket differs by at most 1
 *
 * A `cluster` criterion ranked above `size` deliberately gives both of those
 * up — that is what ranking it there means. Use {@link explainGroups} to see
 * which criteria the result actually satisfied.
 *
 * Criteria are honoured **best-effort in priority order**, not optimally. This
 * is a greedy construction, not a solver: it will not find a cleverer
 * arrangement that satisfies a low-priority criterion at no cost to a higher
 * one.
 *
 * `people` is never mutated. The returned `members` hold the *same* Participant
 * object references as the input — this is not a deep clone.
 *
 * Returns `[]` for an empty roster (zero participants means zero groups, not
 * one empty group). Throws {@link InvalidRulesError} for an unusable target;
 * see PLAN-grouping.md §3 for why that is a throw and an empty roster is not.
 */
export function createGroups(
  people: readonly Participant[],
  rules: Rules,
  rng: Rng = Math.random,
): Group[] {
  assertValidRules(rules);
  if (people.length === 0) return [];

  const requestedGroups = groupCountFor(rules, people.length);
  const { hardCluster, rest } = normalizeCriteria(rules);

  // Blocks own whole groups. With no hard clustering there is a single block
  // holding everyone, and the whole thing reduces to one even deal.
  const blocks: Block[] =
    hardCluster.length === 0
      ? [{ keys: [""], members: [...people] }]
      : clusterBlocks(people, hardCluster, requestedGroups);

  const allocation = allocateGroups(
    blocks.map((block) => block.members.length),
    requestedGroups,
  );

  // May be fewer than requested: see allocateGroups.
  const groupCount = allocation.reduce((sum, count) => sum + count, 0);
  const groups: Group[] = Array.from({ length: groupCount }, (_, i) => ({
    number: i + 1,
    members: [],
  }));

  let nextGroup = 0;
  blocks.forEach((block, i) => {
    const count = allocation[i]!;
    const groupIndices = Array.from({ length: count }, (_, k) => nextGroup + k);
    nextGroup += count;
    placeBlock(block.members, groupIndices, groups, rest, rng);
  });

  return groups;
}

// ---------------------------------------------------------------------------
// explainGroups
// ---------------------------------------------------------------------------

export type CriterionOutcome =
  | { kind: "size"; satisfied: boolean; detail: string; sizeSpread: number }
  | {
      kind: "attribute";
      key: AttributeKey;
      mode: "spread";
      satisfied: boolean;
      detail: string;
      worstSpread: number;
    }
  | {
      kind: "attribute";
      key: AttributeKey;
      mode: "cluster";
      satisfied: boolean;
      detail: string;
      pureGroups: number;
      totalGroups: number;
    };

/**
 * Reports, per criterion in priority order, whether the result actually honours
 * it.
 *
 * Priorities only mean something if the host can see which ones lost. Ranking
 * "cluster by gender" above `size` and then being shown uneven groups with no
 * explanation looks like a bug rather than the requested trade-off.
 */
export function explainGroups(groups: readonly Group[], rules: Rules): CriterionOutcome[] {
  const { ordered } = normalizeCriteria(rules);
  const sizes = groups.map((group) => group.members.length);

  return ordered.map((criterion): CriterionOutcome => {
    if (criterion.kind === "size") {
      const sizeSpread = sizes.length === 0 ? 0 : Math.max(...sizes) - Math.min(...sizes);
      return {
        kind: "size",
        satisfied: sizeSpread <= 1,
        sizeSpread,
        detail:
          sizeSpread <= 1
            ? `sizes ${sizes.join(", ")} — within one of each other`
            : `sizes ${sizes.join(", ")} — ${String(sizeSpread)} apart`,
      };
    }

    const key = criterion.key;

    if (criterion.mode === "cluster") {
      const pureGroups = groups.filter((group) => {
        if (group.members.length === 0) return true;
        const first = bucketKeyFor(group.members[0]!, [key]);
        return group.members.every((member) => bucketKeyFor(member, [key]) === first);
      }).length;
      return {
        kind: "attribute",
        key,
        mode: "cluster",
        satisfied: pureGroups === groups.length,
        pureGroups,
        totalGroups: groups.length,
        detail:
          pureGroups === groups.length
            ? `every group is a single ${key}`
            : `${String(pureGroups)} of ${String(groups.length)} groups are a single ${key}`,
      };
    }

    // Spread: the worst per-group count range across all of this key's values.
    const perGroup = new Map<string, number[]>();
    groups.forEach((group, index) => {
      for (const member of group.members) {
        const bucket = bucketKeyFor(member, [key]);
        const row = perGroup.get(bucket) ?? Array.from({ length: groups.length }, () => 0);
        row[index] = (row[index] ?? 0) + 1;
        perGroup.set(bucket, row);
      }
    });

    let worstSpread = 0;
    for (const row of perGroup.values()) {
      worstSpread = Math.max(worstSpread, Math.max(...row) - Math.min(...row));
    }

    return {
      kind: "attribute",
      key,
      mode: "spread",
      satisfied: worstSpread <= 1,
      worstSpread,
      detail:
        worstSpread <= 1
          ? `every ${key} is evenly spread`
          : `one ${key} value differs by ${String(worstSpread)} between groups`,
    };
  });
}
