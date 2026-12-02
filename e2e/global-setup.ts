import { readFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { DATA_DIR } from "./env";

/**
 * 1. Version guard: on NixOS the browsers come from nixpkgs, and @playwright/test
 *    must be exactly that version or it looks for browser builds that don't exist.
 * 2. Fresh data directory for the e2e server.
 */
export default async function globalSetup(): Promise<void> {
  const nixVersion = process.env.PLAYWRIGHT_NIX_VERSION;
  if (nixVersion) {
    const require = createRequire(import.meta.url);
    const pkgPath = require.resolve("@playwright/test/package.json");
    const { version } = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
    if (version !== nixVersion) {
      throw new Error(
        `@playwright/test is ${version} but the Nix dev shell provides browsers for ${nixVersion}.\n` +
          `Fix: npm install -D --save-exact @playwright/test@${nixVersion}`,
      );
    }
  }

  await rm(DATA_DIR, { recursive: true, force: true });
  await mkdir(DATA_DIR, { recursive: true });
}
