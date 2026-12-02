/**
 * Participant domain types. Used by every layer, so they live here rather than
 * in any one of them. Depends on nothing.
 */

export type Gender = "M" | "F" | "Other";

/** Likert 1–5, 1 = most introverted. */
export type Extroversion = 1 | 2 | 3 | 4 | 5;

/** 1–4 undergrad, 5 = postgrad, 6 = staff/other. */
export type YearLevel = 1 | 2 | 3 | 4 | 5 | 6;

/**
 * Everything the questionnaire can ask. Every key is optional: a participant
 * may skip a question, and a question added mid-event leaves earlier rows
 * without it.
 *
 * TO ADD AN ATTRIBUTE:
 *   1. add the key here
 *   2. add its entry to BUCKETERS in lib/logic/grouping.ts   (compiler-enforced)
 *   3. add its entry to QUESTIONS in lib/domain/questions.ts (compiler-enforced)
 * The join form and validation are both driven by QUESTIONS, so nothing else changes.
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
