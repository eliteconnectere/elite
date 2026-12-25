import { createServerFn } from "@tanstack/react-start";

export type DomainScanResult = { domain: string; deliverable: boolean; reason: string };
const cache = new Map<string, { ok: boolean; reason: string; at: number }>();
const CACHE_MS = 10 * 60 * 1000;

async function probeDomain(domain: string): Promise<{ ok: boolean; reason: string }> {
  const key = domain.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { ok: hit.ok, reason: hit.reason };
  const dns = await import("node:dns/promises");
  try {
    const mx = await dns.resolveMx(key);
    if (Array.isArray(mx) && mx.length) {
      const result = { ok: true, reason: "MX records found — domain can receive mail", at: Date.now() };
      cache.set(key, result); return { ok: true, reason: result.reason };
    }
  } catch {}
  try {
    const a = await dns.resolve4(key);
    if (Array.isArray(a) && a.length) {
      const result = { ok: true, reason: "No MX, but domain resolves — treated as deliverable", at: Date.now() };
      cache.set(key, result); return { ok: true, reason: result.reason };
    }
  } catch {}
  const result = { ok: false, reason: "Domain has no mail servers (no MX / no DNS) — likely invalid", at: Date.now() };
  cache.set(key, result); return { ok: false, reason: result.reason };
}

/** Check every unique email domain concurrently, with an in-memory DNS cache. */
export const scanDomains = createServerFn({ method: "POST" })
  .inputValidator((input: { domains: string[] }) => {
    const raw = Array.isArray(input?.domains) ? input.domains : [];
    const domains = [...new Set(raw.map((d) => String(d ?? "").trim().toLowerCase())
      .filter((d) => d.length > 0 && d.includes(".") && d.length < 253))].slice(0, 20000);
    return { domains };
  })
  .handler(async ({ data }): Promise<{ results: DomainScanResult[] }> => {
    const results = new Array<DomainScanResult>(data.domains.length);
    let cursor = 0;
    const worker = async () => {
      while (true) {
        const index = cursor++;
        if (index >= data.domains.length) return;
        const domain = data.domains[index];
        if (!domain) return;
        const { ok, reason } = await probeDomain(domain);
        results[index] = { domain, deliverable: ok, reason };
      }
    };
    await Promise.all(Array.from({ length: Math.min(40, data.domains.length) }, () => worker()));
    return { results };
  });
