/**
 * LiveSource: how pages learn that server state changed. Pages depend on this
 * port only. The MVP implementation polls; Supabase Realtime (or SSE) later is
 * a new implementation of the same interface, chosen in ./index.ts.
 */
import type { MyGroupView } from "@/lib/services/groups";
import type { SessionStatusView } from "@/lib/services/sessions";

/** What can be watched, and the value each topic delivers. */
export type LiveTopics = {
  status: SessionStatusView;
  me: MyGroupView;
};

export interface LiveSource {
  /** Calls `onChange` with the current value, then on every change. Returns an unsubscribe function. */
  subscribe<K extends keyof LiveTopics>(
    topic: K,
    code: string,
    onChange: (value: LiveTopics[K]) => void,
  ): () => void;
}

const ENDPOINTS: { [K in keyof LiveTopics]: (code: string) => string } = {
  status: (code) => `/api/sessions/${encodeURIComponent(code)}/status`,
  me: (code) => `/api/sessions/${encodeURIComponent(code)}/me`,
};

export function pollingLiveSource(intervalMs: number): LiveSource {
  return {
    subscribe(topic, code, onChange) {
      let stopped = false;
      let last: string | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const tick = async () => {
        try {
          const res = await fetch(ENDPOINTS[topic](code), { cache: "no-store" });
          if (res.ok) {
            const text = await res.text();
            if (!stopped && text !== last) {
              last = text;
              onChange(JSON.parse(text));
            }
          }
        } catch {
          // offline / server restarting: keep polling
        }
        if (!stopped) timer = setTimeout(tick, intervalMs);
      };

      void tick();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
  };
}
