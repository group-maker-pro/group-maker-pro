/**
 * Actors: one browser instance per person at the event.
 *
 * Each actor gets its own BrowserContext (its own cookies and storage, so the
 * server sees a separate phone) with a device profile, on the engine it asks for.
 * By default contexts share one browser process per engine. Set
 * ACTOR_ISOLATION=process to give every actor its own browser process instead.
 */
import {
  test as base,
  devices,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type BrowserType,
  type Page,
} from "@playwright/test";

export type Engine = "chromium" | "firefox" | "webkit";
export type DeviceName = keyof typeof devices;

export type ActorOptions = {
  name: string;
  engine: Engine;
  device: DeviceName;
  javaScriptEnabled?: boolean;
  colorScheme?: "light" | "dark";
  /** Record a trace (kept on failure). Default true; off for crowds to keep runs light. */
  trace?: boolean;
};

export type Actor = {
  name: string;
  engine: Engine;
  context: BrowserContext;
  page: Page;
  /** This browser's participant id for a session (from its cookie), if it has joined. */
  participantId(code: string): Promise<string | undefined>;
};

const PER_PROCESS = process.env.ACTOR_ISOLATION === "process";

/** Device descriptors are written for a specific engine; adapt them to the one we run on. */
function contextOptions(o: ActorOptions, baseURL: string | undefined): BrowserContextOptions {
  const descriptor = devices[o.device];
  if (!descriptor) throw new Error(`Unknown Playwright device "${o.device}"`);
  const { defaultBrowserType: _ignored, ...device } = descriptor;
  const options: BrowserContextOptions = { ...device };
  if (o.engine === "firefox") delete options.isMobile; // not supported by Firefox
  if (baseURL !== undefined) options.baseURL = baseURL;
  if (o.javaScriptEnabled !== undefined) options.javaScriptEnabled = o.javaScriptEnabled;
  if (o.colorScheme !== undefined) options.colorScheme = o.colorScheme;
  return options;
}

type BrowserPool = { get(engine: Engine): Promise<Browser> };

export const test = base.extend<
  { spawnActor: (o: ActorOptions) => Promise<Actor> },
  { browserPool: BrowserPool }
>({
  browserPool: [
    async ({ playwright }, use) => {
      const launched = new Map<Engine, Promise<Browser>>();
      const types: Record<Engine, BrowserType> = {
        chromium: playwright.chromium,
        firefox: playwright.firefox,
        webkit: playwright.webkit,
      };
      await use({
        get(engine) {
          if (!launched.has(engine)) launched.set(engine, types[engine].launch());
          return launched.get(engine)!;
        },
      });
      await Promise.all([...launched.values()].map(async (b) => (await b).close()));
    },
    { scope: "worker" },
  ],

  spawnActor: async ({ browserPool, playwright, baseURL }, use, testInfo) => {
    const actors: { actor: Actor; traced: boolean; ownBrowser?: Browser }[] = [];

    await use(async (o) => {
      const ownBrowser = PER_PROCESS ? await playwright[o.engine].launch() : undefined;
      const browser = ownBrowser ?? (await browserPool.get(o.engine));
      const context = await browser.newContext(contextOptions(o, baseURL));
      const traced = o.trace ?? true;
      if (traced) await context.tracing.start({ screenshots: true, snapshots: true, title: o.name });
      const page = await context.newPage();
      const actor: Actor = {
        name: o.name,
        engine: o.engine,
        context,
        page,
        async participantId(code) {
          const cookies = await context.cookies();
          return cookies.find((c) => c.name === `gmp_p_${code}`)?.value;
        },
      };
      actors.push({ actor, traced, ...(ownBrowser ? { ownBrowser } : {}) });
      return actor;
    });

    // One trace per actor, named after it, kept only when the test failed.
    const failed = testInfo.status !== testInfo.expectedStatus;
    await Promise.all(
      actors.map(async ({ actor, traced, ownBrowser }) => {
        const safeName = actor.name.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
        if (traced) {
          await actor.context.tracing.stop(failed ? { path: testInfo.outputPath(`trace-${safeName}.zip`) } : {});
        }
        await actor.context.close();
        await ownBrowser?.close();
      }),
    );
  },
});

export { expect } from "@playwright/test";
