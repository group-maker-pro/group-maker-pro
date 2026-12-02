"use client";

import { useRouter } from "next/navigation";
import { use, useState } from "react";

import type {
  Extroversion,
  Gender,
  ParticipantAttributes,
  YearLevel,
} from "@/lib/logic/grouping";
import { joinSession, rememberMe } from "@/lib/data/client";
import { YEAR_LEVELS } from "@/lib/types";

const GENDERS: readonly { value: Gender; label: string }[] = [
  { value: "M", label: "Male" },
  { value: "F", label: "Female" },
  { value: "Other", label: "Other" },
];

const LEVELS: readonly Extroversion[] = [1, 2, 3, 4, 5];

export default function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();
  const router = useRouter();

  const [name, setName] = useState("");
  const [gender, setGender] = useState<Gender | null>(null);
  const [yearLevel, setYearLevel] = useState<YearLevel | null>(null);
  const [extroversion, setExtroversion] = useState<Extroversion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);

    // Built conditionally: a skipped question must stay absent, not become
    // `undefined`, and grouping treats a missing value as its own bucket.
    const attributes: ParticipantAttributes = {};
    if (gender !== null) attributes.gender = gender;
    if (yearLevel !== null) attributes.yearLevel = yearLevel;
    if (extroversion !== null) attributes.extroversion = extroversion;

    try {
      const { participant } = await joinSession(upper, name, attributes);
      rememberMe(upper, participant.id);
      router.push(`/result/${upper}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not join");
      setBusy(false);
    }
  };

  return (
    <main className="stack">
      <div className="stack-sm">
        <p className="muted">Event {upper}</p>
        <h1>Join in</h1>
      </div>

      <form
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="stack-sm">
          <label htmlFor="name">Your name</label>
          <input
            id="name"
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Sean"
            maxLength={40}
            autoComplete="given-name"
          />
        </div>

        <div className="stack-sm">
          <label>Gender</label>
          <div className="chips">
            {GENDERS.map((option) => (
              <label className="chip" key={option.value}>
                <input
                  type="radio"
                  name="gender"
                  checked={gender === option.value}
                  onChange={() => setGender(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="stack-sm">
          <label>Year level</label>
          <div className="chips">
            {YEAR_LEVELS.map((option) => (
              <label className="chip" key={option.value}>
                <input
                  type="radio"
                  name="yearLevel"
                  checked={yearLevel === option.value}
                  onChange={() => setYearLevel(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="stack-sm">
          <label>How outgoing are you?</label>
          <div className="chips">
            {LEVELS.map((level) => (
              <label className="chip" key={level}>
                <input
                  type="radio"
                  name="extroversion"
                  checked={extroversion === level}
                  onChange={() => setExtroversion(level)}
                />
                <span>{level}</span>
              </label>
            ))}
          </div>
          <div className="scale">
            <span>1 — quiet, happy to listen</span>
            <span>5 — the loud one</span>
          </div>
        </div>

        <button className="big" type="submit" disabled={busy || name.trim().length === 0}>
          {busy ? "Joining…" : "I'm in"}
        </button>
        {error !== null && <p className="error">{error}</p>}
      </form>

      <p className="muted">
        Hang on this page once you&apos;re in — your group appears as soon as the host makes them.
      </p>
    </main>
  );
}
