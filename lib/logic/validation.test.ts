import { describe, expect, it } from "vitest";
import { QUESTIONS, QUESTION_KEYS } from "../domain/questions";
import { BUCKETERS } from "./grouping";
import { MAX_GROUP_SIZE, parseAnswers, parseBalanceBy, parseGroupSize, parseParticipantRecord } from "./validation";

describe("QUESTIONS registry", () => {
  it("has a question for every attribute that grouping knows how to bucket", () => {
    expect([...QUESTION_KEYS].sort()).toEqual(Object.keys(BUCKETERS).sort());
  });

  it("choice options are unique per question", () => {
    for (const key of QUESTION_KEYS) {
      const def = QUESTIONS[key];
      if (def.kind !== "choice") continue;
      const values = def.options.map((o) => String(o.value));
      expect(new Set(values).size, key).toBe(values.length);
    }
  });
});

describe("parseAnswers", () => {
  it("parses form strings into typed attributes", () => {
    const result = parseAnswers({ gender: "F", extroversion: "3", yearLevel: "2", age: "21", major: "  CS " });
    expect(result).toEqual({
      ok: true,
      value: { gender: "F", extroversion: 3, yearLevel: 2, age: 21, major: "CS" },
    });
  });

  it("treats blank and missing answers as skipped", () => {
    expect(parseAnswers({ gender: "", age: "   " })).toEqual({ ok: true, value: {} });
  });

  it("ignores unknown keys", () => {
    expect(parseAnswers({ favouriteColour: "blue", gender: "M" })).toEqual({ ok: true, value: { gender: "M" } });
  });

  it("reports every invalid field", () => {
    const result = parseAnswers({ gender: "male", extroversion: "7", age: "20.5", major: "x".repeat(81) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.error).sort()).toEqual(["age", "extroversion", "gender", "major"]);
  });

  it.each([
    ["9", false],
    ["10", true],
    ["120", true],
    ["121", false],
    ["abc", false],
  ])("age %s valid: %s", (age, valid) => {
    expect(parseAnswers({ age }).ok).toBe(valid);
  });
});

describe("parseParticipantRecord", () => {
  it("accepts a stored participant with typed values", () => {
    const row = { id: "a", attributes: { gender: "F", extroversion: 3, age: 21 } };
    expect(parseParticipantRecord(row)).toEqual(row);
  });

  it("rejects rows without a usable id", () => {
    expect(parseParticipantRecord(null)).toBeNull();
    expect(parseParticipantRecord("a")).toBeNull();
    expect(parseParticipantRecord({ attributes: {} })).toBeNull();
    expect(parseParticipantRecord({ id: "", attributes: {} })).toBeNull();
  });

  it("drops invalid values and unknown keys but keeps the person", () => {
    const row = { id: "a", attributes: { gender: "male", extroversion: 7, age: -3, shoeSize: 9, major: "Art" } };
    expect(parseParticipantRecord(row)).toEqual({ id: "a", attributes: { major: "Art" } });
  });

  it("treats missing attributes as none", () => {
    expect(parseParticipantRecord({ id: "a" })).toEqual({ id: "a", attributes: {} });
  });
});

describe("parseGroupSize", () => {
  it.each([2, 4, "5", MAX_GROUP_SIZE])("accepts %s", (raw) => {
    expect(parseGroupSize(raw).ok).toBe(true);
  });

  it.each([0, 1, -2, 2.5, "", "abc", NaN, Infinity, MAX_GROUP_SIZE + 1, null])("rejects %s", (raw) => {
    expect(parseGroupSize(raw).ok).toBe(false);
  });
});

describe("parseBalanceBy", () => {
  it("keeps known keys, drops unknown and duplicates, canonical order", () => {
    expect(parseBalanceBy(["yearLevel", "nope", "gender", "gender"])).toEqual(["gender", "yearLevel"]);
  });
});
