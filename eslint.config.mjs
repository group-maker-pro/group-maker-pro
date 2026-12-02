// Architecture boundaries, enforced. Dependency rule:
//   app → services → { logic, data/ports } → domain
// Only lib/data/index.ts may name a concrete adapter, and only
// app/_server/deps.ts may import lib/data/index.ts.
import tseslint from "typescript-eslint";

const FRAMEWORK = [
  { group: ["react", "react-dom", "react/*", "next", "next/*"], message: "lib/ must stay framework-free." },
  { group: ["@supabase/*"], message: "Only a lib/data adapter may talk to Supabase." },
];
const NO_NODE = { regex: "^node:", message: "Pure code: no Node built-ins here." };
const NO_DATA = { regex: "(^|/)data(/|$)", message: "Depends on persistence; go through a service." };
const NO_SERVICES = { regex: "(^|/)services(/|$)", message: "Lower layers must not depend on services." };
const NO_LOGIC = { regex: "(^|/)logic(/|$)", message: "domain/ depends on nothing." };
const NO_APP = { regex: "(^|/)app(/|$)|^@/app", message: "lib/ must not depend on app/." };
const NO_ADAPTERS = {
  regex: "(^|/)data/(jsonl|memory)(/|$)",
  message: "Depend on the DataStore port (lib/data/ports), not a concrete adapter.",
};
const NO_COMPOSITION_ROOT = {
  regex: "(^|/)lib/data(/index)?$|^\\.\\.?/(\\.\\./)*data(/index)?$",
  message: "Only app/_server/deps.ts wires the store.",
};

const restrict = (...patterns) => ({
  "no-restricted-imports": ["error", { patterns }],
});

export default tseslint.config(
  { ignores: [".next/**", ".next-e2e/**", "node_modules/**", "next-env.d.ts", "test-results/**", "playwright-report/**"] },
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  { files: ["lib/domain/**/*.ts"], rules: restrict(...FRAMEWORK, NO_NODE, NO_DATA, NO_SERVICES, NO_LOGIC, NO_APP) },
  { files: ["lib/logic/**/*.ts"], ignores: ["**/*.test.ts"], rules: restrict(...FRAMEWORK, NO_NODE, NO_DATA, NO_SERVICES, NO_APP) },
  { files: ["lib/services/**/*.ts"], ignores: ["**/*.test.ts"], rules: restrict(...FRAMEWORK, NO_NODE, NO_ADAPTERS, NO_COMPOSITION_ROOT, NO_APP) },
  { files: ["lib/data/**/*.ts"], ignores: ["lib/data/index.ts", "**/*.test.ts"], rules: restrict(...FRAMEWORK, NO_SERVICES, NO_APP, NO_COMPOSITION_ROOT) },
  { files: ["lib/data/index.ts"], rules: restrict(...FRAMEWORK, NO_SERVICES, NO_APP) },
  { files: ["app/**/*.{ts,tsx}"], ignores: ["app/_server/deps.ts"], rules: restrict(NO_DATA) },
);
