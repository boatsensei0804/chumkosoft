import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendancePage from "@/app/dashboard/attendance/page";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(), calendar: vi.fn(), rooms: vi.fn(), roster: vi.fn(),
}));

vi.mock("@/lib/dal", () => ({ requireRoles: mocks.requireRoles }));
vi.mock("@/features/attendance/services/daily-roll-call-service", () => ({
  getDailyRollCallCalendar: mocks.calendar,
  getDailyRollCallOverview: mocks.rooms,
  getDailyClassRoster: mocks.roster,
}));
vi.mock("@/features/attendance/services/school-entry-service", () => ({}));
vi.mock("@/features/attendance/services/attendance-service", () => ({}));
vi.mock("@/features/behavior/services/absence-service", () => ({}));
vi.mock("@/features/attendance/components/daily-roll-call-roster", () => ({ default: () => null }));
vi.mock("@/features/attendance/components/attendance-roster", () => ({ default: () => null }));
vi.mock("@/features/attendance/components/school-entry-roster", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const date = "2026-11-23";

async function renderPage(params: { date: string; classroom?: string }) {
  const page = await AttendancePage({ searchParams: Promise.resolve(params) });
  return new Promise<string>((resolve, reject) => {
    const output = new PassThrough();
    let html = "";
    output.setEncoding("utf8");
    output.on("data", (text: string) => { html += text; });
    output.on("end", () => resolve(html));
    const stream = renderToPipeableStream(page, { onAllReady: () => stream.pipe(output), onError: reject });
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-29T09:00:00Z"));
  mocks.requireRoles.mockResolvedValue({ role: "TEACHER", staffId: "advisor" });
  mocks.calendar.mockResolvedValue([{ date, total: 20, checked: 15, late: 2, unchecked: 5, state: "partial" }]);
  mocks.rooms.mockResolvedValue([{ classroomId: "room", classroomCode: "ป.6/1", gradeLevel: "ป.6", total: 20,
    present: 13, late: 2, absent: 0, sickLeave: 0, personalLeave: 0, unchecked: 5 }]);
  mocks.roster.mockResolvedValue(null);
});

afterEach(() => vi.useRealTimers());

describe("attendance calendar and room selection", () => {
  it("defaults to the homeroom overview without fetching student rosters", async () => {
    const html = await renderPage({ date });
    expect(html).toContain("รายละเอียดวันที่เลือก");
    expect(html).toContain("ห้อง ป.6/1");
    expect(html).toContain("classroom=room");
    expect(html).toContain('aria-current="date"');
    expect(html).toContain("เช็กแล้ว 15 จาก 20 คน");
    expect(html).toContain("รอตรวจ 5 คน");
    expect(mocks.rooms).toHaveBeenCalledWith(date, "advisor");
    expect(mocks.roster).not.toHaveBeenCalled();
  });

  it("requests one roster for the selected date in the current advisor scope", async () => {
    await renderPage({ date, classroom: "room" });
    expect(mocks.roster).toHaveBeenCalledExactlyOnceWith(date, "room", "advisor");
    expect(mocks.calendar).toHaveBeenCalledExactlyOnceWith("2026-11", "advisor");
  });

  it("distinguishes an upcoming date and a date with no session from outstanding attendance", async () => {
    const future = "2026-11-30";
    mocks.calendar.mockResolvedValue([
      { date: future, total: 20, checked: 0, late: 0, unchecked: 20, state: "empty" },
      { date: "2026-11-29", total: 20, checked: 0, late: 0, unchecked: 20, state: "no-session" },
    ]);
    const html = await renderPage({ date: future });
    expect(html).toContain("ยังไม่ถึงวันเช็กชื่อ");
    expect(html).toContain("29 พฤศจิกายน 2569, ไม่มีรอบ");
    expect(html).not.toContain("รอตรวจ 20");
  });
});
