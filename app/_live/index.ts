"use client";
import { useEffect, useState } from "react";
import { pollingLiveSource, type LiveSource, type LiveTopics } from "./live-source";

/** The one place that picks the live-update mechanism. */
export const liveSource: LiveSource = pollingLiveSource(2500);

/** Latest value of a topic, or undefined until the first one arrives. */
export function useLive<K extends keyof LiveTopics>(topic: K, code: string): LiveTopics[K] | undefined {
  const [value, setValue] = useState<LiveTopics[K]>();
  useEffect(() => liveSource.subscribe(topic, code, setValue), [topic, code]);
  return value;
}
