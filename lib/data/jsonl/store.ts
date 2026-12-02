/**
 * Plain-text DataStore (the MVP's datastore).
 *
 *   <dataDir>/sessions/<code>/session.json        rewritten atomically
 *   <dataDir>/sessions/<code>/participants.jsonl  append-only, one participant per line
 *   <dataDir>/sessions/<code>/grouping.json       rewritten atomically
 *
 * Every file is human-readable; `cat` is the admin UI. Single process only.
 */
import { join } from "node:path";
import type { GroupingRecord } from "../../domain/grouping-record";
import type { Participant } from "../../domain/participant";
import { isSessionCode, type Session, type SessionCode } from "../../domain/session";
import { parseParticipantRecord } from "../../logic/validation";
import { SessionExistsError, SessionNotFoundError, type DataStore } from "../ports";
import { appendJsonLine, createDirExclusive, readJson, readJsonLines, withLock, writeJsonAtomic } from "./files";

export function createJsonlStore(dataDir: string): DataStore {
  /** Null for anything that is not a well-formed code, so no input ever reaches a path unchecked. */
  const dirOf = (code: SessionCode): string | null =>
    isSessionCode(code) ? join(dataDir, "sessions", code) : null;

  const paths = (code: SessionCode) => {
    const dir = dirOf(code);
    if (dir === null) return null;
    return {
      dir,
      session: join(dir, "session.json"),
      participants: join(dir, "participants.jsonl"),
      grouping: join(dir, "grouping.json"),
    };
  };

  const readSession = async (code: SessionCode): Promise<Session | null> => {
    const p = paths(code);
    return p ? ((await readJson(p.session)) as Session | null) : null;
  };

  /** Paths of an existing session, or SessionNotFoundError. */
  const existing = async (code: SessionCode) => {
    const p = paths(code);
    if (p === null || (await readSession(code)) === null) throw new SessionNotFoundError(code);
    return p;
  };

  const list = async (code: SessionCode): Promise<Participant[]> => {
    const p = paths(code);
    if (p === null) return [];
    return (await readJsonLines(p.participants))
      .map(parseParticipantRecord)
      .filter((x): x is Participant => x !== null);
  };

  return {
    sessions: {
      async create(session) {
        const p = paths(session.code);
        if (p === null) throw new Error(`Invalid session code: ${session.code}`);
        if (!(await createDirExclusive(p.dir))) throw new SessionExistsError(session.code);
        await withLock(p.session, () => writeJsonAtomic(p.session, session));
      },
      get: readSession,
      async setStatus(code, status) {
        const p = await existing(code);
        await withLock(p.session, async () => {
          const current = (await readJson(p.session)) as Session;
          await writeJsonAtomic(p.session, { ...current, status });
        });
      },
    },
    participants: {
      async add(code, participant) {
        const p = await existing(code);
        await withLock(p.participants, () => appendJsonLine(p.participants, participant));
      },
      list,
      async count(code) {
        return (await list(code)).length;
      },
    },
    groupings: {
      async save(code, record) {
        const p = await existing(code);
        await withLock(p.grouping, () => writeJsonAtomic(p.grouping, record));
      },
      async get(code) {
        const p = paths(code);
        return p ? ((await readJson(p.grouping)) as GroupingRecord | null) : null;
      },
    },
  };
}
