import { PassThrough } from "node:stream";
import { renderToPipeableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
  mocks.requireRoles.mockResolvedValue({ role: "TEACHER", staffId: "advisor" });
  mocks.calendar.mockResolvedValue([{ date, total: 20, checked: 15, late: 2, unchecked: 5, state: "partial" }]);
  mocks.rooms.mockResolvedValue([{ classroomId: "room", classroomCode: "ป.6/1", gradeLevel: "ป.6", total: 20,
    present: 13, late: 2, absent: 0, sickLeave: 0, personalLeave: 0, unchecked: 5 }]);
  mocks.roster.mockResolvedValue(null);
});

describe("attendance calendar and room selection", () => {
  it("defaults to the homeroom overview without fetching student rosters", async () => {
    const html = await renderPage({ date });
    expect(html).toContain("รายละเอียดวันที่เลือก");
    expect(html).toContain("ห้อง ป.6/1");
    expect(html).toContain("classroom=room");
    expect(mocks.rooms).toHaveBeenCalledWith(date, "advisor");
    expect(mocks.roster).not.toHaveBeenCalled();
  });

  it("requests one roster for the selected date in the current advisor scope", async () => {
    await renderPage({ date, classroom: "room" });
    expect(mocks.roster).toHaveBeenCalledExactlyOnceWith(date, "room", "advisor");
    expect(mocks.calendar).toHaveBeenCalledExactlyOnceWith("2026-11", "advisor");
  });
});
