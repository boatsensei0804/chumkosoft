import "server-only";

import { z } from "zod";
import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { validReportDate } from "@/features/leave/daily-report";
import { legacyAdmsDevice } from "@/features/faces/services/zkteco-devices";
import { admsUploadResultSchema } from "@/features/faces/zkteco-upload-result";
import { absenceCandidates, absenceRoundDate, absenceWeekdays, scannersReadyForAbsence } from "@/features/behavior/absence-policy";
import { absenceSourceKey, lockAbsenceRound } from "./absence-records";
import type { ActionResult } from "@/types/form";

const bangkokDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" });
const thaiDate = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeZone: "UTC" });
const defaults = { enabled: false, points: 10, cutoffTime: "15:00", excludedDates: [] as string[] };
const ruleSchema = z.object({
  enabled: z.boolean(),
  points: z.number().int().min(1).max(100),
  cutoffTime: z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/),
  excludedDates: z.array(z.string().refine(validReportDate)).max(120),
});

function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getAbsenceSettings(termId?: string) {
  const today = new Date(bangkokDate.format(new Date()) + "T00:00:00Z");
  const [rule, latest, held] = await Promise.all([
    prisma.behaviorAbsenceRule.findUnique({ where: { id: 1 }, select: { enabled: true, points: true, cutoffTime: true, excludedDates: true } }),
    termId ? prisma.behaviorAbsenceRound.findUnique({ where: { termId_date: { termId, date: today } }, select: { completedAt: true, deductions: true } }) : null,
    termId ? prisma.behaviorAbsenceRound.findMany({ where: { termId, completedAt: null }, orderBy: { date: "desc" }, take: 30, select: { date: true } }) : [],
  ]);
  return { ...(rule ?? defaults), today: dateKey(today), latest: latest ? { completed: Boolean(latest.completedAt), deductions: latest.deductions } : null, held: held.map((row) => dateKey(row.date)) };
}

