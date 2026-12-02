/**
 * The data port: everything the app needs from persistence, in domain terms.
 * Services depend on this interface only. Each adapter (memory, jsonl, later
 * Supabase) implements it and must pass the suite in ./contract.ts.
 *
 * Rules for adapters:
 *   - domain types in, domain types out; no storage shapes leak through
 *   - stored participants are narrowed with parseParticipantRecord on read
 *   - returned objects/arrays are fresh copies; callers may mutate them freely
 *   - async everywhere, even when the backing store is not
 */
import type { GroupingRecord } from "../domain/grouping-record";
import type { Participant } from "../domain/participant";
import type { Session, SessionCode, SessionStatus } from "../domain/session";

export interface SessionRepository {
  /** Throws SessionExistsError if the code is taken. */
  create(session: Session): Promise<void>;
  get(code: SessionCode): Promise<Session | null>;
  /** Throws SessionNotFoundError if there is no such session. */
  setStatus(code: SessionCode, status: SessionStatus): Promise<void>;
}

export interface ParticipantRepository {
  /** Throws SessionNotFoundError if there is no such session. */
  add(code: SessionCode, participant: Participant): Promise<void>;
  /** In join order. Empty for an unknown session. */
  list(code: SessionCode): Promise<Participant[]>;
  /** Polled every few seconds by the host screen; adapters should keep it cheap. */
  count(code: SessionCode): Promise<number>;
}

export interface GroupingRepository {
  /** Replaces any previous grouping. Throws SessionNotFoundError if there is no such session. */
  save(code: SessionCode, record: GroupingRecord): Promise<void>;
  get(code: SessionCode): Promise<GroupingRecord | null>;
}

export interface DataStore {
  sessions: SessionRepository;
  participants: ParticipantRepository;
  groupings: GroupingRepository;
}

export class SessionExistsError extends Error {
  constructor(code: SessionCode) {
    super(`Session ${code} already exists`);
    this.name = "SessionExistsError";
  }
}

export class SessionNotFoundError extends Error {
  constructor(code: SessionCode) {
    super(`Session ${code} does not exist`);
    this.name = "SessionNotFoundError";
  }
}
