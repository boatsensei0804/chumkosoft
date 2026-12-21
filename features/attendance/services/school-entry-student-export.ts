import "server-only";

import prisma from "@/lib/prisma";

export type StudentAttendanceExportRow = {
  classroomCode: string;
  studentCode: string;
  studentName: string;
  checkIns: number;
  checkOuts: number;
  neverScanned: boolean;
  absences: number;
  sickLeaves: number;
  personalLeaves: number;
  rollCallLates: number;
  scanLates: number;
};

/** Builds an authorized, per-student attendance export for the selected date range. */
export async function getSchoolEntryStudentExportRows(
  fromISO: string,
  toISO: string,
  advisorStaffId: string | null,
  classroomId?: string,
  weekdays?: number[],
): Promise<StudentAttendanceExportRow[] | null> {
  const start = new Date(`${fromISO}T00:00:00.000Z`);
  const endExclusive = new Date(`${toISO}T00:00:00.000Z`);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  const weekdaySet = weekdays?.length ? new Set(weekdays) : null;
  const terms = await prisma.term.findMany({
    where: { isDeleted: false, startDate: { lte: new Date(`${toISO}T00:00:00.000Z`) }, endDate: { gte: start }, academicYear: { isDeleted: false } },
    select: { id: true },
  });
  if (!terms.length) return [];
  const enrollments = await prisma.enrollment.findMany({
    where: {
      termId: { in: terms.map(({ id }) => id) }, isDeleted: false, student: { isDeleted: false },
      classroom: { isDeleted: false, ...(classroomId ? { id: classroomId } : {}), ...(advisorStaffId ? { advisors: { some: { staffId: advisorStaffId } } } : {}) },
    },
    select: { termId: true, studentId: true, classroomId: true, classroom: { select: { code: true } }, student: { select: { studentCode: true, prefix: true, firstName: true, lastName: true } } },
    orderBy: [{ classroom: { code: "asc" } }, { student: { studentCode: "asc" } }],
  });
  if (classroomId && !enrollments.some(({ classroomId: enrolledRoomId }) => enrolledRoomId === classroomId)) return null;
  if (!enrollments.length) return [];
  const studentIds = [...new Set(enrollments.map(({ studentId }) => studentId))];
  const termIds = [...new Set(enrollments.map(({ termId }) => termId))];
  const [entries, attendance] = await Promise.all([
    prisma.schoolEntry.findMany({ where: { termId: { in: termIds }, studentId: { in: studentIds }, date: { gte: start, lt: endExclusive }, isDeleted: false }, select: { termId: true, studentId: true, date: true, checkInAt: true, checkOutAt: true, isLate: true } }),
    prisma.dailyAttendance.findMany({ where: { termId: { in: termIds }, studentId: { in: studentIds }, date: { gte: start, lt: endExclusive }, isDeleted: false }, select: { termId: true, studentId: true, date: true, status: true } }),
  ]);
  const keyOf = (termId: string, studentId: string) => `${termId}:${studentId}`;
  const rows = new Map<string, StudentAttendanceExportRow>();
  const rowByEnrollment = new Map<string, StudentAttendanceExportRow>();
  for (const enrollment of enrollments) {
    const fullName = [enrollment.student.prefix, `${enrollment.student.firstName} ${enrollment.student.lastName}`].filter(Boolean).join(" ");
    const roomStudentKey = `${enrollment.classroomId}:${enrollment.studentId}`;
    const row = rows.get(roomStudentKey) ?? {
      classroomCode: enrollment.classroom.code, studentCode: enrollment.student.studentCode, studentName: fullName,
      checkIns: 0, checkOuts: 0, neverScanned: true, absences: 0, sickLeaves: 0, personalLeaves: 0, rollCallLates: 0, scanLates: 0,
    };
    rows.set(roomStudentKey, row);
    rowByEnrollment.set(keyOf(enrollment.termId, enrollment.studentId), row);
  }
  const inSelectedWeekday = (date: Date) => !weekdaySet || weekdaySet.has(date.getUTCDay());
  for (const entry of entries) {
    if (!inSelectedWeekday(entry.date)) continue;
    const row = rowByEnrollment.get(keyOf(entry.termId, entry.studentId));
    if (!row) continue;
    if (entry.checkInAt) row.checkIns += 1;
    if (entry.checkOutAt) row.checkOuts += 1;
    if (entry.checkInAt && entry.isLate) row.scanLates += 1;
    if (entry.checkInAt || entry.checkOutAt) row.neverScanned = false;
  }
  for (const record of attendance) {
    if (!inSelectedWeekday(record.date)) continue;
    const row = rowByEnrollment.get(keyOf(record.termId, record.studentId));
    if (!row) continue;
    if (record.status === "ABSENT") row.absences += 1;
    if (record.status === "SICK_LEAVE") row.sickLeaves += 1;
    if (record.status === "PERSONAL_LEAVE") row.personalLeaves += 1;
    if (record.status === "LATE") row.rollCallLates += 1;
  }
  return [...rows.values()].sort((a, b) => a.classroomCode.localeCompare(b.classroomCode, "th") || a.studentCode.localeCompare(b.studentCode, "th"));
}