export async function saveAbsenceSettings(input: unknown, actorId: string): Promise<ActionResult> {
  const parsed = ruleSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "กรุณาตรวจจำนวนคะแนน เวลาตัดรอบ และวันหยุด" };
  const settings = { ...parsed.data, excludedDates: [...new Set(parsed.data.excludedDates)].sort() };
  const today = new Date(bangkokDate.format(new Date()) + "T00:00:00Z");
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('behavior-absence-setting', 0))`;
    const current = await tx.behaviorAbsenceRule.findUnique({ where: { id: 1 }, select: { enabled: true } });
    await tx.behaviorAbsenceRule.upsert({
      where: { id: 1 },
      create: { id: 1, ...settings, effectiveFrom: today },
      update: { ...settings, ...(settings.enabled && !current?.enabled ? { effectiveFrom: today } : {}) },
    });
    await tx.auditLog.create({ data: {
      actorId,
      action: "behavior.absence.settings",
      targetType: "settings",
      detail: `${settings.enabled ? "เปิด" : "ปิด"} · ${settings.cutoffTime} น. · ${settings.points} คะแนน · วันหยุด ${settings.excludedDates.length} วัน`,
    } });
  });
  return { ok: true, message: "บันทึกกฎขาดเรียนแล้ว" };
}

function findRoundTerm(db: Prisma.TransactionClient, date: Date) {
  return db.term.findFirst({
    where: { isActive: true, isDeleted: false, startDate: { lte: date }, endDate: { gte: date }, academicYear: { isActive: true, isDeleted: false } },
    select: { id: true },
  });
}

function findScheduledClassrooms(db: Prisma.TransactionClient, termId: string, weekday: NonNullable<(typeof absenceWeekdays)[number]>) {
  return db.timetableSlot.findMany({
    where: { termId, dayOfWeek: weekday, isDeleted: false, period: { isBreak: false, isDeleted: false }, courseOffering: { isDeleted: false }, classroom: { isDeleted: false } },
    select: { classroomId: true },
    distinct: ["classroomId"],
  });
}

async function getAbsenceScannerStatus(db: Prisma.TransactionClient, date: Date, now: Date) {
  const legacy = legacyAdmsDevice();
  const devices = await db.scannerDevice.findMany({
    where: { removedAt: null, admsEnabled: true },
    select: {
      id: true, name: true, admsSerial: true, admsLastSeenAt: true, admsLastUploadAt: true, admsLastUploadResult: true,
      lastSeenAt: true, pendingCount: true, cameraActive: true,
      kioskUser: { select: { role: true, isDeleted: true, isActive: true } },
      verificationSessions: { where: { startedAt: { lte: now }, endsAt: { gt: now } }, take: 1, select: { id: true } },
    },
  });
  const deviceHealth = devices.map((device) => {
    const accountReady = device.kioskUser.role === "KIOSK" && device.kioskUser.isActive && !device.kioskUser.isDeleted;
    if (device.admsSerial || device.id === legacy?.id) {
      const outcome = admsUploadResultSchema.safeParse(device.admsLastUploadResult).data;
      return {
        name: device.name, ready: accountReady && device.verificationSessions.length === 0, lastSeen: device.admsLastSeenAt, pendingCount: 0,
        failureAt: outcome?.outcome === "synced" ? null : device.admsLastUploadAt,
      };
    }
    return { name: device.name, ready: accountReady && device.cameraActive, lastSeen: device.lastSeenAt, pendingCount: device.pendingCount, failureAt: null, maxHeartbeatAgeMs: 90_000 };
  });
  const localMidnight = new Date(`${dateKey(date)}T00:00:00+07:00`);
  return {
    hasScanners: devices.length > 0,
    scannerNames: deviceHealth
      .filter((device) => !scannersReadyForAbsence([device], now, localMidnight))
      .map((device) => device.name),
  };
}

async function findAbsenceCandidates(db: Prisma.TransactionClient, termId: string, date: Date, classroomIds: string[], studentIds?: string[]) {
  const [enrollments, homeroom, atGate, inClass, leave] = await Promise.all([
    db.enrollment.findMany({
      where: { termId, classroomId: { in: classroomIds }, ...(studentIds ? { studentId: { in: studentIds } } : {}), status: "ACTIVE", isDeleted: false, student: { isDeleted: false, faceConsent: true } },
      select: { studentId: true, classroomId: true },
      orderBy: { classroomId: "asc" },
    }),
    db.dailyAttendance.findMany({ where: { termId, date }, select: { studentId: true, status: true, isDeleted: true } }),
    db.schoolEntry.findMany({ where: { termId, date, isDeleted: false, checkInAt: { not: null } }, select: { studentId: true } }),
    db.classAttendance.findMany({ where: { termId, date, isDeleted: false, status: { in: ["PRESENT", "LATE", "LEAVE", "EXCUSED"] } }, select: { studentId: true } }),
    db.leaveRequest.findMany({ where: { termId, status: "APPROVED", isDeleted: false, kind: { in: ["SICK", "PERSONAL"] }, startDate: { lte: date }, endDate: { gte: date } }, select: { studentId: true } }),
  ]);
  const candidates = absenceCandidates(enrollments, [
    atGate.map((row) => row.studentId),
    homeroom.filter((row) => !row.isDeleted && row.status !== "ABSENT").map((row) => row.studentId),
    inClass.map((row) => row.studentId),
    leave.map((row) => row.studentId),
  ]);
  return { candidates, homeroom };
}

export type AbsencePreview =
  | { status: "completed" }
  | { status: "preview" | "held"; points: number; cutoffTime: string; candidateIds: string[]; scannerNames: string[]; hasScanners: boolean };

export async function getAbsencePreview(dateISO: string, scopedStudentIds: string[], now = new Date()): Promise<AbsencePreview | null> {
  if (!scopedStudentIds.length || !validReportDate(dateISO)) return null;
  const rule = await prisma.behaviorAbsenceRule.findUnique({ where: { id: 1 } });
  if (!rule?.enabled) return null;
  const date = absenceRoundDate(now, rule, new Date(dateISO + "T00:00:00Z"), { allowBeforeCutoff: true });
  const weekday = date && absenceWeekdays[date.getUTCDay()];
  if (!date || !weekday) return null;
  const term = await findRoundTerm(prisma, date);
  if (!term) return null;
  const round = await prisma.behaviorAbsenceRound.findUnique({ where: { termId_date: { termId: term.id, date } }, select: { completedAt: true } });
  if (round?.completedAt) return { status: "completed" };
  if (!round && dateISO !== bangkokDate.format(now)) return null;

  const slots = await findScheduledClassrooms(prisma, term.id, weekday);
  if (!slots.length) return null;
  const [{ candidates }, scanners] = await Promise.all([
    findAbsenceCandidates(prisma, term.id, date, slots.map((slot) => slot.classroomId), scopedStudentIds),
    getAbsenceScannerStatus(prisma, date, now),
  ]);
  return {
    status: round ? "held" : "preview",
    points: rule.points,
    cutoffTime: rule.cutoffTime,
    candidateIds: candidates.map(({ studentId }) => studentId),
    ...scanners,
  };
}

type RoundResult = { status: "skipped" | "held" | "completed"; count?: number };

export async function runAbsenceRound(options: { now?: Date; reviewDate?: Date; actorId?: string } = {}): Promise<RoundResult> {
  const now = options.now ?? new Date();
  return prisma.$transaction(async (tx): Promise<RoundResult> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended('behavior-absence-setting', 0))`;
    const rule = await tx.behaviorAbsenceRule.findUnique({ where: { id: 1 } });
    if (!rule?.enabled) return { status: "skipped" };
    const date = absenceRoundDate(now, rule, options.reviewDate);
    const weekday = date && absenceWeekdays[date.getUTCDay()];
    if (!date || !weekday) return { status: "skipped" };

    const term = await findRoundTerm(tx, date);
    if (!term) return { status: "skipped" };
    const termId = term.id;
    const where = { termId_date: { termId, date } };
    const previous = await tx.behaviorAbsenceRound.findUnique({ where });
    if (previous?.completedAt) return { status: "completed", count: previous.deductions };
    if (previous && !options.actorId) return { status: "held" };

    await lockAbsenceRound(tx, termId, date);
    const current = await tx.behaviorAbsenceRound.findUnique({ where });
    if (options.reviewDate && dateKey(date) !== bangkokDate.format(now) && !current) return { status: "skipped" };
    if (current?.completedAt) return { status: "completed", count: current.deductions };
    if (current && !options.actorId) return { status: "held" };

    // A scheduled lesson and a current enrollment establish a school day for each classroom.
    const slots = await findScheduledClassrooms(tx, termId, weekday);
    if (slots.length === 0) return { status: "skipped" };

    const scanners = await getAbsenceScannerStatus(tx, date, options.now ?? new Date());
    if (!scanners.hasScanners || scanners.scannerNames.length > 0) {
      await tx.behaviorAbsenceRound.upsert({ where, create: { termId, date, checkedAt: now }, update: { checkedAt: now } });
      return { status: "held" };
    }

    const { candidates, homeroom } = await findAbsenceCandidates(tx, termId, date, slots.map((slot) => slot.classroomId));
    const existing = new Map(homeroom.map((row) => [row.studentId, row]));
    const deductions = candidates.length ? await tx.behaviorPointEntry.createMany({ skipDuplicates: true, data: candidates.map(({ studentId }) => ({
      termId, studentId, source: "ABSENCE_ENTRY", sourceKey: absenceSourceKey(termId, studentId, date),
      delta: -rule.points, title: "ขาดเรียนจากรอบเช็กชื่ออัตโนมัติ", note: thaiDate.format(date), actorUserId: options.actorId ?? null,
    })) }) : { count: 0 };

    if (candidates.some(({ studentId }) => !existing.has(studentId))) {
      await tx.dailyAttendance.createMany({ data: candidates.filter(({ studentId }) => !existing.has(studentId)).map(({ classroomId, studentId }) => ({
        termId, classroomId, studentId, date, status: "ABSENT", autoAbsence: true,
      })) });
    }
    const reactivated = candidates.filter(({ studentId }) => existing.get(studentId)?.isDeleted);
    for (const classroomId of new Set(reactivated.map((entry) => entry.classroomId))) {
      await tx.dailyAttendance.updateMany({
        where: { termId, date, isDeleted: true, studentId: { in: reactivated.filter((entry) => entry.classroomId === classroomId).map((entry) => entry.studentId) } },
        data: { classroomId, status: "ABSENT", autoAbsence: true, recordedById: null, note: null, isDeleted: false, deletedAt: null },
      });
    }
    const completion = { checkedAt: now, completedAt: now, deductions: deductions.count };
    await tx.behaviorAbsenceRound.upsert({ where, create: { termId, date, ...completion }, update: completion });
    await tx.auditLog.create({ data: {
      actorId: options.actorId ?? null, action: "behavior.absence.finalize", targetType: "term", targetId: termId,
      detail: `${dateKey(date)} · ${deductions.count} รายการ · ${rule.points} คะแนนต่อรายการ`,
    } });
    return { status: "completed", count: deductions.count };
  }, { timeout: 20_000 });
}
