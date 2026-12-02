import { notFound, redirect } from "next/navigation";
import { getParticipantId } from "@/app/_server/cookies";
import { isSessionCode } from "@/lib/domain/session";
import { MyGroup } from "./my-group";

export const dynamic = "force-dynamic";

export default async function ResultPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isSessionCode(code)) notFound();
  if (!(await getParticipantId(code))) redirect(`/join/${code}`);
  return <MyGroup code={code} />;
}
