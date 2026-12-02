"use client";

import { useEffect, useState } from "react";

import { getSessionState } from "@/lib/data/client";
import type { SessionState } from "@/lib/types";

const POLL_MS = 2000;

/**
 * Polls session state on an interval.
 *
 * Polling is the prototype stand-in for Supabase Realtime — when the data layer
 * moves, this hook becomes a subscription and no page changes.
 */
export function useSessionState(code: string): {
  state: SessionState | null;
  error: string | null;
  refresh: () => void;
} {
  const [state, setState] = useState<SessionState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const tick = async () => {
      try {
        const next = await getSessionState(code);
        if (cancelled) return;
        setState(next);
        setError(null);
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Could not reach the server");
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [code, nonce]);

  return { state, error, refresh: () => setNonce((n) => n + 1) };
}
