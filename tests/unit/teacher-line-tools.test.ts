import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { replyTeacherTools } from "@/features/line/services/teacher-line-tools";

const mocks = vi.hoisted(() => ({
  rooms: vi.fn(), roster: vi.fn(), save: vi.fn(), timetable: vi.fn(),
  staff: vi.fn(), advisory: vi.fn(), setting: vi.fn(), reply: vi.fn(),
}));
vi.mock("@/features/attendance/services/daily-roll-call-service", () => ({
  getDailyRollCallOverview: mocks.rooms, getDailyClassRoster: mocks.roster, saveDailyRollCall: mocks.save,
}));
vi.mock("@/repositories/timetable-repository", () => ({ findTeacherSlotsForDay: mocks.timetable }));
vi.mock("@/lib/prisma", () => ({ default: {
  staff: { findFirst: mocks.staff }, classroomAdvisor: { findMany: mocks.advisory }, advisorDigestSetting: { findUnique: mocks.setting },
} }));
vi.mock("@/lib/line", () => ({ replyLineMessage: mocks.reply }));

const teacher = { id: "teacher", staffId: "staff" };
const today = "2026-12-05";
const room = { classroomId: "room", classroomCode: "ม.1/1", total: 1 };
const child = { studentId: "student", name: "นักเรียน ตัวอย่าง", code: "002", status: null };
const card = () => JSON.stringify(mocks.reply.mock.lastCall?.[1]);
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-04T22:35:00Z"));
  mocks.rooms.mockResolvedValue([room]);
  mocks.roster.mockResolvedValue({ ...room, date: today, students: [child] });
  mocks.save.mockResolvedValue({ ok: true, message: "บันทึกแล้ว" });
});
afterEach(() => vi.useRealTimers());

it("lists advisory rooms and reads a single student's current status before confirmation", async () => {
  await replyTeacherTools(teacher, "r", ["roll"]);
  expect(mocks.rooms).toHaveBeenCalledWith(today, "staff");
  expect(card()).toContain("teacher|roll-room|room");
  await replyTeacherTools(teacher, "r", ["roll-state", "room", "student", "PRESENT", "0"]);
  expect(mocks.roster).toHaveBeenCalledWith(today, "room", "staff");
  expect(card()).toContain("teacher|roll-confirm|room|student|PRESENT|NONE|2026-12-05|0");
  expect(mocks.save).not.toHaveBeenCalled();
});

it("shows a small room in one table and sends an entire large room in one reply", async () => {
  for (const count of [9, 60]) {
    const students = Array.from({ length: count }, (_, index) => ({
      studentId: `student-${index}`, code: `00${index}`, name: `นักเรียนทดสอบ ชื่อและนามสกุล ${index}`,
      status: index === 0 ? "LATE" : null,
    }));
    mocks.roster.mockResolvedValue({ ...room, date: today, students });
    mocks.reply.mockClear();
    await replyTeacherTools(teacher, "r", ["roll-room", "room"]);
    expect(mocks.reply).toHaveBeenCalledTimes(1);
    const message = mocks.reply.mock.lastCall?.[1];
    const tables = Array.isArray(message) ? message : [message];
    expect(tables.length).toBeLessThanOrEqual(count === 9 ? 1 : 5);
    const rows = tables.flatMap((table) => {
      expect(table.contents.type).toBe("bubble");
      expect(Buffer.byteLength(JSON.stringify(table.contents))).toBeLessThanOrEqual(30_000);
      return table.contents.body.contents.filter((node: { contents?: { contents?: { action?: unknown }[] }[] }) =>
        node.contents?.at(-1)?.contents?.some((option) => option.action));
    });
    expect(rows).toHaveLength(count);
    expect(rows.map((row) => row.contents.at(-1).contents.map((option: { action: { data: string } }) => option.action.data))).toEqual(
      students.map((student) => ["PRESENT", "LATE", "ABSENT", "SICK_LEAVE", "PERSONAL_LEAVE"].map(
        (status) => `teacher|roll-state|room|${student.studentId}|${status}|0|${today}`,
      )),
    );
    expect(card()).toContain("นักเรียน / รหัส");
    expect(card()).toContain("มาสาย");
    expect(card()).not.toContain("หน้าถัดไป");
    expect(card()).not.toContain("ดูรายชื่อที่เหลือ");
  }
  expect(mocks.save).not.toHaveBeenCalled();
});

