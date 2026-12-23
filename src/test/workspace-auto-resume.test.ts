import { describe, expect, it } from "vitest";
import { AUTO_RESUME_DEFAULT, canAutoResumeWorkspaceCampaign } from "@/features/workspace/persist";

describe("workspace Auto Resume", () => {
  it("is enabled by default", () => {
    expect(AUTO_RESUME_DEFAULT).toBe(true);
  });

  it("resumes a loaded, enabled, unfinished campaign with pending recipients", () => {
    expect(canAutoResumeWorkspaceCampaign({
      preferenceReady: true,
      enabled: true,
      status: "paused",
      pendingRecipients: 2,
    })).toBe(true);
  });

  it("does not resume when the saved setting is off", () => {
    expect(canAutoResumeWorkspaceCampaign({
      preferenceReady: true,
      enabled: false,
      status: "paused",
      pendingRecipients: 2,
    })).toBe(false);
  });

  it("does not restart completed campaigns or campaigns with no pending recipients", () => {
    expect(canAutoResumeWorkspaceCampaign({
      preferenceReady: true,
      enabled: true,
      status: "completed",
      pendingRecipients: 2,
    })).toBe(false);
    expect(canAutoResumeWorkspaceCampaign({
      preferenceReady: true,
      enabled: true,
      status: "paused",
      pendingRecipients: 0,
    })).toBe(false);
  });
});