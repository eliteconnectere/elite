/** Normalize a user-entered Gmail name/address. Bare names become @gmail.com. */
export function normalizeGmailAddress(value: string): string {
  const input = value.trim().toLowerCase().replace(/^mailto:/, "");
  if (!input) return "";
  const address = input.includes("@") ? input : input + "@gmail.com";
  return address;
}

export function isValidGmailAddress(value: string): boolean {
  return /^[a-z0-9][a-z0-9._+-]*@gmail\.com$/.test(normalizeGmailAddress(value));
}
