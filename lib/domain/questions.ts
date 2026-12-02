import type { AttributeKey, ParticipantAttributes } from "./participant";

/**
 * One definition per questionnaire question. The join form renders from it and
 * lib/logic/validation.ts checks answers against it, so a question is described
 * in exactly one place.
 *
 * `number` and `text` kinds are only allowed for attributes whose type is a
 * plain `number` / `string`; a literal union (Gender, Extroversion, …) must be
 * a `choice`, so the options always match the type.
 */
export type QuestionDef<V> = { label: string } & (
  | { kind: "choice"; options: readonly { value: V; label: string }[] }
  | (number extends V ? { kind: "number"; min: number; max: number } : never)
  | (string extends V ? { kind: "text"; maxLength: number } : never)
);

export type Questions = {
  [K in AttributeKey]: QuestionDef<NonNullable<ParticipantAttributes[K]>>;
};

/** Mapped over AttributeKey: a new attribute without a question is a compile error.
 *  Declaration order is the order the form shows the questions in. */
export const QUESTIONS: Questions = {
  gender: {
    label: "Gender",
    kind: "choice",
    options: [
      { value: "F", label: "Female" },
      { value: "M", label: "Male" },
      { value: "Other", label: "Other / prefer to self-describe" },
    ],
  },
  // R2: ladder wording still to be confirmed against the final questionnaire.
  extroversion: {
    label: "How outgoing are you? (1 = very reserved, 5 = very outgoing)",
    kind: "choice",
    options: [
      { value: 1, label: "1" },
      { value: 2, label: "2" },
      { value: 3, label: "3" },
      { value: 4, label: "4" },
      { value: 5, label: "5" },
    ],
  },
  yearLevel: {
    label: "Year level",
    kind: "choice",
    options: [
      { value: 1, label: "1st year" },
      { value: 2, label: "2nd year" },
      { value: 3, label: "3rd year" },
      { value: 4, label: "4th year" },
      { value: 5, label: "Postgrad" },
      { value: 6, label: "Staff / other" },
    ],
  },
  age: { label: "Age", kind: "number", min: 10, max: 120 },
  major: { label: "Major / field of study", kind: "text", maxLength: 80 },
};

export const QUESTION_KEYS = Object.keys(QUESTIONS) as AttributeKey[];
