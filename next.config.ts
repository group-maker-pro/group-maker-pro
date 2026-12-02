import type { NextConfig } from "next";

import { lanAddresses } from "./lib/data/network";

/**
 * The whole point of this app is that phones scan a QR code pointing at this
 * machine's LAN address. Next blocks cross-origin requests to dev-only assets
 * by default, so without this every phone loads the HTML, fails to fetch any
 * JS chunk (403), and renders a page that never hydrates — inputs look like
 * they work (native `:checked` CSS) but no React state updates and the submit
 * button stays disabled forever.
 *
 * Computed rather than hardcoded so it survives moving between networks.
 * Hostnames only — Next ignores scheme and port.
 */
const nextConfig: NextConfig = {
  allowedDevOrigins: lanAddresses(),
};

export default nextConfig;
