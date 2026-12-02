import { NextResponse } from "next/server";

import { getSession } from "@/lib/data/store";
import type { SessionState } from "@/lib/types";

/**
 * GET /api/sessions/[code] — the whole session state.
 *
 * Both the host screen and the result screen poll this. Standing in for
 * Supabase Realtime, which is what the real version subscribes to instead.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const session = getSession(code);

  if (session === undefined) {
    return NextResponse.json({ error: `No session ${code.toUpperCase()}` }, { status: 404 });
  }

  const state: SessionState = {
    code: session.code,
    participants: session.participants,
    groups: session.groups,
    outcomes: session.outcomes,
    rules: session.rules,
  };
  return NextResponse.json(state, {
    // Polled state must never be cached.
    headers: { "Cache-Control": "no-store" },
  });
}
