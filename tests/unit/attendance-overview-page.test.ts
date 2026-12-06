import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AttendancePage from "@/app/dashboard/attendance/page";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(), calendar: vi.fn(), rooms: vi.fn(), roster: vi.fn(), holidays: vi.fn(), appointmentDay: vi.fn(), appointmentMonth: vi.fn(),
}));

vi.mock("@/features/attendance/services/school-holidays", () => ({
  schoolHolidayDates: mocks.holidays,
}));
vi.mock("@/features/attendance/services/student-appointments", () => ({
  getAppointmentDay: mocks.appointmentDay, getAppointmentMonth: mocks.appointmentMonth,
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

async function renderPage(params: { date: string; classroom?: string; mode?: string }) {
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
  mocks.holidays.mockResolvedValue([]);
  mocks.appointmentMonth.mockResolvedValue(new Map());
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

  it("shows the appointment's own roster and allows only admins to change the holiday", async () => {
    mocks.requireRoles.mockResolvedValue({ role: "ADMIN", id: "admin" });
    mocks.holidays.mockResolvedValue([date]);
    mocks.appointmentDay.mockResolvedValue({
      term: { id: "term" }, roster: [],
      appointments: [{ id: "rehearsal", title: "ซ้อม", startTime: "09:00", endTime: "10:00", walkIn: false,
        students: [
          { id: "first", name: "นักเรียนหนึ่ง", classroom: "ม.1/1", code: "01", checkInAt: new Date(`${date}T09:12:00+07:00`), checkOutAt: null },
          { id: "second", name: "นักเรียนสอง", classroom: "ม.1/1", code: "02", checkInAt: null, checkOutAt: null },
        ] }],
    });
    const html = await renderPage({ date, mode: "appointments" });
    expect(html).toContain("วันหยุดโรงเรียน");
    expect(html).toContain("นำออกจากวันหยุด");
    expect(html).toContain("09:12");
    expect(html).toContain("ยังไม่มา");
    expect(mocks.rooms).not.toHaveBeenCalled();
    mocks.requireRoles.mockResolvedValue({ role: "TEACHER", staffId: "advisor" });
    expect(await renderPage({ date, mode: "appointments" })).not.toContain("นำออกจากวันหยุด");
  });

  it("links to each day and displays holidays and appointment counts together", async () => {
    mocks.holidays.mockResolvedValue([date, "2026-11-24"]);
    mocks.appointmentMonth.mockResolvedValue(new Map([[date, 2], ["2026-11-25", 1]]));
    mocks.appointmentDay.mockResolvedValue({ term: null, roster: [], appointments: [] });
    const html = await renderPage({ date, mode: "appointments" });
    expect(html).toContain('aria-label="ปฏิทินนัดหมายและวันหยุด"');
    expect(html).toContain('aria-label="23 พฤศจิกายน 2569, วันหยุด, 2 นัด"');
    expect(html).toContain('aria-label="24 พฤศจิกายน 2569, วันหยุด"');
    expect(html).toContain('aria-label="25 พฤศจิกายน 2569, 1 นัด"');
    expect(html).toContain('mode=appointments&amp;date=2026-12-23&amp;month=2026-12');
    expect(mocks.appointmentMonth).toHaveBeenCalledWith("2026-11", expect.objectContaining({ role: "TEACHER" }));
  });

  it("keeps a weekend with an appointment marked as a holiday and links to its scan records", async () => {
    const weekend = "2026-11-29";
    mocks.requireRoles.mockResolvedValue({ role: "ADMIN", id: "admin" });
    mocks.appointmentMonth.mockResolvedValue(new Map([[weekend, 1]]));
    mocks.appointmentDay.mockResolvedValue({ term: null, roster: [], appointments: [] });
    const html = await renderPage({ date: weekend, mode: "appointments" });
    expect(html).toContain('aria-label="29 พฤศจิกายน 2569, วันหยุด, 1 นัด"');
    expect(html).toContain("วันหยุดสุดสัปดาห์");
    expect(html).toContain('mode=school&amp;date=2026-11-29&amp;month=2026-11');
    expect(html).not.toContain("กำหนดเป็นวันหยุด");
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
