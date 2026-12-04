import { beforeEach, expect, it, vi } from "vitest";
import { createTeacherLateRequest } from "@/features/leave/services/teacher-late-request";

const mocks = vi.hoisted(() => ({ term: vi.fn(), enrollment: vi.fn(), save: vi.fn(), notify: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: { term: { findFirst: mocks.term }, enrollment: { findFirst: mocks.enrollment } } }));
vi.mock("@/features/leave/services/create-pending-leave-request", () => ({ savePendingLeaveRequest: mocks.save }));
vi.mock("@/features/leave/services/line-leave-service", () => ({ notifyAdvisorsOfLeaveRequest: mocks.notify }));
vi.mock("@/lib/audit", () => ({ logAudit: mocks.audit }));

const teacher = { id: "teacher-user", staffId: "advisor-staff", role: "TEACHER" as const };
const values = { studentId: "student", date: "2026-12-18", time: "09:00", reason: "รถรับส่งล่าช้า" };
beforeEach(() => {
  vi.resetAllMocks();
  mocks.enrollment.mockResolvedValue({ studentId: "student", classroomId: "room", classroom: { advisors: [] } });
  mocks.term.mockResolvedValue({ id: "term", startDate: new Date("2026-12-01"), endDate: new Date("2026-12-30") });
  mocks.enrollment.mockResolvedValue({ studentId: "student", classroomId: "room", classroom: { advisors: [{ staff: { lineUserId: "advisor-line", isDeleted: false } }] } });
  mocks.save.mockResolvedValue({ ok: true, id: "request" });
  mocks.notify.mockResolvedValue({ accepted: true });
});

it("records a pending teacher-authored request even if the student has no parent LINE account", async () => {
  expect(await createTeacherLateRequest(values, teacher)).toMatchObject({ ok: true });
  expect(mocks.enrollment.mock.calls[0][0].where.classroom.advisors).toEqual({ some: { staffId: teacher.staffId } });
  expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({
    studentId: "student", classroomId: "room", termId: "term", kind: "LATE", status: "PENDING",
    expectedArrivalTime: "09:00", submittedByUserId: teacher.id, parentLineUserId: null,
  }));
  expect(mocks.notify).toHaveBeenCalledWith("request");
});

it("rejects students outside the advisor's scope", async () => {
  mocks.enrollment.mockResolvedValue(null);
  expect(await createTeacherLateRequest(values, teacher)).toMatchObject({ ok: false });
  expect(mocks.save).not.toHaveBeenCalled();
});

it("does not send a second notification for an overlapping request", async () => {
  mocks.save.mockResolvedValue({ ok: false, message: "มีคำขอแล้ว" });
  expect(await createTeacherLateRequest(values, teacher)).toEqual({ ok: false, message: "มีคำขอแล้ว" });
  expect(mocks.notify).not.toHaveBeenCalled();
});
