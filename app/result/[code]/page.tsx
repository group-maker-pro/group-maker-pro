import { notFound, redirect } from "next/navigation";
import { getParticipantId } from "@/app/_server/cookies";
import { getDeps } from "@/app/_server/deps";
import { isSessionCode } from "@/lib/domain/session";
import { getMyGroup } from "@/lib/services/groups";
import { MyGroup } from "./my-group";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isSessionCode(code)) notFound();
  const participantId = await getParticipantId(code);
  if (!participantId) redirect(`/join/${code}`);

  // Rendered on the server too, so a reload shows the group even without JavaScript.
  const me = await getMyGroup(getDeps(), code, participantId);
  if (!me.ok) notFound();
  return <MyGroup code={code} initial={me.value} />;
}