it("continues from the first unread row when the room exceeds the LINE reply limit", async () => {
  const students = Array.from({ length: 190 }, (_, index) => ({
    ...child, studentId: `student-${index}`, name: `นักเรียนทดสอบ ${index}`,
  }));
  mocks.roster.mockResolvedValue({ ...room, date: today, students });
  await replyTeacherTools(teacher, "r", ["roll-room", "room"]);
  const tables = mocks.reply.mock.lastCall?.[1];
  expect(tables).toHaveLength(5);
  const firstCount = tables.flatMap((table: typeof tables[number]) => table.contents.body.contents)
    .filter((node: { contents?: { contents?: { action?: unknown }[] }[] }) =>
      node.contents?.at(-1)?.contents?.some((option) => option.action)).length;
  expect(firstCount).toBeLessThan(students.length);
  const next = tables.at(-1).contents.footer.contents[0].action.data;
  expect(next).toBe(`teacher|roll-room|room|${firstCount}`);
  await replyTeacherTools(teacher, "r", next.split("|").slice(1));
  expect(card()).toContain(`teacher|roll-state|room|student-${firstCount}|ABSENT|${firstCount}|${today}`);
  expect(card()).not.toContain(`teacher|roll-state|room|student-${firstCount - 1}|`);
});

it("opens confirmation directly from the table and rejects a previous day's table", async () => {
  await replyTeacherTools(teacher, "r", ["roll-state", "room", "student", "ABSENT", "0", today]);
  expect(card()).toContain(child.name);
  expect(card()).toContain(`teacher|roll-confirm|room|student|ABSENT|NONE|${today}|0`);
  expect(mocks.save).not.toHaveBeenCalled();
  await replyTeacherTools(teacher, "r", ["roll-state", "room", "student", "ABSENT", "0", "2026-12-04"]);
  expect(card()).toContain("เปิดรายชื่อใหม่");
  expect(card()).not.toContain("roll-confirm");
});

it("records only the named student on confirmation and rejects yesterday's card", async () => {
  const steps = ["roll-confirm", "room", "student", "PRESENT", "NONE", today, "0"];
  await replyTeacherTools(teacher, "r", steps, { eventId: "event1" });
  expect(mocks.save).toHaveBeenCalledWith("teacher", today, "room", [{ studentId: "student", status: "PRESENT" }], "staff", { expectedStatus: null, eventId: "event1" });
  await replyTeacherTools(teacher, "r", [...steps.slice(0, 5), "2026-12-04", "0"], { eventId: "old" });
  expect(mocks.save).toHaveBeenCalledTimes(1);
});

it("does not write when the selected room or student is outside the advisor scope", async () => {
  mocks.roster.mockResolvedValue(null);
  await replyTeacherTools(teacher, "r", ["roll-confirm", "other", "student", "ABSENT", "NONE", today, "0"], { eventId: "event2" });
  expect(mocks.save).not.toHaveBeenCalled();
});

it("uses the teacher's own timetable and replies with the lesson time", async () => {
  mocks.timetable.mockResolvedValue([{ classroom: { code: "ม.1/1" }, period: { startTime: "09:00", endTime: "10:00" },
    courseOffering: { course: { name: "คณิตศาสตร์" } }, room: { code: "301", name: null } }]);
  await replyTeacherTools(teacher, "r", ["timetable"]);
  expect(mocks.timetable).toHaveBeenCalledWith("staff", "SAT", new Date(today));
  expect(card()).toContain("09:00–10:00");
  expect(card()).toContain("คณิตศาสตร์");
});

it("shows the connection without exposing the LINE user ID or opening a website", async () => {
  mocks.staff.mockResolvedValue({ firstName: "ครู", lastName: "ทดสอบ", lineUserId: "hidden-line-id" });
  mocks.advisory.mockResolvedValue([{ classroom: { code: "ม.1/1" } }]);
  mocks.setting.mockResolvedValue({ sendTime: "09:30" });
  await replyTeacherTools(teacher, "r", ["profile"]);
  expect(card()).toContain("เชื่อม LINE แล้ว");
  expect(card()).toContain("09:30");
  expect(card()).not.toContain("hidden-line-id");
  expect(card()).not.toContain("/dashboard/");
});
