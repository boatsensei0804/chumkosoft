import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import type { ActionResult } from "@/types/form";
import { parseArchiveParent } from "../admin-records";
import type { AdminChange, ArchivedRecord, ArchiveParent, TrashParent, RelatedTrash, TrashKind, TrashScope, TrashReference } from "../admin-records";

const deleted = { isDeleted: true } as const;
const admin = { role: "ADMIN" as const };
const activeAdmin = { ...admin, isActive: true, isDeleted: false };
const order = [{ deletedAt: "desc" as const }, { id: "desc" as const }];
const row = { id: true, deletedAt: true } as const;
const name = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`;

function originalCode(code: string, id: string) {
  const suffix = `::deleted::${id}`;
  return code.endsWith(suffix) ? code.slice(0, -suffix.length) : code;
}

export function listAdminAccounts() {
  return prisma.user.findMany({
    where: { ...admin, isDeleted: false },
    select: { id: true, email: true, isActive: true },
    orderBy: { email: "asc" },
  });
}

export const trashPageSize = 30;

function offeringReference(parent: ArchiveParent): Prisma.CourseOfferingWhereInput {
  switch (parent.kind) {
    case "course": return { courseId: parent.id };
    case "room": return { roomId: parent.id };
    case "classroom": return { classroomId: parent.id };
    case "staff": return { teacherId: parent.id };
    case "offering": return { id: parent.id };
  }
}

function slotReference(parent: ArchiveParent): Prisma.TimetableSlotWhereInput {
  switch (parent.kind) {
    case "offering": return { courseOfferingId: parent.id };
    case "course": return { courseOffering: { courseId: parent.id } };
    case "room": return { OR: [{ roomId: parent.id }, { courseOffering: { roomId: parent.id } }] };
    case "classroom": return { OR: [{ classroomId: parent.id }, { courseOffering: { classroomId: parent.id } }] };
    case "staff": return { OR: [{ teacherId: parent.id }, { courseOffering: { teacherId: parent.id } }] };
  }
}

export async function listArchivedRecords(kind: TrashKind, page: number, parent?: TrashParent, pageSize = trashPageSize): Promise<ArchivedRecord[]> {
  const query = { where: deleted, orderBy: order, skip: (page - 1) * pageSize, take: pageSize + 1 };
  switch (kind) {
    case "course": return (await prisma.course.findMany({ ...query, select: { ...row, code: true, name: true } }))
      .map(({ code, name, ...record }) => ({ ...record, label: `${originalCode(code, record.id)} · ${name}` }));
    case "room": return (await prisma.room.findMany({ ...query, select: { ...row, code: true, name: true } }))
      .map(({ code, name, ...record }) => ({ ...record, label: [originalCode(code, record.id), name].filter(Boolean).join(" · ") }));
    case "classroom": return (await prisma.classroom.findMany({
      ...query, select: { ...row, code: true, academicYear: { select: { buddhistYear: true } } },
    })).map(({ code, academicYear, ...record }) => ({ ...record, label: `${originalCode(code, record.id)} · ${academicYear.buddhistYear}` }));
    case "offering": return (await prisma.courseOffering.findMany({
      ...query, where: { ...deleted, ...(parent && parent.kind !== "student" && offeringReference(parent)) }, select: { ...row, course: { select: { id: true, code: true } }, classroom: { select: { id: true, code: true } }, term: { select: { name: true } } },
    })).map(({ course, classroom, term, ...record }) => ({ ...record, label: `${originalCode(course.code, course.id)} · ${originalCode(classroom.code, classroom.id)} · ${term.name}` }));
    case "slot": return (await prisma.timetableSlot.findMany({
      ...query, where: { ...deleted, ...(parent && parent.kind !== "student" && slotReference(parent)) }, select: { ...row, dayOfWeek: true, period: { select: { label: true } }, classroom: { select: { id: true, code: true } }, courseOffering: { select: { course: { select: { id: true, code: true } } } }, term: { select: { name: true } } },
    })).map(({ dayOfWeek, period, classroom, courseOffering, term, ...record }) => ({
      ...record, label: `${originalCode(courseOffering.course.code, courseOffering.course.id)} · ${originalCode(classroom.code, classroom.id)} · ${slotDays[dayOfWeek]} ${period.label} · ${term.name}`,
    }));
    case "student": return (await prisma.student.findMany({ ...query, select: { ...row, studentCode: true, firstName: true, lastName: true } }))
      .map(({ id, deletedAt, ...person }) => ({ id, deletedAt, label: `${originalCode(person.studentCode, id)} · ${name(person)}` }));
    case "staff": return (await prisma.staff.findMany({ ...query, select: { ...row, staffCode: true, firstName: true, lastName: true } }))
      .map(({ id, deletedAt, ...person }) => ({ id, deletedAt, label: `${originalCode(person.staffCode, id)} · ${name(person)}` }));
    case "guardian": return (await prisma.guardian.findMany({ ...query, where: { ...deleted, ...(parent?.kind === "student" && { studentId: parent.id }) }, select: { ...row, fullName: true, student: { select: { id: true, studentCode: true } } } }))
      .map(({ fullName, student, ...record }) => ({ ...record, label: `${fullName} · ${originalCode(student.studentCode, student.id)}` }));
    case "enrollment": return (await prisma.enrollment.findMany({
      ...query, where: { ...deleted, ...(parent?.kind === "classroom" && { classroomId: parent.id }), ...(parent?.kind === "student" && { studentId: parent.id }) },
      select: { ...row, student: { select: { firstName: true, lastName: true } }, term: { select: { name: true } }, classroom: { select: { id: true, code: true } } },
    })).map(({ student, term, classroom, ...record }) => ({ ...record, label: `${name(student)} · ${originalCode(classroom.code, classroom.id)} · ${term.name}` }));
    case "period": return await prisma.period.findMany({ ...query, select: { ...row, label: true } });
    case "term": return (await prisma.term.findMany({ ...query, select: { ...row, name: true } }))
      .map(({ name, ...record }) => ({ ...record, label: name }));
    case "year": return (await prisma.academicYear.findMany({ ...query, select: { ...row, name: true } }))
      .map(({ name, ...record }) => ({ ...record, label: name }));
    case "admin": return (await prisma.user.findMany({ ...query, where: { ...deleted, ...admin }, select: { ...row, email: true } }))
      .map(({ email, ...record }) => ({ ...record, label: email }));
  }
}

const slotDays = { MON: "จันทร์", TUE: "อังคาร", WED: "พุธ", THU: "พฤหัสบดี", FRI: "ศุกร์", SAT: "เสาร์", SUN: "อาทิตย์" };
const tableByKind: Record<TrashKind, string> = {
  course: "Course", room: "Room", classroom: "Classroom", offering: "CourseOffering", slot: "TimetableSlot",
  student: "Student", staff: "Staff", admin: "User", guardian: "Guardian", enrollment: "Enrollment", period: "Period", term: "Term", year: "AcademicYear",
};

async function lockAdminAccounts(tx: Prisma.TransactionClient, actorId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('chumkosoft-admin-accounts', 0))`;
  return tx.user.findFirst({ where: { ...activeAdmin, id: actorId }, select: { id: true } });
}

