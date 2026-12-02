/**
 * In-memory DataStore. For tests and quick local runs; lost on restart.
 * Round-trips everything through JSON so it behaves like a real store: no
 * shared references in or out.
 */
import type { GroupingRecord } from "../../domain/grouping-record";
import type { Participant } from "../../domain/participant";
import { isSessionCode, type Session, type SessionCode } from "../../domain/session";
import { parseParticipantRecord } from "../../logic/validation";
import { SessionExistsError, SessionNotFoundError, type DataStore } from "../ports";

type Entry = { session: Session; participants: string[]; grouping: string | null };

const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export function createMemoryStore(): DataStore {
  const entries = new Map<SessionCode, Entry>();

  const entryOf = (code: SessionCode): Entry => {
    const entry = entries.get(code);
    if (!entry) throw new SessionNotFoundError(code);
    return entry;
  };

  return {
    sessions: {
      async create(session) {
        if (!isSessionCode(session.code)) throw new Error(`Invalid session code: ${session.code}`);
        if (entries.has(session.code)) throw new SessionExistsError(session.code);
        entries.set(session.code, { session: copy(session), participants: [], grouping: null });
      },
      async get(code) {
        const entry = entries.get(code);
        return entry ? copy(entry.session) : null;
      },
      async setStatus(code, status) {
        entryOf(code).session.status = status;
      },
    },
    participants: {
      async add(code, participant) {
        entryOf(code).participants.push(JSON.stringify(participant));
      },
      async list(code) {
        const rows = entries.get(code)?.participants ?? [];
        return rows
          .map((row) => parseParticipantRecord(JSON.parse(row)))
          .filter((p): p is Participant => p !== null);
      },
      async count(code) {
        return entries.get(code)?.participants.length ?? 0;
      },
    },
    groupings: {
      async save(code, record) {
        entryOf(code).grouping = JSON.stringify(record);
      },
      async get(code) {
        const raw = entries.get(code)?.grouping;
        return raw ? (JSON.parse(raw) as GroupingRecord) : null;
      },
    },
  };
}
