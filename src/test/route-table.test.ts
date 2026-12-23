import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
const sample = (p: string) => p.replace(/\$[A-Za-z]+/g, "123e4567-e89b-12d3-a456-426614174000");
const pageRoutes = Object.keys(router.routesByPath).filter((p) => !p.startsWith("/api/"));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return name === "test" ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && name !== "routeTree.gen.ts" ? [full] : [];
  });
}

describe("route table", () => {
  it("lists every page route we ship", () => {
    expect(pageRoutes.sort()).toEqual(
      [
        "/", "/account", "/app", "/auth", "/auth/callback", "/billing/return", "/learn-more",
        "/privacy", "/reset-password", "/review", "/rex", "/rex/$id", "/support", "/terms", "/unsubscribe",
      ].sort(),
    );
  });

  it.each(pageRoutes)("%s resolves to its own route, not the root 404", (route) => {
    const matches = router.matchRoutes(sample(route));
    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    expect(matches.at(-1)?.fullPath ?? "").toBe(route === "/" ? "/" : route);
  });

  // A leaf nested under a parent that has no <Outlet /> renders the parent's page
  // instead of its own (/auth/callback showed the sign-in form). Leaves must not
  // inherit a page parent.
  it.each(["/auth/callback", "/rex/123e4567-e89b-12d3-a456-426614174000"])(
    "%s is not nested inside the /auth or /rex page",
    (url) => {
      const ids = router.matchRoutes(url).map((m) => m.routeId);
      expect(ids).toHaveLength(2);
      expect(ids[0]).toBe(rootRouteId);
    },
  );

  it("unknown paths fall through to not found", () => {
    expect(router.matchRoutes("/definitely-not-a-route").at(-1)?.routeId).toBe(rootRouteId);
  });

  it("every internal link and navigation target in the source points at a real route", () => {
    const targets = new Map<string, string>();
    const patterns = [
      /\bto=["'{]+(\/[^"'`}\s]*)/g,
      /navigate\(\{\s*to:\s*["'](\/[^"']*)["']/g,
      /\bhref=["'](\/[^"'#?]*)/g,
      /window\.location\.(?:assign|href\s*=)\s*\(?\s*["'](\/[^"'#?]*)["']/g,
    ];
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      for (const re of patterns) for (const m of text.matchAll(re)) targets.set(m[1]!, file);
    }
    expect(targets.size).toBeGreaterThan(10);
    const staticFiles = new Set(["/favicon.png", "/favicon.ico", "/apple-touch-icon.png", "/manifest.webmanifest"]);
    const broken = [...targets].filter(([url]) => {
      if (staticFiles.has(url) || url === "/rex/" || url.startsWith("/api/")) return false;
      return router.matchRoutes(url).at(-1)?.routeId === rootRouteId;
    });
    expect(broken).toEqual([]);
  });
});
