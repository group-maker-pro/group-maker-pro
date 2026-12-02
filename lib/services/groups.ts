import type { GroupingRecord } from "../domain/grouping-record";
import { err, ok, type Result } from "../domain/result";
import type { SessionCode } from "../domain/session";
import { createGroups } from "../logic/grouping";
import { mulberry32 } from "../logic/rng";
import type { ServiceDeps } from "./deps";

export type RunGroupingError = "not-found" | "forbidden" | "no-participants";

/**
 * "Create groups". May be run again: each run uses a new seed and replaces the
 * previous grouping (result pages pick it up on their next poll).
 */
export async function runGrouping(
  deps: ServiceDeps,
  code: SessionCode,
  hostKey: string | undefined,
): Promise<Result<{ groupCount: number }, RunGroupingError>> {
  const session = await deps.store.sessions.get(code);
  if (!session) return err("not-found");
  if (!hostKey || session.hostKey !== hostKey) return err("forbidden");

  // Close joining before reading the roster, so nobody joins after the list is taken.
  await deps.store.sessions.setStatus(code, "grouped");
  const people = await deps.store.participants.list(code);
  if (people.length === 0) {
    await deps.store.sessions.setStatus(code, "open");
    return err("no-participants");
  }

  const seed = Math.floor(deps.random() * 2 ** 32);
  const groups = createGroups(people, { groupSize: session.groupSize, balanceBy: session.balanceBy }, mulberry32(seed));
  const record: GroupingRecord = {
    seed,
    createdAt: deps.now().toISOString(),
    groups: groups.map((g) => ({ number: g.number, memberIds: g.members.map((m) => m.id) })),
  };
  await deps.store.groupings.save(code, record);
  return ok({ groupCount: groups.length });
}

export type MyGroupView =
  | { status: "waiting" }
  | { status: "grouped"; number: number; size: number }
  /** Groups exist but this participant is not in them (joined during the grouping run). */
  | { status: "missed" };

export async function getMyGroup(
  deps: ServiceDeps,
  code: SessionCode,
  participantId: string | undefined,
): Promise<Result<MyGroupView, "not-found">> {
  const session = await deps.store.sessions.get(code);
  if (!session) return err("not-found");
  const record = await deps.store.groupings.get(code);
  if (!record) return ok({ status: "waiting" });

  const group = participantId ? record.groups.find((g) => g.memberIds.includes(participantId)) : undefined;
  return ok(group ? { status: "grouped", number: group.number, size: group.memberIds.length } : { status: "missed" });
}
