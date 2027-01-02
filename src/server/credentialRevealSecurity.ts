// Server-only helpers for the Account Management credential reveal gate.
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

function pepper(): string {
  const value = process.env["GMAIL_TOKEN_SECRET"];
  if (!value) throw new Error("Credential reveal security is not configured.");
  return value;
}

export function hashCredentialRevealPin(pin: string): string {
  const salt = randomBytes(16).toString("hex");
  const digest = scryptSync(`${pin}:${pepper()}`, salt, 64).toString("hex");
  return `scrypt$${salt}$${digest}`;
}

export function verifyCredentialRevealPin(pin: string, encoded: string): boolean {
  const [scheme, salt, expectedHex] = encoded.split("$");
  if (scheme !== "scrypt" || !salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) return false;
  const actual = scryptSync(`${pin}:${pepper()}`, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