const enrollmentHistoryTables = {
  dailyAttendances: "DailyAttendance",
  classAttendances: "ClassAttendance",
  schoolEntries: "SchoolEntry",
  leaveRequests: "LeaveRequest",
  behaviorPoints: "BehaviorPointEntry",
} as const;

// An enrollment links the student's term history to their classroom.
function enrollmentWithoutHistory() {
  return Prisma.join(Object.values(enrollmentHistoryTables).map(table => Prisma.sql`NOT EXISTS (
    SELECT 1 FROM ${Prisma.raw(`"${table}"`)} AS history
    WHERE history."studentId" = enrollment."studentId" AND history."termId" = enrollment."termId"
  )`), " AND ");
}

async function purgeRows(tx: Prisma.TransactionClient, kind: TrashKind, id: string | { in: string[] }) {
  const where = { ...deleted, id };
  switch (kind) {
    case "course": return tx.course.deleteMany({ where: { ...where, offerings: { none: {} } } });
    case "room": return tx.room.deleteMany({ where: { ...where, offerings: { none: {} }, timetableSlots: { none: {} } } });
    // The classroom FK cascades only its advisor assignments.
    case "classroom": return tx.classroom.deleteMany({ where: {
      ...where, enrollments: { none: {} }, offerings: { none: {} }, timetableSlots: { none: {} },
      dailyAttendances: { none: {} }, leaveRequests: { none: {} },
    } });
    case "offering": return tx.courseOffering.deleteMany({ where: { ...where, timetableSlots: { none: {} }, classAttendances: { none: {} } } });
    case "slot": return tx.timetableSlot.deleteMany({ where });
    case "student": return tx.student.deleteMany({ where: {
      ...where, user: { is: null }, enrollments: { none: {} }, classAttendances: { none: {} }, dailyAttendances: { none: {} },
      schoolEntries: { none: {} }, leaveRequests: { none: {} }, behaviorPoints: { none: {} }, guardians: { none: {} },
      lineAccounts: { none: {} }, faceTemplates: { none: {} },
    } });
    case "staff": return tx.staff.deleteMany({ where: {
      ...where, user: { is: null }, advisories: { none: {} }, offerings: { none: {} }, timetableSlots: { none: {} },
      recordedAttendance: { none: {} }, recordedDailyAttendance: { none: {} },
    } });
    // These fields are links carried by the archived guardian row itself.
    // Removing the row leaves the linked user and outbound message history intact.
    case "guardian": return tx.guardian.deleteMany({ where });
    case "enrollment": return { count: await tx.$executeRaw`
      DELETE FROM "Enrollment" AS enrollment
      WHERE enrollment.id IN (${Prisma.join(typeof id === "string" ? [id] : id.in)})
        AND enrollment."isDeleted" AND ${enrollmentWithoutHistory()}
    ` };
    case "period": return tx.period.deleteMany({ where: { ...where, timetableSlots: { none: {} }, classAttendances: { none: {} } } });
    case "term": return tx.term.deleteMany({ where: {
      ...where, isActive: false, derivedTerms: { none: {} }, offerings: { none: {} }, timetableSlots: { none: {} },
      enrollments: { none: {} }, classAttendances: { none: {} }, dailyAttendances: { none: {} },
      schoolEntries: { none: {} }, leaveRequests: { none: {} }, behaviorPoints: { none: {} },
    } });
    case "year": return tx.academicYear.deleteMany({ where: {
      ...where, isActive: false, terms: { none: {} }, classrooms: { none: {} }, enrollments: { none: {} },
    } });
    case "admin": return tx.user.deleteMany({ where: {
      ...where, ...admin, staffId: null, studentId: null, guardianLinks: { none: {} }, scannerDevices: { none: {} }, reportedEmergencyIncidents: { none: {} },
      acknowledgedEmergencyIncidents: { none: {} }, resolvedEmergencyIncidents: { none: {} },
    } });
  }
}

