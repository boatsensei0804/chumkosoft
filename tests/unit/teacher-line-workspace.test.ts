import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LineFlexMessage } from "@/features/line/flex-types";
import { handleTeacherLineMessage, handleTeacherLinePostback } from "@/features/line/services/teacher-line-workspace";

const mocks = vi.hoisted(() => ({
  roster: vi.fn(), teacherLate: vi.fn(), absences: vi.fn(), teachers: vi.fn(), requests: vi.fn(), request: vi.fn(), attendance: vi.fn(), review: vi.fn(), reply: vi.fn(), points: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  default: { dailyAttendance: { findMany: mocks.absences }, user: { findMany: mocks.teachers }, leaveRequest: { findMany: mocks.requests, findFirst: mocks.request }, behaviorPointEntry: { groupBy: mocks.points } },
}));
vi.mock("@/lib/line", () => ({ replyLineMessage: mocks.reply }));
vi.mock("@/features/attendance/services/school-entry-service", () => ({ getSchoolEntryRoster: mocks.roster }));
vi.mock("@/features/attendance/services/daily-roll-call-service", () => ({ getDailyRollCallOverview: mocks.attendance }));
vi.mock("@/features/leave/services/teacher-late-request", () => ({ createTeacherLateRequest: mocks.teacherLate }));
vi.mock("@/features/leave/services/leave-review-service", () => ({ reviewLeaveRequest: mocks.review }));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.teachers.mockResolvedValue([{ id: "teacher-1", role: "TEACHER", staffId: "staff-1" }]);
  mocks.reply.mockResolvedValue(true);
  mocks.points.mockResolvedValue([]);
});

const request = {
  id: "leave-1", termId: "term-1", studentId: "student-1", kind: "LATE", reason: "มีนัดหมาย",
  startDate: new Date("2026-11-22"), endDate: new Date("2026-11-22"),
  expectedArrivalTime: "09:00", classroom: { code: "ม.1/1" },
  student: { firstName: "นักเรียน", lastName: "ตัวอย่าง" },
};

