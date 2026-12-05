import { describe, expect, it, vi } from "vitest";
import { getLiveReportRooms, getLiveScan } from "@/features/faces/services/live-scan-service";
import { decryptSession, encryptSession } from "@/lib/session";

const { device, events, students, scanSetting, term, classrooms, enrollments, entries } = vi.hoisted(() => ({
  device: vi.fn(), events: vi.fn(), students: vi.fn(), scanSetting: vi.fn(),
  term: vi.fn(), classrooms: vi.fn(), enrollments: vi.fn(), entries: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ default: {
  scanSetting: { findUnique: scanSetting },
  scannerDevice: { findFirst: device }, scannerSyncEvent: { findMany: events }, student: { findMany: students },
  term: { findFirst: term }, classroom: { findMany: classrooms },
  enrollment: { findMany: enrollments }, schoolEntry: { findMany: entries },
} }));
const viewer = { id: "kiosk-a", role: "KIOSK" } as const;

describe("dedicated kiosk display", () => {
  it("uses the Bangkok report day and returns only per-room enrollment and attendance counts", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-01T23:25:00Z"));
      device.mockResolvedValue({ id: "assigned-device" });
      scanSetting.mockResolvedValue({ scanStartTime: "06:15", lateAfterTime: "08:15", dismissalTime: "17:00" });
      term.mockResolvedValue({ id: "term" });
      classrooms.mockResolvedValue([{ id: "room-a", code: "ม.1/1", gradeLevel: "ม.1" }, { id: "room-b", code: "ม.1/2" }]);
      enrollments.mockResolvedValue([{ studentId: "a", classroomId: "room-a" }, { studentId: "b", classroomId: "room-a" }]);
      entries.mockResolvedValue([{ studentId: "a", checkInAt: new Date(), checkOutAt: new Date() }, { studentId: "outside", checkInAt: new Date() }]);
      expect(await getLiveReportRooms(viewer, "assigned-device")).toEqual([
        { id: "room-a", code: "ม.1/1", total: 2, present: 1, left: 1 },
        { id: "room-b", code: "ม.1/2", total: 0, present: 0, left: 0 },
      ]);
      expect(entries.mock.lastCall?.[0].where).toMatchObject({ termId: "term", date: new Date("2026-12-02T00:00:00Z") });
      expect(device.mock.lastCall?.[0].where).toMatchObject({ id: "assigned-device", kioskUserId: viewer.id, displayOverride: "REPORT" });
    } finally { vi.useRealTimers(); }
  });

  it("skips room data for another device or outside report hours", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-02T12:00:00+07:00"));
      device.mockClear();
      entries.mockClear();
      expect(await getLiveReportRooms({ ...viewer, displayDeviceId: "assigned-device" }, "another-device")).toBeNull();
      expect(device).not.toHaveBeenCalled();
      device.mockResolvedValue({ id: "assigned-device" });
      expect(await getLiveReportRooms(viewer, "assigned-device")).toBeNull();
      expect(entries).not.toHaveBeenCalled();
      device.mockResolvedValue(null);
      expect(await getLiveReportRooms(viewer, "assigned-device")).toBeNull();
      expect(entries).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });
  it("keeps the display token separate from dashboard tokens", async () => {
    vi.stubEnv("SESSION_SECRET", "separate-display-and-dashboard-session-test-key");
    try {
      const payload = { userId: viewer.id, role: viewer.role, expiresAt: new Date().toISOString() };
      const token = await encryptSession(payload, true);
      expect(await decryptSession(token)).toBeNull();
      expect(await decryptSession(token, true)).toEqual(payload);
      expect(await decryptSession(await encryptSession(payload), true)).toBeNull();
    } finally { vi.unstubAllEnvs(); }
  });
  it("scopes devices to the account and skips attendance queries while asleep", async () => {
    device.mockResolvedValue({ displayOverride: "OFF" });
    expect(await getLiveScan(viewer, "device")).toEqual({ paused: true, scan: null, history: [], showHistory: false });
    expect(device.mock.calls.at(-1)?.[0].where).toMatchObject({ kioskUserId: viewer.id, removedAt: null });
    expect(events).not.toHaveBeenCalled();
  });
  it("keeps a dedicated display token pinned to its original device", async () => {
    const deviceId = "1fcadb26-361f-4c77-9dde-759cb13d861f";
    vi.stubEnv("SESSION_SECRET", "separate-display-and-dashboard-session-test-key");
    try {
      const payload = { userId: viewer.id, role: viewer.role, expiresAt: new Date().toISOString(), displayDeviceId: deviceId };
      const token = await encryptSession(payload, true);
      expect(await decryptSession(token, true)).toEqual(payload);
      device.mockClear();
      const boundViewer = { ...viewer, displayDeviceId: deviceId };
      expect(await getLiveScan(boundViewer, "bcef2286-8c85-40a1-87cf-ffdef46f318e")).toEqual({ paused: true, scan: null, history: [], showHistory: false });
      expect(device).not.toHaveBeenCalled();
      device.mockResolvedValue({ displayOverride: "OFF" });
      expect(await getLiveScan(boundViewer, deviceId)).toEqual({ paused: true, scan: null, history: [], showHistory: false });
      expect(device.mock.calls.at(-1)?.[0].where).toMatchObject({ id: deviceId, kioskUserId: viewer.id, removedAt: null });
    } finally { vi.unstubAllEnvs(); }
  });
  it("omits hidden names and times from current and previous scan responses", async () => {
    device.mockResolvedValue({ displayOverride: "ON", showStudentName: false, showScanTime: false, showScanHistory: true });
    const now = new Date();
    events.mockResolvedValue(["checked_out", "checked_in"].map((result, i) => ({
      eventId: String(i), studentId: "student", result, createdAt: now, capturedAt: now,
    })));
    students.mockResolvedValue([{ id: "student", firstName: "Example", lastName: "Student" }]);
    const response = await getLiveScan(viewer, "device");
    expect(response.showHistory).toBe(true);
    expect(response.scan).toMatchObject({ direction: "out", firstName: "", time: "" });
    expect(response.history).toMatchObject([{ direction: "in", firstName: "", time: "" }]);
  });
  it("shows a new scan during scheduled night rest and restores the daytime playlist", async () => {
    vi.useFakeTimers();
    try {
      const now = new Date("2026-12-01T18:10:00+07:00");
      vi.setSystemTime(now);
      device.mockResolvedValue({ displayOverride: "AUTO", displayScheduleEnabled: true,
        displayOnTime: "06:00", displayOffTime: "18:00", slides: [{ id: "photo" }] });
      events.mockResolvedValue([{ eventId: "new", studentId: "s", result: "checked_in", createdAt: now, capturedAt: now }]);
      students.mockResolvedValue([{ id: "s" }]);
      expect(await getLiveScan(viewer, "device")).toMatchObject({ paused: true, slides: [], scan: { id: "new" } });
      vi.advanceTimersByTime(15001);
      expect(await getLiveScan(viewer, "device")).toMatchObject({ paused: true, scan: null });
      vi.setSystemTime(new Date("2026-12-02T06:00:00+07:00"));
      expect(await getLiveScan(viewer, "device")).toMatchObject({ paused: false, slides: ["photo"], scan: null });
    } finally { vi.useRealTimers(); }
  });
  it("keeps the latest daytime result visible only in the requested view", async () => {
    vi.useFakeTimers();
    try {
    scanSetting.mockResolvedValue({ scanStartTime: "06:15", lateAfterTime: "08:15", dismissalTime: "17:00" });
    vi.setSystemTime(new Date("2026-12-02T06:15:00+07:00"));
    const earlier = new Date(Date.now() - 60000);
    device.mockResolvedValue({ displayOverride: "ON", showStudentName: true, showScanTime: true, showScanHistory: false });
    events.mockResolvedValue([{ eventId: "older", studentId: "s", result: "checked_in", createdAt: earlier, capturedAt: earlier }]);
    students.mockResolvedValue([{ id: "s", firstName: "สมใจ", lastName: "ดี" }]);
    expect((await getLiveScan(viewer, "device")).scan).toBeNull();
    device.mockResolvedValue({ displayOverride: "REPORT", showStudentName: true, showScanTime: true, showScanHistory: false });
    const held = await getLiveScan(viewer, "device");
    expect(held.showHistory).toBe(true);
    expect(held.history).toEqual([held.scan]);
    expect(held.scan).toMatchObject({ firstName: "สมใจ ดี", time: expect.stringMatching(/\d+:\d+/) });
    for (const [time, active] of [["06:14", false], ["08:14", true], ["08:15", false], ["16:59", false], ["17:00", true], ["18:29", true], ["18:30", false]] as const) {
      vi.setSystemTime(new Date(`2026-12-02T${time}:00+07:00`));
      const report = await getLiveScan(viewer, "device");
      expect(report.reportActive).toBe(active);
      expect(report.slides).toEqual([]);
      if (!active) expect(report).toMatchObject({ scan: null, paused: false, nextReport: expect.any(String) });
    }
    expect((await getLiveScan(viewer, "device")).nextReport).toBe("พรุ่งนี้ 06:15 น.");
    } finally { vi.useRealTimers(); }
  });
  it("shows a repeat once while retaining the same student's opposite direction", async () => {
    device.mockResolvedValue({ displayOverride: "ON", showScanHistory: true });
    const now = new Date();
    events.mockResolvedValue(["already_out", "checked_out", "checked_in"].map((result, i) => ({
      eventId: String(i), studentId: "s", result, createdAt: now, capturedAt: now,
    })));
    students.mockResolvedValue([{ id: "s" }]);
    const response = await getLiveScan(viewer, "device");
    expect(response.scan).toMatchObject({ direction: "out", alreadyRecorded: true });
    expect(response.history.map(row => row.direction)).toEqual(["in"]);
  });
  it("lets the display distinguish a hidden history from an empty history", async () => {
    events.mockResolvedValue([]);
    students.mockResolvedValue([]);
    device.mockResolvedValue({ displayOverride: "ON", showScanHistory: true });
    expect(await getLiveScan(viewer, "device")).toMatchObject({ showHistory: true, history: [] });

    device.mockResolvedValue({ displayOverride: "ON", showScanHistory: false });
    expect(await getLiveScan(viewer, "device")).toMatchObject({ showHistory: false, history: [] });
    expect(events.mock.calls.at(-1)?.[0].take).toBe(1);
  });
});
