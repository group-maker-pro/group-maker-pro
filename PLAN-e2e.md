# Plan: Playwright end-to-end tests

Status: **implemented.** `npm run e2e`: 10 tests, about 13 s, 50/50 passing over `--repeat-each=5`.
Both expected first-run failures (section 6) went red and were then fixed.

Changes from the plan, found while implementing:
- **The browser checks first.** The questionnaire's `min`/`max`/`required` attributes block an
  invalid answer before it reaches the server, so A4/A5 assert that first, then turn off browser
  validation (`JoinPage.bypassBrowserValidation`) to exercise the server's errors.
- **Built-in tracing is off.** It clashed with per-actor tracing; each actor records its own
  `trace-<actor>.zip` instead. The crowd isn't traced.
- **Separate build folder.** The e2e server builds into `.next-e2e` (`NEXT_DIST_DIR`), so it never
  overwrites a dev or prod build.
- **Re-shuffle helper waits for the server.** `HostPage.createGroups` waits for the server action's
  response. The confirmation text from the first run made a re-shuffle look finished too early
  (a flake caught by `--repeat-each`).

## Context

The MVP has been tested at unit level (129 Vitest tests) and with a curl driver that submits
forms the way a browser without JavaScript does. Nothing yet tests it in a **real browser**: the
JavaScript path, live polling, cookies per phone, or many people using it at once. This plan adds
Playwright tests that act out a whole event day, with **13 separate browser instances each doing
something different**, plus a crowd of 20 more.

**"Browser instance" = its own `BrowserContext`:** a separate cookie jar, storage and device
profile, so to the server it is a different phone. Contexts are spread across **three real
engines** (Chromium, Firefox, WebKit), so iPhone Safari bugs show up. If the team wants a separate
OS process per actor instead, `ACTOR_ISOLATION=process` launches one browser per actor (see
Fixtures). The test code stays the same either way.

## 1. Tooling

| Piece | Decision |
| --- | --- |
| Runner | `@playwright/test`, **pinned to exactly `1.64.1`**. On NixOS the browsers come from nixpkgs (`playwright-driver.browsers`, currently 1.64.1), and the npm package must match that version exactly or it won't find the browsers. |
| Dev shell (`flake.nix`) | Add `playwright-driver.browsers`. Export `PLAYWRIGHT_BROWSERS_PATH`, `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=true` and `PLAYWRIGHT_NIX_VERSION`. |
| Version guard | `e2e/global-setup.ts` fails fast with a clear message if the `@playwright/test` version ≠ `PLAYWRIGHT_NIX_VERSION`, instead of a confusing "executable doesn't exist". |
| Server | `webServer` in `playwright.config.ts`: `npm run build && npm start` on port **3100**, with `DATA_DIR=e2e/.data` (wiped by global setup) and `NEXT_PUBLIC_LIVE_POLL_MS=500`. This tests the real production build and the JSONL store, so the test can read the files afterwards. |
| Layout | `e2e/` folder, kept separate from Vitest (Vitest only picks up `lib/**/*.test.ts`). |
| Scripts | `"e2e": "playwright test"`, `"e2e:ui": "playwright test --ui"`, `"e2e:report": "playwright show-report"`. |
| Artifacts | One trace file per actor, named after the actor (`host.zip`, `fixer.zip`, …), kept on failure. Server stdout goes into the HTML report. |

## 2. Small app changes so the app can be tested (each also improves the product)

1. **Poll interval from env.** `app/_live/index.ts` reads `NEXT_PUBLIC_LIVE_POLL_MS` (default 2500).
   Tests use 500 ms, so waits stay short without fixed sleeps.
2. **Accessible live regions.** Give the host's live count and the "Group N" result
   `role="status"` / `aria-live="polite"`. Tests then find them by role instead of CSS class, and
   screen readers announce updates.
3. No `data-testid` unless a role or label can't find the element.

## 3. Fixtures and page objects

```
e2e/
  global-setup.ts           version guard, wipe e2e/.data
  fixtures/actors.ts        `actors` fixture: spawnActor({ name, engine, device, javaScriptEnabled? })
  fixtures/session-files.ts readSession(code) → { session, participants[], grouping } from e2e/.data
  pages/host.ts             HostPage: create(size, balanceBy), joinUrl(), count(), createGroups(), reshuffle()
  pages/join.ts             JoinPage: answer({...}), submit(), fieldError(key)
  pages/result.ts           ResultPage: waiting(), groupNumber(), groupSize()
  event-day.spec.ts         the many-actor scenario (section 4)
  edge-cases.spec.ts        single-actor checks (section 5)
```

- **`spawnActor`** shares one browser process per engine (3 processes, many contexts), applies a
  Playwright `devices[...]` profile, starts tracing, and returns `{ name, context, page, participantId() }`.
  `participantId()` reads the `gmp_p_<code>` cookie, which is how each phone's screen gets checked
  against `grouping.json`. Teardown closes every context and saves the traces.
- With `ACTOR_ISOLATION=process`, each actor gets its own `browserType.launch()`.

## 4. `event-day.spec.ts`: 13 actors + a crowd, all in one session

Actors run **at the same time** (`Promise.all` within each phase), not one after another, so the
server sees real overlapping requests.

