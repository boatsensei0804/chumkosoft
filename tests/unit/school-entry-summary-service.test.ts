import { beforeEach, describe, expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ findSummaryTerms: vi.fn(), findSummaryEnrollments: vi.fn(), findSummaryEntries: vi.fn(), findActiveSummaryPeriods: vi.fn() }));
vi.mock("@/features/attendance/repositories/school-entry-repository", () => repo);
vi.mock("@/features/kiosk/repositories/kiosk-repository", () => ({ getScanSetting: vi.fn() }));
vi.mock("@/features/behavior/services/late-points", () => ({ syncLateBehaviorPoints: vi.fn() }));
vi.mock("@/features/behavior/services/absence-records", () => ({ lockAbsenceRound: vi.fn(), reconcileGateAbsence: vi.fn() }));

import { getSchoolEntrySummary } from "@/features/attendance/services/school-entry-service";

beforeEach(() => {
  vi.resetAllMocks();
  repo.findSummaryTerms.mockResolvedValue([{ id: "term", name: "เทอม 1", academicYearId: "year", academicYear: { name: "ปี 2569" } }]);
  repo.findSummaryEnrollments.mockResolvedValue([{ termId: "term", studentId: "student", classroomId: "room", classroom: { code: "ม.1/1", gradeLevel: "ม.1" }, student: { prefix: "ด.ช.", firstName: "ทดสอบ", lastName: "ระบบ" } }]);
  repo.findSummaryEntries.mockResolvedValue([{ termId: "term", studentId: "student", date: new Date("2026-12-10T00:00:00Z"), checkInAt: new Date("2026-12-10T01:00:00Z"), checkOutAt: null, isLate: false }]);
});

describe("getSchoolEntrySummary", () => {
  it("loads only authorized enrollment and entry data inside the requested date range", async () => {
    const result = await getSchoolEntrySummary("2026-12-01", "2026-12-10", "day", "advisor");
    expect(repo.findSummaryTerms).toHaveBeenCalledWith(new Date("2026-12-01T00:00:00.000Z"), new Date("2026-12-10T00:00:00.000Z"));
    expect(repo.findSummaryEnrollments).toHaveBeenCalledWith(["term"], "advisor");
    expect(repo.findSummaryEntries).toHaveBeenCalledWith(["term"], new Date("2026-12-01T00:00:00.000Z"), new Date("2026-12-11T00:00:00.000Z"), ["student"]);
    expect(result?.totals).toEqual({ students: 1, checkIns: 1, checkOuts: 0, late: 0 });
    expect(result?.lateStudents).toEqual([]);
  });

  it("rejects malformed or reversed date ranges without querying the database", async () => {
    expect(await getSchoolEntrySummary("2026-02-30", "2026-03-01", "day")).toBeNull();
    expect(await getSchoolEntrySummary("2026-12-10", "2026-12-01", "day")).toBeNull();
    expect(repo.findSummaryTerms).not.toHaveBeenCalled();
  });
});
