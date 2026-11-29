import "server-only";

import prisma from "@/lib/prisma";
import { syncLateBehaviorPoints } from "@/features/behavior/services/late-points";
import { lockAbsenceRound, reconcileGateAbsence } from "@/features/behavior/services/absence-records";

export async function getActiveTerm(): Promise<{ id: string } | null> {
  return prisma.term.findFirst({ where: { isActive: true, isDeleted: false }, select: { id: true } });
}

/**
 * Classrooms in the active academic year, for the entry filter.
 * When `advisorStaffId` is given, only classrooms that teacher advises are
 * returned (teacher sees only their homeroom(s); admin passes null → all).
 */
export async function findClassroomsForActiveYear(advisorStaffId?: string | null) {
  return prisma.classroom.findMany({
    where: {
      isDeleted: false,
      academicYear: { isActive: true, isDeleted: false },
      ...(advisorStaffId ? { advisors: { some: { staffId: advisorStaffId } } } : {}),
    },
    orderBy: { code: "asc" },
    select: { id: true, code: true, gradeLevel: true },
  });
}

/**
 * Students enrolled in the active term (optionally one classroom), by code.
 * When `advisorStaffId` is given, results are restricted to classrooms that
 * teacher advises — so a teacher only ever sees their homeroom students, and a
 * classroomId that isn't theirs yields an empty roster (URL-tamper guard).
 */
export async function findEnrolledStudents(termId: string, classroomId?: string, advisorStaffId?: string | null) {
  const enrollments = await prisma.enrollment.findMany({
    where: {
      termId,
      isDeleted: false,
      student: { isDeleted: false },
      ...(classroomId ? { classroomId } : {}),
      ...(advisorStaffId ? { classroom: { advisors: { some: { staffId: advisorStaffId } } } } : {}),
    },
    orderBy: { student: { studentCode: "asc" } },
    select: {
      classroom: { select: { code: true } },
      student: { select: { id: true, studentCode: true, prefix: true, firstName: true, lastName: true } },
    },
  });
  return enrollments.map((e) => ({ ...e.student, classroomCode: e.classroom.code }));
}

/** Enrollment keys for the already-authorized classroom summaries. */
export function findEntryEnrollmentKeys(termId: string, classroomIds: string[]) {
  return prisma.enrollment.findMany({
    where: { termId, classroomId: { in: classroomIds }, isDeleted: false, student: { isDeleted: false } },
    select: { studentId: true, classroomId: true },
  });
}

/** Gate records for a date, keyed by student. */
export async function findEntries(termId: string, date: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date, isDeleted: false },
    select: { studentId: true, checkInAt: true, checkOutAt: true, isLate: true, method: true },
  });
}

export async function findRecentFaceCheckIns(studentId: string, advisorStaffId: string | null) {
  return prisma.schoolEntry.findMany({
    where: {
      studentId,
      checkInAt: { not: null },
      method: "FACE",
      isDeleted: false,
      term: {
        isDeleted: false,
        ...(advisorStaffId ? {
          enrollments: { some: { studentId, isDeleted: false, classroom: { isDeleted: false, advisors: { some: { staffId: advisorStaffId } } } } },
        } : {}),
      },
    },
    orderBy: { date: "desc" },
    take: 5,
    select: { id: true, date: true, checkInAt: true, isLate: true },
  });
}

/** School gate records for a calendar month. */
export async function findEntriesInRange(termId: string, start: Date, endExclusive: Date) {
  return prisma.schoolEntry.findMany({
    where: { termId, date: { gte: start, lt: endExclusive }, isDeleted: false },
    select: { studentId: true, date: true, checkInAt: true, isLate: true },
  });
}

export async function getStudentTermRef(studentId: string, termId: string, advisorStaffId?: string | null): Promise<boolean> {
  const enrollment = await prisma.enrollment.findFirst({
    where: { studentId, termId, isDeleted: false,
      ...(advisorStaffId ? { classroom: { advisors: { some: { staffId: advisorStaffId } } } } : {}),
    },
    select: { id: true },
  });
  return enrollment !== null;
}

/** Records a check-in (creates or reactivates the day's gate record). */
export async function upsertCheckIn(termId: string, studentId: string, date: Date, at: Date, isLate: boolean, actorUserId?: string, syncPoints = true): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAbsenceRound(tx, termId, date);
    await tx.schoolEntry.upsert({
      where: { studentId_date: { studentId, date } },
      update: { checkInAt: at, isLate, method: "MANUAL", isDeleted: false, deletedAt: null },
      create: { termId, studentId, date, checkInAt: at, isLate, method: "MANUAL" },
    });
    if (syncPoints) await syncLateBehaviorPoints(tx, termId, studentId, date, isLate, actorUserId);
    else await reconcileGateAbsence(tx, termId, studentId, date, actorUserId);
  });
}

/** Records a check-out on an existing (or implicitly created) gate record. */
export async function upsertCheckOut(termId: string, studentId: string, date: Date, at: Date): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockAbsenceRound(tx, termId, date);
    const entry = await tx.schoolEntry.upsert({
      where: { studentId_date: { studentId, date } },
      update: { checkOutAt: at, isDeleted: false, deletedAt: null },
      create: { termId, studentId, date, checkInAt: at, checkOutAt: at, method: "MANUAL" },
      select: { checkInAt: true },
    });
    if (entry.checkInAt) await reconcileGateAbsence(tx, termId, studentId, date);
  });
}
