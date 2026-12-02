import { NextResponse } from "next/server";

import {
  InvalidRulesError,
  type AttributeKey,
  type Criterion,
  type CriterionMode,
} from "@/lib/logic/grouping";
import { getSession, publishGroups } from "@/lib/data/store";
import { ASKED_ATTRIBUTES, type SessionRules } from "@/lib/types";

const MODES: readonly CriterionMode[] = ["spread", "cluster"];

/**
 * Narrows the criteria list, **preserving order** — order is the priority and
 * is the whole point of the field, so this must never sort or reorder.
 *
 * Anything unrecognised is dropped rather than rejected: a stale client sending
 * an attribute this build doesn't ask about should still get groups.
 */
function asCriteria(value: unknown): Criterion[] {
  if (!Array.isArray(value)) return [];
  const asked: readonly string[] = ASKED_ATTRIBUTES;

  return value.flatMap((entry): Criterion[] => {
    if (entry === null || typeof entry !== "object") return [];
    const raw = entry as Record<string, unknown>;

    if (raw["kind"] === "size") return [{ kind: "size" }];
    if (raw["kind"] !== "attribute") return [];

    const key = raw["key"];
    const mode = raw["mode"];
    if (typeof key !== "string" || !asked.includes(key)) return [];
    if (typeof mode !== "string" || !(MODES as readonly string[]).includes(mode)) return [];

    return [{ kind: "attribute", key: key as AttributeKey, mode: mode as CriterionMode }];
  });
}

/** POST /api/sessions/[code]/groups — the host presses "Create groups". */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;

  const session = getSession(code);
  if (session === undefined) {
    return NextResponse.json({ error: `No session ${code.toUpperCase()}` }, { status: 404 });
  }
  if (session.participants.length === 0) {
    return NextResponse.json({ error: "No one has joined yet" }, { status: 409 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body" }, { status: 400 });
  }

  const raw = (body ?? {}) as Record<string, unknown>;
  const criteria = asCriteria(raw["criteria"]);

  // Exactly one of the two sizing targets. The union in `GroupTarget` enforces
  // this at compile time, but this body is untyped JSON, so it is re-checked
  // here to produce a 400 rather than letting an odd shape through.
  const hasSize = raw["groupSize"] !== undefined && raw["groupSize"] !== null;
  const hasCount = raw["numGroups"] !== undefined && raw["numGroups"] !== null;

  if (hasSize === hasCount) {
    return NextResponse.json(
      { error: "Pass either groupSize or numGroups, not both and not neither" },
      { status: 400 },
    );
  }

  const target: SessionRules = hasCount
    ? { numGroups: Number(raw["numGroups"]), criteria }
    : { groupSize: Number(raw["groupSize"]), criteria };

  try {
    const groups = publishGroups(code, target);
    return NextResponse.json({ groups });
  } catch (error) {
    // The host's number input can produce a 0 or a blank, and validation.ts
    // (which would normally catch this first) isn't built yet.
    if (error instanceof InvalidRulesError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
