import { fileURLToPath } from "node:url";

export const E2E_PORT = 3100;
export const BASE_URL = `http://localhost:${E2E_PORT}`;
/** The e2e server's JSONL store. Wiped by global setup; read by tests to check what was stored. */
export const DATA_DIR = fileURLToPath(new URL("./.data", import.meta.url));
/** Built into the e2e bundle (NEXT_PUBLIC_*), so live pages update quickly. */
export const POLL_MS = 500;
/** How long to wait for something a poll should bring: a few cycles plus slack. */
export const LIVE_TIMEOUT = POLL_MS * 10;
