import os from "node:os";

/**
 * Virtual interfaces that are non-internal but unreachable from a phone:
 * macOS fake-ethernet and VPN tunnels, AirDrop/awdl, Docker and VM bridges.
 *
 * These must be excluded *before* preferring private IP ranges, not after. A
 * `feth` interface typically holds a 172.x address while the real wifi (`en0`)
 * may hold a public one — so range-first picks the unreachable interface and
 * the QR code silently fails to load on every phone in the room.
 */
const VIRTUAL_INTERFACES = /^(feth|utun|awdl|llw|bridge|vmnet|vnic|docker|tap|tun|ap\d)/i;

function isPrivateRange(ip: string): boolean {
  return (
    ip.startsWith("192.168.") ||
    ip.startsWith("10.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip)
  );
}

/** Every plausibly reachable IPv4 address on this machine, best candidate first. */
export function lanAddresses(): string[] {
  const candidates: { name: string; ip: string }[] = [];

  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (VIRTUAL_INTERFACES.test(name)) continue;
    for (const address of addresses ?? []) {
      if (address.family !== "IPv4" || address.internal) continue;
      candidates.push({ name, ip: address.address });
    }
  }

  // `en0` is wifi on a Mac, `en1`+ wired; prefer those, then a private range,
  // then whatever is left.
  const rank = (c: { name: string; ip: string }) =>
    /^en\d/i.test(c.name) ? 0 : isPrivateRange(c.ip) ? 1 : 2;

  return candidates
    .sort((a, b) => rank(a) - rank(b))
    .map((c) => c.ip);
}

/**
 * The address a phone on the same wifi can reach this dev server on.
 *
 * `localhost` in a QR code is useless — the phone would resolve it to itself.
 */
function lanAddress(): string | undefined {
  return lanAddresses()[0];
}

/** Base URL to put in the QR code, e.g. `http://192.168.1.42:3000`. */
export function joinBaseUrl(): string {
  const port = process.env["PORT"] ?? "3000";
  const host = lanAddress() ?? "localhost";
  return `http://${host}:${port}`;
}
