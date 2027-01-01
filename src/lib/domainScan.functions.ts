import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type DomainScanStatus = "deliverable" | "undeliverable" | "inconclusive";
export type DomainScanResult = {
  domain: string;
  status: DomainScanStatus;
  reason: string;
};

type CachedResult = {
  status: "deliverable" | "undeliverable";
  reason: string;
  at: number;
};

const cache = new Map<string, CachedResult>();
const POSITIVE_CACHE_MS = 10 * 60 * 1000;
const NEGATIVE_CACHE_MS = 2 * 60 * 1000;
const MAX_RETRIES = 2;
const TRANSIENT_DNS_CODES = new Set([
  "EAI_AGAIN", "ESERVFAIL", "ETIMEOUT", "ECONNREFUSED", "ECONNRESET",
  "EREFUSED", "EBUSY", "EIO",
]);

function dnsCode(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : "";
}

function isTransientDnsError(error: unknown): boolean {
  const code = dnsCode(error);
  return TRANSIENT_DNS_CODES.has(code);
}

function isNoRecordError(error: unknown): boolean {
  const code = dnsCode(error);
  return code === "ENODATA" || code === "ENOTFOUND";
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Retry temporary resolver failures; never convert them into permanent negatives. */
async function resolveWithRetry<T>(operation: () => Promise<T>): Promise<
  { ok: true; value: T } | { ok: false; error: unknown }
> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return { ok: true, value: await operation() };
    } catch (error) {
      lastError = error;
      // Retry every non-definitive DNS failure. Some resolvers use codes that
      // differ by platform; only NXDOMAIN/NODATA are treated as final answers.
      if (isNoRecordError(error) || attempt === MAX_RETRIES) break;
      await wait(150 * (attempt + 1));
    }
  }
  return { ok: false, error: lastError };
}

function inconclusive(domain: string, reason: string): DomainScanResult {
  return { domain, status: "inconclusive", reason };
}

function remember(domain: string, status: CachedResult["status"], reason: string): DomainScanResult {
  cache.set(domain, { status, reason, at: Date.now() });
  return { domain, status, reason };
}

/**
 * Checks mail routing, not mailbox existence. A positive MX or implicit-MX
 * address record means the domain has a mail-routing path; it cannot prove
 * that a particular local part/mailbox exists.
 */
async function probeDomain(domain: string): Promise<DomainScanResult> {
  const key = domain.toLowerCase();
  const hit = cache.get(key);
  if (hit) {
    const ttl = hit.status === "deliverable" ? POSITIVE_CACHE_MS : NEGATIVE_CACHE_MS;
    if (Date.now() - hit.at < ttl) {
      return { domain: key, status: hit.status, reason: hit.reason };
    }
    cache.delete(key);
  }

  const dns = await import("node:dns/promises");
  const mxResult = await resolveWithRetry(() => dns.resolveMx(key));

  if (mxResult.ok) {
    const records = mxResult.value;
    // RFC 7505 Null MX explicitly states that the domain does not accept email.
    if (records.some((record) => record.exchange === ".")) {
      return remember(key, "undeliverable", "Domain publishes Null MX and explicitly does not accept email.");
    }
    if (records.some((record) => Boolean(record.exchange))) {
      return remember(key, "deliverable", "Mail exchanger records found; domain has a mail-routing path.");
    }
    // An empty successful MX answer is treated like no MX and checked for implicit MX.
  } else if (isTransientDnsError(mxResult.error)) {
    return inconclusive(key, `Temporary DNS resolver failure while checking MX (${dnsCode(mxResult.error) || "unknown"}); retry required.`);
  } else if (!isNoRecordError(mxResult.error)) {
    return inconclusive(key, `MX lookup was inconclusive (${dnsCode(mxResult.error) || "unknown DNS error"}); retry required.`);
  } else if (dnsCode(mxResult.error) === "ENOTFOUND") {
    return remember(key, "undeliverable", "DNS reports that the domain does not exist (NXDOMAIN).");
  }

  // No MX record: SMTP permits implicit MX when A or AAAA records exist.
  const [aResult, aaaaResult] = await Promise.all([
    resolveWithRetry(() => dns.resolve4(key)),
    resolveWithRetry(() => dns.resolve6(key)),
  ]);

  const hasA = aResult.ok && aResult.value.length > 0;
  const hasAaaa = aaaaResult.ok && aaaaResult.value.length > 0;
  if (hasA || hasAaaa) {
    return remember(key, "deliverable", "No MX record, but an A/AAAA address exists for implicit mail routing.");
  }

  const temporaryFailure =
    (!aResult.ok && !isNoRecordError(aResult.error)) ||
    (!aaaaResult.ok && !isNoRecordError(aaaaResult.error));
  if (temporaryFailure) {
    const codes = [aResult, aaaaResult]
      .filter((result): result is { ok: false; error: unknown } => !result.ok)
      .map((result) => dnsCode(result.error))
      .filter(Boolean);
    return inconclusive(key, `Address-record lookup was inconclusive (${codes.join(", ") || "DNS error"}); retry required.`);
  }

  if (
    (!aResult.ok && dnsCode(aResult.error) === "ENOTFOUND") ||
    (!aaaaResult.ok && dnsCode(aaaaResult.error) === "ENOTFOUND")
  ) {
    return remember(key, "undeliverable", "DNS reports that the domain does not exist (NXDOMAIN).");
  }

  return remember(key, "undeliverable", "No MX, A, or AAAA records were found; no implicit mail-routing path exists.");
}

/** Scan each unique email domain; transient DNS failures remain inconclusive. */
export const scanDomains = createServerFn({ method: "POST" })
  .inputValidator((input: { domains: string[] }) => {
    const raw = Array.isArray(input?.domains) ? input.domains : [];
    const domains = [...new Set(raw.map((d) => String(d ?? "").trim().toLowerCase())
      .filter((d) => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(d) && d.length < 253))].slice(0, 20000);
    return { domains };
  })
  .middleware([requireSupabaseAuth])
  .handler(async ({ data }): Promise<{ results: DomainScanResult[] }> => {
    const results = new Array<DomainScanResult>(data.domains.length);
    let cursor = 0;
    const maxWorkers = Math.min(12, data.domains.length);
    let activeWorkers = maxWorkers;
    let consecutiveInconclusive = 0;
    const worker = async (workerId: number) => {
      while (workerId < activeWorkers) {
        const index = cursor++;
        if (index >= data.domains.length) return;
        const domain = data.domains[index];
        if (!domain) return;
        const result = await probeDomain(domain);
        results[index] = result;
        if (result.status === "inconclusive") {
          consecutiveInconclusive++;
          // If several concurrent lookups remain inconclusive after retries,
          // reduce pressure for the remaining queue (40 → 20 → 10).
          if (consecutiveInconclusive >= 3 && activeWorkers > 6) {
            activeWorkers = Math.max(6, Math.floor(activeWorkers / 2));
            consecutiveInconclusive = 0;
          }
        } else {
          consecutiveInconclusive = 0;
        }
      }
    };
    // Start fast, then back off only when repeated inconclusive DNS outcomes
    // suggest the resolver is struggling. Every result stays indexed by domain.
    await Promise.all(Array.from({ length: maxWorkers }, (_, workerId) => worker(workerId)));
    return { results };
  });
