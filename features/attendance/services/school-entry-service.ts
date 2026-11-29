import "server-only";

import * as repo from "@/features/attendance/repositories/school-entry-repository";
import { getScanSetting } from "@/features/kiosk/repositories/kiosk-repository";
import type { AttendanceCalendarDay, ClassroomOption, SchoolEntryRoster, SchoolEntryState, SchoolEntryStudent } from "@/features/attendance/types";
import type { ActionResult } from "@/types/form";
import { formatBangkokTime } from "@/utils/thai-date";

/** Parses "yyyy-mm-dd" to a stable UTC-midnight Date. */
function parseCalendarDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return date.toISOString().slice(0, 10) === iso ? date : null;
}

function formatName(s: { prefix: string | null; firstName: string; lastName: string }): string {
  return [s.prefix, `${s.firstName} ${s.lastName}`].filter(Boolean).join(" ");
}

function monthRange(month: string): { start: Date; end: Date; year: number; monthIndex: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  return {
    start: new Date(Date.UTC(year, monthIndex, 1)),
    end: new Date(Date.UTC(year, monthIndex + 1, 1)),
    year,
    monthIndex,
  };
}

/** Persisted gate check-in counts per day, restricted to the user's roster. */
export async function getSchoolEntryCalendar(
  month: string,
  classroomId: string,
  advisorStaffId?: string | null,
): Promise<AttendanceCalendarDay[] | null> {
  const range = monthRange(month);
  if (!range) return null;
  const [term, classrooms] = await Promise.all([repo.getActiveTerm(), listEntryClassrooms(advisorStaffId)]);
  const classroomIds = classrooms.filter((room) => !classroomId || room.id === classroomId).map((room) => room.id);
  if (!term || !classroomIds.length) return [];

  const [students, records] = await Promise.all([
    repo.findEntryEnrollmentKeys(term.id, classroomIds),
    repo.findEntriesInRange(term.id, range.start, range.end),
  ]);
  const studentIds = new Set(students.map((student) => student.studentId));
  const byDate = new Map<string, typeof records>();
  for (const record of records) {
    if (!studentIds.has(record.studentId) || !record.checkInAt) continue;
    const key = record.date.toISOString().slice(0, 10);
    const group = byDate.get(key) ?? [];
    group.push(record);
    byDate.set(key, group);
  }

  const total = studentIds.size;
  const numberOfDays = new Date(Date.UTC(range.year, range.monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length: numberOfDays }, (_, index): AttendanceCalendarDay => {
    const date = new Date(Date.UTC(range.year, range.monthIndex, index + 1));
    const iso = date.toISOString().slice(0, 10);
    const checkedRecords = byDate.get(iso) ?? [];
    const checked = checkedRecords.length;
    return {
      date: iso,
      total,
      checked,
      unchecked: Math.max(0, total - checked),
      late: checkedRecords.filter((record) => record.isLate).length,
      state: total === 0 ? "no-session" : checked === 0 ? "empty" : checked >= total ? "complete" : "partial",
    };
  });
}

/** Classroom filter options. `advisorStaffId` limits to a teacher's homeroom(s); null = admin (all). */
export async function listEntryClassrooms(advisorStaffId?: string | null): Promise<ClassroomOption[]> {
  return repo.findClassroomsForActiveYear(advisorStaffId);
}

export async function getSchoolEntryOverview(dateISO: string, advisorStaffId?: string | null) {
  const date = parseCalendarDate(dateISO);
  if (!date) return [];
  const [term, classrooms] = await Promise.all([repo.getActiveTerm(), listEntryClassrooms(advisorStaffId)]);
  if (!term || !classrooms.length) return [];
  const [enrollments, entries] = await Promise.all([
    repo.findEntryEnrollmentKeys(term.id, classrooms.map((room) => room.id)),
    repo.findEntries(term.id, date),
  ]);
  const byStudent = new Map(entries.map((entry) => [entry.studentId, entry]));
  const byRoom = new Map(classrooms.map((room) => [room.id, { ...room, total: 0, present: 0, late: 0, left: 0 }]));
  for (const enrollment of enrollments) {
    const room = byRoom.get(enrollment.classroomId);
    if (!room) continue;
    room.total += 1;
    const entry = byStudent.get(enrollment.studentId);
    if (!entry?.checkInAt) continue;
    room.present += 1;
    if (entry.isLate) room.late += 1;
    if (entry.checkOutAt) room.left += 1;
  }
  return [...byRoom.values()];
}

