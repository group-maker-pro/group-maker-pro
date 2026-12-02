{
  description = "group-maker-pro: Next.js + Supabase group sorter (dev shell)";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs =
    { self, nixpkgs }:
    let
      systems = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = with pkgs; [
            # Runtime + package manager (package-lock.json → npm). Node 22 LTS satisfies Next.js.
            nodejs_22

            # Editor tooling; tsc and vitest themselves come from node_modules.
            typescript-language-server

            # Supabase (Postgres, Realtime). `supabase start` also needs Docker on the host.
            supabase-cli
          ];

          # Playwright: npm's browser downloads don't run on NixOS, so use the nixpkgs
          # builds. @playwright/test in package.json MUST equal this version exactly;
          # e2e/global-setup.ts checks it against PLAYWRIGHT_NIX_VERSION.
          env = pkgs.lib.optionalAttrs pkgs.stdenv.hostPlatform.isLinux {
            PLAYWRIGHT_BROWSERS_PATH = "${pkgs.playwright-driver.browsers}";
            PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
            PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
            PLAYWRIGHT_NIX_VERSION = pkgs.playwright-driver.version;
          };

          shellHook = ''
            export PATH="$PWD/node_modules/.bin:$PATH"
            export NEXT_TELEMETRY_DISABLED=1
            if [ ! -d node_modules ]; then
              echo "node_modules missing: run 'npm ci'"
            fi
          '';
        };
      });

      formatter = forAllSystems (pkgs: pkgs.nixfmt-rfc-style);
    };
}