const referenceLabels: Record<string, string> = {
  terms: "ภาคเรียน", classrooms: "ห้องเรียน", derivedTerms: "ภาคเรียนที่คัดลอกจากรายการนี้",
  active: "กำลังใช้งาน",
  offerings: "รายวิชาที่เปิดสอน", timetableSlots: "คาบในตารางสอน",
  enrollments: "ประวัติการลงทะเบียนเรียน", dailyAttendances: "บันทึกเช็กชื่อประจำห้อง",
  leaveRequests: "คำขอลาและขอมาสาย", classAttendances: "บันทึกเช็กชื่อรายวิชา", user: "บัญชีผู้ใช้",
  schoolEntries: "บันทึกเข้าออกโรงเรียน", behaviorPoints: "รายการคะแนนความประพฤติ", guardians: "ข้อมูลผู้ปกครอง",
  lineAccounts: "บัญชี LINE ที่ผูกไว้", faceTemplates: "ข้อมูลใบหน้าที่ลงทะเบียน", advisories: "ห้องที่ปรึกษา",
  recordedAttendance: "รายการเช็กชื่อรายวิชาที่บันทึก", recordedDailyAttendance: "รายการเช็กชื่อประจำห้องที่บันทึก",
  staff: "ข้อมูลบุคลากรที่เชื่อมกับบัญชี", student: "ข้อมูลนักเรียนที่เชื่อมกับบัญชี", guardianLinks: "ข้อมูลผู้ปกครองที่เชื่อมกับบัญชี",
  scannerDevices: "อุปกรณ์สแกน", reportedEmergencyIncidents: "เหตุฉุกเฉินที่แจ้ง",
  acknowledgedEmergencyIncidents: "เหตุฉุกเฉินที่รับเรื่อง", resolvedEmergencyIncidents: "เหตุฉุกเฉินที่ปิด",
};

