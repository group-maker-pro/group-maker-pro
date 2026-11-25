import { describe, expect, expectTypeOf, it } from "vitest";
import {
  AGE_BAND_YEARS,
  BUCKETERS,
  bucketBy,
  bucketKeyFor,
  createGroups,
  InvalidRulesError,
  normalizeBalanceBy,
  shuffle,
  UNKNOWN_BUCKET,
  type AttributeKey,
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
