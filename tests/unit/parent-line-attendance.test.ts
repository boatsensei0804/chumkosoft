import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handleParentAttendancePostback, showParentAttendance } from "@/features/line/services/parent-line-attendance";

const mocks = vi.hoisted(() => ({ students: vi.fn(), student: vi.fn(), entry: vi.fn(), reply: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: { student: { findMany: mocks.students, findFirst: mocks.student }, schoolEntry: { findFirst: mocks.entry } } }));
vi.mock("@/lib/line", () => ({ replyLineMessage: mocks.reply }));

const child = { id: "child1", firstName: "มะลิ", lastName: "ตัวอย่าง", studentCode: "002" };
const today = "2026-12-04";
const card = () => JSON.stringify(mocks.reply.mock.lastCall?.[1]);

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T23:00:00Z"));
  mocks.students.mockResolvedValue([child]);
  mocks.student.mockResolvedValue(child);
  mocks.entry.mockResolvedValue(null);
  mocks.reply.mockResolvedValue(true);
});
afterEach(() => vi.useRealTimers());

it("replies with the linked child's times for today's Bangkok date and offers a date picker", async () => {
  mocks.entry.mockResolvedValue({ checkInAt: new Date("2026-12-04T00:42:00Z"), checkOutAt: new Date("2026-12-04T09:40:00Z") });
  await showParentAttendance("parent", "reply-token");
  expect(mocks.entry).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    studentId: "child1", date: new Date(today), isDeleted: false,
    student: { isDeleted: false, OR: [{ guardians: { some: { lineUserId: "parent", isDeleted: false } } }, { lineAccounts: { some: { lineUserId: "parent" } } }] },
  }) }));
  expect(card()).toContain("เวลาเข้า 07:42 น.");
  expect(card()).toContain("เวลาออก 16:40 น.");
  expect(card()).toContain("parent-attendance|date|child1");
  expect(mocks.reply.mock.lastCall?.[0]).toBe("reply-token");
});

it("offers a child picker without fetching records when the parent has multiple children", async () => {
  mocks.students.mockResolvedValue([child, { ...child, id: "child2", firstName: "ต้นกล้า" }]);
  await showParentAttendance("parent", "reply-token");
  expect(card()).toContain("parent-attendance|today|child1");
  expect(card()).toContain("parent-attendance|today|child2");
  expect(mocks.entry).not.toHaveBeenCalled();
});

it("denies a copied postback for an unlinked student", async () => {
  mocks.student.mockResolvedValue(null);
  await handleParentAttendancePostback("other", "parent-attendance|date|child1", "2026-12-02", "reply-token");
  expect(mocks.entry).not.toHaveBeenCalled();
  expect(card()).toContain("ไม่พบสิทธิ์");
});

it("reports missing times precisely when looking back and rejects invalid or future dates", async () => {
  await handleParentAttendancePostback("parent", "parent-attendance|date|child1", "2026-12-02", "reply-token");
  expect(card()).toContain("เวลาเข้า ยังไม่มีบันทึก");
  expect(card()).toContain("เวลาออก ยังไม่มีบันทึก");
  expect(card()).not.toContain("ขาดเรียน");
  mocks.entry.mockClear();
  await handleParentAttendancePostback("parent", "parent-attendance|date|child1", "2026-12-05", "reply-token");
  await handleParentAttendancePostback("parent", "parent-attendance|date|child1", "2026-11-31", "reply-token");
  expect(mocks.entry).not.toHaveBeenCalled();
});
