/**
 * What gets persisted after "Create groups". Member ids only (participants are
 * stored once, elsewhere) plus the seed, so any grouping can be reproduced with
 * `createGroups(participants, rules, mulberry32(seed))`.
 */
export type GroupingRecord = {
  seed: number;
  /** ISO 8601. */
  createdAt: string;
  groups: { number: number; memberIds: string[] }[];
};
