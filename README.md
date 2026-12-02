# group-maker-pro

Sorts people at an event into small groups. The host puts a QR code on the big screen,
everyone scans it and answers two questions, then each phone shows its own group number.

## Running it

```sh
npm run dev      # http://localhost:3000, also bound to your LAN for phones
npm run test:run # grouping unit tests (49)
npm run typecheck
```

Open `/`, press **Host an event**, and the host screen shows a QR code pointing at your
machine's LAN address — phones on the same wifi can scan it directly. To try it without
phones, open the join URL in a few other browser tabs.

> **Phones need `allowedDevOrigins`.** Next blocks cross-origin requests to dev assets, so
> a phone hitting the LAN IP gets a 403 on every JS chunk: the page renders but never
> hydrates, and the form's submit button stays permanently disabled. `next.config.ts`
> computes the allowlist from your live network interfaces — **restart `npm run dev` after
> changing wifi networks** so it picks up the new address.

## Where things live

```
app/
  page.tsx              landing: host an event, or join by code
  host/[code]/          QR code, live join count, group size + balance controls,
                        and each person's answers alongside their name
  join/[code]/          questionnaire (name, gender, extroversion)
  result/[code]/        "You're in Group 4"
  api/sessions/...      route handlers (the only server state)
lib/
  logic/grouping.ts     pure sorting algorithm — no React, Next or DB imports
  data/store.ts         PROTOTYPE: in-memory session store
  data/client.ts        browser-side wrappers over the API
  ui/use-session-state  polling hook (stands in for Supabase Realtime)
```

`lib/logic/grouping.ts` is the designed-and-tested core — see [PLAN-grouping.md](PLAN-grouping.md)
for the rationale, guarantees and open questions. Everything in `app/` and `lib/data/` is
vibe-coded prototype scaffolding around it.

## Prototype shortcuts

These are deliberate, and all of them are confined to `lib/data/`:

- **State is in memory.** Sessions are lost when the dev server restarts, and this will not
  work deployed to serverless. Replacing `store.ts` with Supabase is the intended next step.
- **Polling, not realtime.** Host and result screens poll every 2s.
- **No `validation.ts`.** The API routes narrow incoming answers inline. Duplicate ids and
  out-of-range values are not checked (R3 in the plan).
- **No auth.** "Who am I" is a participant id in `localStorage`.
- **Re-pressing "Create groups" reshuffles** with a fresh seed rather than being idempotent (R9).
- **`groupSize` is a target, not a maximum** (R8) — 11 people at size 4 gives 4/4/3.

The host can size the groups either way round: **people per group**, or **number of groups**.
These are separate targets in `Rules`, not converted into one another —
`groupSize = ceil(n / numGroups)` does not round-trip (12 people into 5 groups would come out
as 4 groups). Asking for more groups than there are people clamps to the headcount.

## Prioritised criteria

The questionnaire asks gender, year level and extroversion. For each one the host picks
**spread evenly** (same answer → different groups) or **group together** (same answer → same
group), and then **ranks** the criteria. Group size is itself a rankable criterion, so it can
be outranked.

Order is priority, highest first. Because spread and cluster are opposites, criteria genuinely
conflict, and the ranking decides who yields. The structural consequence:

| Ranking | Result |
| --- | --- |
| `cluster gender` above `size` | Every group one gender; **sizes may be far apart** (9F/3M into 3 → 5, 4, 3) |
| `size` above `cluster gender` | Sizes within one; **some groups come out mixed** (9F/3M into 3 → 4, 4, 4 with one mixed) |

`createGroups` returns groups; `explainGroups(groups, rules)` returns a per-criterion verdict
in priority order, which the host screen shows after a run. That matters: ranking a cluster
above size and then being shown lopsided groups with no explanation reads as a bug rather
than the trade-off that was asked for.

Criteria are honoured **best-effort in priority order**. This is a greedy construction, not a
solver — it won't find a cleverer arrangement that satisfies a low-priority criterion at no
cost to a higher one. Two known soft spots:

- A *second* spread key is only spread within composite buckets, so it can come out further
  than 1 apart (R1 fragmentation in the plan). `explainGroups` reports this honestly.
- A cluster criterion ranked *below* a spread criterion on a different attribute loses, and
  will often end up spread rather than clustered.
