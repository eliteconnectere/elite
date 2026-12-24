import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

type RecipientWebsiteInput = { email: string; name?: string; company?: string; website?: string };
type WebsiteInsights = {
  status: "inspected" | "unavailable" | "no_website";
  title?: string;
  description?: string;
  businessName?: string;
  headings?: string[];
  summary?: string;
  reason?: string;
};

function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) {
    const p = address.split(".").map(Number);
    const a = p[0] ?? -1;
    const b = p[1] ?? -1;
    return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b! >= 64 && b! <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b! >= 16 && b! <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 203 && b === 0));
  }
  if (version === 6) {
    const normalized = address.toLowerCase();
    return normalized !== "::" && normalized !== "::1" &&
      !normalized.startsWith("fc") && !normalized.startsWith("fd") &&
      !normalized.startsWith("fe8") && !normalized.startsWith("fe9") &&
      !normalized.startsWith("fea") && !normalized.startsWith("feb") &&
      !normalized.startsWith("ff") && !normalized.startsWith("::ffff:");
  }
  return false;
}

async function assertPublicWebsiteUrl(value: string): Promise<URL> {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Only public HTTP or HTTPS websites can be inspected.");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("This is not a public website address.");
  }
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw new Error("Private network addresses cannot be inspected.");
  } else {
    const addresses = await lookup(host, { all: true, verbatim: true });
    if (!addresses.length || addresses.some((item) => !isPublicAddress(item.address))) {
      throw new Error("The website does not resolve exclusively to public internet addresses.");
    }
  }
  return url;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n: string) => String.fromCodePoint(Math.min(0x10ffff, parseInt(n, 16))));
}

function extractInsights(html: string): WebsiteInsights {
  const title = decodeEntities(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const meta = (name: string) => {
    const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
    for (const tag of tags) {
      const key = tag.match(/(?:name|property)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
      if (key !== name.toLowerCase()) continue;
      return decodeEntities(tag.match(/content\s*=\s*["']([^"']*)["']/i)?.[1] ?? "").trim();
    }
    return "";
  };
  const description = meta("description") || meta("og:description");
  const businessName = meta("og:site_name") || meta("application-name") || title;
  const headings = [...html.matchAll(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .slice(0, 12)
    .map((match) => decodeEntities((match[1] ?? "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const visibleText = decodeEntities(html
    .replace(/<(script|style|noscript|svg|iframe|nav|footer)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/section|\/article|\/li|\/h[1-6])\b[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim().slice(0, 6000);
  if (!title && !description && !headings.length && !visibleText) {
    return { status: "unavailable", reason: "The homepage did not expose readable business content." };
  }
  const summaryParts = [description, ...headings.slice(0, 6), visibleText.slice(0, 1800)].filter(Boolean);
  return {
    status: "inspected",
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(businessName ? { businessName } : {}),
    ...(headings.length ? { headings } : {}),
    summary: summaryParts.join(" | ").slice(0, 2400),
  };
}

async function inspectOne(input: RecipientWebsiteInput) {
  const email = String(input.email ?? "").trim().toLowerCase();
  const rawWebsite = String(input.website ?? "").trim();
  if (!rawWebsite) return { email, website: "", insights: { status: "no_website" as const, reason: "No website URL was supplied or could be inferred from this recipient." } };
  let current = /^https?:\/\//i.test(rawWebsite) ? rawWebsite : `https://${rawWebsite}`;
  try {
    for (let hop = 0; hop <= 3; hop++) {
      const url = await assertPublicWebsiteUrl(current);
      const response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(9000),
        headers: { "User-Agent": "EliteConnectereWebsiteInspector/1.0 (+https://eliteconnectere.site)", "Accept": "text/html,application/xhtml+xml" },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        if (!location || hop === 3) throw new Error("The website redirected too many times.");
        current = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) throw new Error(`The website returned HTTP ${response.status}.`);
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml")) {
        throw new Error("The homepage did not return readable HTML.");
      }
      const length = Number(response.headers.get("content-length") ?? 0);
      if (length > 1_000_000) throw new Error("The homepage is too large to inspect safely.");
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The homepage response was empty.");
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 1_000_000) { await reader.cancel(); throw new Error("The homepage is too large to inspect safely."); }
        chunks.push(value);
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
      const html = new TextDecoder().decode(bytes);
      return { email, website: url.origin, insights: extractInsights(html) };
    }
    throw new Error("The website could not be inspected.");
  } catch (error) {
    return {
      email,
      website: rawWebsite,
      insights: { status: "unavailable" as const, reason: error instanceof Error ? error.message.slice(0, 240) : "Website inspection failed." },
    };
  }
}

/** Called only by Workspace validation when a campaign template contains {website}. */
export const inspectRecipientWebsites = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { recipients: RecipientWebsiteInput[] }) => {
    if (!Array.isArray(input?.recipients) || input.recipients.length > 20000) {
      throw new Error("Website inspection accepts up to 20,000 recipients.");
    }
    const recipients = input.recipients.map((recipient) => ({
      email: String(recipient?.email ?? "").trim().toLowerCase(),
      name: String(recipient?.name ?? "").slice(0, 160),
      company: String(recipient?.company ?? "").slice(0, 160),
      website: String(recipient?.website ?? "").slice(0, 500),
    }));
    if (recipients.some((recipient) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.email))) {
      throw new Error("Website inspection received an invalid recipient email.");
    }
    return { recipients };
  })
  .handler(async ({ data }) => {
    const results: Array<{ email: string; website: string; insights: WebsiteInsights }> = [];
    const concurrency = 6;
    for (let index = 0; index < data.recipients.length; index += concurrency) {
      const batch = data.recipients.slice(index, index + concurrency);
      results.push(...await Promise.all(batch.map(inspectOne)));
    }
    return { results };
  });
