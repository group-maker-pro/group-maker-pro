import { NextResponse } from "next/server";
import QRCode from "qrcode";

import { joinBaseUrl } from "@/lib/data/network";

/**
 * GET /api/sessions/[code]/qr — the join URL and a QR code for it.
 *
 * Rendered server-side so the `qrcode` package (a Node build) never has to be
 * bundled for the browser.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const joinUrl = `${joinBaseUrl()}/join/${code.toUpperCase()}`;

  const dataUrl = await QRCode.toDataURL(joinUrl, {
    width: 640,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172aff", light: "#ffffffff" },
  });

  return NextResponse.json({ joinUrl, dataUrl }, { headers: { "Cache-Control": "no-store" } });
}
