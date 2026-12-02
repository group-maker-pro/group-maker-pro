import type {
  AttributeKey,
  Criterion,
  CriterionOutcome,
  GroupTarget,
  Participant,
} from "@/lib/logic/grouping";

/**
 * A participant as the app knows them: the pure grouping `Participant` plus a
 * display name.
 *
 * This is deliberately a structural extension rather than a change to
 * `Participant`. `createGroups` accepts it as-is and returns the *same object
 * references* in `members`, so the name rides along through grouping without
 * `lib/logic` ever knowing names exist.
 */
export type JoinedParticipant = Participant & { name: string };

/** A group as published to participants — same shape as `Group`, named members. */
export type PublishedGroup = {
  number: number;
  members: JoinedParticipant[];
};

/**
 * The host's choices. `criteria` is required here (unlike in `Rules`) because
 * the session always has a concrete answer, even if it's an empty array.
 * Order is meaningful: most important first.
 */
export type SessionRules = GroupTarget & {
  criteria: Criterion[];
};

/** Which way the host is sizing the groups. */
export type SizingMode = "size" | "count";

export type Session = {
  code: string;
  createdAt: number;
  participants: JoinedParticipant[];
  /** null until the host presses "Create groups". */
  groups: PublishedGroup[] | null;
  /**
   * Per-criterion verdict for the published groups, in priority order. Null
   * alongside `groups`. Priorities are only meaningful if the host can see
   * which ones lost.
   */
  outcomes: CriterionOutcome[] | null;
  rules: SessionRules;
};

/** What `GET /api/sessions/[code]` returns. */
export type SessionState = {
  code: string;
  participants: JoinedParticipant[];
  groups: PublishedGroup[] | null;
  outcomes: CriterionOutcome[] | null;
  rules: SessionRules;
};

/** The attributes this prototype's questionnaire actually collects. */
export const ASKED_ATTRIBUTES = [
  "gender",
  "yearLevel",
  "extroversion",
] as const satisfies readonly AttributeKey[];

export type AskedAttribute = (typeof ASKED_ATTRIBUTES)[number];

export const ATTRIBUTE_LABELS: Record<AskedAttribute, string> = {
  gender: "Gender",
  yearLevel: "Year level",
  extroversion: "Extroversion",
};

/**
 * The year-level ladder as the questionnaire words it.
 *
 * `YearLevel` in grouping.ts is a shipped union type, so this wording and that
 * union must stay in step — R2 in PLAN-grouping.md, now answered for the
 * prototype.
 */
export const YEAR_LEVELS = [
  { value: 1, label: "1st" },
  { value: 2, label: "2nd" },
  { value: 3, label: "3rd" },
  { value: 4, label: "4th" },
  { value: 5, label: "Postgrad" },
  { value: 6, label: "Staff" },
] as const;
