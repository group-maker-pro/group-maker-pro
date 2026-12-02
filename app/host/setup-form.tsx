"use client";
import { useActionState } from "react";
import { createSessionAction, type FormState } from "@/app/_server/actions";
import { QUESTIONS, QUESTION_KEYS } from "@/lib/domain/questions";

export function HostSetupForm() {
  const [state, action, pending] = useActionState(createSessionAction, {} as FormState);
  return (
    <form action={action} className="card">
      <label>
        <strong>People per group</strong>
        <input type="number" name="groupSize" min={2} max={50} defaultValue={4} required />
        {state.fields?.groupSize && <span className="error">{state.fields.groupSize}</span>}
      </label>
      <fieldset>
        <legend>Balance groups by</legend>
        <p className="muted">Each selected answer is spread evenly across groups. Leave empty for a random split.</p>
        {QUESTION_KEYS.map((key) => (
          <label key={key} className="option">
            <input type="checkbox" name="balanceBy" value={key} defaultChecked={key === "gender"} />
            {QUESTIONS[key].label}
          </label>
        ))}
      </fieldset>
      {state.message && <p className="error">{state.message}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Creating…" : "Create session"}
      </button>
    </form>
  );
}
