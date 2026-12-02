import { describe, expect, expectTypeOf, it } from "vitest";
import {
  AGE_BAND_YEARS,
  BUCKETERS,
  bucketBy,
  bucketKeyFor,
  createGroups,
  explainGroups,
  InvalidRulesError,
  normalizeCriteria,
  normalizeBalanceBy,
  shuffle,
  UNKNOWN_BUCKET,
  type AttributeKey,
  type Criterion,
  type Group,
  type Participant,
  type ParticipantAttributes,
  type Rng,
  type Rules,
} from "./grouping";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

/** mulberry32: a tiny seeded PRNG. Tests must never use Math.random. */
function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `count` participants sharing the same attributes. */
function rep(count: number, attributes: ParticipantAttributes): ParticipantAttributes[] {
  return Array.from({ length: count }, () => ({ ...attributes }));
}

/** Builds a roster with ids p0, p1, … from one or more `rep` blocks. */
function roster(...blocks: ParticipantAttributes[][]): Participant[] {
  return blocks.flat().map((attributes, i) => ({ id: `p${i}`, attributes }));
}

function ids(groups: Group[]): string[] {
  return groups.flatMap((g) => g.members.map((m) => m.id)).sort();
}

function sizes(groups: Group[]): number[] {
  return groups.map((g) => g.members.length);
}

function spread(values: number[]): number {
  return Math.max(...values) - Math.min(...values);
}

/** Per-group count of each distinct bucket key, for the balance assertions. */
function countsByBucket(groups: Group[], keys: AttributeKey[]): Map<string, number[]> {
  const counts = new Map<string, number[]>();
  groups.forEach((group, groupIndex) => {
    for (const member of group.members) {
      const key = bucketKeyFor(member, keys);
      const row = counts.get(key) ?? Array.from({ length: groups.length }, () => 0);
      row[groupIndex] = (row[groupIndex] ?? 0) + 1;
      counts.set(key, row);
    }
  });
  return counts;
}

/** Asserts no bucket's per-group count varies by more than 1. */
function expectBalanced(groups: Group[], keys: AttributeKey[]): void {
  for (const [key, perGroup] of countsByBucket(groups, keys)) {
    expect(spread(perGroup), `bucket ${key} is unevenly spread: ${perGroup.join(",")}`).toBeLessThanOrEqual(1);
  }
}

const genders = (m: number, f: number, other = 0): ParticipantAttributes[] => [
  ...rep(m, { gender: "M" }),
  ...rep(f, { gender: "F" }),
  ...rep(other, { gender: "Other" }),
];

// ---------------------------------------------------------------------------
// Invariants
// ---------------------------------------------------------------------------

