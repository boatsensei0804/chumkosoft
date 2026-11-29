import "server-only";

import type { DayOfWeek } from "@prisma/client";
import * as repo from "@/features/attendance/repositories/attendance-repository";
import type { SaveAttendanceInput } from "@/features/attendance/schemas/attendance-schema";
import type { AttendanceCalendarDay, AttendanceOffering, AttendanceRoster, AttendanceStatusKey, RosterStudent } from "@/features/attendance/types";
import type { ActionResult } from "@/types/form";

const WEEKDAY_BY_INDEX: Record<number, DayOfWeek> = {
  0: "SUN",
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THU",
  5: "FRI",
  6: "SAT",
};

/** Parses "yyyy-mm-dd" to a stable UTC-midnight Date + its weekday enum. */
function parseCalendarDate(iso: string): { date: Date; day: DayOfWeek } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  if (Number.isNaN(date.getTime())) return null;
  return { date, day: WEEKDAY_BY_INDEX[date.getUTCDay()] };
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

/** Daily records are counted once per offering. Only scheduled offerings and saved sessions enter the daily total. */
export async function getClassAttendanceOverview(
  month: string,
  selectedDate: string,
  teacherStaffId?: string | null,
): Promise<{ days: AttendanceCalendarDay[]; offerings: AttendanceOffering[] }> {
  const monthDates = monthRange(month);
  const selected = parseCalendarDate(selectedDate);
  const term = monthDates && selected ? await repo.getActiveTerm() : null;
  if (!term || !monthDates || !selected) return { days: [], offerings: [] };
  const { start, end, year, monthIndex } = monthDates;
  const offerings = await repo.findOfferingsForTerm(term.id, teacherStaffId);
  if (!offerings.length) return { days: [], offerings: [] };

  const [enrollments, records] = await Promise.all([
    repo.findAttendanceEnrollmentKeys(term.id, [...new Set(offerings.map((offering) => offering.classroomId))]),
    repo.findAttendanceInRange(
      offerings.map((offering) => offering.id),
      selected.date < start ? selected.date : start,
      selected.date >= end ? new Date(selected.date.getTime() + 86_400_000) : end,
    ),
  ]);
  const studentsByRoom = new Map<string, Set<string>>();
  for (const { classroomId, studentId } of enrollments) {
    const students = studentsByRoom.get(classroomId) ?? new Set<string>();
    students.add(studentId);
    studentsByRoom.set(classroomId, students);
  }

  const offeringRooms = new Map(offerings.map((offering) => [offering.id, offering.classroomId]));
  const saved = new Map<string, { checked: number; late: number }>();
  for (const record of records) {
    const classroom = offeringRooms.get(record.courseOfferingId);
    if (!classroom || !studentsByRoom.get(classroom)?.has(record.studentId)) continue;
    const key = `${record.courseOfferingId}:${record.date.toISOString().slice(0, 10)}`;
    const counts = saved.get(key) ?? { checked: 0, late: 0 };
    counts.checked += 1;
    if (record.status === "LATE") counts.late += 1;
    saved.set(key, counts);
  }

  function summarize(date: string, weekday: DayOfWeek, offering: (typeof offerings)[number]): AttendanceCalendarDay {
    const total = studentsByRoom.get(offering.classroomId)?.size ?? 0;
    const { checked, late } = saved.get(`${offering.id}:${date}`) ?? { checked: 0, late: 0 };
    const hasSession = checked > 0 || offering.timetableSlots.some((slot) => slot.dayOfWeek === weekday);
    return { date, total, checked, late, unchecked: total - checked,
      state: !hasSession ? "no-session" : checked === 0 ? "empty" : checked === total ? "complete" : "partial" };
  }

  const days = Array.from({ length: new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate() }, (_, index): AttendanceCalendarDay => {
    const date = new Date(Date.UTC(year, monthIndex, index + 1));
    const iso = date.toISOString().slice(0, 10);
    const rows = offerings
      .map((offering) => summarize(iso, WEEKDAY_BY_INDEX[date.getUTCDay()], offering))
      .filter((day) => day.state !== "no-session");
    const total = rows.reduce((sum, day) => sum + day.total, 0);
    const checked = rows.reduce((sum, day) => sum + day.checked, 0);
    const late = rows.reduce((sum, day) => sum + day.late, 0);
    return { date: iso, total, checked, late, unchecked: total - checked,
      state: !rows.length ? "no-session" : checked === 0 ? "empty" : checked === total ? "complete" : "partial" };
  });
  return {
    days,
    offerings: offerings.map((offering) => ({
      id: offering.id, classroomId: offering.classroomId, classroomCode: offering.classroom.code,
      course: offering.course.name, day: summarize(selectedDate, selected.day, offering),
    })),
  };
}

