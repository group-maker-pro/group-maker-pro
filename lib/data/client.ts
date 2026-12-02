/**
 * Browser-side wrappers over the API routes. The UI never calls `fetch`
 * directly, so moving to Supabase is a change here and in `store.ts` only.
 */

import type { ParticipantAttributes } from "@/lib/logic/grouping";
import type { JoinedParticipant, PublishedGroup, SessionRules, SessionState } from "@/lib/types";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  // `headers` is spread in rather than set to undefined: exactOptionalPropertyTypes
  // rejects an explicit undefined on RequestInit's optional keys.
  const response = await fetch(url, {
    ...init,
    ...(init?.body === undefined ? {} : { headers: { "Content-Type": "application/json" } }),
  });

  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${String(response.status)})`);
  }
  return (await response.json()) as T;
}

export function createSession(): Promise<{ code: string; rules: SessionRules }> {
  return request("/api/sessions", { method: "POST" });
}

export function getSessionState(code: string): Promise<SessionState> {
  return request(`/api/sessions/${code}`);
}

export function getQrCode(code: string): Promise<{ joinUrl: string; dataUrl: string }> {
  return request(`/api/sessions/${code}/qr`);
}

export function joinSession(
  code: string,
  name: string,
  attributes: ParticipantAttributes,
): Promise<{ participant: JoinedParticipant }> {
  return request(`/api/sessions/${code}/participants`, {
    method: "POST",
    body: JSON.stringify({ name, ...attributes }),
  });
}

export function createGroupsFor(
  code: string,
  rules: SessionRules,
): Promise<{ groups: PublishedGroup[] }> {
  return request(`/api/sessions/${code}/groups`, {
    method: "POST",
    body: JSON.stringify(rules),
  });
}

// --- Local identity -------------------------------------------------------
// Who am I in this session? No auth in the prototype, so the participant id
// lives in localStorage, keyed by session code.

const key = (code: string) => `group-maker:${code.toUpperCase()}`;

export function rememberMe(code: string, participantId: string): void {
  window.localStorage.setItem(key(code), participantId);
}

export function recallMe(code: string): string | null {
  return window.localStorage.getItem(key(code));
}
