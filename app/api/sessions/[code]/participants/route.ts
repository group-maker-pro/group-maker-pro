import { NextResponse } from "next/server";

import type {
  Extroversion,
  Gender,
  ParticipantAttributes,
  YearLevel,
} from "@/lib/logic/grouping";
import { addParticipant, getSession } from "@/lib/data/store";

const GENDERS: readonly Gender[] = ["M", "F", "Other"];

function asGender(value: unknown): Gender | undefined {
  return typeof value === "string" && (GENDERS as readonly string[]).includes(value)
    ? (value as Gender)
    : undefined;
}

/** Integer in [min, max], or undefined. Both ladders are small closed unions. */
function asLevel(value: unknown, max: number): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= max
    ? value
    : undefined;
}

/**
 * POST /api/sessions/[code]/participants — a phone submits the questionnaire.
 *
 * Narrowing happens here because `validation.ts` doesn't exist yet; in the real
 * build this is its job (R3 in PLAN-grouping.md). Unrecognised answers are
 * dropped rather than rejected — grouping treats a missing value as its own
 * bucket, so a partial answer still groups fine.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  if (getSession(code) === undefined) {
    return NextResponse.json({ error: `No session ${code.toUpperCase()}` }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  const raw = (body ?? {}) as Record<string, unknown>;
  const name = typeof raw["name"] === "string" ? raw["name"].trim() : "";
  if (name.length === 0) {
    return NextResponse.json({ error: "A name is required" }, { status: 400 });
  }

  // Built up conditionally: `exactOptionalPropertyTypes` forbids assigning an
  // explicit undefined to an optional key.
  const attributes: ParticipantAttributes = {};
  const gender = asGender(raw["gender"]);
  if (gender !== undefined) attributes.gender = gender;
  const extroversion = asLevel(raw["extroversion"], 5);
  if (extroversion !== undefined) attributes.extroversion = extroversion as Extroversion;
  const yearLevel = asLevel(raw["yearLevel"], 6);
  if (yearLevel !== undefined) attributes.yearLevel = yearLevel as YearLevel;

  const participant = addParticipant(code, name.slice(0, 40), attributes);
  if (participant === undefined) {
    return NextResponse.json({ error: `No session ${code.toUpperCase()}` }, { status: 404 });
  }

  return NextResponse.json({ participant }, { status: 201 });
}
