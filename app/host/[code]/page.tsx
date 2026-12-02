import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { getHostKey } from "@/app/_server/cookies";
import { getDeps } from "@/app/_server/deps";
import { isSessionCode } from "@/lib/domain/session";
import { getSessionStatus, isHost } from "@/lib/services/sessions";
import { HostLive } from "./host-live";

export const dynamic = "force-dynamic";

/** PUBLIC_BASE_URL (e.g. http://192.168.1.20:3000) if set, else the address this page was requested on. */
async function baseUrl(): Promise<string> {
  if (process.env.PUBLIC_BASE_URL) return process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}

export default async function HostSessionPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!isSessionCode(code)) notFound();
  const deps = getDeps();
  if (!(await getSessionStatus(deps, code)).ok) notFound();
  if (!(await isHost(deps, code, await getHostKey(code)))) {
    return (
      <>
        <h1>Not the host</h1>
        <p className="muted">Only the browser that created this session can run it.</p>
      </>
    );
  }

  const joinUrl = `${await baseUrl()}/join/${code}`;
  const qrSvg = await QRCode.toString(joinUrl, { type: "svg", margin: 1 });

  return (
    <>
      <h1>Scan to join</h1>
      <div className="card">
        <div className="qr" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        <p>
          or go to <a href={joinUrl}>{joinUrl}</a>
        </p>
        <p>
          Code: <span className="code">{code}</span>
        </p>
      </div>
      <HostLive code={code} />
    </>
  );
}
