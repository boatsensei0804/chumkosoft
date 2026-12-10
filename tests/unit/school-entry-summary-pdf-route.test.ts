import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), report: vi.fn(), pdf: vi.fn() }));
vi.mock("@/lib/dal", () => ({ requireRoles: mocks.auth }));
vi.mock("@/features/attendance/services/school-entry-service", () => ({ getSchoolEntrySummary: mocks.report }));
vi.mock("@/features/attendance/services/school-entry-summary-pdf", () => ({ createSchoolEntrySummaryPdf: mocks.pdf }));

import { GET } from "@/app/dashboard/attendance/summary/export/route";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: "teacher", role: "TEACHER", staffId: "advisor" });
  mocks.report.mockResolvedValue({ enrolledStudents: 1, totals: { students: 1, checkIns: 1, checkOuts: 0, late: 0 }, classrooms: [], periods: [], dailyClassrooms: [], lateStudents: [] });
  mocks.pdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
});

describe("school entry memorandum PDF export", () => {
  it("requires staff authorization before reading report data", async () => {
    mocks.auth.mockRejectedValue(new Error("Forbidden"));
    await expect(GET(new Request("https://chumkosoft.test/dashboard/attendance/summary/export?from=2026-12-01&to=2026-12-07&groupBy=week"))).rejects.toThrow("Forbidden");
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("rejects invalid dates and grouping values", async () => {
    for (const query of ["", "?from=2026-02-30&to=2026-03-01&groupBy=day", "?from=2026-12-08&to=2026-12-01&groupBy=day", "?from=2026-12-01&to=2026-12-07&groupBy=other"]) {
      expect((await GET(new Request(`https://chumkosoft.test/export${query}`))).status).toBe(400);
    }
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("exports the selected range with the authenticated teacher's classroom scope", async () => {
    const response = await GET(new Request("https://chumkosoft.test/export?from=2026-12-01&to=2026-12-07&groupBy=week"));
    expect(mocks.report).toHaveBeenCalledWith("2026-12-01", "2026-12-07", "week", "advisor", [1, 2, 3, 4, 5]);
    expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ from: "2026-12-01", to: "2026-12-07", groupBy: "week", weekdays: [1, 2, 3, 4, 5], scope: "ห้องที่ครูดูแล" }));
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toContain("2026-12-01-2026-12-07.pdf");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("exports a whole-school report for administrators", async () => {
    mocks.auth.mockResolvedValue({ id: "admin", role: "ADMIN" });
    await GET(new Request("https://chumkosoft.test/export?from=2026-12-01&to=2026-12-01&groupBy=day"));
    expect(mocks.report).toHaveBeenCalledWith("2026-12-01", "2026-12-01", "day", null, [1, 2, 3, 4, 5]);
    expect(mocks.pdf).toHaveBeenCalledWith(expect.objectContaining({ scope: "ทั้งโรงเรียน" }));
  });
});
