import { getParticipantId } from "@/app/_server/cookies";
import { getDeps } from "@/app/_server/deps";
import { isSessionCode } from "@/lib/domain/session";
import { getMyGroup } from "@/lib/services/groups";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isSessionCode(code)) return Response.json({ error: "not-found" }, { status: 404 });
  const result = await getMyGroup(getDeps(), code, await getParticipantId(code));
  if (!result.ok) return Response.json({ error: result.error }, { status: 404 });
  return Response.json(result.value);
}
