"use client";
import { useActionState } from "react";
import { useLive } from "@/app/_live";
import { createGroupsAction, type FormState } from "@/app/_server/actions";
import { QUESTIONS } from "@/lib/domain/questions";
import type { SessionStatusView } from "@/lib/services/sessions";

export function HostLive({ code }: { code: string }) {
  const status = useLive("status", code);
  const [state, action, pending] = useActionState(createGroupsAction, {} as FormState);

  const grouped = status?.groupCount != null;
  return (
    <div className="card">
      {status ? <LiveCount status={status} /> : <p className="muted">Loading…</p>}

      <form action={action}>
        <input type="hidden" name="code" value={code} />
        <button type="submit" disabled={pending || !status || status.count === 0}>
          {pending ? "Creating groups…" : grouped ? "Re-shuffle groups" : "Create groups"}
        </button>
      </form>
      {state.message && <p className="muted">{state.message}</p>}
    </div>
  );
}

function LiveCount({ status }: { status: SessionStatusView }) {
  return (
    <>
      <div role="status" aria-live="polite" aria-label="Participants joined">
        <div className="big-number">{status.count}</div>
        <p className="muted">
          {status.count === 1 ? "person has" : "people have"} joined · groups of {status.groupSize}
        </p>
      </div>

      {status.balanceBy.map((key) => {
        const answered = status.answered[key] ?? 0;
        if (status.count === 0 || answered === status.count) return null;
        return (
          <p key={key} className="muted">
            Only {answered} of {status.count} answered “{QUESTIONS[key].label}”. Unanswered people are balanced as
            their own group.
          </p>
        );
      })}

      {status.groupCount !== null && (
        <p role="status">{status.groupCount} groups created. Everyone's phone now shows their group.</p>
      )}
    </>
  );
}
