"use client";

import type { Extroversion, Gender, YearLevel } from "@/lib/logic/grouping";
import { YEAR_LEVELS, type JoinedParticipant } from "@/lib/types";

const GENDER_LABELS: Record<Gender, string> = {
  M: "M",
  F: "F",
  Other: "Other",
};

const EXTROVERSION_LEVELS = 5;

/**
 * Every attribute is optional — a participant can skip a question — so each of
 * these renders a visible "not said" rather than nothing. A blank would be
 * indistinguishable from a rendering bug, and the host needs to know an answer
 * is genuinely missing (those people form their own balancing bucket).
 */

function GenderTag({ gender }: { gender: Gender | undefined }) {
  if (gender === undefined) {
    return <span className="tag tag-unknown">no gender</span>;
  }
  return <span className={`tag tag-gender-${gender}`}>{GENDER_LABELS[gender]}</span>;
}

/** A 5-segment meter: scannable down a column of names, which a bare number is not. */
function ExtroversionMeter({ level }: { level: Extroversion | undefined }) {
  if (level === undefined) {
    return <span className="tag tag-unknown">no answer</span>;
  }

  return (
    <span
      className="meter"
      role="img"
      aria-label={`Extroversion ${String(level)} of ${String(EXTROVERSION_LEVELS)}`}
      title={
        level <= 2
          ? `Extroversion ${String(level)}/5 — more introverted`
          : level >= 4
            ? `Extroversion ${String(level)}/5 — more extroverted`
            : `Extroversion ${String(level)}/5 — in the middle`
      }
    >
      {Array.from({ length: EXTROVERSION_LEVELS }, (_, i) => (
        <i key={i} className={i < level ? "on" : undefined} />
      ))}
    </span>
  );
}

function YearLevelTag({ year }: { year: YearLevel | undefined }) {
  if (year === undefined) {
    return <span className="tag tag-unknown">no year</span>;
  }
  const label = YEAR_LEVELS.find((option) => option.value === year)?.label ?? String(year);
  return (
    <span className="tag tag-year" title={`Year level: ${label}`}>
      {label}
    </span>
  );
}

/** One person's answers, for the host's eyes. */
export function ParticipantTags({ person }: { person: JoinedParticipant }) {
  return (
    <span className="tags">
      <GenderTag gender={person.attributes.gender} />
      <YearLevelTag year={person.attributes.yearLevel} />
      <ExtroversionMeter level={person.attributes.extroversion} />
    </span>
  );
}

/**
 * A one-line tally so the host can eyeball whether a group is actually balanced
 * without counting names: `4 people · 2F 1M 1 Other · extroversion avg 3.3`.
 */
export function GroupTally({ members }: { members: readonly JoinedParticipant[] }) {
  const genders = new Map<string, number>();
  for (const member of members) {
    const key = member.attributes.gender ?? "not said";
    genders.set(key, (genders.get(key) ?? 0) + 1);
  }

  const answered = members
    .map((m) => m.attributes.extroversion)
    .filter((level): level is Extroversion => level !== undefined);
  const mean =
    answered.length === 0
      ? null
      : answered.reduce((sum, level) => sum + level, 0) / answered.length;

  const genderSummary = [...genders.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, count]) => (key === "not said" ? `${String(count)} not said` : `${String(count)}${key}`))
    .join(" ");

  return (
    <p className="tally">
      {members.length} {members.length === 1 ? "person" : "people"}
      {genderSummary.length > 0 && <> · {genderSummary}</>}
      {mean !== null && <> · extroversion avg {mean.toFixed(1)}</>}
    </p>
  );
}
