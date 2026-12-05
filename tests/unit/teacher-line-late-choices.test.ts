import { beforeEach, expect, it, vi } from "vitest";
import { replyTeacherLateChoices } from "@/features/line/services/teacher-line-late-choices";

const mocks = vi.hoisted(() => ({ form: vi.fn(), submit: vi.fn(), reply: vi.fn() }));
vi.mock("@/features/leave/services/teacher-late-request", () => ({
  getTeacherLateForm: mocks.form, createTeacherLateRequest: mocks.submit,
}));
vi.mock("@/lib/line", () => ({ replyLineMessage: mocks.reply }));

const teacher = { id: "teacher1", role: "TEACHER" as const, staffId: "staff1" };
const form = { start: "2026-12-01", end: "2026-12-31", students: [{ id: "student1", label: "002 · นักเรียนตัวอย่าง · ห้อง ม.1/1" }] };
const lastReply = () => JSON.stringify(mocks.reply.mock.lastCall?.[1]);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.form.mockResolvedValue(form);
  mocks.reply.mockResolvedValue(true);
  mocks.submit.mockResolvedValue({ ok: true, message: "ยื่นคำขอแล้ว" });
});

it("opens the teacher's student roster in a reply", async () => {
  await replyTeacherLateChoices(teacher, "reply", ["late-list"]);
  expect(mocks.form).toHaveBeenCalledWith(teacher, { skip: 0, take: 6 });
  expect(lastReply()).toContain("teacher|late-student|student1");
  expect(lastReply()).toContain("นักเรียนตัวอย่าง");
  expect(mocks.submit).not.toHaveBeenCalled();
});

it("walks through date, time, reason and confirmation before recording", async () => {
  await replyTeacherLateChoices(teacher, "reply", ["late-student", "student1"]);
  expect(lastReply()).toContain("teacher|late-date|student1");
  await replyTeacherLateChoices(teacher, "reply", ["late-date", "student1"], { date: "2026-12-04" });
  expect(lastReply()).toContain("teacher|late-time|student1|2026-12-04");
  await replyTeacherLateChoices(teacher, "reply", ["late-time", "student1", "2026-12-04"], { time: "09:30" });
  expect(lastReply()).toContain("teacher|late-reason|student1|2026-12-04|09:30|traffic");
  await replyTeacherLateChoices(teacher, "reply", ["late-reason", "student1", "2026-12-04", "09:30", "traffic"]);
  expect(lastReply()).toContain("teacher|late-confirm|student1|2026-12-04|09:30|traffic");
  expect(mocks.submit).not.toHaveBeenCalled();
  await replyTeacherLateChoices(teacher, "reply", ["late-confirm", "student1", "2026-12-04", "09:30", "traffic"], { eventId: "event1" });
  expect(mocks.submit).toHaveBeenCalledWith({ studentId: "student1", date: "2026-12-04", time: "09:30", reason: "การเดินทางล่าช้า" }, teacher, "postback:event1");
});

it("rejects an out-of-scope student and invalid requests without saving", async () => {
  mocks.form.mockResolvedValueOnce({ ...form, students: [] });
  await replyTeacherLateChoices(teacher, "reply", ["late-confirm", "another-room", "2026-12-04", "09:30", "traffic"], { eventId: "event1" });
  expect(lastReply()).toContain("ไม่พบ");
  await replyTeacherLateChoices(teacher, "reply", ["late-confirm", "student1", "2026-12-04", "26:00", "traffic"], { eventId: "event2" });
  await replyTeacherLateChoices(teacher, "reply", ["late-confirm", "student1", "2026-12-04", "09:30", "traffic"]);
  expect(mocks.submit).not.toHaveBeenCalled();
});