| # | Actor | Engine / device | Does | Asserts |
| --- | --- | --- | --- | --- |
| A1 | **Host** | Chromium, desktop 1440×900 | Creates session (size 3, balance by gender); watches the count; presses "Create groups"; later "Re-shuffle" | QR `<svg>` is visible and the join link includes the code; the count goes up **without a reload**; "N groups created" appears |
| A2 | **Full answerer** | WebKit, iPhone 15 | Answers all 5 questions | Lands on `/result/CODE`, sees "You're in!", then "Group k" |
| A3 | **Skipper** | Firefox, Pixel 7 | Submits with nothing filled in | Joins; stored with `attributes: {}` |
| A4 | **Fixer** | Chromium, Galaxy S9+ | Enters age 200 plus other answers → sees the error → fixes age → joins | Error appears next to the age field; **the other answers are still filled in** after the error; joins once |
| A5 | **No-JS phone** | Chromium, `javaScriptEnabled: false` | Submits an invalid answer, then a valid one; after grouping, reloads the result page | The invalid submit **comes back within 5 s** (guards against the hang with bound actions); the valid submit redirects; **after a reload the group shows without JS** |
| A6 | **Reloader** | WebKit, iPad Mini | Joins, reloads `/result`, opens the QR link again | Opening the join link again redirects to `/result`; counted **once** |
| A7 | **Flaky network** | Firefox, Pixel 7 | Joins; goes offline (`context.setOffline(true)`) while the host creates groups; comes back online | Shows its group within 2 poll cycles of coming back; no error screen |
| A8 | **Would-be host** | Chromium, desktop | Opens `/host/CODE` with no host cookie | "Not the host"; no "Create groups" button |
| A9 | **Typo** | WebKit, iPhone SE | Opens `/join/ZZZZZZ` and `/join/abc123` | 404 for both |
| A10 | **Late joiner** | Firefox, desktop | Opens the join link after grouping | "Too late"; count unchanged |
| A11 | **Second host** | Firefox, desktop | Runs session B at the same time, with A12 joining it | B's count is 1 and A's count is unaffected; separate folders in `e2e/.data` |
| A12 | **Session-B guest** | WebKit, iPhone 15 | Joins session B | Grouped in B only; A's `/result/A` redirects it to join A |
| A13 | **Re-shuffle watcher** | Chromium, Pixel 7 | Keeps the result page open through the host's re-shuffle | The number on screen updates to match the **new** `grouping.json` (different seed) |
| C1–C20 | **Crowd** | 20 Chromium contexts | Join at the same moment with a mix of answers | Every join succeeds; host count = total; `participants.jsonl` has exactly that many lines, all parseable (concurrent-write check in a real browser) |

**Phases:** host creates → crowd and A2–A7 and A13 join together (A11 and A12 run session B
alongside) → A8 and A9 meanwhile → host creates groups (A7 offline) → every phone checked →
A10 late → host re-shuffles → A13 and all phones checked again.

**Final checks against the stored files** (`readSession(code)`):
- Every joined actor's `participantId()` appears **exactly once** in `grouping.json`.
- The number each phone shows **equals** its group in `grouping.json`.
- Group sizes differ by at most 1; per-gender counts per group differ by at most 1.
- `session.json` status is `grouped`; A10 and the would-be host added no rows.

Assertions are invariants, never exact group numbers: grouping is random per run and the seed
cannot be chosen from the UI.

## 5. `edge-cases.spec.ts` (fast, can run in parallel)

- Host form: group size 0 / 51 / empty → inline error, no session folder created.
- Join without JS, invalid answer → error page renders (single-actor version of A5).
- "Create groups" with 0 participants → button disabled.
- `/result/CODE` with no participant cookie → redirects to `/join/CODE`.
- Dark mode (`colorScheme: "dark"`) on host and result pages: one screenshot each, for manual review only (no visual diffing in v1).

## 6. Expected first-run failures (found while planning, so write the tests first)

| Actor | Why it will fail | Fix |
| --- | --- | --- |
| A4 Fixer | React 19 resets a form after its action completes, so the other answers are lost when one is invalid | Return the submitted values in `FormState` and render them as `defaultValue` / `defaultChecked` |
| A5 No-JS | `/result` is a client component; without JS it always shows "You're in!" and never the group | Call `getMyGroup` on the server and pass the result to `MyGroup` as its initial value. A reload then works without JS, and the JS version stops flashing "waiting" |

## 7. Flakiness rules

- No `waitForTimeout`. Only web-first assertions (`toHaveText`, `expect.poll`) with timeouts tied to
  the poll interval (500 ms poll → 5 s timeout).
- Each test creates its own sessions; nothing depends on test order.
- `retries: 0` locally, `1` on CI with traces kept, so a retry that passes still leaves a trace to look at.
- The event-day test gets a 90 s timeout (it should take about 30–40 s).

## 8. Implementation order (each a commit, suite green)

1. **Tooling:** flake entries, pin `@playwright/test@1.64.1`, config, global setup with the version
   guard, and one smoke test (home page loads) in all three engines.
2. **App changes from section 2:** poll interval env, live regions.
3. **Fixtures:** `spawnActor`, `readSession`, page objects.
4. **`edge-cases.spec.ts`.**
5. **`event-day.spec.ts`:** A1–A3 and the crowd first, then A4–A13 one at a time.
6. **Fixes from section 6.** A4 and A5 go from red to green.
7. **Docs:** "Running e2e" in the README (`nix develop`, then `npm run e2e`).

## Open questions

- **Process vs context isolation:** is a separate context per actor enough, or does "instance"
  have to mean a separate OS process? The default is context, with the env switch available.
- **CI:** run e2e in GitHub Actions through `nix develop` now, or local-only until there's a pipeline?
- **Crowd size:** 20 keeps a run under a minute. A separate opt-in `e2e:load` with 200 contexts
  would test something closer to a real event.
