"use client";
import { useLive } from "@/app/_live";

export function MyGroup({ code }: { code: string }) {
  const me = useLive("me", code);

  if (!me || me.status === "waiting") {
    return (
      <>
        <h1>You're in!</h1>
        <p className="muted" role="status" aria-live="polite">Keep this page open. Your group will appear here when the host creates groups.</p>
      </>
    );
  }
  if (me.status === "missed") {
    return (
      <>
        <h1>Groups were made without you</h1>
        <p className="muted">You joined just as groups were created. Please ask the host to re-shuffle.</p>
      </>
    );
  }
  return (
    <div className="card" style={{ textAlign: "center" }} role="status" aria-live="polite">
      <p className="muted">You're in</p>
      <div className="big-number">Group {me.number}</div>
      <p className="muted">{me.size} people in your group</p>
    </div>
  );
}
