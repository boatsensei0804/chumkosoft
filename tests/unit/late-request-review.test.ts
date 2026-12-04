import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentUser } from "@/lib/dal";
const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), transaction: vi.fn(), push: vi.fn(), logAudit: vi.fn(), updateDelivery: vi.fn(), tx: { student: { findFirst: vi.fn() }, lineOutboundMessage: { create: vi.fn() }, $executeRaw: vi.fn(), leaveRequest: { updateMany: vi.fn() }, behaviorPointEntry: { updateMany: vi.fn() }, schoolEntry: { findMany: vi.fn() }, dailyAttendance: { findMany: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() }, auditLog: { create: vi.fn() } } }));
vi.mock("@/lib/prisma", () => ({ default: { leaveRequest: { findUnique: mocks.findUnique }, lineOutboundMessage: { updateMany: mocks.updateDelivery }, $transaction: mocks.transaction } }));
vi.mock("@/lib/line", () => ({ sendLineMessageToUsers: mocks.push }));
vi.mock("@/lib/audit", () => ({ logAudit: mocks.logAudit }));
vi.mock("@/features/leave/services/line-leave-service", () => ({ notifyAdvisorsOfLeaveRequest: vi.fn() }));
import { reviewLeaveRequest } from "@/features/leave/services/leave-review-service";
const teacher = { id: "teacherUser", role: "TEACHER", staffId: "teacherStaff" } as CurrentUser;
function request() { return { id: "request", termId: "term", studentId: "child2", startDate: new Date("2026-11-16"), endDate: new Date("2026-11-16"), status: "PENDING", kind: "LATE", expectedArrivalTime: "09:30", reason: "Traffic", classroomId: "room", parentLineUserId: "parent", student: { firstName: "ChildTwo", lastName: "Family" }, classroom: { advisors: [{ staffId: "teacherStaff" }] } }; }
beforeEach(() => {
  vi.clearAllMocks(); mocks.findUnique.mockResolvedValue(request()); mocks.transaction.mockImplementation((work) => work(mocks.tx));
  mocks.tx.$executeRaw.mockResolvedValue(1); mocks.tx.leaveRequest.updateMany.mockResolvedValue({ count: 1 }); mocks.tx.behaviorPointEntry.updateMany.mockResolvedValue({ count: 1 }); mocks.tx.schoolEntry.findMany.mockResolvedValue([]); mocks.tx.dailyAttendance.findMany.mockResolvedValue([]); mocks.push.mockResolvedValue({ accepted: true, code: "HTTP_200", requestId: null, acceptedRequestId: null });
  mocks.tx.lineOutboundMessage.create.mockImplementation(async ({ data }) => ({ ...data, id: "delivery", createdAt: new Date() }));
});
describe("late request approval", () => {
  it("approves even after a scan, refunds points, and never rewrites attendance or real arrival", async () => {
    mocks.tx.schoolEntry.findMany.mockResolvedValue([{ date: new Date("2026-11-16") }]);
    expect((await reviewLeaveRequest("request", "APPROVED", "", teacher)).ok).toBe(true);
    expect(mocks.tx.schoolEntry.findMany).not.toHaveBeenCalled();
    expect(mocks.tx.dailyAttendance.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.behaviorPointEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ sourceKey: "late:term:child2:2026-11-16" }), data: expect.objectContaining({ delta: 0 }) }));
    expect(mocks.tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(mocks.tx.leaveRequest.updateMany.mock.invocationCallOrder[0]);
    expect(JSON.stringify(mocks.push.mock.calls)).toContain("09:30");
  });
  it("persists a retryable Flex message before attempting to notify the parent", async () => {
    mocks.push.mockResolvedValue({ accepted: false, code: "NETWORK_ERROR", requestId: null, acceptedRequestId: null });
    const result = await reviewLeaveRequest("request", "APPROVED", "", teacher);
    expect(result).toMatchObject({ ok: true, message: expect.stringContaining("ประวัติการส่ง LINE") });
    const saved = mocks.tx.lineOutboundMessage.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({ kind: "LEAVE_RESULT", status: "FAILED", attempts: 0, recipientId: "parent" });
    expect(mocks.tx.lineOutboundMessage.create.mock.invocationCallOrder[0]).toBeLessThan(mocks.push.mock.invocationCallOrder[0]);
    expect(mocks.push).toHaveBeenCalledWith(["parent"], JSON.parse(saved.body), saved.retryKey);
    expect(mocks.updateDelivery).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "delivery", status: "FAILED" }, data: expect.objectContaining({ errorCode: "NETWORK_ERROR" }),
    }));
  });

  it("notifies distinct currently linked accounts for a school-submitted request", async () => {
    mocks.findUnique.mockResolvedValue({ ...request(), parentLineUserId: null });
    mocks.tx.student.findFirst.mockResolvedValue({ guardians: [{ lineUserId: "parent" }], lineAccounts: [{ lineUserId: "parent" }, { lineUserId: "second-parent" }] });
    expect(await reviewLeaveRequest("request", "APPROVED", "", teacher)).toMatchObject({ ok: true });
    expect(mocks.tx.lineOutboundMessage.create.mock.calls.map(([args]) => args.data.recipientId)).toEqual(["parent", "second-parent"]);
    expect(JSON.stringify(mocks.push.mock.calls)).toContain("โรงเรียนยื่นคำขอแทน");
  });

  it("records a school-submitted decision even without a linked guardian", async () => {
    mocks.findUnique.mockResolvedValue({ ...request(), parentLineUserId: null });
    mocks.tx.student.findFirst.mockResolvedValue({ guardians: [], lineAccounts: [] });
    expect(await reviewLeaveRequest("request", "APPROVED", "", teacher)).toMatchObject({ ok: true, message: expect.stringContaining("ยังไม่มีผู้ปกครองที่ผูก LINE") });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("does not grant an exemption or refund for rejection", async () => {
    expect((await reviewLeaveRequest("request", "REJECTED", "Not approved", teacher)).ok).toBe(true);
    expect(mocks.tx.behaviorPointEntry.updateMany).not.toHaveBeenCalled();
    expect(mocks.tx.dailyAttendance.upsert).not.toHaveBeenCalled();
  });
  it("rejects teachers outside the student's advisory classroom", async () => {
    expect((await reviewLeaveRequest("request", "APPROVED", "", { ...teacher, staffId: "other" })).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("allows an admin and denies any non-staff role even with a matching staff ID", async () => {
    expect((await reviewLeaveRequest("request", "APPROVED", "", { ...teacher, role: "KIOSK" })).ok).toBe(false);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect((await reviewLeaveRequest("request", "APPROVED", "", { id: "admin", role: "ADMIN", staffId: null })).ok).toBe(true);
    expect(mocks.tx.leaveRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ reviewedByUserId: "admin" }) }));
  });
  it("cannot refund twice when another reviewer already processed the request", async () => {
    mocks.tx.leaveRequest.updateMany.mockResolvedValue({ count: 0 });
    expect((await reviewLeaveRequest("request", "APPROVED", "", teacher)).ok).toBe(false);
    expect(mocks.tx.behaviorPointEntry.updateMany).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it("preserves sick-leave attendance and refunds automatic absence points", async () => {
    mocks.findUnique.mockResolvedValue({ ...request(), kind: "SICK", expectedArrivalTime: null });
    expect((await reviewLeaveRequest("request", "APPROVED", "", teacher)).ok).toBe(true);
    expect(mocks.tx.dailyAttendance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ status: "SICK_LEAVE" }),
      update: expect.objectContaining({ autoAbsence: false }),
    }));
    expect(mocks.tx.behaviorPointEntry.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { source: "ABSENCE_ENTRY", sourceKey: { in: ["absence:term:child2:2026-11-16"] }, delta: { lt: 0 } },
      data: expect.objectContaining({ delta: 0 }),
    }));
  });
});
