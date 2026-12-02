import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "");

export default defineConfig({
  // Mirrors the `@/*` path alias in tsconfig.json, so tests import modules by
  // the same specifier the app does.
  resolve: {
    alias: { "@": root },
  },
  test: {
    globals: true,
    include: ["lib/**/*.test.ts", "lib/**/*.test.tsx"],
    typecheck: {
      enabled: false,
    },
  },
});
