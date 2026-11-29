import { beforeEach, expect, it, vi } from "vitest";
import { archiveAcademicRecord } from "@/features/academic-records/archive-service";

const db = vi.hoisted(() => ({
  $queryRaw: vi.fn(), $executeRaw: vi.fn(), user: { findFirst: vi.fn() },
  courseOffering: { findMany: vi.fn(), updateMany: vi.fn() },
  timetableSlot: { findMany: vi.fn(), updateMany: vi.fn() },
  enrollment: { findMany: vi.fn(), updateMany: vi.fn() },
  auditLog: { create: vi.fn() },
}));

vi.mock("@/lib/prisma", () => ({ default: { $transaction: (run: (tx: typeof db) => unknown) => run(db) } }));

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findFirst.mockResolvedValue({ id: "admin" });
  db.$queryRaw.mockResolvedValue([{ code: "A01", isDeleted: false }]);
  db.courseOffering.findMany.mockResolvedValue([{ id: "past-offering", term: { id: "prior-term", name: "ภาคเรียนก่อน" } }]);
  db.timetableSlot.findMany.mockResolvedValue([{ id: "slot", term: { id: "prior-term", name: "ภาคเรียนก่อน" } }]);
  db.enrollment.findMany.mockResolvedValue([{ id: "enrollment", term: { id: "prior-term", name: "ภาคเรียนก่อน" } }]);
});

it("archives a classroom with the previewed enrollment and timetable across terms", async () => {
  const result = await archiveAcademicRecord("admin", "classroom", "room");
  expect(result.preview).toMatchObject({ offerings: 1, slots: 1, enrollments: 1, terms: [{ name: "ภาคเรียนก่อน", offerings: 1 }] });
  expect(db.$executeRaw).not.toHaveBeenCalled();
  expect(db.courseOffering.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { classroomId: "room", isDeleted: false } }));
  expect((await archiveAcademicRecord("admin", "classroom", "room", result.preview?.token)).ok).toBe(true);
  expect(db.timetableSlot.updateMany).toHaveBeenCalledWith({
    where: { id: { in: ["slot"] }, isDeleted: false },
    data: { isDeleted: true, deletedAt: expect.any(Date) },
  });
  expect(db.courseOffering.updateMany).toHaveBeenCalledOnce();
  expect(db.enrollment.updateMany).toHaveBeenCalledOnce();
  expect(db.auditLog.create).toHaveBeenCalledOnce();
});

it("requires a new confirmation when the linked IDs change even if the counts stay the same", async () => {
  const result = await archiveAcademicRecord("admin", "course", "course");
  db.courseOffering.findMany.mockResolvedValue([{ id: "new-offering", term: { id: "prior-term", name: "ภาคเรียนก่อน" } }]);
  const changed = await archiveAcademicRecord("admin", "course", "course", result.preview?.token);
  expect(changed.ok).toBe(false);
  expect(changed.preview?.token).toBeDefined();
  expect(changed.preview?.token).not.toBe(result.preview?.token);
  expect(db.courseOffering.updateMany).not.toHaveBeenCalled();
});

it("can archive children linked to a room already in trash without archiving a classroom's enrollments", async () => {
  db.$queryRaw.mockResolvedValue([{ code: "A01::deleted::room", isDeleted: true }]);
  const result = await archiveAcademicRecord("admin", "room", "room");
  expect(result.preview).toMatchObject({ offerings: 1, slots: 1, enrollments: 0 });
  expect(db.timetableSlot.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { isDeleted: false, OR: [{ courseOffering: { roomId: "room" } }, { roomId: "room" }] },
  }));
  expect((await archiveAcademicRecord("admin", "room", "room", result.preview?.token)).ok).toBe(true);
  expect(db.enrollment.updateMany).not.toHaveBeenCalled();
  expect(db.$executeRaw).toHaveBeenCalledOnce();
});
