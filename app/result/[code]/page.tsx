"use client";

import { use, useEffect, useState } from "react";

import { recallMe } from "@/lib/data/client";
import { useSessionState } from "@/lib/ui/use-session-state";

export default function ResultPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();

  const { state, error } = useSessionState(upper);
  // localStorage is only readable after mount, so this can't be initial state.
  const [me, setMe] = useState<string | null>(null);
  useEffect(() => setMe(recallMe(upper)), [upper]);

  const groups = state?.groups ?? null;
  const myGroup = me === null ? null : groups?.find((g) => g.members.some((m) => m.id === me));
  const myName = state?.participants.find((p) => p.id === me)?.name;

  if (error !== null && state === null) {
    return (
      <main className="stack">
        <h1>Event {upper}</h1>
        <p className="error">{error}</p>
        <p className="muted">
          The host may have restarted the event. <a href={`/join/${upper}`}>Try joining again.</a>
        </p>
      </main>
    );
  }

  if (me === null && state !== null) {
    return (
      <main className="stack">
        <p className="muted">Event {upper}</p>
        <h1>We don&apos;t know who you are</h1>
        <p className="muted">
          This browser hasn&apos;t joined this event. <a href={`/join/${upper}`}>Fill in the form</a>{" "}
          and your group will show up here.
        </p>
      </main>
    );
  }

  if (myGroup === null || myGroup === undefined) {
    return (
      <main className="stack">
        <div className="stack-sm">
          <p className="muted">Event {upper}</p>
          <h1>You&apos;re in{myName !== undefined ? `, ${myName}` : ""}</h1>
        </div>
        <div className="card verdict stack-sm">
          <p className="muted">Waiting for the host to make the groups</p>
          <p>
            <span className="live">{state?.participants.length ?? 0} people joined</span>
          </p>
        </div>
        <p className="muted">Keep this page open. It updates on its own.</p>
      </main>
    );
  }

  const others = myGroup.members.filter((m) => m.id !== me);

  return (
    <main className="stack">
      <p className="muted">Event {upper}</p>

      <div className="card verdict">
        <p className="muted">You&apos;re in</p>
        <p className="number">{myGroup.number}</p>
        <p className="muted">Group {myGroup.number}</p>
      </div>

      <div className="card stack-sm">
        <h2>Who else is with you</h2>
        {others.length === 0 ? (
          <p className="muted">Just you in this one.</p>
        ) : (
          <div className="roster">
            {others.map((member) => (
              <span className="pill" key={member.id}>
                {member.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
