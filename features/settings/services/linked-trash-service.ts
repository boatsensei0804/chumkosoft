import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { removeObjectStrict } from "@/lib/minio";
import type { TrashKind } from "../admin-records";

const roots = {
  course: "Course", room: "Room", classroom: "Classroom", offering: "CourseOffering", slot: "TimetableSlot",
  student: "Student", staff: "Staff", guardian: "Guardian", enrollment: "Enrollment", period: "Period",
  term: "Term", year: "AcademicYear", admin: "User",
} as const;

const tables = {
  AcademicYear: ["ปีการศึกษา", ["id"]],
  Term: ["ภาคเรียน", ["id"]],
  Classroom: ["ห้องเรียน", ["id"]],
  Course: ["รายวิชา", ["id"]],
  Room: ["ห้องและสถานที่", ["id"]],
  Period: ["คาบเรียน", ["id"]],
  Student: ["นักเรียน", ["id"]],
  Staff: ["ครูและบุคลากร", ["id"]],
  User: ["บัญชีผู้ใช้", ["id"]],
  Guardian: ["ผู้ปกครอง", ["id"]],
  Enrollment: ["การลงทะเบียน", ["id"]],
  CourseOffering: ["รายการเปิดสอน", ["id"]],
  TimetableSlot: ["ตารางสอน", ["id"]],
  ClassroomAdvisor: ["การผูกครูที่ปรึกษา", ["classroomId", "staffId"]],
  DailyAttendance: ["เช็กชื่อประจำห้อง", ["id"]],
  ClassAttendance: ["เช็กชื่อรายวิชา", ["id"]],
  SchoolEntry: ["เวลาเข้า–ออกโรงเรียน", ["id"]],
  LeaveRequest: ["คำขอลาและมาสาย", ["id"]],
  BehaviorPointEntry: ["คะแนนความประพฤติ", ["id"]],
  BehaviorAbsenceRound: ["รอบหักคะแนนขาดเรียน", ["termId", "date"]],
  FaceTemplate: ["ข้อมูลใบหน้า", ["id"]],
  StudentLineAccount: ["การเชื่อม LINE ของนักเรียน", ["id"]],
  ScannerPinMapping: ["การจับคู่รหัสเครื่องสแกน", ["deviceId", "pin"]],
  ScannerSyncEvent: ["บันทึกรับข้อมูลเครื่องสแกน", ["eventId"]],
  ScannerVerificationSession: ["รอบทดสอบเครื่องสแกน", ["id"]],
  ScannerVerificationObservation: ["ผลทดสอบเครื่องสแกน", ["sessionId", "eventKey"]],
  ScannerDevice: ["อุปกรณ์สแกน", ["id"]],
  ScannerAdmsQueueItem: ["คิวข้อมูลเครื่องสแกน", ["id"]],
  ScannerSlide: ["ภาพพักจอ", ["id"]],
  EmergencyIncident: ["บันทึกเหตุฉุกเฉินเดิม", ["id"]],
  AuditLog: ["ประวัติการแก้ข้อมูล", ["id"]],
} as const;

type Table = keyof typeof tables;
type Edge = readonly [Table, string];
type Row = Record<string, string>;
type Detach = { table: Table | "LineOutboundMessage" | "Announcement"; column: string; matches: string[] };
type Scope = Record<string, Prisma.Sql>;

const children: Partial<Record<Table, readonly Edge[]>> = {
  AcademicYear: [["Term", "academicYearId"], ["Classroom", "academicYearId"], ["Enrollment", "academicYearId"]],
  Term: [["CourseOffering", "termId"], ["TimetableSlot", "termId"], ["Enrollment", "termId"], ["ClassAttendance", "termId"],
    ["DailyAttendance", "termId"], ["SchoolEntry", "termId"], ["LeaveRequest", "termId"], ["BehaviorPointEntry", "termId"], ["BehaviorAbsenceRound", "termId"]],
  Classroom: [["Enrollment", "classroomId"], ["CourseOffering", "classroomId"], ["TimetableSlot", "classroomId"],
    ["DailyAttendance", "classroomId"], ["LeaveRequest", "classroomId"], ["ClassroomAdvisor", "classroomId"]],
  Course: [["CourseOffering", "courseId"]],
  Room: [["CourseOffering", "roomId"], ["TimetableSlot", "roomId"]],
  Period: [["TimetableSlot", "periodId"], ["ClassAttendance", "periodId"]],
  Staff: [["CourseOffering", "teacherId"], ["TimetableSlot", "teacherId"], ["ClassroomAdvisor", "staffId"]],
  Student: [["Enrollment", "studentId"], ["Guardian", "studentId"], ["StudentLineAccount", "studentId"], ["FaceTemplate", "studentId"],
    ["ClassAttendance", "studentId"], ["DailyAttendance", "studentId"], ["SchoolEntry", "studentId"], ["LeaveRequest", "studentId"],
    ["BehaviorPointEntry", "studentId"], ["ScannerPinMapping", "studentId"], ["ScannerSyncEvent", "studentId"], ["ScannerVerificationSession", "expectedStudentId"]],
  CourseOffering: [["TimetableSlot", "courseOfferingId"], ["ClassAttendance", "courseOfferingId"]],
  User: [["ScannerDevice", "kioskUserId"], ["EmergencyIncident", "reportedByKioskId"]],
  ScannerDevice: [["ScannerAdmsQueueItem", "deviceId"], ["ScannerSlide", "deviceId"], ["ScannerSyncEvent", "deviceId"],
    ["ScannerPinMapping", "deviceId"], ["ScannerVerificationSession", "deviceId"], ["EmergencyIncident", "deviceId"]],
  ScannerVerificationSession: [["ScannerVerificationObservation", "sessionId"]],
};

