import { SessionExistsError } from "../data/ports";
import type { AttributeKey } from "../domain/participant";
import { err, ok, type Result } from "../domain/result";
import {
  SESSION_CODE_ALPHABET,
  SESSION_CODE_LENGTH,
  type SessionCode,
  type SessionStatus,
} from "../domain/session";
import { parseBalanceBy, parseGroupSize } from "../logic/validation";
import type { ServiceDeps } from "./deps";

const MAX_CODE_ATTEMPTS = 10;

function generateCode(random: () => number): SessionCode {
  let code = "";
  for (let i = 0; i < SESSION_CODE_LENGTH; i++) {
    code += SESSION_CODE_ALPHABET[Math.floor(random() * SESSION_CODE_ALPHABET.length)];
  }
  return code;
}

export type CreateSessionInput = { groupSize: unknown; balanceBy: readonly unknown[] };
export type CreateSessionError = { groupSize: string };

export async function createSession(
  deps: ServiceDeps,
  input: CreateSessionInput,
): Promise<Result<{ code: SessionCode; hostKey: string }, CreateSessionError>> {
  const groupSize = parseGroupSize(input.groupSize);
  if (!groupSize.ok) return err({ groupSize: groupSize.error });

  const hostKey = deps.newId();
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
    const code = generateCode(deps.random);
    try {
      await deps.store.sessions.create({
        code,
        createdAt: deps.now().toISOString(),
        hostKey,
        status: "open",
        groupSize: groupSize.value,
        balanceBy: parseBalanceBy(input.balanceBy),
      });
      return ok({ code, hostKey });
    } catch (e) {
      if (!(e instanceof SessionExistsError)) throw e;
    }
  }
  throw new Error(`Could not find a free session code after ${MAX_CODE_ATTEMPTS} attempts`);
}

export type SessionStatusView = {
  status: SessionStatus;
  count: number;
  groupSize: number;
  balanceBy: AttributeKey[];
  /** How many participants answered each balance attribute (for the "only N answered" hint). */
  answered: Partial<Record<AttributeKey, number>>;
  /** Null until "Create groups" has run. */
  groupCount: number | null;
};

export async function getSessionStatus(
  deps: ServiceDeps,
  code: SessionCode,
): Promise<Result<SessionStatusView, "not-found">> {
  const session = await deps.store.sessions.get(code);
  if (!session) return err("not-found");
  const [people, grouping] = await Promise.all([
    deps.store.participants.list(code),
    deps.store.groupings.get(code),
  ]);

  const answered: Partial<Record<AttributeKey, number>> = {};
  for (const key of session.balanceBy) {
    answered[key] = people.filter((p) => p.attributes[key] !== undefined).length;
  }
  return ok({
    status: session.status,
    count: people.length,
    groupSize: session.groupSize,
    balanceBy: session.balanceBy,
    answered,
    groupCount: grouping ? grouping.groups.length : null,
  });
}

/** True if `hostKey` belongs to the session. */
export async function isHost(deps: ServiceDeps, code: SessionCode, hostKey: string | undefined): Promise<boolean> {
  if (!hostKey) return false;
  const session = await deps.store.sessions.get(code);
  return session !== null && session.hostKey === hostKey;
}
