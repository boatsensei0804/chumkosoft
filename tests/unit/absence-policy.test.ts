import { describe, expect, it } from "vitest";
import { absenceCandidates, absenceRoundDate, scannersReadyForAbsence } from "@/features/behavior/absence-policy";

const now = new Date("2026-11-30T08:00:00Z");
const date = new Date("2026-11-30T00:00:00Z");
const ready = {
  lastSeen: new Date("2026-11-30T07:59:45Z"),
  ready: true,
  pendingCount: 0,
  failureAt: null,
};
const rule = { effectiveFrom: date, cutoffTime: "15:00", excludedDates: [] };

describe("automatic absence policy", () => {
  it("uses Bangkok cutoff time and never processes earlier days by default", () => {
    expect(absenceRoundDate(new Date("2026-11-30T07:59:59Z"), rule)).toBeNull();
    expect(absenceRoundDate(now, rule)).toEqual(date);
    expect(absenceRoundDate(new Date("2026-12-01T08:00:00Z"), rule)).toEqual(new Date("2026-12-01T00:00:00Z"));
    expect(absenceRoundDate(new Date("2026-11-27T08:00:00Z"), rule)).toBeNull();
  });

  it("excludes weekends and school holidays", () => {
    expect(absenceRoundDate(new Date("2026-12-05T08:00:00Z"), rule)).toBeNull();
    expect(absenceRoundDate(now, { ...rule, excludedDates: ["2026-11-30"] })).toBeNull();
  });

  it("holds if any expected scanner is offline, queued, or failed within the monitored interval", () => {
    expect(scannersReadyForAbsence([ready], now, new Date("2026-11-30T00:00:00Z"))).toBe(true);
    expect(scannersReadyForAbsence([], now, new Date("2026-11-30T00:00:00Z"))).toBe(false);
    for (const device of [
      { ...ready, lastSeen: null },
      { ...ready, lastSeen: new Date("2026-11-30T07:56:00Z") },
      { ...ready, ready: false },
      { ...ready, pendingCount: 1 },
      { ...ready, failureAt: new Date("2026-11-30T02:00:00Z") },
    ]) {
      expect(scannersReadyForAbsence([ready, device], now, new Date("2026-11-30T00:00:00Z"))).toBe(false);
    }
  });

  it("excludes arrivals, approved leave and teacher confirmations while deduplicating students", () => {
    const enrolled = ["arrived", "homeroom", "class", "approved", "missing", "missing", "explicit-absence"].map((studentId) => ({ studentId, classroomId: "room" }));
    expect(absenceCandidates(enrolled, [
      ["arrived"], ["homeroom"], ["class"], ["approved"],
    ])).toEqual([{ studentId: "missing", classroomId: "room" }, { studentId: "explicit-absence", classroomId: "room" }]);
  });
});