async function referenceCounts(tx: Prisma.TransactionClient, kind: TrashKind, id: string): Promise<Record<string, number>> {
  const where = { id };
  const linked = { select: { id: true } } as const;
  switch (kind) {
    case "course": return (await tx.course.findUnique({ where, select: { _count: { select: { offerings: true } } } }))?._count ?? {};
    case "room": return (await tx.room.findUnique({ where, select: { _count: { select: { offerings: true, timetableSlots: true } } } }))?._count ?? {};
    case "classroom": return (await tx.classroom.findUnique({ where, select: { _count: { select: {
      enrollments: true, offerings: true, timetableSlots: true, dailyAttendances: true, leaveRequests: true,
    } } } }))?._count ?? {};
    case "offering": return (await tx.courseOffering.findUnique({ where, select: { _count: { select: {
      timetableSlots: true, classAttendances: true,
    } } } }))?._count ?? {};
    case "slot": return {};
    case "student": {
      const record = await tx.student.findUnique({ where, select: { user: linked, _count: { select: {
        enrollments: true, classAttendances: true, dailyAttendances: true, schoolEntries: true, leaveRequests: true,
        behaviorPoints: true, guardians: true, lineAccounts: true, faceTemplates: true,
      } } } });
      return { ...record?._count, user: Number(Boolean(record?.user)) };
    }
    case "staff": {
      const record = await tx.staff.findUnique({ where, select: { user: linked, _count: { select: {
        advisories: true, offerings: true, timetableSlots: true, recordedAttendance: true, recordedDailyAttendance: true,
      } } } });
      return { ...record?._count, user: Number(Boolean(record?.user)) };
    }
    case "guardian": return {};
    case "enrollment": {
      const linkedCounts = Object.entries(enrollmentHistoryTables).map(([key, table]) => Prisma.sql`
        SELECT ${key}::text AS key, COUNT(*)::int AS count
        FROM "Enrollment" AS enrollment
        JOIN ${Prisma.raw(`"${table}"`)} AS history
          ON history."studentId" = enrollment."studentId" AND history."termId" = enrollment."termId"
        WHERE enrollment.id = ${id}
      `);
      const rows = await tx.$queryRaw<{ key: string; count: number }[]>`${Prisma.join(linkedCounts, " UNION ALL ")}`;
      return Object.fromEntries(rows.map(({ key, count }) => [key, count]));
    }
    case "period": return (await tx.period.findUnique({ where, select: { _count: { select: { timetableSlots: true, classAttendances: true } } } }))?._count ?? {};
    case "term": {
      const record = await tx.term.findUnique({ where, select: { isActive: true, _count: { select: {
        derivedTerms: true, offerings: true, timetableSlots: true, enrollments: true, classAttendances: true,
        dailyAttendances: true, schoolEntries: true, leaveRequests: true, behaviorPoints: true,
      } } } });
      return { ...record?._count, active: Number(Boolean(record?.isActive)) };
    }
    case "year": {
      const record = await tx.academicYear.findUnique({ where, select: { isActive: true, _count: { select: {
        terms: true, classrooms: true, enrollments: true,
      } } } });
      return { ...record?._count, active: Number(Boolean(record?.isActive)) };
    }
    case "admin": {
      const record = await tx.user.findFirst({ where: { ...where, ...admin }, select: { staffId: true, studentId: true, _count: { select: {
        guardianLinks: true, scannerDevices: true, reportedEmergencyIncidents: true, acknowledgedEmergencyIncidents: true, resolvedEmergencyIncidents: true,
      } } } });
      return { ...record?._count, staff: Number(Boolean(record?.staffId)), student: Number(Boolean(record?.studentId)) };
    }
  }
}

export type PurgeResult = ActionResult & { references?: TrashReference[]; related?: RelatedTrash };

async function referenceDetails(tx: Prisma.TransactionClient, kind: TrashKind, id: string) {
  const counts = await referenceCounts(tx, kind, id);
  const candidate = parseArchiveParent(`${kind}:${id}`, "offering") ?? parseArchiveParent(`${kind}:${id}`, "slot");
  const parent = candidate?.kind === "student" ? undefined : candidate;
  const entries = Object.entries(counts).filter(([, count]) => count > 0);
  const references = await Promise.all(entries.map(async ([key, count]): Promise<TrashReference> => {
    const label = referenceLabels[key];
    if (parent && key === "offerings") {
      return { label, count, archived: await tx.courseOffering.count({ where: { ...deleted, ...offeringReference(parent) } }), trashKind: "offering" };
    }
    if (parent && key === "timetableSlots") {
      const where = slotReference(parent);
      const [total, archived] = await Promise.all([
        tx.timetableSlot.count({ where }),
        tx.timetableSlot.count({ where: { ...deleted, ...where } }),
      ]);
      return { label, count: total, archived, trashKind: "slot" };
    }
    if (parent?.kind === "classroom" && key === "enrollments") {
      return { label, count, archived: await tx.enrollment.count({ where: { ...deleted, classroomId: id } }), trashKind: "enrollment" };
    }
    if (kind === "student" && key === "enrollments") {
      return { label, count, archived: await tx.enrollment.count({ where: { ...deleted, studentId: id } }), trashKind: "enrollment" };
    }
    if (kind === "student" && key === "guardians") {
      return { label, count, archived: await tx.guardian.count({ where: { ...deleted, studentId: id } }), trashKind: "guardian" };
    }
    return { label, count };
  }));
  return { parent, references, counts };
}

