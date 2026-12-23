import { describe, expect, it } from "vitest";
import { upgradeOptions } from "@/features/premium/Premium";

describe("Company tier feature access", () => {
  it("does not offer paid upgrades to Company owners or invited Company Admins", () => {
    expect(upgradeOptions("company")).toEqual([]);
    expect(upgradeOptions("company", ["premium", "promaxx"])).toEqual([]);
  });
});
