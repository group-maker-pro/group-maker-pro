import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The e2e suite builds into its own folder so it never clobbers a dev/prod build.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
};

export default nextConfig;