type AcademicPurgePlan = {
  summary: Extract<RelatedTrash, { offerings: number }>;
  offerings: string[];
  slots: string[];
  classroomEnrollments: string[];
};
type StudentPurgePlan = {
  summary: Extract<RelatedTrash, { enrollments: number }>;
  enrollments: string[];
  guardians: string[];
};
type RelatedPlan = AcademicPurgePlan | StudentPurgePlan;

async function planStudentPurge(tx: Prisma.TransactionClient, studentId: string, counts: Record<string, number>): Promise<{ plan?: StudentPurgePlan; reason?: string }> {
  if (Object.entries(counts).some(([key, count]) => count > 0 && key !== "enrollments" && key !== "guardians")) return {};

  const selectIds = { select: { id: true }, orderBy: { id: "asc" } } as const;
  const guardians = counts.guardians ? (await tx.guardian.findMany({
    ...selectIds, where: { studentId, ...deleted },
  })).map(({ id }) => id) : [];
  if (guardians.length !== (counts.guardians ?? 0)) {
    return { reason: "ยังมีข้อมูลผู้ปกครองอยู่นอกถังขยะ" };
  }
  const enrollments = counts.enrollments ? (await tx.enrollment.findMany({
    ...selectIds, where: { studentId, ...deleted },
  })).map(({ id }) => id) : [];
  if (enrollments.length !== (counts.enrollments ?? 0)) return { reason: "ยังมีประวัติลงทะเบียนเรียนที่อยู่นอกถังขยะ" };
  if (!enrollments.length && !guardians.length) return {};
  const token = createHash("sha256").update(JSON.stringify(["student", studentId, enrollments, guardians])).digest("hex");
  return { plan: { summary: { token, enrollments: enrollments.length, guardians: guardians.length }, enrollments, guardians } };
}

async function planRelatedPurge(tx: Prisma.TransactionClient, parent: ArchiveParent, enrollmentCount: number): Promise<{ plan?: RelatedPlan; reason?: string }> {
  const offerings = parent.kind === "offering" ? [] : await tx.courseOffering.findMany({
    where: offeringReference(parent), select: { id: true, isDeleted: true, _count: { select: { classAttendances: true } } },
  });
  if (offerings.some((offering) => !offering.isDeleted)) return { reason: "ยังมีรายการเปิดสอนอยู่นอกถังขยะ" };
  if (offerings.some((offering) => offering._count.classAttendances > 0)) {
    return { reason: "รายการเปิดสอนที่เกี่ยวข้องยังมีประวัติเช็กชื่อรายวิชา จึงลบพร้อมกันไม่ได้" };
  }
  const offeringIds = offerings.map(({ id }) => id).sort();
  const slots = await tx.timetableSlot.findMany({
    where: { OR: [slotReference(parent), { courseOfferingId: { in: offeringIds } }] },
    select: { id: true, isDeleted: true },
  });
  if (slots.some((slot) => !slot.isDeleted)) return { reason: "ยังมีคาบสอนที่เกี่ยวข้องอยู่นอกถังขยะ" };
  const slotIds = slots.map(({ id }) => id).sort();
  let classroomEnrollments: string[] = [];
  if (parent.kind === "classroom" && enrollmentCount > 0) {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT enrollment.id FROM "Enrollment" AS enrollment WHERE enrollment."classroomId" = ${parent.id}
        AND enrollment."isDeleted" AND ${enrollmentWithoutHistory()} ORDER BY enrollment.id
    `;
    classroomEnrollments = rows.map(({ id }) => id);
    if (classroomEnrollments.length !== enrollmentCount) {
      return { reason: "ยังมีการลงทะเบียนเรียนที่เชื่อมกับประวัตินักเรียนหรืออยู่นอกถังขยะ" };
    }
  }
  if (!offeringIds.length && !slotIds.length && !classroomEnrollments.length) return {};
  const token = createHash("sha256").update(JSON.stringify([parent.kind, parent.id, offeringIds, slotIds, classroomEnrollments])).digest("hex");
  return { plan: {
    summary: { token, offerings: offeringIds.length, slots: slotIds.length, enrollments: classroomEnrollments.length },
    offerings: offeringIds, slots: slotIds, classroomEnrollments,
  } };
}

export type StudentRelatedArchiveResult = ActionResult & {
  preview?: { token: string; guardians: number; enrollments: number };
};

export async function archiveStudentTrashLinks(actorId: string, studentId: string, token?: string): Promise<StudentRelatedArchiveResult> {
  return prisma.$transaction(async tx => {
    if (!await lockAdminAccounts(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
    const student = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Student" WHERE id = ${studentId} AND "isDeleted" FOR UPDATE
    `;
    if (!student.length) return { ok: false, message: "ไม่พบนักเรียนในถังขยะ" };
    const [guardians, enrollments] = await Promise.all([
      tx.guardian.findMany({ where: { studentId, isDeleted: false }, select: { id: true }, orderBy: { id: "asc" } }),
      tx.$queryRaw<{ id: string }[]>`
        SELECT enrollment.id FROM "Enrollment" AS enrollment
        WHERE enrollment."studentId" = ${studentId} AND NOT enrollment."isDeleted"
          AND ${enrollmentWithoutHistory()}
        ORDER BY enrollment.id
      `,
    ]);
    if (!guardians.length && !enrollments.length) {
      return { ok: false, message: "ไม่มีผู้ปกครองหรือการลงทะเบียนที่ย้ายได้ การลงทะเบียนที่มีประวัติจะถูกเก็บไว้" };
    }
    const expected = createHash("sha256").update(JSON.stringify(["archive-student-links", studentId, guardians, enrollments])).digest("hex");
    if (token !== expected) return {
      ok: false,
      message: token ? "รายการเปลี่ยนไป กรุณาตรวจยอดก่อนยืนยันอีกครั้ง" : undefined,
      preview: { token: expected, guardians: guardians.length, enrollments: enrollments.length },
    };
    const deletedAt = new Date();
    const movedGuardians = guardians.length ? (await tx.guardian.updateMany({
      where: { studentId, isDeleted: false, id: { in: guardians.map(row => row.id) } },
      data: { isDeleted: true, deletedAt },
    })).count : 0;
    const movedEnrollments = enrollments.length ? await tx.$executeRaw`
      UPDATE "Enrollment" AS enrollment SET "isDeleted" = true, "deletedAt" = ${deletedAt}, "updatedAt" = ${deletedAt}
      WHERE enrollment."studentId" = ${studentId} AND NOT enrollment."isDeleted"
        AND enrollment.id IN (${Prisma.join(enrollments.map(row => row.id))}) AND ${enrollmentWithoutHistory()}
    ` : 0;
    const moved = movedGuardians + movedEnrollments;
    if (moved) await tx.auditLog.create({ data: {
      actorId, action: "trash.student.archive-links", targetType: "student", targetId: studentId,
      detail: `ผู้ปกครอง ${movedGuardians} · การลงทะเบียน ${movedEnrollments}`,
    } });
    return { ok: moved > 0, message: moved ? `ย้ายลงถังขยะแล้ว ${moved} รายการ` : "รายการเปลี่ยนไป กรุณาตรวจอีกครั้ง" };
  });
}

