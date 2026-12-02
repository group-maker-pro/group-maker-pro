"use client";
import { useEffect, useState } from "react";
import { pollingLiveSource, type LiveSource, type LiveTopics } from "./live-source";

const DEFAULT_POLL_MS = 2500;
/** Inlined at build time. The e2e build sets it low so tests don't wait 2.5 s per update. */
const pollMs = Number(process.env.NEXT_PUBLIC_LIVE_POLL_MS) || DEFAULT_POLL_MS;

/** The one place that picks the live-update mechanism. */
export const liveSource: LiveSource = pollingLiveSource(pollMs);

/**
 * Latest value of a topic. Starts from `initial` (server-rendered, so the page is
 * correct before hydration and without JavaScript), else undefined until the first update.
 */
export function useLive<K extends keyof LiveTopics>(
  topic: K,
  code: string,
  initial?: LiveTopics[K],
): LiveTopics[K] | undefined {
  const [value, setValue] = useState<LiveTopics[K] | undefined>(initial);
  useEffect(() => liveSource.subscribe(topic, code, setValue), [topic, code]);
  return value;
}
