import { NextResponse } from "next/server";

import { createSession } from "@/lib/data/store";

/** POST /api/sessions — host starts a new event. */
export function POST() {
  const session = createSession();
  return NextResponse.json({ code: session.code, rules: session.rules }, { status: 201 });
}
