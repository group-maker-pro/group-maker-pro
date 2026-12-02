import type { AttributeKey } from "./participant";

/** Six characters from an alphabet without look-alikes (no 0/O, 1/I). */
export type SessionCode = string;

export const SESSION_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const SESSION_CODE_LENGTH = 6;
const SESSION_CODE_PATTERN = new RegExp(`^[${SESSION_CODE_ALPHABET}]{${SESSION_CODE_LENGTH}}$`);

/** Also the guard that keeps a code safe to use as a path segment or key. */
export function isSessionCode(value: unknown): value is SessionCode {
  return typeof value === "string" && SESSION_CODE_PATTERN.test(value);
}

/** `open`: accepting participants. `grouped`: groups exist; joining is closed. */
export type SessionStatus = "open" | "grouped";

export type Session = {
  code: SessionCode;
  /** ISO 8601. */
  createdAt: string;
  /** Secret the host's browser holds; required to create groups. */
  hostKey: string;
  status: SessionStatus;
  groupSize: number;
  balanceBy: AttributeKey[];
};
