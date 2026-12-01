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
