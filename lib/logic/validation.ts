/**
 * Narrows untrusted input into domain types. Two sources:
 *   - user input (form fields): returns a Result, because bad input is expected
 *   - stored records (any datastore): returns null / drops bad values, because a
 *     stored row must never crash the app on stage
 *
 * Driven entirely by QUESTIONS — no per-attribute code here.
 */
import type { AttributeKey, Participant, ParticipantAttributes } from "../domain/participant";
import { QUESTIONS, QUESTION_KEYS, type QuestionDef } from "../domain/questions";
import { err, ok, type Result } from "../domain/result";

export const MAX_GROUP_SIZE = 50;

export type FieldErrors = Partial<Record<string, string>>;

/** Parses one answer. `undefined` = skipped; `Error` = present but invalid. */
function parseValue<V>(def: QuestionDef<V>, raw: unknown): V | undefined | Error {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "string" && raw.trim() === "") return undefined;
  if (typeof raw !== "string" && typeof raw !== "number") return new Error("Unexpected value");

  switch (def.kind) {
    case "choice": {
      const match = def.options.find((o) => String(o.value) === String(raw).trim());
      return match ? match.value : new Error("Pick one of the options");
    }
    case "number": {
      const n = typeof raw === "number" ? raw : Number(raw.trim());
      if (!Number.isInteger(n) || n < def.min || n > def.max) {
        return new Error(`Enter a whole number from ${def.min} to ${def.max}`);
      }
      return n as V;
    }
    case "text": {
      if (typeof raw !== "string") return new Error("Expected text");
      const s = raw.trim();
      if (s.length > def.maxLength) return new Error(`At most ${def.maxLength} characters`);
      return s as V;
    }
  }
}

/** Writes `value` under `key`; the key/value correlation is guaranteed by QUESTIONS. */
function assign(attrs: ParticipantAttributes, key: AttributeKey, value: unknown): void {
  (attrs as Record<AttributeKey, unknown>)[key] = value;
}

/**
 * Questionnaire answers from the join form. Unknown keys are ignored, blank
 * answers are skipped (every question is optional).
 */
export function parseAnswers(raw: Readonly<Record<string, unknown>>): Result<ParticipantAttributes, FieldErrors> {
  const attributes: ParticipantAttributes = {};
  const errors: FieldErrors = {};
  for (const key of QUESTION_KEYS) {
    const parsed = parseValue(QUESTIONS[key] as QuestionDef<unknown>, raw[key]);
    if (parsed instanceof Error) errors[key] = parsed.message;
    else if (parsed !== undefined) assign(attributes, key, parsed);
  }
  return Object.keys(errors).length > 0 ? err(errors) : ok(attributes);
}

/**
 * A participant read back from storage. Returns null if the row is not a
 * participant at all; drops individual attribute values that no longer parse
 * (treated as unanswered rather than losing the person).
 */
export function parseParticipantRecord(raw: unknown): Participant | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { id, attributes } = raw as { id?: unknown; attributes?: unknown };
  if (typeof id !== "string" || id === "") return null;
  const source = typeof attributes === "object" && attributes !== null ? (attributes as Record<string, unknown>) : {};

  const parsed: ParticipantAttributes = {};
  for (const key of QUESTION_KEYS) {
    const value = parseValue(QUESTIONS[key] as QuestionDef<unknown>, source[key]);
    if (value !== undefined && !(value instanceof Error)) assign(parsed, key, value);
  }
  return { id, attributes: parsed };
}

/** Host-typed group size. */
export function parseGroupSize(raw: unknown): Result<number, string> {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isInteger(n) || n < 2 || n > MAX_GROUP_SIZE) {
    return err(`Group size must be a whole number from 2 to ${MAX_GROUP_SIZE}`);
  }
  return ok(n);
}

/** Host-selected balance attributes. Unknown keys are dropped, duplicates removed. */
export function parseBalanceBy(raw: readonly unknown[]): AttributeKey[] {
  const wanted = new Set(raw);
  return QUESTION_KEYS.filter((key) => wanted.has(key));
}
