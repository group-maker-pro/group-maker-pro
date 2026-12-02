import "server-only";
import { cookies } from "next/headers";
import type { SessionCode } from "@/lib/domain/session";

/** Who this browser is, per session: the host (holds hostKey) or a participant (holds their id). */
const hostCookie = (code: SessionCode) => `gmp_host_${code}`;
const participantCookie = (code: SessionCode) => `gmp_p_${code}`;

const OPTIONS = { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 } as const;

export async function getHostKey(code: SessionCode): Promise<string | undefined> {
  return (await cookies()).get(hostCookie(code))?.value;
}

export async function setHostKey(code: SessionCode, hostKey: string): Promise<void> {
  (await cookies()).set(hostCookie(code), hostKey, OPTIONS);
}

export async function getParticipantId(code: SessionCode): Promise<string | undefined> {
  return (await cookies()).get(participantCookie(code))?.value;
}

export async function setParticipantId(code: SessionCode, id: string): Promise<void> {
  (await cookies()).set(participantCookie(code), id, OPTIONS);
}
