import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  behaviorAbsenceRule: { findUnique: vi.fn() },
  behaviorAbsenceRound: { findUnique: vi.fn(), upsert: vi.fn() },
  term: { findFirst: vi.fn() },
  timetableSlot: { findMany: vi.fn() },
  scannerDevice: { findMany: vi.fn() },
  enrollment: { findMany: vi.fn() },
  dailyAttendance: { findMany: vi.fn(), createMany: vi.fn(), updateMany: vi.fn() },
  schoolEntry: { findMany: vi.fn() },
  classAttendance: { findMany: vi.fn() },
  leaveRequest: { findMany: vi.fn() },
  behaviorPointEntry: { createMany: vi.fn() },
  auditLog: { create: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ default: { ...db, $transaction: (run: (tx: typeof db) => unknown) => run(db) } }));

import { getAbsencePreview, runAbsenceRound } from "@/features/behavior/services/absence-service";

const now = new Date("2026-11-30T08:00:00Z");
const monday = new Date("2026-11-30");
const healthyScanner = {
  id: "scanner",
  name: "ประตูหน้า",
  admsSerial: "CS100",
  admsLastSeenAt: new Date("2026-11-30T07:59:45Z"),
  admsLastUploadAt: null,
  admsLastUploadResult: null,
  verificationSessions: [],
  kioskUser: { role: "KIOSK", isActive: true, isDeleted: false },
};

beforeEach(() => {
  vi.resetAllMocks();
  db.behaviorAbsenceRule.findUnique.mockResolvedValue({ enabled: true, effectiveFrom: monday, cutoffTime: "15:00", points: 8, excludedDates: [] });
  db.term.findFirst.mockResolvedValue({ id: "term" });
  db.behaviorAbsenceRound.findUnique.mockResolvedValue(null);
  db.timetableSlot.findMany.mockResolvedValue([{ classroomId: "room" }]);
  db.scannerDevice.findMany.mockResolvedValue([healthyScanner]);
  db.enrollment.findMany.mockResolvedValue(["missing", "at-gate", "at-homeroom", "at-class", "approved-leave"].map((studentId) => ({ studentId, classroomId: "room" })));
  db.dailyAttendance.findMany.mockResolvedValue([{ studentId: "at-homeroom", status: "PRESENT", isDeleted: false }]);
  db.schoolEntry.findMany.mockResolvedValue([{ studentId: "at-gate" }]);
  db.classAttendance.findMany.mockResolvedValue([{ studentId: "at-class" }]);
  db.leaveRequest.findMany.mockResolvedValue([{ studentId: "approved-leave" }]);
  db.behaviorPointEntry.createMany.mockResolvedValue({ count: 1 });
});

describe("absence preview", () => {
  it("shows candidates before cutoff and identifies scanners awaiting sync without writing", async () => {
    db.scannerDevice.findMany.mockResolvedValue([{ ...healthyScanner, admsLastSeenAt: null }]);
    const result = await getAbsencePreview("2026-11-30", ["missing", "approved-leave"], new Date("2026-11-30T07:45:00Z"));
    expect(result).toEqual({ status: "preview", points: 8, cutoffTime: "15:00", candidateIds: ["missing"], scannerNames: ["ประตูหน้า"], hasScanners: true });
    expect(db.enrollment.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ studentId: { in: ["missing", "approved-leave"] } }) }));
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();
    expect(db.behaviorAbsenceRound.upsert).not.toHaveBeenCalled();
  });

  it("shows only held historical rounds and omits estimates after completion", async () => {
    const nextDay = new Date("2026-12-01T08:00:00Z");
    expect(await getAbsencePreview("2026-11-30", ["missing"], nextDay)).toBeNull();
    db.behaviorAbsenceRound.findUnique.mockResolvedValue({ completedAt: now });
    expect(await getAbsencePreview("2026-11-30", ["missing"], nextDay)).toEqual({ status: "completed" });
    expect(db.enrollment.findMany).not.toHaveBeenCalled();
  });
});

describe("absence round writes", () => {
  it("holds the round while a scanner is reserved for verification", async () => {
    db.scannerDevice.findMany.mockResolvedValue([{ ...healthyScanner, verificationSessions: [{ id: "test-round" }] }]);
    expect(await runAbsenceRound({ now })).toEqual({ status: "held" });
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();
  });

  it("records only absent eligible students and skips a round already completed", async () => {
    expect(await runAbsenceRound({ now })).toEqual({ status: "completed", count: 1 });
    expect(db.enrollment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ student: { isDeleted: false, faceConsent: true } }),
    }));
    expect(db.behaviorPointEntry.createMany).toHaveBeenCalledWith({ data: [{
      studentId: "missing", termId: "term", source: "ABSENCE_ENTRY", sourceKey: "absence:term:missing:2026-11-30",
      delta: -8, title: expect.any(String), note: expect.any(String), actorUserId: null,
    }], skipDuplicates: true });
    expect(db.dailyAttendance.createMany).toHaveBeenCalledWith({ data: [{
      termId: "term", classroomId: "room", studentId: "missing", date: monday, status: "ABSENT", autoAbsence: true,
    }] });

    db.behaviorAbsenceRound.findUnique.mockResolvedValue({ completedAt: now, deductions: 1 });
    expect(await runAbsenceRound({ now })).toEqual({ status: "completed", count: 1 });
    expect(db.behaviorPointEntry.createMany).toHaveBeenCalledTimes(1);
  });

  it("holds when a scanner is offline, and waits for an administrator to retry", async () => {
    db.scannerDevice.findMany.mockResolvedValue([{ ...healthyScanner, admsLastSeenAt: null }]);
    expect(await runAbsenceRound({ now })).toEqual({ status: "held" });
    expect(db.behaviorAbsenceRound.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: { termId: "term", date: monday, checkedAt: now } }));
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();

    db.behaviorAbsenceRound.findUnique.mockResolvedValue({ completedAt: null });
    db.scannerDevice.findMany.mockResolvedValue([healthyScanner]);
    expect(await runAbsenceRound({ now })).toEqual({ status: "held" });
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();

    expect(await runAbsenceRound({ now, actorId: "admin", reviewDate: monday })).toEqual({ status: "completed", count: 1 });
  });

  it("does not create a new round for an arbitrary past date", async () => {
    expect(await runAbsenceRound({ now: new Date("2026-12-01T08:00:00Z"), reviewDate: monday, actorId: "admin" })).toEqual({ status: "skipped" });
    expect(db.scannerDevice.findMany).not.toHaveBeenCalled();
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();
  });

  it("does not mark absence if the classroom has no scheduled lessons", async () => {
    db.timetableSlot.findMany.mockResolvedValue([]);
    expect(await runAbsenceRound({ now })).toEqual({ status: "skipped" });
    expect(db.behaviorPointEntry.createMany).not.toHaveBeenCalled();
    expect(db.behaviorAbsenceRound.upsert).not.toHaveBeenCalled();
  });
});