class RelatedRecordsChanged extends Error {}

export async function purgeArchivedRecord(actorId: string, kind: TrashKind, id: string, relatedToken?: string): Promise<PurgeResult> {
  if (kind === "admin" && id === actorId) return { ok: false, message: "ลบบัญชีตัวเองไม่ได้" };
  try {
    return await prisma.$transaction(async (tx) => {
      if (!await lockAdminAccounts(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
      // Hold the parent row against new references until the dependency checks and delete finish.
      const table = Prisma.raw(`"${tableByKind[kind]}"`);
      const records = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM ${table} WHERE id = ${id} AND "isDeleted" FOR UPDATE`;
      if (!records.length) return { ok: false, message: "ไม่พบรายการในถังขยะ" };

      let detail: string | undefined;
      let result = relatedToken ? null : await purgeRows(tx, kind, id);
      if (!result?.count) {
        const { parent, references, counts } = await referenceDetails(tx, kind, id);
        const eligible = parent && references.length > 0 && references.every((ref) => ref.trashKind && ref.archived === ref.count);
        const candidate: { plan?: RelatedPlan; reason?: string } = eligible
          ? await planRelatedPurge(tx, parent, counts.enrollments ?? 0)
          : kind === "student" ? await planStudentPurge(tx, id, counts) : {};
        const { plan } = candidate;
        if (!plan || plan.summary.token !== relatedToken) {
          const message = candidate.reason ?? (kind === "enrollment" ? "ยังมีประวัตินักเรียนในภาคเรียนนี้ที่ต้องเก็บ" : relatedToken ? "ชุดรายการเปลี่ยนไป กรุณาตรวจสอบก่อนยืนยันอีกครั้ง" : plan
            ? "ตรวจสอบรายการที่เกี่ยวข้องและยืนยันอีกครั้งเพื่อลบพร้อมกัน" : references.length
            ? "ยังลบถาวรไม่ได้ เพราะมีรายการต่อไปนี้อ้างอิงอยู่" : "ไม่พบรายการที่ลบถาวรได้ กรุณาโหลดหน้าใหม่");
          return { ok: false, message, references, related: plan?.summary };
        }

        // Limit the deletion to confirmed IDs and roll back if a dependency changed.
        if ("enrollments" in plan) {
          if (plan.enrollments.length) {
            const removed = await tx.enrollment.deleteMany({ where: { studentId: id, ...deleted, id: { in: plan.enrollments } } });
            if (removed.count !== plan.enrollments.length) throw new RelatedRecordsChanged();
          }
          if (plan.guardians.length) {
            const removed = await tx.guardian.deleteMany({ where: {
              studentId: id, ...deleted, id: { in: plan.guardians },
            } });
            if (removed.count !== plan.guardians.length) throw new RelatedRecordsChanged();
          }
          detail = `ลบรายการลงทะเบียนเรียน ${plan.enrollments.length} รายการ และข้อมูลผู้ปกครอง ${plan.guardians.length} รายการ`;
        } else {
          if (plan.slots.length) {
            const removed = await tx.timetableSlot.deleteMany({ where: { id: { in: plan.slots }, ...deleted } });
            if (removed.count !== plan.slots.length) throw new RelatedRecordsChanged();
          }
          if (plan.offerings.length) {
            const removed = await tx.courseOffering.deleteMany({ where: {
              id: { in: plan.offerings }, ...deleted, classAttendances: { none: {} }, timetableSlots: { none: {} },
            } });
            if (removed.count !== plan.offerings.length) throw new RelatedRecordsChanged();
          }
          if (plan.classroomEnrollments.length) {
            const result = await purgeRows(tx, "enrollment", { in: plan.classroomEnrollments });
            if (result.count !== plan.classroomEnrollments.length) throw new RelatedRecordsChanged();
          }
          detail = `ลบรายการเปิดสอน ${plan.offerings.length} รายการ คาบสอน ${plan.slots.length} คาบ และการลงทะเบียนเรียน ${plan.classroomEnrollments.length} รายการ`;
        }
        result = await purgeRows(tx, kind, id);
        if (!result.count) throw new RelatedRecordsChanged();
      }

      await tx.auditLog.create({ data: {
        actorId, action: detail ? "trash.purge.related" : "trash.purge", targetType: kind, targetId: id,
        ...(detail && { detail }),
      } });
      return { ok: true, message: detail ? "ลบถาวรพร้อมรายการที่เกี่ยวข้องแล้ว" : "ลบถาวรแล้ว" };
    });
  } catch (error) {
    if (error instanceof RelatedRecordsChanged || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")) {
      return { ok: false, message: "ข้อมูลอ้างอิงเปลี่ยนระหว่างการลบ ระบบยกเลิกทั้งชุดแล้ว กรุณาตรวจสอบอีกครั้ง" };
    }
    throw error;
  }
}

// Children go first so one cleanup can remove archived parents and children.
const purgeOrder: TrashKind[] = ["slot", "offering", "enrollment", "guardian", "period", "classroom", "room", "course", "staff", "student", "term", "year", "admin"];

async function bulkTrashPlan(tx: Prisma.TransactionClient, scope: TrashScope) {
  const kinds = scope === "all" ? purgeOrder : [scope];
  const groups = [];
  for (const kind of kinds) {
    const table = Prisma.raw(`"${tableByKind[kind]}"`);
    const restriction = kind === "admin" ? Prisma.sql`AND role = 'ADMIN'` : Prisma.empty;
    const entries = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM ${table} WHERE "isDeleted" ${restriction} ORDER BY id`;
    if (entries.length) groups.push({ kind, ids: entries.map(({ id }) => id) });
  }
  const token = createHash("sha256").update(JSON.stringify([scope, groups])).digest("hex");
  const summary = groups.map(({ kind, ids }) => ({ kind, count: ids.length }));
  return { token, groups, summary };
}

export type BulkTrashResult = ActionResult & {
  preview?: { token: string; groups: { kind: TrashKind; count: number }[] };
  removed?: number;
  remaining?: number;
  outcomes?: { kind: TrashKind; removed: number; remaining: number }[];
};

export async function purgeTrash(actorId: string, scope: TrashScope, token?: string): Promise<BulkTrashResult> {
  try {
    return await prisma.$transaction(async (tx) => {
      if (!await lockAdminAccounts(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
      const plan = await bulkTrashPlan(tx, scope);
      const total = plan.summary.reduce((sum, item) => sum + item.count, 0);
      if (!total) return { ok: false, message: "ไม่มีรายการในถังขยะสำหรับขอบเขตที่เลือก" };
      if (!token || token !== plan.token) return {
        ok: false,
        message: token ? "รายการในถังขยะมีการเปลี่ยนแปลง กรุณาตรวจยอดและยืนยันอีกครั้ง" : undefined,
        preview: { token: plan.token, groups: plan.summary },
      };

      const outcomes = [];
      for (const { kind, ids } of plan.groups) {
        let removed = 0;
        const targets = kind === "admin" ? ids.filter((id) => id !== actorId) : ids;
        let removedInPass: number;
        do {
          removedInPass = 0;
          for (let offset = 0; offset < targets.length; offset += 500) {
            removedInPass += (await purgeRows(tx, kind, { in: targets.slice(offset, offset + 500) })).count;
          }
          removed += removedInPass;
          // Terms can reference older terms. Removing the latest one may unblock its source.
        } while (kind === "term" && removedInPass > 0);
        outcomes.push({ kind, removed, remaining: ids.length - removed });
      }
      const removed = outcomes.reduce((sum, row) => sum + row.removed, 0);
      const remaining = total - removed;
      if (removed) await tx.auditLog.create({ data: {
        actorId, action: "trash.purge.batch", targetType: "trash", targetId: scope,
        detail: `ลบ ${removed} รายการ · เหลือ ${remaining} รายการ`,
      } });
      return { ok: removed > 0, removed, remaining, outcomes, message: removed
        ? `ลบถาวรแล้ว ${removed} รายการ${remaining ? ` · ยังมีข้อมูลอ้างอิง ${remaining} รายการ` : ""}`
        : "รายการที่เลือกยังมีข้อมูลอ้างอิง กรุณาตรวจรายละเอียดรายรายการ" };
    }, { timeout: 30_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
      return { ok: false, message: "ข้อมูลอ้างอิงเปลี่ยนระหว่างลบ ระบบยกเลิกทั้งชุดแล้ว กรุณาตรวจสอบอีกครั้ง" };
    }
    throw error;
  }
}

export async function changeAdminAccount(actorId: string, id: string, change: AdminChange): Promise<ActionResult> {
  if (id === actorId) return { ok: false, message: "จัดการสถานะบัญชีตัวเองจากหน้านี้ไม่ได้" };
  return prisma.$transaction(async (tx) => {
    if (!await lockAdminAccounts(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
    const where = { ...admin, id, isDeleted: change === "restore" };
    const target = await tx.user.findFirst({ where, select: { id: true, isActive: true } });
    if (!target) return { ok: false, message: "ไม่พบบัญชีแอดมินในสถานะนี้" };
    if (target.isActive && (change === "disable" || change === "archive") && await tx.user.count({ where: activeAdmin }) <= 1) {
      return { ok: false, message: "ระบบต้องมีแอดมินที่เปิดใช้งานอย่างน้อยหนึ่งบัญชี" };
    }
    const data = {
      enable: { isActive: true },
      disable: { isActive: false },
      archive: { isActive: false, isDeleted: true, deletedAt: new Date() },
      restore: { isActive: false, isDeleted: false, deletedAt: null },
    }[change];
    const result = await tx.user.updateMany({ where, data });
    if (!result.count) return { ok: false, message: "สถานะบัญชีเปลี่ยนไปแล้ว กรุณาเปิดหน้าใหม่" };
    await tx.auditLog.create({ data: { actorId, action: `admin.account.${change}`, targetType: "user", targetId: id } });
    return { ok: true, message: change === "restore" ? "กู้บัญชีแล้ว คุณสามารถเปิดใช้งานได้จากหน้าบัญชีแอดมิน" : "บันทึกสถานะบัญชีแล้ว" };
  });
}

export async function saveAdminAccount(actorId: string, id: string | null, email: string, password: string): Promise<ActionResult> {
  if (id === actorId) return { ok: false, message: "แก้บัญชีตัวเองจากหน้านี้ไม่ได้" };
  const passwordHash = id ? null : await hashPassword(password);
  return prisma.$transaction(async (tx) => {
    if (!await lockAdminAccounts(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
    const targetId = id ?? (await tx.user.create({ data: { ...admin, email, passwordHash: passwordHash! }, select: { id: true } })).id;
    if (id) {
      const result = await tx.user.updateMany({ where: { ...admin, id, isDeleted: false }, data: { email } });
      if (!result.count) return { ok: false, message: "ไม่พบบัญชีแอดมินที่ต้องการแก้ไข" };
    }
    await tx.auditLog.create({ data: { actorId, action: id ? "admin.account.update" : "admin.account.create", targetType: "user", targetId } });
    return { ok: true, message: id ? "อัปเดตอีเมลแล้ว" : "สร้างบัญชีแอดมินแล้ว" };
  });
}