describe("createGroups invariants", () => {
  const matrix: Array<{ n: number; groupSize: number }> = [
    { n: 10, groupSize: 3 },
    { n: 10, groupSize: 4 },
    { n: 13, groupSize: 5 },
    { n: 100, groupSize: 7 },
  ];

  it("T1 every participant appears exactly once", () => {
    const people = roster(genders(7, 6));
    const groups = createGroups(people, { groupSize: 4, balanceBy: ["gender"] }, makeRng(1));
    const flat = groups.flatMap((g) => g.members.map((m) => m.id));

    expect(flat.slice().sort()).toEqual(people.map((p) => p.id).sort());
    expect(new Set(flat).size).toBe(people.length);
  });

  it.each(matrix)("T2 group sizes differ by at most 1 ($n people, size $groupSize)", ({ n, groupSize }) => {
    const groups = createGroups(roster(rep(n, {})), { groupSize }, makeRng(2));
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
  });

  it.each(matrix)("T3 group count is ceil(n / groupSize) ($n people, size $groupSize)", ({ n, groupSize }) => {
    const groups = createGroups(roster(rep(n, {})), { groupSize }, makeRng(3));
    expect(groups).toHaveLength(Math.ceil(n / groupSize));
  });

  it("T4 groups are numbered 1..n in order", () => {
    const groups = createGroups(roster(rep(9, {})), { groupSize: 3 }, makeRng(4));
    expect(groups.map((g) => g.number)).toEqual([1, 2, 3]);
  });

  it("T5 does not mutate the input", () => {
    const people = Object.freeze(roster(genders(6, 6, 2))) as readonly Participant[];
    const before: Participant[] = JSON.parse(JSON.stringify(people));

    expect(() =>
      createGroups(people, { groupSize: 4, balanceBy: ["gender"] }, makeRng(5)),
    ).not.toThrow();
    expect(people).toEqual(before);
  });

  it("T6 gender split per group differs by at most 1", () => {
    const groups = createGroups(roster(genders(12, 12)), { groupSize: 4, balanceBy: ["gender"] }, makeRng(6));
    expectBalanced(groups, ["gender"]);
    // 24 people, 6 groups, 12 F -> exactly 2 per group.
    for (const group of groups) {
      expect(group.members.filter((m) => m.attributes.gender === "F")).toHaveLength(2);
    }
  });

  it("T7 the deal index carries across bucket boundaries", () => {
    // 12 people over 3 groups. The F bucket (5) is dealt at a carried offset,
    // so every group must receive one. Resetting the index per bucket would
    // leave group 1 without any F.
    const groups = createGroups(roster(genders(7, 5)), { groupSize: 4, balanceBy: ["gender"] }, makeRng(7));
    expect(groups).toHaveLength(3);
    for (const group of groups) {
      expect(group.members.some((m) => m.attributes.gender === "F")).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------
// Attributes and bucketing
// ---------------------------------------------------------------------------

describe("createGroups attribute handling", () => {
  it("T8 balances a non-gender categorical attribute", () => {
    const people = roster([
      ...rep(5, { yearLevel: 1 }),
      ...rep(5, { yearLevel: 2 }),
      ...rep(5, { yearLevel: 3 }),
      ...rep(5, { yearLevel: 4 }),
    ]);
    const groups = createGroups(people, { groupSize: 5, balanceBy: ["yearLevel"] }, makeRng(8));
    expectBalanced(groups, ["yearLevel"]);
  });

  it("T9 balances extroversion across groups", () => {
    const people = roster([
      ...rep(5, { extroversion: 1 }),
      ...rep(5, { extroversion: 2 }),
      ...rep(5, { extroversion: 3 }),
      ...rep(5, { extroversion: 4 }),
      ...rep(5, { extroversion: 5 }),
    ]);
    const groups = createGroups(people, { groupSize: 5, balanceBy: ["extroversion"] }, makeRng(9));

    expect(groups).toHaveLength(5);
    // 5 buckets of 5 over 5 groups: one of each level per group.
    for (const group of groups) {
      const levels = group.members.map((m) => m.attributes.extroversion).sort();
      expect(levels).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it("T10 numeric age is banded, not keyed exactly", () => {
    const people = roster([
      ...[18, 18, 19, 19, 20, 20, 21, 21, 22, 22].map((age) => ({ age })),
      ...[40, 41, 42, 43].map((age) => ({ age })),
    ]);
    const groups = createGroups(people, { groupSize: 7, balanceBy: ["age"] }, makeRng(10));

    expect(groups).toHaveLength(2);
    for (const group of groups) {
      expect(group.members.some((m) => (m.attributes.age ?? 0) <= 22)).toBe(true);
      expect(group.members.some((m) => (m.attributes.age ?? 0) >= 40)).toBe(true);
    }
  });

  it("T11 missing attribute values form their own bucket", () => {
    const people = roster([...rep(10, { major: "cs" }), ...rep(10, {})]);
    const groups = createGroups(people, { groupSize: 5, balanceBy: ["major"] }, makeRng(11));

    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expectBalanced(groups, ["major"]);
    const unanswered = groups.map((g) => g.members.filter((m) => m.attributes.major === undefined).length);
    expect(spread(unanswered)).toBeLessThanOrEqual(1);
  });

  it("T12 nobody answered the balance attribute", () => {
    const people = roster(rep(12, { gender: "M" }));
    const balanced = createGroups(people, { groupSize: 4, balanceBy: ["age"] }, makeRng(12));
    const random = createGroups(people, { groupSize: 4 }, makeRng(12));

    expect(balanced).toEqual(random);
    expect(spread(sizes(balanced))).toBeLessThanOrEqual(1);
  });

  it("T13 high-cardinality attribute still produces valid groups", () => {
    const majors = Array.from({ length: 18 }, (_, i) => `major-${i}`);
    const attrs = [
      ...majors.slice(0, 12).flatMap((major) => rep(2, { major })),
      ...majors.slice(12).map((major) => ({ major })),
    ];
    const people = roster(attrs);
    expect(people).toHaveLength(30);

    const groups = createGroups(people, { groupSize: 5, balanceBy: ["major"] }, makeRng(13));
    expect(groups).toHaveLength(6);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
    for (const group of groups) {
      const distinct = new Set(group.members.map((m) => m.attributes.major));
      expect(distinct.size).toBeGreaterThanOrEqual(2);
    }
  });

  it("T14 major bucket keys are normalised", () => {
    const people = roster([{ major: "CS" }, { major: "cs" }, { major: " CS " }]);
    const buckets = bucketBy(people, ["major"]);
    expect(buckets.size).toBe(1);
    expect(buckets.get("cs")).toHaveLength(3);
  });

  it("T15 multiple balance keys are balanced jointly", () => {
    const people = roster([
      ...rep(6, { gender: "M", yearLevel: 1 }),
      ...rep(6, { gender: "M", yearLevel: 2 }),
      ...rep(6, { gender: "F", yearLevel: 1 }),
      ...rep(6, { gender: "F", yearLevel: 2 }),
    ]);
    const groups = createGroups(
      people,
      { groupSize: 4, balanceBy: ["gender", "yearLevel"] },
      makeRng(15),
    );

    expect(groups).toHaveLength(6);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expectBalanced(groups, ["gender", "yearLevel"]);
  });

  it("T16 key order in balanceBy does not change the result", () => {
    const people = roster([
      ...rep(6, { gender: "M", yearLevel: 1 }),
      ...rep(5, { gender: "F", yearLevel: 2 }),
      ...rep(7, { gender: "F", yearLevel: 1 }),
    ]);
    const forward = createGroups(people, { groupSize: 4, balanceBy: ["gender", "yearLevel"] }, makeRng(16));
    const reversed = createGroups(people, { groupSize: 4, balanceBy: ["yearLevel", "gender"] }, makeRng(16));

    expect(reversed).toEqual(forward);
  });

  it("T17 an unanswered key among several is tolerated", () => {
    const people = roster(genders(12, 12));
    const withMajor = createGroups(people, { groupSize: 4, balanceBy: ["gender", "major"] }, makeRng(17));
    const genderOnly = createGroups(people, { groupSize: 4, balanceBy: ["gender"] }, makeRng(17));

    expect(withMajor).toEqual(genderOnly);
    expectBalanced(withMajor, ["gender"]);
  });
});

// ---------------------------------------------------------------------------
// Determinism
// ---------------------------------------------------------------------------

describe("createGroups determinism", () => {
  const rules: Rules = { groupSize: 4, balanceBy: ["gender"] };

  it("T18 same seed produces an identical grouping", () => {
    const people = roster(genders(9, 8, 3));
    expect(createGroups(people, rules, makeRng(42))).toEqual(createGroups(people, rules, makeRng(42)));
  });

  it("T19 different seeds usually produce different groupings", () => {
    const people = roster(genders(10, 10));
    const shapes = new Set(
      Array.from({ length: 20 }, (_, seed) => JSON.stringify(createGroups(people, rules, makeRng(seed)))),
    );
    // Asserted as "not all identical" so a coincidental collision can't flake it.
    expect(shapes.size).toBeGreaterThan(1);
  });

  it("T20 join order does not affect the result", () => {
    const people = roster(genders(9, 7, 2));
    const joinedDifferently = shuffle(people, makeRng(999));

    expect(joinedDifferently.map((p) => p.id)).not.toEqual(people.map((p) => p.id));
    expect(createGroups(joinedDifferently, rules, makeRng(21))).toEqual(
      createGroups(people, rules, makeRng(21)),
    );
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe("createGroups edge cases", () => {
  it("T21 zero participants yields no groups", () => {
    expect(createGroups([], { groupSize: 4 }, makeRng(22))).toEqual([]);
  });

  it("T22 fewer participants than groupSize yields one group", () => {
    const people = roster(rep(3, {}));
    const groups = createGroups(people, { groupSize: 10 }, makeRng(23));

    expect(groups).toHaveLength(1);
    expect(groups[0]!.members).toHaveLength(3);
  });

  it("T23 exactly one participant", () => {
    const groups = createGroups(roster(rep(1, { gender: "F" })), { groupSize: 4 }, makeRng(24));
    expect(groups).toHaveLength(1);
    expect(groups[0]!.members).toHaveLength(1);
  });

  it("T24 groupSize of 1 yields one group each", () => {
    const groups = createGroups(roster(rep(5, {})), { groupSize: 1 }, makeRng(25));
    expect(sizes(groups)).toEqual([1, 1, 1, 1, 1]);
  });

  it("T25 all participants in a single bucket", () => {
    const people = roster(rep(9, { gender: "M" }));
    const groups = createGroups(people, { groupSize: 3, balanceBy: ["gender"] }, makeRng(26));

    expect(groups).toHaveLength(3);
    expect(sizes(groups)).toEqual([3, 3, 3]);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
  });

  it("T26 no balanceBy is a pure random split", () => {
    const people = roster(genders(6, 6));
    const groups = createGroups(people, { groupSize: 4 }, makeRng(27));

    expect(groups).toHaveLength(3);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
  });

  it("T27 an empty balanceBy array behaves as omitted", () => {
    const people = roster(genders(6, 6));
    expect(createGroups(people, { groupSize: 4, balanceBy: [] }, makeRng(27))).toEqual(
      createGroups(people, { groupSize: 4 }, makeRng(27)),
    );
  });

  it("T28 participants with no attributes at all", () => {
    const people = roster(rep(10, {}));
    const groups = createGroups(people, { groupSize: 3, balanceBy: ["gender"] }, makeRng(28));

    expect(groups).toHaveLength(4);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
  });

  it("T29 an uneven total still divides evenly across groups", () => {
    const groups = createGroups(roster(rep(11, {})), { groupSize: 3 }, makeRng(29));
    expect(sizes(groups)).toEqual([3, 3, 3, 2]);
  });
});

// ---------------------------------------------------------------------------
// Invalid rules
// ---------------------------------------------------------------------------

describe("createGroups invalid rules", () => {
  const people = roster(rep(8, {}));

  it("T30 groupSize of 0 throws", () => {
    expect(() => createGroups(people, { groupSize: 0 }, makeRng(30))).toThrow(InvalidRulesError);
  });

  it("T31 a negative groupSize throws", () => {
    expect(() => createGroups(people, { groupSize: -2 }, makeRng(31))).toThrow(InvalidRulesError);
  });

  it("T32 a non-integer groupSize throws", () => {
    expect(() => createGroups(people, { groupSize: 2.5 }, makeRng(32))).toThrow(InvalidRulesError);
  });

  it("T33 NaN and Infinity groupSize throw", () => {
    expect(() => createGroups(people, { groupSize: Number.NaN }, makeRng(33))).toThrow(InvalidRulesError);
    expect(() => createGroups(people, { groupSize: Number.POSITIVE_INFINITY }, makeRng(33))).toThrow(
      InvalidRulesError,
    );
  });

  it("T34 invalid rules throw even with no participants", () => {
    expect(() => createGroups([], { groupSize: 0 }, makeRng(34))).toThrow(InvalidRulesError);
  });
});

// ---------------------------------------------------------------------------
// Helpers and types
// ---------------------------------------------------------------------------

describe("helpers", () => {
  it("T35 shuffle is a permutation and does not mutate", () => {
    const source = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]) as readonly number[];
    const out = shuffle(source, makeRng(35));

    expect(out.slice().sort((a, b) => a - b)).toEqual([...source]);
    expect(source).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("T36 shuffle is deterministic per seed", () => {
    const source = [1, 2, 3, 4, 5, 6, 7, 8];
    expect(shuffle(source, makeRng(36))).toEqual(shuffle(source, makeRng(36)));
  });

  it("T37 shuffle handles empty and single-element arrays", () => {
    expect(shuffle([], makeRng(37))).toEqual([]);
    expect(shuffle(["x"], makeRng(37))).toEqual(["x"]);
  });

  it("T38 bucketBy keeps everyone and keys by distinct composite value", () => {
    const people = roster(genders(5, 4, 1));
    const buckets = bucketBy(people, ["gender"]);

    expect([...buckets.keys()].sort()).toEqual(["F", "M", "Other"]);
    expect([...buckets.values()].reduce((sum, b) => sum + b.length, 0)).toBe(people.length);
  });

  it("T38b bucketBy with no keys puts everyone in one bucket", () => {
    const people = roster(genders(5, 4));
    const buckets = bucketBy(people, []);
    expect(buckets.size).toBe(1);
    expect([...buckets.values()][0]).toHaveLength(9);
  });

  it("T39 every AttributeKey has a bucketer", () => {
    // Backs up the compile-time check in BUCKETERS: adding an attribute without
    // a bucketer fails here too, with a readable message.
    const expected: AttributeKey[] = ["age", "extroversion", "gender", "major", "yearLevel"];
    expect(Object.keys(BUCKETERS).sort()).toEqual(expected);
  });

  it("T40 balanceBy rejects unknown keys at compile time", () => {
    expectTypeOf<Rules["balanceBy"]>().toEqualTypeOf<AttributeKey[] | undefined>();
    // @ts-expect-error "nope" is not a declared attribute
    const bad: Rules = { groupSize: 4, balanceBy: ["nope"] };
    expect(bad.groupSize).toBe(4);
  });

  it("T41 normalizeBalanceBy de-duplicates and canonicalises order", () => {
    expect(normalizeBalanceBy(["yearLevel", "gender"])).toEqual(["gender", "yearLevel"]);
    expect(normalizeBalanceBy(["gender", "gender"])).toEqual(["gender"]);
    expect(normalizeBalanceBy([])).toEqual([]);
    expect(normalizeBalanceBy(undefined)).toEqual([]);
  });

  it("T42 bucketKeyFor bands age and marks unanswered questions", () => {
    const person: Participant = { id: "x", attributes: { age: 21 } };
    expect(bucketKeyFor(person, ["age"])).toBe(String(Math.floor(21 / AGE_BAND_YEARS)));
    expect(bucketKeyFor(person, ["gender"])).toBe(UNKNOWN_BUCKET);
    expect(bucketKeyFor(person, ["gender", "age"])).toBe(`${UNKNOWN_BUCKET}|4`);
  });
});

// ---------------------------------------------------------------------------
// Sizing by group count instead of group size
// ---------------------------------------------------------------------------

describe("createGroups with numGroups", () => {
  it("T43 makes exactly the requested number of groups", () => {
    for (const [n, numGroups] of [
      [12, 5],
      [10, 3],
      [20, 6],
      [16, 5],
      [7, 4],
      [100, 7],
    ] as const) {
      const groups = createGroups(roster(rep(n, {})), { numGroups }, makeRng(50));
      expect(groups.length, `${n} people into ${numGroups} groups`).toBe(numGroups);
      expect(groups.map((g) => g.number)).toEqual(
        Array.from({ length: numGroups }, (_, i) => i + 1),
      );
    }
  });

  /**
   * The reason numGroups must be a first-class target rather than being
   * converted by the caller. `groupSize = ceil(n / numGroups)` does not
   * round-trip, so a caller doing the conversion would quietly make the wrong
   * number of groups.
   */
  it("T44 succeeds where converting to a groupSize would not", () => {
    for (const [n, numGroups] of [
      [12, 5],
      [16, 5],
      [20, 6],
    ] as const) {
      const viaConversion = Math.ceil(n / Math.ceil(n / numGroups));
      expect(viaConversion, `${n}/${numGroups} should be a lossy conversion`).not.toBe(numGroups);

      const groups = createGroups(roster(rep(n, {})), { numGroups }, makeRng(51));
      expect(groups.length).toBe(numGroups);
    }
  });

  it("T45 still places everyone exactly once and keeps sizes within 1", () => {
    const people = roster(rep(23, {}));
    const groups = createGroups(people, { numGroups: 5 }, makeRng(52));
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
    expect(sizes(groups).reduce((a, b) => a + b, 0)).toBe(23);
  });

  it("T46 still balances attributes", () => {
    const people = roster(genders(12, 12));
    const groups = createGroups(people, { numGroups: 4, balanceBy: ["gender"] }, makeRng(53));
    expect(groups.length).toBe(4);
    expectBalanced(groups, ["gender"]);
  });

  it("T47 clamps to the roster rather than making empty groups", () => {
    const groups = createGroups(roster(rep(3, {})), { numGroups: 10 }, makeRng(54));
    expect(groups.length).toBe(3);
    expect(sizes(groups)).toEqual([1, 1, 1]);
    for (const group of groups) expect(group.members.length).toBeGreaterThan(0);
  });

  it("T48 numGroups of 1 puts everyone together", () => {
    const groups = createGroups(roster(rep(9, {})), { numGroups: 1 }, makeRng(55));
    expect(groups.length).toBe(1);
    expect(groups[0]?.members.length).toBe(9);
  });

  it("T49 an empty roster is still no groups, not n empty ones", () => {
    expect(createGroups([], { numGroups: 5 }, makeRng(56))).toEqual([]);
  });

  it("T50 is deterministic and join-order independent", () => {
    const people = roster(genders(7, 6, 2));
    const rules: Rules = { numGroups: 4, balanceBy: ["gender"] };
    expect(createGroups(people, rules, makeRng(57))).toEqual(
      createGroups(people, rules, makeRng(57)),
    );
    expect(createGroups(shuffle(people, makeRng(888)), rules, makeRng(58))).toEqual(
      createGroups(people, rules, makeRng(58)),
    );
  });

  it("T51 invalid numGroups throws", () => {
    for (const numGroups of [0, -2, 2.5, NaN, Infinity]) {
      expect(() => createGroups(roster(rep(5, {})), { numGroups }, makeRng(59))).toThrow(
        InvalidRulesError,
      );
    }
  });

  it("T52 invalid numGroups throws even with an empty roster", () => {
    expect(() => createGroups([], { numGroups: 0 }, makeRng(60))).toThrow(InvalidRulesError);
  });

  it("T53 passing both targets throws, and the type rejects it", () => {
    // @ts-expect-error exactly one of groupSize / numGroups may be given
    const both: Rules = { groupSize: 4, numGroups: 3 };
    expect(() => createGroups(roster(rep(8, {})), both, makeRng(61))).toThrow(InvalidRulesError);
  });

  it("T54 passing neither target throws, and the type rejects it", () => {
    // @ts-expect-error one of groupSize / numGroups is required
    const neither: Rules = { balanceBy: ["gender"] };
    expect(() => createGroups(roster(rep(8, {})), neither, makeRng(62))).toThrow(
      InvalidRulesError,
    );
  });

  it("T55 the two modes agree when the arithmetic is lossless", () => {
    const people = roster(genders(6, 6));
    // 12 people, size 4 -> 3 groups; asking for 3 groups directly must match.
    expect(createGroups(people, { groupSize: 4 }, makeRng(63))).toEqual(
      createGroups(people, { numGroups: 3 }, makeRng(63)),
    );
  });
});

// ---------------------------------------------------------------------------
// Prioritised criteria: spread vs cluster, and size as a rankable criterion
// ---------------------------------------------------------------------------

const cluster = (key: AttributeKey): Criterion => ({ kind: "attribute", key, mode: "cluster" });
const spreadBy = (key: AttributeKey): Criterion => ({ kind: "attribute", key, mode: "spread" });
const SIZE: Criterion = { kind: "size" };

/** Groups whose members all share the same value for `key`. */
function pureGroups(groups: Group[], key: AttributeKey): number {
  return groups.filter((g) => new Set(g.members.map((m) => bucketKeyFor(m, [key]))).size <= 1)
    .length;
}

function distinct(groups: Group[], key: AttributeKey): number[] {
  return groups.map((g) => new Set(g.members.map((m) => bucketKeyFor(m, [key]))).size);
}

describe("normalizeCriteria", () => {
  it("T56 treats an unlisted size criterion as the highest priority", () => {
    const { ordered, hardCluster } = normalizeCriteria({
      numGroups: 3,
      criteria: [spreadBy("gender")],
    });
    expect(ordered[0]).toEqual(SIZE);
    expect(hardCluster).toEqual([]);
  });

  it("T57 keeps only the highest-priority mention of an attribute", () => {
    const { ordered } = normalizeCriteria({
      numGroups: 3,
      criteria: [cluster("gender"), SIZE, spreadBy("gender")],
    });
    expect(ordered).toEqual([cluster("gender"), SIZE]);
  });

  it("T58 only a cluster ranked above size becomes a hard cluster", () => {
    expect(
      normalizeCriteria({ numGroups: 3, criteria: [cluster("gender"), SIZE] }).hardCluster,
    ).toEqual(["gender"]);
    expect(
      normalizeCriteria({ numGroups: 3, criteria: [SIZE, cluster("gender")] }).hardCluster,
    ).toEqual([]);
  });

  it("T59 a spread above size needs no special handling", () => {
    // Spreading is already compatible with even groups, so it never competes
    // with the size target and stays in `rest`.
    const { hardCluster, rest } = normalizeCriteria({
      numGroups: 3,
      criteria: [spreadBy("yearLevel"), SIZE],
    });
    expect(hardCluster).toEqual([]);
    expect(rest).toEqual([{ key: "yearLevel", mode: "spread" }]);
  });

  it("T60 legacy balanceBy is size-first then spread, unchanged", () => {
    expect(normalizeCriteria({ groupSize: 4, balanceBy: ["yearLevel", "gender"] }).ordered).toEqual(
      [SIZE, spreadBy("gender"), spreadBy("yearLevel")],
    );
  });
});

describe("createGroups with cluster criteria", () => {
  it("T61 cluster above size makes pure groups and lets sizes drift", () => {
    const groups = createGroups(
      roster(genders(6, 6)),
      { numGroups: 3, criteria: [cluster("gender"), SIZE] },
      makeRng(70),
    );
    expect(pureGroups(groups, "gender")).toBe(groups.length);
    // The whole point: ranking cluster above size gives up even sizes.
    expect(spread(sizes(groups))).toBeGreaterThan(1);
    expect(ids(groups)).toEqual(roster(genders(6, 6)).map((p) => p.id).sort());
  });

  it("T62 cluster below size keeps sizes even and mixes as few groups as possible", () => {
    const groups = createGroups(
      roster(genders(6, 6)),
      { numGroups: 3, criteria: [SIZE, cluster("gender")] },
      makeRng(71),
    );
    expect(spread(sizes(groups))).toBeLessThanOrEqual(1);
    // 12 people, 3 groups of 4, two genders: only the straddling group mixes.
    expect(pureGroups(groups, "gender")).toBe(2);
  });

  it("T63 flipping size against cluster changes the result", () => {
    const people = roster(genders(7, 5));
    const clusterFirst = createGroups(
      people,
      { numGroups: 3, criteria: [cluster("gender"), SIZE] },
      makeRng(72),
    );
    const sizeFirst = createGroups(
      people,
      { numGroups: 3, criteria: [SIZE, cluster("gender")] },
      makeRng(72),
    );
    expect(sizes(clusterFirst)).not.toEqual(sizes(sizeFirst));
    expect(pureGroups(clusterFirst, "gender")).toBeGreaterThan(
      pureGroups(sizeFirst, "gender"),
    );
  });

  /** The host's example: keep each group one gender, but mix the year levels inside it. */
  it("T64 clusters by gender while spreading year level inside each group", () => {
    const years: ParticipantAttributes[] = [1, 1, 2, 2, 3, 3].map((yearLevel) => ({
      yearLevel: yearLevel as 1 | 2 | 3,
    }));
    const people = roster(
      years.map((y) => ({ ...y, gender: "F" as const })),
      years.map((y) => ({ ...y, gender: "M" as const })),
    );

    const groups = createGroups(
      people,
      { numGroups: 4, criteria: [cluster("gender"), spreadBy("yearLevel"), SIZE] },
      makeRng(73),
    );

    expect(groups).toHaveLength(4);
    expect(pureGroups(groups, "gender")).toBe(4);
    // Each group of 3 should hold three different year levels.
    expect(distinct(groups, "yearLevel")).toEqual([3, 3, 3, 3]);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
  });

  it("T65 merges the smallest values when there are more than there are groups", () => {
    const people = roster(
      ...["a", "b", "c", "d", "e", "f"].map((major) => rep(2, { major })),
    );
    const groups = createGroups(
      people,
      { numGroups: 3, criteria: [cluster("major"), SIZE] },
      makeRng(74),
    );
    // Can't give 6 majors their own group out of 3, but everyone is still
    // placed and no group is empty.
    expect(groups).toHaveLength(3);
    expect(ids(groups)).toEqual(people.map((p) => p.id).sort());
    for (const group of groups) expect(group.members.length).toBeGreaterThan(0);
  });

  it("T66 a value with a single person still gets its own group", () => {
    const groups = createGroups(
      roster(genders(1, 1, 1)),
      { numGroups: 3, criteria: [cluster("gender"), SIZE] },
      makeRng(75),
    );
    expect(sizes(groups)).toEqual([1, 1, 1]);
    expect(pureGroups(groups, "gender")).toBe(3);
  });

  it("T67 never produces an empty group across a range of shapes", () => {
    for (const n of [1, 2, 3, 5, 9, 17, 30]) {
      for (const numGroups of [1, 2, 3, 4, 7]) {
        if (numGroups > n) continue;
        for (const criteria of [
          [cluster("gender"), SIZE],
          [SIZE, cluster("gender")],
          [cluster("gender"), spreadBy("extroversion"), SIZE],
          [spreadBy("gender"), cluster("yearLevel"), SIZE],
        ]) {
          const people = roster(
            Array.from({ length: n }, (_, i) => ({
              gender: (["M", "F", "Other"] as const)[i % 3]!,
              yearLevel: ((i % 4) + 1) as 1 | 2 | 3 | 4,
              extroversion: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
            })),
          );
          const groups = createGroups(people, { numGroups, criteria }, makeRng(76));
          const label = `n=${String(n)} numGroups=${String(numGroups)}`;
          expect(ids(groups), label).toEqual(people.map((p) => p.id).sort());
          for (const group of groups) {
            expect(group.members.length, `${label} has an empty group`).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it("T68 criteria results stay deterministic and join-order independent", () => {
    const people = roster(genders(7, 6, 2));
    const rules: Rules = {
      numGroups: 4,
      criteria: [cluster("gender"), spreadBy("extroversion"), SIZE],
    };
    expect(createGroups(people, rules, makeRng(77))).toEqual(
      createGroups(people, rules, makeRng(77)),
    );
    expect(createGroups(shuffle(people, makeRng(555)), rules, makeRng(78))).toEqual(
      createGroups(people, rules, makeRng(78)),
    );
  });

  it("T69 an empty criteria list is a plain even split", () => {
    const people = roster(genders(6, 6));
    expect(createGroups(people, { numGroups: 3, criteria: [] }, makeRng(79))).toEqual(
      createGroups(people, { numGroups: 3 }, makeRng(79)),
    );
  });

  it("T70 does not mutate the input when clustering", () => {
    const people = Object.freeze(roster(genders(6, 6, 2))) as readonly Participant[];
    const before: Participant[] = JSON.parse(JSON.stringify(people));
    createGroups(people, { numGroups: 3, criteria: [cluster("gender"), SIZE] }, makeRng(80));
    expect(people).toEqual(before);
  });
});

describe("explainGroups", () => {
  it("T71 reports outcomes in priority order", () => {
    const rules: Rules = {
      numGroups: 3,
      criteria: [cluster("gender"), SIZE, spreadBy("extroversion")],
    };
    const groups = createGroups(roster(genders(6, 6)), rules, makeRng(81));
    const outcomes = explainGroups(groups, rules);

    expect(outcomes.map((o) => (o.kind === "size" ? "size" : `${o.mode}:${o.key}`))).toEqual([
      "cluster:gender",
      "size",
      "spread:extroversion",
    ]);
  });

  it("T72 says the high-priority cluster won and size lost", () => {
    const rules: Rules = { numGroups: 3, criteria: [cluster("gender"), SIZE] };
    const groups = createGroups(roster(genders(6, 6)), rules, makeRng(82));
    const [clusterOutcome, sizeOutcome] = explainGroups(groups, rules);

    expect(clusterOutcome?.satisfied).toBe(true);
    expect(sizeOutcome?.satisfied).toBe(false);
    expect(sizeOutcome?.detail).toMatch(/apart/);
  });

  it("T73 says size won and the cluster lost when the order flips", () => {
    const rules: Rules = { numGroups: 3, criteria: [SIZE, cluster("gender")] };
    const groups = createGroups(roster(genders(6, 6)), rules, makeRng(83));
    const [sizeOutcome, clusterOutcome] = explainGroups(groups, rules);

    expect(sizeOutcome?.satisfied).toBe(true);
    expect(clusterOutcome?.satisfied).toBe(false);
    expect(clusterOutcome?.detail).toMatch(/2 of 3 groups/);
  });

  it("T74 confirms a satisfied spread", () => {
    const rules: Rules = { groupSize: 4, criteria: [SIZE, spreadBy("gender")] };
    const groups = createGroups(roster(genders(12, 12)), rules, makeRng(84));
    for (const outcome of explainGroups(groups, rules)) {
      expect(outcome.satisfied, outcome.detail).toBe(true);
    }
  });
});
