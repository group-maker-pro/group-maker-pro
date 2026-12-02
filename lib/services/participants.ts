import { err, ok, type Result } from "../domain/result";
import type { SessionCode } from "../domain/session";
import { parseAnswers, type FieldErrors } from "../logic/validation";
import type { ServiceDeps } from "./deps";

export type JoinError =
  | { kind: "not-found" }
  /** Groups have already been made; late joiners are turned away. */
  | { kind: "closed" }
  | { kind: "invalid"; fields: FieldErrors };

export async function joinSession(
  deps: ServiceDeps,
  code: SessionCode,
  rawAnswers: Readonly<Record<string, unknown>>,
): Promise<Result<{ participantId: string }, JoinError>> {
  const session = await deps.store.sessions.get(code);
  if (!session) return err({ kind: "not-found" });
  if (session.status !== "open") return err({ kind: "closed" });

  const answers = parseAnswers(rawAnswers);
  if (!answers.ok) return err({ kind: "invalid", fields: answers.error });

  const participantId = deps.newId();
  await deps.store.participants.add(code, { id: participantId, attributes: answers.value });
  return ok({ participantId });
}
