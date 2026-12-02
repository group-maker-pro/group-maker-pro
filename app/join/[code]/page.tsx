import { notFound, redirect } from "next/navigation";
import { getParticipantId } from "@/app/_server/cookies";
import { getDeps } from "@/app/_server/deps";
import { isSessionCode } from "@/lib/domain/session";
import { getSessionStatus } from "@/lib/services/sessions";
import { JoinForm } from "./join-form";

export const dynamic = "force-dynamic";

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isSessionCode(code)) notFound();
  if (await getParticipantId(code)) redirect(`/result/${code}`);

  const session = await getSessionStatus(getDeps(), code);
  if (!session.ok) notFound();
  if (session.value.status !== "open") {
    return (
      <>
        <h1>Too late</h1>
        <p className="muted">Groups have already been made for this session. Ask the host.</p>
      </>
    );
  }

  return (
    <>
      <h1>Join session</h1>
      <p className="muted">All questions are optional.</p>
      <JoinForm code={code} />
    </>
  );
}
