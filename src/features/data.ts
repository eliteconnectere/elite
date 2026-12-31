export type Status = "valid" | "duplicate" | "risky" | "unverified";

export type WebsiteInsights = {
  status: "inspected" | "unavailable" | "no_website";
  title?: string;
  description?: string;
  businessName?: string;
  headings?: string[];
  summary?: string;
  reason?: string;
};

export type Recipient = {
  email: string;
  name: string;
  company: string;
  /** Best-effort website candidate derived from a custom email domain or supplied in the import. */
  website?: string | undefined;
  /** Public website findings collected only when a template contains {website}. */
  websiteInsights?: WebsiteInsights | undefined;
  status: Status;
  reason: string;
};

export type Generated = {
  id: number;
  email: string;
  name: string;
  company: string;
  /** Website candidate used to resolve the {website} merge tag. */
  website?: string;
  websiteInsights?: WebsiteInsights | undefined;
  template: "A" | "B" | "C" | "D" | "E";
  subject: string;
  body: string;
  sent: boolean;
  /** Opened in an external mail app; delivery has not been confirmed. */
  handedOff?: boolean;
  /** A server-ledger row that is not safe to retry automatically. */
  blocked?: boolean;
};

export type Profile = {
  id: number;
  name: string;
  email: string;
  limit: number;
  used: number;
  /** epoch ms until which the profile is resting after hitting its cap */
  exhaustedUntil: number | null;
};
const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "yahoo.com.au",
  "outlook.com", "hotmail.com", "hotmail.co.uk", "live.com", "msn.com",
  "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
  "gmx.com", "mail.com", "yandex.com", "ymail.com", "fastmail.com",
]);

/** Derive a website candidate only from a business/custom email domain, never a free mailbox provider. */
export function websiteFromEmail(email: string): string {
  const domain = email.trim().toLowerCase().split("@")[1]?.replace(/^www\./, "") ?? "";
  if (!domain || FREE_EMAIL_DOMAINS.has(domain) || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) return "";
  return `https://${domain}`;
}

const KNOWN_TYPO_DOMAINS = new Set([
  "gmaill.com", "gmai.com", "gmial.com", "gamil.com", "gmaill.con", "gmail.con",
  "yaho.com", "yahooo.com", "yaho.con", "yahoo.con",
  "hotmial.com", "hotmai.com", "hotmaill.com", "hotmail.con",
  "outlok.com", "outloo.com", "outlook.con"
]);

export function parseList(raw: string): Recipient[] {
  const found = raw.match(/[^\s,;<>"']+@[^\s,;<>"']+/g) ?? [];
  const seen = new Set<string>();
  const out: Recipient[] = [];
  for (const rawEmail of found) {
    const email = rawEmail.replace(/[.,;]+$/, "").toLowerCase();
    const isDuplicate = seen.has(email);
    seen.add(email);

    const handle = email.split("@")[0] ?? "";
    const domain = email.split("@")[1] ?? "";
    const name =
      (handle.split(/[._-]/)[0] ?? "there").charAt(0).toUpperCase() +
      (handle.split(/[._-]/)[0] ?? "there").slice(1);
    const company =
      (domain.split(".")[0] ?? "").charAt(0).toUpperCase() + (domain.split(".")[0] ?? "").slice(1);

    const formatOk = /^[^\s@]+@[^\s@.]+\.[a-z]{2,}$/i.test(email);
    const isTypoDomain = KNOWN_TYPO_DOMAINS.has(domain);

    const status = isDuplicate ? "duplicate" : ((!formatOk || isTypoDomain) ? "risky" : "valid");
    const reason = isDuplicate
      ? "This email address appears more than once in the imported list; quarantined before sending."
      : !formatOk
        ? "Malformed address syntax"
        : isTypoDomain
          ? `Known invalid domain typo (${domain})`
          : "Valid format; ready for sending";

    out.push({
      email,
      name,
      company,
      website: websiteFromEmail(email),
      status,
      reason,
    });
  }
  return out;
}

/** Normalize an explicitly supplied website URL without inventing a domain. */
function normalizeWebsite(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString().replace(/\/$/, "") : "";
  } catch {
    return "";
  }
}

/** Parse a plain-text or CSV recipient file, retaining name/company/website columns when supplied. */
export function parseRecipientFileText(raw: string): Recipient[] {
  const source = raw.replace(/^\uFEFF/, "").trim();
  if (!source) return [];
  const firstLine = source.split(/\r?\n/, 1)[0] ?? "";
  const delimiter = firstLine.includes("\t") ? "\t" : firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const parseRow = (line: string): string[] => {
    const cells: string[] = [];
    let value = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i]!;
      if (char === '"' && quoted && line[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') quoted = !quoted;
      else if (char === delimiter && !quoted) { cells.push(value.trim()); value = ""; }
      else value += char;
    }
    cells.push(value.trim());
    return cells;
  };
  const header = parseRow(firstLine).map(value => value.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const emailIndex = header.findIndex(value => ["email", "emailaddress", "e-mail", "mail"].includes(value));
  if (emailIndex < 0) return parseList(source);
  const nameIndex = header.findIndex(value => ["name", "fullname", "contactname", "firstandlastname"].includes(value));
  const companyIndex = header.findIndex(value => ["company", "organization", "organisation", "business"].includes(value));
  const websiteIndex = header.findIndex(value => ["website", "url", "domain", "weburl"].includes(value));
  const seen = new Set<string>();
  const result: Recipient[] = [];
  for (const line of source.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const cells = parseRow(line);
    const email = (cells[emailIndex] ?? "").trim().toLowerCase();
    if (!email) continue;
    const isDuplicate = seen.has(email);
    const validated = parseList(email)[0];
    if (!validated) continue;
    seen.add(email);
    result.push({
      ...validated,
      status: isDuplicate ? "duplicate" : validated.status,
      reason: isDuplicate ? "This email address appears more than once in the imported file; quarantined before sending." : validated.reason,
      name: nameIndex >= 0 && cells[nameIndex] ? cells[nameIndex]! : validated.name,
      company: companyIndex >= 0 && cells[companyIndex] ? cells[companyIndex]! : validated.company,
      website: websiteIndex >= 0 && cells[websiteIndex] ? normalizeWebsite(cells[websiteIndex]!) : validated.website,
    });
  }
  return result;
}

/** Replaces supported merge tags. Unknown website values resolve to an empty string, never a literal token. */
export const fill = (text: string, r: Recipient) =>
  text
    .replace(/\{\{\s*name\s*\}\}|\{\s*name\s*\}/gi, r.name)
    .replace(/\{\{\s*company\s*\}\}|\{\s*company\s*\}/gi, r.company)
    .replace(/\{\{\s*website\s*\}\}|\{\s*website\s*\}/gi, r.website ?? "");
