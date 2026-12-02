"use server";
/**
 * Server actions: the app's writes. Each one parses the form, calls one
 * service, and maps the result to cookies / redirects / form state. No
 * business rules here.
 */
import { redirect } from "next/navigation";
import { isSessionCode } from "@/lib/domain/session";
import type { FieldErrors } from "@/lib/logic/validation";
import { runGrouping } from "@/lib/services/groups";
import { joinSession } from "@/lib/services/participants";
import { createSession } from "@/lib/services/sessions";
import { getHostKey, setHostKey, setParticipantId } from "./cookies";
import { getDeps } from "./deps";

export type FormState = {
  message?: string;
  fields?: FieldErrors;
  /** What was submitted, echoed back so the form can be re-filled: React 19 resets a
   *  form after its action runs, which would otherwise wipe every answer on one error. */
  values?: Record<string, string>;
};

export async function createSessionAction(_prev: FormState, form: FormData): Promise<FormState> {
  const result = await createSession(getDeps(), {
    groupSize: form.get("groupSize"),
    balanceBy: form.getAll("balanceBy"),
  });
  if (!result.ok) return { fields: result.error };
  await setHostKey(result.value.code, result.value.hostKey);
  redirect(`/host/${result.value.code}`);
}

/** The session code travels as a hidden `code` field rather than a bound argument:
 *  bound actions hang in Next 16's no-JS form path (a phone can submit before hydration). */
const codeOf = (form: FormData): string => String(form.get("code") ?? "");

export async function joinAction(_prev: FormState, form: FormData): Promise<FormState> {
  const code = codeOf(form);
  if (!isSessionCode(code)) return { message: "That session code doesn't exist." };
  const answers = Object.fromEntries(
    [...form.entries()].filter((e): e is [string, string] => e[0] !== "code" && typeof e[1] === "string"),
  );
  const result = await joinSession(getDeps(), code, answers);
  if (!result.ok) {
    switch (result.error.kind) {
      case "not-found":
        return { message: "That session code doesn't exist." };
      case "closed":
        return { message: "Groups have already been made for this session." };
      case "invalid":
        return { message: "Please fix the highlighted answers.", fields: result.error.fields, values: answers };
    }
  }
  await setParticipantId(code, result.value.participantId);
  redirect(`/result/${code}`);
}

export async function createGroupsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const code = codeOf(form);
  if (!isSessionCode(code)) return { message: "Unknown session." };
  const result = await runGrouping(getDeps(), code, await getHostKey(code));
  if (result.ok) return { message: `Created ${result.value.groupCount} groups.` };
  switch (result.error) {
    case "not-found":
      return { message: "Unknown session." };
    case "forbidden":
      return { message: "Only the host's browser can create groups." };
    case "no-participants":
      return { message: "Nobody has joined yet." };
  }
}
