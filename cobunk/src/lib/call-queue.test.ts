import { describe, expect, it } from "vitest";
import { callQueue, nextAgency, sessionAgency, sessionQueue } from "./call-queue";
import type { Agency, AgencyCall } from "./types";

const agency = (id: string, call: AgencyCall, over: Partial<Agency> = {}): Agency => ({
  id,
  orgId: "org",
  name: id,
  kind: "government",
  contactRole: "Housing",
  providerList: "not_asked",
  call,
  createdAt: "2026-12-01",
  ...over,
});

const agencies: Agency[] = [
  agency("partner", "partner"),
  agency("talked", "talked"),
  agency("new", "not_called"),
  agency("callback", "call_back"),
  agency("voicemail", "voicemail"),
  agency("meeting", "meeting"),
  agency("notnow", "not_now"),
];

describe("callQueue", () => {
  it("orders call-backs, new agencies, voicemail and talked-to, and leaves everyone else out", () => {
    expect(callQueue(agencies).map((a) => a.id)).toEqual(["callback", "new", "voicemail", "talked"]);
  });

  it("keeps the agency list's order within a status", () => {
    const two = [agency("second", "not_called"), agency("first", "not_called")];
    expect(callQueue(two).map((a) => a.id)).toEqual(["second", "first"]);
  });
});

describe("sessionQueue", () => {
  it("puts an agency that is not in the queue at the top of it", () => {
    const queue = sessionQueue(agencies, agencies[0]);
    expect(queue.map((a) => a.id)).toEqual(["partner", "callback", "new", "voicemail", "talked"]);
  });

  it("leaves the queue alone when the session's agency is already in it", () => {
    expect(sessionQueue(agencies, agencies[2]).map((a) => a.id)).toEqual(["callback", "new", "voicemail", "talked"]);
  });

  it("is just the queue when the session has no agency", () => {
    expect(sessionQueue(agencies).map((a) => a.id)).toEqual(["callback", "new", "voicemail", "talked"]);
  });
});

describe("sessionAgency", () => {
  const queue = sessionQueue(agencies, agencies[0]);

  it("keeps the session on its agency after logging takes it off the queue", () => {
    const logged = agencies.map((a) => (a.id === "callback" ? { ...a, call: "meeting" as AgencyCall } : a));
    const after = callQueue(logged);
    expect(sessionAgency(logged, "callback", after)?.id).toBe("callback");
  });

  it("falls back to the head of the queue for no pick or a pick that no longer exists", () => {
    expect(sessionAgency(agencies, null, queue)?.id).toBe("partner");
    expect(sessionAgency(agencies, "gone", queue)?.id).toBe("partner");
  });
});

describe("nextAgency", () => {
  const queue = sessionQueue(agencies, agencies[0]);

  it("walks the queue in order", () => {
    expect(nextAgency(queue, "partner")?.id).toBe("callback");
    expect(nextAgency(queue, "callback")?.id).toBe("new");
  });

  it("ends the session once every agency has been logged", () => {
    expect(nextAgency(queue, "talked", new Set(["partner", "callback", "new", "voicemail", "talked"]))).toBeUndefined();
  });

  it("keeps walking after a call that re-sorts its agency to the end", () => {
    // Logging “talked” moves the agency last in the queue; the agencies above it still need a call.
    expect(nextAgency(queue, "talked", new Set(["talked"]))?.id).toBe("partner");
    expect(nextAgency(queue, "callback", new Set(["partner", "callback"]))?.id).toBe("new");
  });

  it("starts at the head when the agency is not in the queue", () => {
    expect(nextAgency(queue, null)?.id).toBe("partner");
    expect(nextAgency(queue, "gone")?.id).toBe("partner");
  });
});
