"use client";

import { use, useEffect, useState } from "react";

import type { Criterion } from "@/lib/logic/grouping";
import { createGroupsFor, getQrCode } from "@/lib/data/client";
import { useSessionState } from "@/lib/ui/use-session-state";
import { GroupTally, ParticipantTags } from "@/lib/ui/participant-tags";
import { CriteriaEditor, defaultCriteria, OutcomeList } from "@/lib/ui/criteria-editor";
import type { SessionRules, SizingMode } from "@/lib/types";

export default function HostPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const upper = code.toUpperCase();

  const { state, error: pollError, refresh } = useSessionState(upper);
  const [qr, setQr] = useState<{ joinUrl: string; dataUrl: string } | null>(null);
  const [mode, setMode] = useState<SizingMode>("size");
  // One value per mode, so switching back and forth doesn't clobber the other.
  const [groupSize, setGroupSize] = useState(4);
  const [numGroups, setNumGroups] = useState(4);
  const [criteria, setCriteria] = useState<{ active: Criterion[]; inactive: Criterion[] }>(() => ({
    active: defaultCriteria(),
    inactive: [],
  }));
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    getQrCode(upper)
      .then(setQr)
      .catch(() => setQr(null));
  }, [upper]);

  const participants = state?.participants ?? [];
  const groups = state?.groups ?? null;
  const outcomes = state?.outcomes ?? null;

  const makeGroups = async () => {
    setBusy(true);
    setActionError(null);
    const target: SessionRules =
      mode === "count"
        ? { numGroups, criteria: criteria.active }
        : { groupSize, criteria: criteria.active };
    try {
      await createGroupsFor(upper, target);
      refresh();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : "Could not create groups");
    } finally {
      setBusy(false);
    }
  };

  if (pollError !== null && state === null) {
    return (
      <main className="stack">
        <h1>Event {upper}</h1>
        <p className="error">{pollError}</p>
        <p className="muted">
          This session may have been lost when the dev server restarted — the prototype keeps
          everything in memory. <a href="/">Start a new one.</a>
        </p>
      </main>
    );
  }

  return (
    <main className="stack">
      <div className="card qr-wrap">
        {qr !== null ? (
          <div className="qr">
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URI, nothing for next/image to optimise */}
            <img src={qr.dataUrl} alt={`QR code linking to ${qr.joinUrl}`} />
          </div>
        ) : (
          <div className="qr" aria-hidden="true" />
        )}

        <div className="stack-sm">
          <p className="muted">Scan to join, or go to the code</p>
          <p className="join-code">{upper}</p>
          {qr !== null && <p className="muted">{qr.joinUrl}</p>}
        </div>
      </div>

      <div className="card stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="stack-sm">
            <p className="muted">Joined so far</p>
            <p className="count">{participants.length}</p>
          </div>
          <span className="live">live</span>
        </div>

        {participants.length > 0 && (
          <>
            <div className="roster">
              {participants.map((person) => (
                <span className="pill pill-rich" key={person.id}>
                  {person.name}
                  <ParticipantTags person={person} />
                </span>
              ))}
            </div>
            <GroupTally members={participants} />
          </>
        )}
      </div>

      <div className="card stack">
        <h2>Make the groups</h2>

        <div className="stack-sm">
          <label>Decide the groups by</label>
          <div className="chips">
            <label className="chip">
              <input
                type="radio"
                name="mode"
                checked={mode === "size"}
                onChange={() => setMode("size")}
              />
              <span>People per group</span>
            </label>
            <label className="chip">
              <input
                type="radio"
                name="mode"
                checked={mode === "count"}
                onChange={() => setMode("count")}
              />
              <span>Number of groups</span>
            </label>
          </div>
        </div>

        {mode === "size" ? (
          <div className="stack-sm">
            <label htmlFor="groupSize">People per group</label>
            <input
              id="groupSize"
              type="number"
              min={1}
              max={50}
              value={groupSize}
              onChange={(event) => setGroupSize(event.target.valueAsNumber)}
            />
            <p className="muted">
              A target, not a maximum — sizes can differ by one.
              {participants.length > 0 &&
                Number.isInteger(groupSize) &&
                groupSize >= 1 &&
                ` ${String(participants.length)} people means ${String(
                  Math.ceil(participants.length / groupSize),
                )} groups.`}
            </p>
          </div>
        ) : (
          <div className="stack-sm">
            <label htmlFor="numGroups">Number of groups</label>
            <input
              id="numGroups"
              type="number"
              min={1}
              max={50}
              value={numGroups}
              onChange={(event) => setNumGroups(event.target.valueAsNumber)}
            />
            <p className="muted">
              Exactly this many, with sizes within one of each other.
              {participants.length > 0 &&
                Number.isInteger(numGroups) &&
                numGroups >= 1 &&
                (numGroups > participants.length
                  ? ` Only ${String(participants.length)} people have joined, so you'll get ${String(
                      participants.length,
                    )} groups of 1.`
                  : ` ${String(participants.length)} people means about ${(
                      participants.length / numGroups
                    ).toFixed(1)} per group.`)}
            </p>
          </div>
        )}

        <CriteriaEditor
          active={criteria.active}
          inactive={criteria.inactive}
          onChange={setCriteria}
          disabled={busy}
        />
        <p className="muted">
          Higher up wins when two criteria clash. Ranking <em>Group size</em> below a
          &ldquo;group together&rdquo; criterion lets the groups come out uneven in order to keep
          people together.
        </p>

        <button
          className="big"
          onClick={() => void makeGroups()}
          disabled={busy || participants.length === 0}
        >
          {participants.length === 0
            ? "Waiting for people to join…"
            : groups === null
              ? "Create groups"
              : "Reshuffle groups"}
        </button>
        {actionError !== null && <p className="error">{actionError}</p>}
      </div>

      {groups !== null && (
        <div className="card stack">
          <h2>
            {groups.length} group{groups.length === 1 ? "" : "s"}
          </h2>
          <p className="muted">Everyone&apos;s phone is now showing their group number.</p>
          {outcomes !== null && <OutcomeList outcomes={outcomes} />}
          <p className="legend">
            <span className="tag tag-gender-F">F</span>
            <span className="tag tag-gender-M">M</span>
            <span className="tag tag-gender-Other">Other</span>
            gender ·
            <span className="meter" aria-hidden="true">
              <i className="on" />
              <i className="on" />
              <i className="on" />
              <i />
              <i />
            </span>
            extroversion, 1 quiet to 5 loud
          </p>
          <div className="groups">
            {groups.map((group) => (
              <div className="group" key={group.number}>
                <h3>Group {group.number}</h3>
                <GroupTally members={group.members} />
                <ul className="members">
                  {group.members.map((member) => (
                    <li key={member.id}>
                      <span className="member-name">{member.name}</span>
                      <ParticipantTags person={member} />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </main>
  );
}