const detachEdges: Partial<Record<Table, readonly [Detach["table"], string][]>> = {
  Student: [["User", "studentId"]],
  Staff: [["User", "staffId"], ["ClassAttendance", "recordedById"], ["DailyAttendance", "recordedById"]],
  User: [["Guardian", "userId"], ["EmergencyIncident", "acknowledgedById"], ["EmergencyIncident", "resolvedById"],
    ["LeaveRequest", "reviewedByUserId"], ["LeaveRequest", "deletedByUserId"], ["BehaviorPointEntry", "actorUserId"]],
  Term: [["Term", "sourceTermId"]],
  EmergencyIncident: [["LineOutboundMessage", "emergencyIncidentId"]],
};
const enrollmentHistory: Table[] = ["ClassAttendance", "DailyAttendance", "SchoolEntry", "LeaveRequest", "BehaviorPointEntry"];
const auditTypes: Partial<Record<Table, string>> = {
  Student: "student", Staff: "staff", Guardian: "guardian", SchoolEntry: "school-entry",
  ScannerDevice: "scanner-device", Enrollment: "enrollment", CourseOffering: "offering",
  TimetableSlot: "slot", Period: "period", Term: "term", AcademicYear: "year",
  Classroom: "classroom", Room: "room", Course: "course", User: "admin",
};

const column = (name: string) => Prisma.raw(`"${name}"`);
const equal = (field: string, value: string) => Prisma.sql`${column(field)}::text = ${value}`;
const oneOf = (field: string, values: string[]) => Prisma.sql`${column(field)}::text IN (${Prisma.join(values)})`;
const keys = (table: Table) => tables[table][1];
const rowKey = (table: Table, row: Row) => JSON.stringify(keys(table).map(key => row[key]));

function rowPredicate(table: Table, rows: Row[]) {
  const fields = keys(table);
  if (fields.length === 1) return oneOf(fields[0], rows.map(row => row[fields[0]]));
  return Prisma.join(rows.map(row => Prisma.sql`(${Prisma.join(fields.map(field => equal(field, row[field])), " AND ")})`), " OR ");
}

