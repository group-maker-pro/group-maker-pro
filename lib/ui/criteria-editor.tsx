"use client";

import type { Criterion, CriterionMode, CriterionOutcome } from "@/lib/logic/grouping";
import { ASKED_ATTRIBUTES, ATTRIBUTE_LABELS, type AskedAttribute } from "@/lib/types";

/** Every criterion the host can rank, in a stable default order. */
export function defaultCriteria(): Criterion[] {
  return [
    { kind: "size" },
    ...ASKED_ATTRIBUTES.map(
      (key): Criterion => ({ kind: "attribute", key, mode: "spread" }),
    ),
  ];
}

function labelFor(criterion: Criterion): string {
  return criterion.kind === "size"
    ? "Group size"
    : ATTRIBUTE_LABELS[criterion.key as AskedAttribute];
}

function keyFor(criterion: Criterion): string {
  return criterion.kind === "size" ? "size" : `attribute:${criterion.key}`;
}

const MODE_LABELS: Record<CriterionMode, string> = {
  spread: "Spread evenly",
  cluster: "Group together",
};

/**
 * An ordered, enable-able list of criteria.
 *
 * `active` is ordered — index 0 is the highest priority — so the list itself is
 * the input. `inactive` holds the rest so they can be switched back on without
 * losing the set of things the host can choose from.
 */
export function CriteriaEditor({
  active,
  inactive,
  onChange,
  disabled,
}: {
  active: Criterion[];
  inactive: Criterion[];
  onChange: (next: { active: Criterion[]; inactive: Criterion[] }) => void;
  disabled?: boolean;
}) {
  const move = (index: number, delta: number) => {
    const next = [...active];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    const moved = next[index]!;
    next[index] = next[target]!;
    next[target] = moved;
    onChange({ active: next, inactive });
  };

  const setMode = (index: number, mode: CriterionMode) => {
    const next = [...active];
    const criterion = next[index];
    if (criterion === undefined || criterion.kind !== "attribute") return;
    next[index] = { ...criterion, mode };
    onChange({ active: next, inactive });
  };

  const remove = (index: number) => {
    const criterion = active[index];
    if (criterion === undefined) return;
    onChange({
      active: active.filter((_, i) => i !== index),
      inactive: [...inactive, criterion],
    });
  };

  const add = (criterion: Criterion) => {
    onChange({
      active: [...active, criterion],
      inactive: inactive.filter((c) => keyFor(c) !== keyFor(criterion)),
    });
  };

  return (
    <div className="stack-sm">
      <label>What matters, most important first</label>

      <ol className="criteria">
        {active.map((criterion, index) => (
          <li className="criterion" key={keyFor(criterion)}>
            <span className="rank">{index + 1}</span>

            <span className="criterion-name">
              {labelFor(criterion)}
              {criterion.kind === "size" && (
                <span className="criterion-note">the number you set above</span>
              )}
            </span>

            {criterion.kind === "attribute" ? (
              <select
                className="mode"
                value={criterion.mode}
                disabled={disabled}
                aria-label={`What to do with ${labelFor(criterion)}`}
                onChange={(event) => setMode(index, event.target.value as CriterionMode)}
              >
                {(["spread", "cluster"] as const).map((mode) => (
                  <option key={mode} value={mode}>
                    {MODE_LABELS[mode]}
                  </option>
                ))}
              </select>
            ) : (
              <span className="mode-fixed">Keep groups even</span>
            )}

            <span className="criterion-actions">
              <button
                type="button"
                className="icon"
                aria-label={`Move ${labelFor(criterion)} up`}
                disabled={disabled || index === 0}
                onClick={() => move(index, -1)}
              >
                ↑
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Move ${labelFor(criterion)} down`}
                disabled={disabled || index === active.length - 1}
                onClick={() => move(index, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="icon"
                aria-label={`Stop using ${labelFor(criterion)}`}
                disabled={disabled}
                onClick={() => remove(index)}
              >
                ×
              </button>
            </span>
          </li>
        ))}
      </ol>

      {active.length === 0 && <p className="muted">Nothing selected — a purely random split.</p>}

      {inactive.length > 0 && (
        <div className="row">
          <span className="muted">Not using:</span>
          {inactive.map((criterion) => (
            <button
              type="button"
              className="secondary small"
              key={keyFor(criterion)}
              disabled={disabled}
              onClick={() => add(criterion)}
            >
              + {labelFor(criterion)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Shows which criteria the result actually honoured.
 *
 * Without this, ranking "group together by gender" above group size and then
 * seeing lopsided groups looks like a bug rather than the trade-off the host
 * asked for.
 */
export function OutcomeList({ outcomes }: { outcomes: CriterionOutcome[] }) {
  if (outcomes.length === 0) return null;

  return (
    <ol className="outcomes">
      {outcomes.map((outcome, index) => {
        const name =
          outcome.kind === "size"
            ? "Group size"
            : `${ATTRIBUTE_LABELS[outcome.key as AskedAttribute]} — ${
                outcome.mode === "cluster" ? "grouped together" : "spread evenly"
              }`;
        return (
          <li key={index} className={outcome.satisfied ? "met" : "unmet"}>
            <span className="rank">{index + 1}</span>
            <span className="outcome-name">{name}</span>
            <span className="outcome-detail">{outcome.detail}</span>
          </li>
        );
      })}
    </ol>
  );
}
