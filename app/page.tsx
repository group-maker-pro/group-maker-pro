"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { createSession } from "@/lib/data/client";

export default function LandingPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const host = async () => {
    setBusy(true);
    setError(null);
    try {
      const session = await createSession();
      router.push(`/host/${session.code}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not start an event");
      setBusy(false);
    }
  };

  return (
    <main className="stack">
      <div className="stack-sm">
        <h1>Group Maker</h1>
        <p className="muted">
          Put a QR code on the big screen. Everyone scans it, answers two questions, and gets their
          group on their own phone.
        </p>
      </div>

      <div className="card stack">
        <h2>Running the event</h2>
        <button className="big" onClick={() => void host()} disabled={busy}>
          {busy ? "Starting…" : "Host an event"}
        </button>
        {error !== null && <p className="error">{error}</p>}
      </div>

      <div className="card stack">
        <h2>Joining one</h2>
        <p className="muted">Scan the QR code, or type the code from the screen.</p>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = code.trim().toUpperCase();
            if (trimmed.length > 0) router.push(`/join/${trimmed}`);
          }}
        >
          <input
            className="code"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="ABCD"
            maxLength={4}
            aria-label="Event code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
          <button className="big secondary" type="submit" disabled={code.trim().length === 0}>
            Join
          </button>
        </form>
      </div>
    </main>
  );
}