describe("teacher LINE workspace", () => {
  it("does not access school data without a unique active teacher account", async () => {
    mocks.teachers.mockResolvedValue([]);
    await handleTeacherLinePostback("line-1", "teacher|summary", "reply-1");
    expect(mocks.attendance).not.toHaveBeenCalled();
    expect(mocks.reply).toHaveBeenCalledWith("reply-1", expect.objectContaining({ type: "flex" }));
  });

  it("loads the attendance summary scoped to the linked teacher", async () => {
    mocks.attendance.mockResolvedValue([]);
    await handleTeacherLinePostback("line-1", "teacher|summary", "reply-1");
    expect(mocks.attendance).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), "staff-1");
  });

  it("opens an in-chat teacher menu from a text message", async () => {
    await handleTeacherLineMessage("line-1", "เมนูครู", "reply-1", "message-1");
    const message: LineFlexMessage = mocks.reply.mock.lastCall?.[1];
    const groups = message.contents.type === "carousel"
      ? message.contents.contents.map((bubble) => bubble.footer?.contents?.map((button) => button.action))
      : [];
    expect(groups).toMatchObject([
      [{ data: "teacher|summary" }, { data: "teacher|records|gate" }, { data: "teacher|records|leave" }, { data: "teacher|records|late" }, { data: "teacher|records|absent" }],
      [{ data: "teacher|pending" }, { data: "teacher|late-list" }],
      [{ data: "teacher|roll" }, { data: "teacher|timetable" }, { data: "teacher|profile" }],
    ]);
    const reply = JSON.stringify(mocks.reply.mock.calls);
    for (const key of ["leave", "late", "absent", "gate"]) expect(reply).toContain(`teacher|records|${key}`);
    expect(reply).not.toContain("https://chumkosoft.com/dashboard");
  });

  it("shows scoped gate times without treating a missing scan as absence", async () => {
    mocks.roster.mockResolvedValue({ students: [{ name: "เด็ก ตัวอย่าง", classroomCode: "ม.1/1", checkInAt: "07:45", checkOutAt: null }] });
    await handleTeacherLinePostback("line-1", "teacher|records|gate|2026-12-04", "reply-1");
    expect(mocks.roster).toHaveBeenCalledWith("2026-12-04", "", "staff-1");
    const reply = JSON.stringify(mocks.reply.mock.calls);
    expect(reply).toContain("เวลาเข้า 07:45 น.");
    expect(reply).toContain("เวลาออก ยังไม่มีบันทึก");
    expect(mocks.absences).not.toHaveBeenCalled();
  });

  it("loads only recorded absences for the selected date and current advisory scope", async () => {
    mocks.absences.mockResolvedValue([{ id: "absence-1", classroom: { code: "ม.1/1" }, student: { firstName: "เด็ก", lastName: "ตัวอย่าง" } }]);
    await handleTeacherLinePostback("line-1", "teacher|records-date|absent", "reply-1", "2026-12-04");
    expect(mocks.absences).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      date: new Date("2026-12-04"), status: "ABSENT", classroom: expect.objectContaining({ advisors: { some: { staffId: "staff-1" } } }),
    }) }));
    expect(JSON.stringify(mocks.reply.mock.calls)).toContain("เด็ก ตัวอย่าง");
    expect(mocks.requests).not.toHaveBeenCalled();
  });

  it("restricts the leave list to leave kinds, with pending review buttons and current teacher scope", async () => {
    mocks.requests.mockResolvedValue([{ ...request, kind: "SICK", status: "PENDING" }]);
    await handleTeacherLinePostback("line-1", "teacher|records|leave|2026-12-04", "reply-1");
    expect(mocks.requests).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ kind: { in: ["SICK", "PERSONAL"] }, classroom: expect.objectContaining({ advisors: { some: { staffId: "staff-1" } } }) }) }));
    expect(JSON.stringify(mocks.reply.mock.calls)).toContain("teacher|review|leave-1");
  });

  it("submits a teacher request from chat using the linked identity and LINE message ID", async () => {
    mocks.teacherLate.mockResolvedValue({ ok: true, message: "ยื่นแล้ว" });
    await handleTeacherLineMessage("line-1", "ขอมาสายแทน 002 2026-12-04 09:30 รถติด", "reply-1", "message-1");
    expect(mocks.teacherLate).toHaveBeenCalledWith({ studentCode: "002", date: "2026-12-04", time: "09:30", reason: "รถติด" },
      { id: "teacher-1", role: "TEACHER", staffId: "staff-1" }, "message-1");
  });

  it("does not process a teacher text submission from an unlinked account", async () => {
    mocks.teachers.mockResolvedValue([]);
    await handleTeacherLineMessage("other", "ขอมาสายแทน 002 2026-12-04 09:30 รถติด", "reply-1", "message-1");
    expect(mocks.teacherLate).not.toHaveBeenCalled();
  });

  it("cannot approve a request outside the teacher's pending queue", async () => {
    mocks.request.mockResolvedValue(null);
    await handleTeacherLinePostback("line-1", "teacher|approve|leave-1", "reply-1");
    expect(mocks.request).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      id: "leave-1", status: "PENDING", classroom: expect.objectContaining({ advisors: { some: { staffId: "staff-1" } } }),
    }) }));
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("uses the existing review service with a recorded reason", async () => {
    mocks.request.mockResolvedValue(request);
    mocks.review.mockResolvedValue({ ok: true, message: "ไม่อนุมัติคำขอแล้ว" });
    await handleTeacherLinePostback("line-1", "teacher|reject|leave-1|details", "reply-1");
    expect(mocks.review).toHaveBeenCalledWith("leave-1", "REJECTED", "ข้อมูลในคำขอไม่ครบ กรุณาติดต่อครูที่ปรึกษา", {
      id: "teacher-1", staffId: "staff-1", role: "TEACHER",
    });
  });

  it("records approval once and ignores a stale repeat of the same confirmation", async () => {
    mocks.request.mockResolvedValueOnce(request).mockResolvedValueOnce(null);
    mocks.review.mockResolvedValue({ ok: true, message: "อนุมัติแล้ว" });
    await handleTeacherLinePostback("line-1", "teacher|approve|leave-1", "reply-1");
    await handleTeacherLinePostback("line-1", "teacher|approve|leave-1", "reply-2");
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.review).toHaveBeenCalledWith("leave-1", "APPROVED", "", {
      id: "teacher-1", staffId: "staff-1", role: "TEACHER",
    });
  });

  it("asks for confirmation without approving on the first tap", async () => {
    mocks.request.mockResolvedValue(request);
    await handleTeacherLinePostback("line-1", "teacher|choose-approval|leave-1", "reply-1");
    expect(mocks.review).not.toHaveBeenCalled();
    expect(JSON.stringify(mocks.reply.mock.calls)).toContain("teacher|approve|leave-1");
  });

  it.each([[49, true], [50, false]])("marks a score of %i correctly on the confirmation card", async (score, flagged) => {
    mocks.request.mockResolvedValue(request);
    mocks.points.mockResolvedValue([{ studentId: "student-1", _sum: { delta: score - 100 } }]);
    await handleTeacherLinePostback("line-1", "teacher|choose-approval|leave-1", "reply-1");
    const card = JSON.stringify(mocks.reply.mock.calls);
    expect(card).toContain(`คะแนนความประพฤติ ${score} คะแนน`);
    expect(card.includes("ต่ำกว่า 50")).toBe(flagged);
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("rejects unknown rejection reasons before loading any request", async () => {
    await handleTeacherLinePostback("line-1", "teacher|reject|leave-1|other", "reply-1");
    expect(mocks.request).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });

  it("lists only pending requests scoped to the teacher and provides a review button", async () => {
    mocks.requests.mockResolvedValue([request]);
    await handleTeacherLinePostback("line-1", "teacher|pending", "reply-1");
    expect(mocks.requests).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      status: "PENDING", classroom: expect.objectContaining({ advisors: { some: { staffId: "staff-1" } } }),
    }) }));
    expect(JSON.stringify(mocks.reply.mock.calls)).toContain("teacher|review|leave-1");
  });
});
