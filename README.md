# group-maker-pro
Group Maker with QRCode

## Development

```sh
nix develop          # Node 22, Supabase CLI, Playwright browsers (or `direnv allow`)
npm ci
npm run dev          # http://localhost:3000; data goes to ./data/sessions/<code>/
npm run test:run     # unit tests (Vitest)
npm run typecheck && npm run lint
```

## End-to-end tests (Playwright)

```sh
npm run e2e          # builds into .next-e2e, starts on :3100 with its own data dir, runs e2e/
npm run e2e:ui       # interactive
npm run e2e:report   # last HTML report; failing actors leave trace-<actor>.zip
ACTOR_ISOLATION=process npm run e2e   # one browser process per actor instead of per engine
```

`e2e/event-day.spec.ts` acts out a whole event: 13 browser instances on Chromium, Firefox and
WebKit each doing something different, plus a crowd of 20 joining at once, then checks every
phone against the stored files. On NixOS the browsers come from the dev shell, so
`@playwright/test` is pinned to the nixpkgs version; `e2e/global-setup.ts` fails fast if they drift.