export async function getNextTeachingSlot(dateISO: string, teacherId: string, now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(now);
  const parsed = parseCalendarDate(dateISO);
  if (!parsed || dateISO !== today) return null;
  const term = await repo.getActiveTerm();
  if (!term) return null;
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(now);
  const slot = await repo.findNextTeachingSlot(term.id, teacherId, parsed.day, time);
  return slot ? { ...slot, inProgress: slot.period.startTime <= time } : null;
}

/**
 * Builds the roster (with any saved statuses) for one offering on one date.
 * When `teacherStaffId` is given, a non-owned offering returns null so a teacher
 * can't open another teacher's roster by editing the URL.
 */
export async function getRoster(offeringId: string, dateISO: string, teacherStaffId?: string | null): Promise<AttendanceRoster | null> {
  const parsed = parseCalendarDate(dateISO);
  if (!parsed) return null;

  const [term, offering] = await Promise.all([repo.getActiveTerm(), repo.getOfferingRef(offeringId)]);
  if (!term || !offering || offering.termId !== term.id) return null;
  if (teacherStaffId && offering.teacherId !== teacherStaffId) return null;

  const meeting = await repo.findMeetingPeriod(offeringId, parsed.day);
  const fallback = meeting ? null : await repo.findAnyPeriod(offeringId);
  const periodLabel = meeting?.period.label ?? fallback?.period.label ?? null;
  const schedulable = meeting !== null || fallback !== null;

  const [students, existing] = await Promise.all([
    repo.findEnrolledStudents(offering.classroomId, term.id),
    repo.findAttendance(offeringId, parsed.date),
  ]);

  const savedByStudent = new Map(existing.map((e) => [e.studentId, e]));

  const roster: RosterStudent[] = students.map((s) => {
    const saved = savedByStudent.get(s.id);
    return {
      studentId: s.id,
      code: s.studentCode,
      name: formatName(s),
      status: (saved?.status as AttendanceStatusKey | undefined) ?? "PRESENT",
      note: saved?.note ?? null,
    };
  });

  return {
    offeringId,
    date: dateISO,
    periodLabel,
    meetsOnDay: meeting !== null,
    schedulable,
    students: roster,
  };
}

/**
 * Persists a roster's statuses; resolves the meeting period and recorder.
 * `teacherStaffId` (non-admin) blocks saving a roster that isn't the teacher's own.
 */
export async function saveRoster(userId: string, input: SaveAttendanceInput, teacherStaffId?: string | null): Promise<ActionResult> {
  const parsed = parseCalendarDate(input.date);
  if (!parsed) return { ok: false, message: "วันที่ไม่ถูกต้อง" };

  const [term, offering] = await Promise.all([repo.getActiveTerm(), repo.getOfferingRef(input.offeringId)]);
  if (!term || !offering || offering.termId !== term.id) {
    return { ok: false, message: "ไม่พบรายวิชาในภาคเรียนที่ใช้งาน" };
  }
  if (teacherStaffId && offering.teacherId !== teacherStaffId) {
    return { ok: false, message: "บันทึกไม่ได้ เพราะรายวิชานี้ไม่ใช่วิชาที่คุณสอน" };
  }

  const meeting = await repo.findMeetingPeriod(input.offeringId, parsed.day);
  const fallback = meeting ? null : await repo.findAnyPeriod(input.offeringId);
  const periodId = meeting?.periodId ?? fallback?.periodId ?? null;
  if (!periodId) {
    return { ok: false, message: "รายวิชานี้ยังไม่มีคาบเรียนในตาราง จึงบันทึกการเช็คชื่อไม่ได้" };
  }

  const recordedById = await repo.getStaffIdForUser(userId);

  await repo.upsertAttendance(
    { termId: term.id, offeringId: input.offeringId, periodId, date: parsed.date, recordedById, actorUserId: userId },
    input.entries.map((e) => ({ studentId: e.studentId, status: e.status, note: e.note })),
  );

  return { ok: true, message: "บันทึกการเช็คชื่อเรียบร้อย" };
}
