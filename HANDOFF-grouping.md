# Handoff: Group Sorter App, `grouping.ts` Planning

## Your task

Write an **implementation plan** (not code yet) for `lib/logic/grouping.ts` and its unit tests. Return the plan for the team to review before anyone starts coding.

## Project context

- **App:** A web app that sorts people at large events into small groups. The host shows a QR code on a big screen. Participants scan it and fill in a short questionnaire (e.g. gender). The host presses "Create groups" and each phone shows the person's group.
- **Stack (decided):** Next.js (TypeScript) and Supabase (Postgres, Realtime). Use Vitest for tests unless you have a strong reason not to.
- **Architecture (decided):** A light three-layer split:

```
/app            ← Presentation (UI only)
  host/page.tsx         QR, live count, "Create groups" button
  join/[code]/page.tsx  questionnaire form
  result/page.tsx       "You're in Group 4"
/lib/logic      ← Logic (pure, no DB/UI)
  grouping.ts    createGroups(people, rules)
  validation.ts  check answers, group sizes
/lib/data       ← Data (only layer that talks to Supabase)
  sessions.ts    createSession(), getSession()
  participants.ts addParticipant(), listParticipants()
  groups.ts      saveGroups(), subscribeToGroups()
```

- **Build order (decided):** `grouping.ts` first, then vertical slices: join flow → host and live count → grouping and results → polish.

## Spec for `grouping.ts`

### Hard constraints

- Pure TypeScript. **No imports** from React, Next.js or Supabase.
- Deterministic when given a seeded random number generator. The RNG is passed in as a parameter.
- It must not mutate the input array.

### Starting types (refine if needed and say why)

```ts
type Participant = { id: string; gender: "M" | "F" | "Other" };
type Rules = { groupSize: number; balanceBy?: keyof Participant };
type Group = { number: number; members: Participant[] };
```

### Proposed algorithm

1. `numGroups = Math.ceil(people.length / groupSize)`
2. Bucket participants by `rules.balanceBy`.
3. Shuffle each bucket (Fisher–Yates, using the injected RNG).
4. Concatenate the buckets, then deal participants round-robin into the groups.

### Edge cases the plan must cover

- 0 participants, and fewer participants than `groupSize`
- Totals that don't divide evenly (sizes must differ by at most 1)
- All participants in a single bucket
- No `balanceBy` (a pure random split)
- Invalid `groupSize` (0, negative, non-integer)

## What the plan should contain

1. Final type definitions and the function signature(s), including the RNG parameter.
2. A step-by-step algorithm, with any helpers (e.g. `shuffle`, `bucketBy`).
3. Error-handling decisions: throw, or return a result type?
4. A test list of named test cases with inputs and expected properties (e.g. "every participant appears exactly once", "the gender split per group differs by at most 1").
5. Open questions or risks the team should decide on, e.g. whether to support multiple balance attributes later and whether the "Other" bucket should be spread out.
6. A rough order of implementation tasks, small enough to commit one at a time.

## Out of scope for now

UI, Supabase, `validation.ts`, auth, and styling.