/**
 * Daily gate roster for a date (optionally one classroom).
 * `advisorStaffId` restricts to a teacher's advisory classrooms (null = admin, all).
 */
export async function getSchoolEntryRoster(dateISO: string, classroomId: string, advisorStaffId?: string | null): Promise<SchoolEntryRoster | null> {
  const date = parseCalendarDate(dateISO);
  if (!date) return null;

  const term = await repo.getActiveTerm();
  if (!term) return { date: dateISO, classroomId, students: [] };

  const [students, entries] = await Promise.all([
    repo.findEnrolledStudents(term.id, classroomId || undefined, advisorStaffId),
    repo.findEntries(term.id, date),
  ]);

  const byStudent = new Map(entries.map((e) => [e.studentId, e]));

  const roster: SchoolEntryStudent[] = students.map((s) => {
    const entry = byStudent.get(s.id);
    const checkInAt = entry?.checkInAt ? formatBangkokTime(entry.checkInAt) : null;
    const checkOutAt = entry?.checkOutAt ? formatBangkokTime(entry.checkOutAt) : null;
    const state: SchoolEntryState = checkOutAt ? "OUT" : checkInAt ? "IN" : "ABSENT";
    return {
      studentId: s.id,
      code: s.studentCode,
      name: formatName(s),
      classroomCode: s.classroomCode,
      checkInAt,
      checkInMethod: checkInAt ? entry?.method ?? null : null,
      checkOutAt,
      isLate: entry?.isLate ?? false,
      state,
    };
  });

  return { date: dateISO, classroomId, students: roster };
}

async function resolveContext(studentId: string, dateISO: string, advisorStaffId?: string | null): Promise<{ termId: string; date: Date } | ActionResult> {
  const date = parseCalendarDate(dateISO);
  if (!date) return { ok: false, message: "วันที่ไม่ถูกต้อง" };
  const term = await repo.getActiveTerm();
  if (!term) return { ok: false, message: "ยังไม่ได้ตั้งค่าภาคเรียนที่ใช้งาน" };
  const enrolled = await repo.getStudentTermRef(studentId, term.id, advisorStaffId);
  if (!enrolled) return { ok: false, message: "นักเรียนคนนี้ไม่ได้ลงทะเบียนในภาคเรียนปัจจุบัน หรือไม่อยู่ในห้องที่คุณดูแล" };
  return { termId: term.id, date };
}

export async function checkInStudent(studentId: string, dateISO: string, advisorStaffId?: string | null, actorUserId?: string): Promise<ActionResult> {
  const ctx = await resolveContext(studentId, dateISO, advisorStaffId);
  if ("ok" in ctx) return ctx;
  // Same late criterion as the face-scan gate: check-in time-of-day ≥ late cutoff.
  const now = new Date();
  const setting = await getScanSetting();
  const isLate = formatBangkokTime(now) >= setting.lateAfterTime;
  const todayBangkok = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  await repo.upsertCheckIn(ctx.termId, studentId, ctx.date, now, isLate, actorUserId, dateISO === todayBangkok);
  return { ok: true, message: isLate ? "บันทึกเวลาเข้า (มาสาย) เรียบร้อย" : "บันทึกเวลาเข้าเรียบร้อย" };
}

export async function checkOutStudent(studentId: string, dateISO: string, advisorStaffId?: string | null): Promise<ActionResult> {
  const ctx = await resolveContext(studentId, dateISO, advisorStaffId);
  if ("ok" in ctx) return ctx;
  await repo.upsertCheckOut(ctx.termId, studentId, ctx.date, new Date());
  return { ok: true, message: "บันทึกเวลาออกเรียบร้อย" };
}
