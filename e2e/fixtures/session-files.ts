import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { GroupingRecord } from "../../lib/domain/grouping-record";
import type { Participant } from "../../lib/domain/participant";
import type { Session } from "../../lib/domain/session";
import { DATA_DIR } from "../env";

export type StoredSession = {
  session: Session;
  /** Raw lines of participants.jsonl, to check that every one parses. */
  participantLines: string[];
  participants: Participant[];
  grouping: GroupingRecord | null;
};

async function readOptional(path: string): Promise<string | null> {
  try {
    return await readFile(path, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

/** What the server actually stored for a session (the JSONL adapter's files). */
export async function readSession(code: string): Promise<StoredSession> {
  const dir = join(DATA_DIR, "sessions", code);
  const session = JSON.parse((await readOptional(join(dir, "session.json"))) ?? "null") as Session;
  if (!session) throw new Error(`No stored session ${code}`);
  const participantLines = ((await readOptional(join(dir, "participants.jsonl"))) ?? "")
    .split("\n")
    .filter((l) => l !== "");
  const groupingText = await readOptional(join(dir, "grouping.json"));
  return {
    session,
    participantLines,
    participants: participantLines.map((l) => JSON.parse(l) as Participant),
    grouping: groupingText ? (JSON.parse(groupingText) as GroupingRecord) : null,
  };
}

/** Group number of `participantId` in a stored grouping, or undefined. */
export function groupOf(grouping: GroupingRecord, participantId: string): number | undefined {
  return grouping.groups.find((g) => g.memberIds.includes(participantId))?.number;
}
