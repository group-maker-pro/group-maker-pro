"use client";
import { useActionState } from "react";
import { joinAction, type FormState } from "@/app/_server/actions";
import type { AttributeKey } from "@/lib/domain/participant";
import { QUESTIONS, QUESTION_KEYS, type QuestionDef } from "@/lib/domain/questions";

/** Renders one question from its definition. New questions need no changes here. */
type QuestionProps = {
  name: AttributeKey;
  def: QuestionDef<unknown>;
  error: string | undefined;
  /** Previously submitted answer, restored after a server-side error. */
  value: string | undefined;
};

function Question({ name, def, error, value }: QuestionProps) {
  const errorText = error && <span className="error">{error}</span>;
  switch (def.kind) {
    case "choice":
      return (
        <fieldset>
          <legend>{def.label}</legend>
          {def.options.map((o) => (
            <label key={String(o.value)} className="option">
              <input type="radio" name={name} value={String(o.value)} defaultChecked={value === String(o.value)} />
              {o.label}
            </label>
          ))}
          {errorText}
        </fieldset>
      );
    case "number":
      return (
        <label>
          <strong>{def.label}</strong>
          <input
            type="number"
            name={name}
            min={def.min}
            max={def.max}
            inputMode="numeric"
            defaultValue={value ?? ""}
          />
          {errorText}
        </label>
      );
    case "text":
      return (
        <label>
          <strong>{def.label}</strong>
          <input type="text" name={name} maxLength={def.maxLength} defaultValue={value ?? ""} />
          {errorText}
        </label>
      );
  }
}

export function JoinForm({ code }: { code: string }) {
  const [state, action, pending] = useActionState(joinAction, {} as FormState);
  return (
    <form action={action}>
      <input type="hidden" name="code" value={code} />
      {QUESTION_KEYS.map((key) => (
        <Question
          key={key}
          name={key}
          def={QUESTIONS[key] as QuestionDef<unknown>}
          error={state.fields?.[key]}
          value={state.values?.[key]}
        />
      ))}
      {state.message && <p className="error">{state.message}</p>}
      <button type="submit" disabled={pending}>
        {pending ? "Joining…" : "Join"}
      </button>
    </form>
  );
}