function batches<T>(items: T[], size = 250) {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

async function authorize(tx: Prisma.TransactionClient, actorId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('chumkosoft-admin-accounts', 0))`;
  return tx.user.findFirst({ where: { id: actorId, role: "ADMIN", isActive: true, isDeleted: false }, select: { id: true } });
}

async function readRows(tx: Prisma.TransactionClient, table: Table, predicate: Prisma.Sql) {
  const fields = [...keys(table), ...(table === "Enrollment" ? ["studentId", "termId"] : []), ...(table === "FaceTemplate" ? ["imageKey"] : [])];
  const selected = fields.map(field => Prisma.sql`${column(field)}::text AS ${column(field)}`);
  return tx.$queryRaw<Row[]>`
    SELECT ${Prisma.join(selected)}, ${"id" === fields[0] && table !== "AuditLog" ? Prisma.sql`xmin::text` : Prisma.sql`xmin::text`} AS revision
    FROM ${column(table)} WHERE ${predicate}
    ORDER BY ${Prisma.join(keys(table).map(column))}
    FOR UPDATE
  `;
}

async function makePlan(tx: Prisma.TransactionClient, root: Table, rootRows: Row[]) {
  const plan = new Map<Table, Map<string, Row>>();
  async function visit(table: Table, rows: Row[]) {
    const accumulated = plan.get(table) ?? new Map();
    const fresh = rows.filter(row => !accumulated.has(rowKey(table, row)));
    if (!fresh.length) return;
    for (const row of fresh) accumulated.set(rowKey(table, row), row);
    plan.set(table, accumulated);
    const ids = fresh.map(row => row.id);
    for (const [child, field] of children[table] ?? []) {
      for (const batch of batches(ids)) await visit(child, await readRows(tx, child, oneOf(field, batch)));
    }
    // A student has one enrollment per term. These rows reference that context
    // through studentId + termId rather than through an enrollment foreign key.
    if (table === "Enrollment" && root === "Enrollment") {
      for (const child of enrollmentHistory) {
        for (const batch of batches(fresh)) {
          const predicate = Prisma.join(batch.map(row => Prisma.sql`(${equal("studentId", row.studentId)} AND ${equal("termId", row.termId)})`), " OR ");
          await visit(child, await readRows(tx, child, predicate));
        }
      }
    }
    const targetType = auditTypes[table];
    if (targetType) {
      for (const batch of batches(ids)) {
        await visit("AuditLog", await readRows(tx, "AuditLog", Prisma.sql`${equal("targetType", targetType)} AND ${oneOf("targetId", batch)}`));
      }
    }
  }
  await visit(root, rootRows);
  const detach: Detach[] = [];
  for (const [table, items] of plan) {
    for (const [target, field] of detachEdges[table] ?? []) {
      const matched: string[] = [];
      const deleting = plan.get(target as Table);
      for (const ids of batches([...items.values()].map(row => row.id))) {
        const rows = await tx.$queryRaw<Row[]>`
          SELECT id::text AS id, xmin::text AS revision FROM ${column(target)}
          WHERE ${oneOf(field, ids)} ORDER BY id FOR UPDATE
        `;
        for (const row of rows) {
          if (!deleting?.has(JSON.stringify([row.id]))) matched.push(JSON.stringify([row.id, row.revision]));
        }
      }
      if (matched.length) detach.push({ table: target, column: field, matches: matched.sort() });
    }
  }
  return { plan, detach };
}

const deleteOrder: Table[] = [
  "AuditLog", "ScannerVerificationObservation", "ScannerVerificationSession", "ScannerSyncEvent", "ScannerAdmsQueueItem",
  "ScannerSlide", "ScannerPinMapping", "EmergencyIncident", "ScannerDevice", "FaceTemplate", "StudentLineAccount",
  "ClassAttendance", "DailyAttendance", "SchoolEntry", "LeaveRequest", "BehaviorPointEntry", "BehaviorAbsenceRound",
  "TimetableSlot", "CourseOffering", "ClassroomAdvisor", "Enrollment", "Guardian",
  "Student", "Staff", "User", "Course", "Room", "Period", "Classroom", "Term", "AcademicYear",
];

export type LinkedTrashResult = {
  ok: boolean;
  message?: string;
  preview?: { token: string; rows: { label: string; count: number }[]; detached: number; files: number };
};

const cleanupAction = "trash.linked.files.pending";
const cleanupSchema = { id: true, detail: true } as const;

async function removeQueuedFiles(job: { id: string; detail: string | null }) {
  const paths = JSON.parse(job.detail ?? "[]") as string[];
  const remaining: string[] = [];
  for (const batch of batches(paths, 8)) {
    const results = await Promise.allSettled(batch.map(path => removeObjectStrict(path)));
    results.forEach((result, index) => { if (result.status === "rejected") remaining.push(batch[index]); });
  }
  await prisma.auditLog.updateMany({
    where: { id: job.id, action: cleanupAction, detail: job.detail },
    data: remaining.length ? { detail: JSON.stringify(remaining) } : { action: "trash.linked.files.completed", detail: null },
  });
  return remaining.length;
}

export function countLinkedFileCleanup() {
  return prisma.auditLog.count({ where: { action: cleanupAction } });
}

export async function retryLinkedFileCleanup(actorId: string): Promise<LinkedTrashResult> {
  if (!await prisma.user.findFirst({ where: { id: actorId, role: "ADMIN", isActive: true, isDeleted: false }, select: { id: true } })) {
    return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
  }
  const jobs = await prisma.auditLog.findMany({ where: { action: cleanupAction }, select: cleanupSchema, orderBy: { createdAt: "asc" }, take: 10 });
  const remaining = (await Promise.all(jobs.map(removeQueuedFiles))).reduce((count, value) => count + value, 0);
  return { ok: !remaining, message: remaining ? `ไฟล์ ${remaining} รายการยังลบไม่สำเร็จ กรุณาลองใหม่` : "ลบไฟล์ของชุดที่เลือกแล้ว" };
}

export async function purgeLinkedTrash(actorId: string, kind: TrashKind, id: string, token?: string): Promise<LinkedTrashResult> {
  const root = roots[kind];
  if (root === "User" && actorId === id) return { ok: false, message: "ลบบัญชีตัวเองไม่ได้" };
  try {
    const result = await prisma.$transaction(async tx => {
      if (!await authorize(tx, actorId)) return { ok: false, message: "บัญชีนี้ไม่มีสิทธิ์จัดการระบบแล้ว" };
      const role = root === "User" ? Prisma.sql`AND role = 'ADMIN'` : Prisma.empty;
      const enabled = root === "Term" || root === "AcademicYear" ? Prisma.sql`AND NOT "isActive"` : Prisma.empty;
      const starting = await readRows(tx, root, Prisma.sql`${equal("id", id)} AND "isDeleted" ${role} ${enabled}`);
      if (!starting.length) return { ok: false, message: "ไม่พบรายการในถังขยะ หรือรายการยังเปิดใช้งานอยู่" };
      const { plan, detach } = await makePlan(tx, root, starting);
      if ([...plan.get("Term")?.values() ?? []].length) {
        const active = await tx.term.count({ where: { id: { in: [...plan.get("Term")!.values()].map(row => row.id) }, isActive: true } });
        if (active) return { ok: false, message: "ปิดภาคเรียนที่ยังใช้งานก่อนลบข้อมูลชุดนี้" };
      }
      const grouped = deleteOrder.flatMap(table => {
        const rows = [...plan.get(table)?.values() ?? []].sort((a, b) => rowKey(table, a).localeCompare(rowKey(table, b)));
        return rows.length ? [{ table, rows }] : [];
      });
      const files = [...new Set([...plan.get("FaceTemplate")?.values() ?? []].map(row => row.imageKey))].sort();
      const expected = createHash("sha256").update(JSON.stringify([actorId, kind, id, grouped, detach])).digest("hex");
      const preview = {
        token: expected, rows: grouped.map(group => ({ label: tables[group.table][0], count: group.rows.length })),
        detached: detach.reduce((count, entry) => count + entry.matches.length, 0), files: files.length,
      };
      if (token !== expected) return {
        ok: false, preview, message: token ? "ข้อมูลเปลี่ยนไป กรุณาตรวจรายละเอียดและยืนยันอีกครั้ง" : undefined,
      };
      for (const entry of detach) {
        for (const batch of batches(entry.matches)) {
          const ids = batch.map(value => (JSON.parse(value) as string[])[0]);
          await tx.$executeRaw`UPDATE ${column(entry.table)} SET ${column(entry.column)} = NULL WHERE ${oneOf("id", ids)}`;
        }
      }
      let removed = 0;
      for (const { table, rows } of grouped) {
        for (const batch of batches(rows)) {
          const count = await tx.$executeRaw`DELETE FROM ${column(table)} WHERE ${rowPredicate(table, batch)}`;
          if (count !== batch.length) throw new Error("Linked trash rows changed");
          removed += count;
        }
      }
      const job = files.length ? await tx.auditLog.create({
        data: { actorId, action: cleanupAction, targetType: "trash", detail: JSON.stringify(files) }, select: cleanupSchema,
      }) : null;
      await tx.auditLog.create({ data: { actorId, action: "trash.purge.full", targetType: kind, targetId: id,
        detail: JSON.stringify({ removed: preview.rows, detached: preview.detached, files: files.length }),
      } });
      return { ok: true, message: `ลบข้อมูลแล้ว ${removed} รายการ`, job };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 60_000 });
    if ("job" in result && result.job) {
      try {
        const remaining = await removeQueuedFiles(result.job);
        if (remaining) return { ok: true, message: `${result.message} · เหลือไฟล์ ${remaining} รายการให้ลองลบอีกครั้ง` };
      } catch {
        return { ok: true, message: `${result.message} · มีไฟล์รอลบในหน้าถังขยะ` };
      }
    }
    return { ok: result.ok, message: result.message, ...("preview" in result && { preview: result.preview }) };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2003", "P2010", "P2028", "P2034"].includes(error.code)) {
      console.error("[linked trash]", error.code, kind);
      return { ok: false, message: "ลบทั้งชุดไม่สำเร็จ ระบบยกเลิกการเปลี่ยนแปลง กรุณาเปิดตรวจใหม่หรือแจ้งผู้ดูแลระบบ" };
    }
    throw error;
  }
}
