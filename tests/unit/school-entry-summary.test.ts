import { describe, expect, it } from "vitest";
import { summarizeSchoolEntries, type SchoolEntrySummaryInput } from "@/features/attendance/services/school-entry-summary";

const fixture: SchoolEntrySummaryInput = {
  groupBy: "day",
  terms: [
    { id: "term-1", name: "ภาคเรียนที่ 1/2569", academicYearId: "year-1", academicYearName: "ปีการศึกษา 2569" },
  ],
  enrollments: [
    { termId: "term-1", studentId: "s1", classroomId: "room-a", classroomCode: "ม.1/1", gradeLevel: "มัธยมศึกษาปีที่ 1" },
    { termId: "term-1", studentId: "s2", classroomId: "room-a", classroomCode: "ม.1/1", gradeLevel: "มัธยมศึกษาปีที่ 1" },
    { termId: "term-1", studentId: "s3", classroomId: "room-b", classroomCode: "ม.1/2", gradeLevel: "มัธยมศึกษาปีที่ 1" },
  ],
  entries: [
    { termId: "term-1", studentId: "s1", date: new Date("2026-12-07T00:00:00.000Z"), checkInAt: new Date("2026-12-07T01:00:00.000Z"), checkOutAt: new Date("2026-12-07T08:00:00.000Z"), isLate: false },
    { termId: "term-1", studentId: "s2", date: new Date("2026-12-07T00:00:00.000Z"), checkInAt: new Date("2026-12-07T01:10:00.000Z"), checkOutAt: null, isLate: true },
    { termId: "term-1", studentId: "s1", date: new Date("2026-12-08T00:00:00.000Z"), checkInAt: new Date("2026-12-08T01:00:00.000Z"), checkOutAt: new Date("2026-12-08T08:00:00.000Z"), isLate: false },
    { termId: "term-1", studentId: "s3", date: new Date("2026-12-08T00:00:00.000Z"), checkInAt: null, checkOutAt: null, isLate: false },
  ],
};

describe("summarizeSchoolEntries", () => {
  it("counts people once overall, check-in/out days separately, and groups by room", () => {
    const result = summarizeSchoolEntries(fixture);
    expect(result.enrolledStudents).toBe(3);
    expect(result.totals).toEqual({ students: 2, checkIns: 3, checkOuts: 2, late: 1 });
    expect(result.classrooms).toEqual([
      { classroomId: "room-a", classroomCode: "ม.1/1", gradeLevel: "มัธยมศึกษาปีที่ 1", enrolledStudents: 2, students: 2, checkIns: 3, checkOuts: 2, late: 1 },
      { classroomId: "room-b", classroomCode: "ม.1/2", gradeLevel: "มัธยมศึกษาปีที่ 1", enrolledStudents: 1, students: 0, checkIns: 0, checkOuts: 0, late: 0 },
    ]);
    expect(result.periods).toHaveLength(2);
    expect(result.lateStudents).toEqual([{ studentId: "s2", studentName: "ไม่ระบุชื่อ", classroomCode: "ม.1/1", date: fixture.entries[1].date, checkInAt: fixture.entries[1].checkInAt }]);
  });

  it("groups the same records into a Monday-based week", () => {
    const result = summarizeSchoolEntries({ ...fixture, groupBy: "week" });
    expect(result.periods).toHaveLength(1);
    expect(result.periods[0]).toMatchObject({ students: 2, checkIns: 3, checkOuts: 2, late: 1 });
  });

  it("can include only selected weekdays and returns per-day classroom counts", () => {
    const sundayEntry = { termId: "term-1", studentId: "s3", date: new Date("2026-12-13T00:00:00.000Z"), checkInAt: new Date("2026-12-13T01:00:00.000Z"), checkOutAt: null, isLate: false };
    const result = summarizeSchoolEntries({ ...fixture, groupBy: "week", weekdays: [0], entries: [...fixture.entries, sundayEntry] });
    expect(result.totals).toMatchObject({ students: 1, checkIns: 1, checkOuts: 0 });
    expect(result.dailyClassrooms).toEqual([{ date: sundayEntry.date, classroomId: "room-b", classroomCode: "ม.1/2", students: 1, checkIns: 1, checkOuts: 0, late: 0 }]);
  });

  it("groups records by calendar month", () => {
    const result = summarizeSchoolEntries({ ...fixture, groupBy: "month" });
    expect(result.periods).toHaveLength(1);
    expect(result.periods[0].key).toBe("2026-12");
    expect(result.periods[0].checkIns).toBe(3);
  });

  it("groups by term and academic year using the term attached to each record", () => {
    const term = summarizeSchoolEntries({ ...fixture, groupBy: "term" });
    const year = summarizeSchoolEntries({ ...fixture, groupBy: "year" });
    expect(term.periods).toHaveLength(1);
    expect(term.periods[0].label).toBe("ภาคเรียนที่ 1/2569");
    expect(year.periods).toHaveLength(1);
    expect(year.periods[0].label).toBe("ปีการศึกษา 2569");
  });
});
