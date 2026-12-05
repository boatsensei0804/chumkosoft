import "server-only";

import type { Prisma, Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { formatBangkokTime } from "@/utils/thai-date";
import { getDisplaySession } from "@/lib/session";
import { getScanSetting } from "@/features/kiosk/repositories/kiosk-repository";
import { reportSchedule } from "@/features/kiosk/report-schedule";
import { getSchoolEntryOverview } from "@/features/attendance/services/school-entry-service";
import type { LiveReportRoom, LiveScan, LiveScanCursor, LiveScanResponse } from "@/features/faces/live-scan";

const displayTimeMs = 15_000;
type Viewer = { id: string; role: Role; displayDeviceId?: string };

function deviceScope(viewer: Viewer): Prisma.ScannerDeviceWhereInput {
  return {
    removedAt: null, kioskUser: { role: "KIOSK", isActive: true, isDeleted: false },
    ...(viewer.role === "KIOSK" && { kioskUserId: viewer.id }),
  };
}

export function listLiveScanDevices(viewer: Viewer) {
  return prisma.scannerDevice.findMany({
    where: { ...deviceScope(viewer), ...(viewer.displayDeviceId && { id: viewer.displayDeviceId }) },
    select: { id: true, name: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
}

export async function getDisplayViewer() {
  const session = await getDisplaySession();
  if (!session) return null;
  const user = await prisma.user.findFirst({
    where: { id: session.userId, role: "KIOSK", isActive: true, isDeleted: false },
    select: { id: true, role: true },
  });
  return user ? { ...user, displayDeviceId: session.displayDeviceId } : null;
}

function bangkokDayStamp(now: Date): Date {
  const date = new Date(now.getTime() + 7 * 3600000);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

export async function getLiveReportRooms(viewer: Viewer, deviceId: string): Promise<LiveReportRoom[] | null> {
  if (viewer.displayDeviceId && viewer.displayDeviceId !== deviceId) return null;
  const device = await prisma.scannerDevice.findFirst({
    where: { ...deviceScope(viewer), id: deviceId, displayOverride: "REPORT" },
    select: { id: true },
  });
  if (!device) return null;
  const setting = await getScanSetting();
  const now = new Date();
  if (!reportSchedule(formatBangkokTime(now), setting).active) return null;
  const rooms = await getSchoolEntryOverview(bangkokDayStamp(now).toISOString().slice(0, 10));
  return rooms.map(({ id, code, total, present, left }) => ({ id, code, total, present, left }));
}

export async function getLiveScan(viewer: Viewer, deviceId: string | null, cursor?: LiveScanCursor): Promise<LiveScanResponse> {
  const empty = { scan: null, history: [], paused: true, showHistory: false };
  if (!deviceId || (viewer.displayDeviceId && viewer.displayDeviceId !== deviceId)) return empty;
  const device = await prisma.scannerDevice.findFirst({
    where: { ...deviceScope(viewer), id: deviceId },
    select: { slideSeconds: true, displayOverride: true, displayScheduleEnabled: true, displayOnTime: true, displayOffTime: true,
      slides: { select: { id: true }, orderBy: { position: "asc" } },
      showStudentName: true, showScanTime: true, showScanHistory: true },
  });
  if (!device) return empty;
  const now = new Date();
  const time = formatBangkokTime(now);
  const { displayOnTime: on, displayOffTime: off } = device;
  const inSchedule = on < off ? time >= on && time < off : time >= on || time < off;
  const holdLatest = device.displayOverride === "REPORT";
  if (device.displayOverride === "OFF") return empty;
  const report = holdLatest ? reportSchedule(time, await getScanSetting()) : null;
  const reportActive = report?.active ?? false;
  if (report && !report.active) {
    return { ...empty, paused: false, reportActive, nextReport: report.nextReport, slides: [] };
  }
  const paused = !reportActive && device.displayOverride === "AUTO" && device.displayScheduleEnabled && !inSchedule;
  const midnight = bangkokDayStamp(now);
  const showHistory = reportActive || device.showScanHistory;
  const startOfDay = new Date(midnight.getTime() - 7 * 3600000);
  const where: Prisma.ScannerSyncEventWhereInput = {
    deviceId,
    capturedAt: { gte: startOfDay, lte: new Date(now.getTime() + 300000) },
    result: { in: ["checked_in", "checked_out", "already_in", "already_out"] },
  };
  const select = { eventId: true, studentId: true, capturedAt: true, createdAt: true, result: true } as const;
  const after = cursor ? new Date(cursor.at) : null;
  const [events, newEvents] = await Promise.all([
    prisma.scannerSyncEvent.findMany({
      where,
      orderBy: [{ capturedAt: "desc" }, { createdAt: "desc" }, { eventId: "desc" }], take: showHistory ? 12 : 1,
      ...(showHistory && { distinct: ["studentId", "result"] as ("studentId" | "result")[] }),
      select,
    }),
    after && prisma.scannerSyncEvent.findMany({
      where: {
        ...where,
        OR: [
          { createdAt: { gt: after } },
          { createdAt: after, ...(cursor?.id && { eventId: { gt: cursor.id } }) },
        ],
      },
      orderBy: [{ createdAt: "asc" }, { eventId: "asc" }],
      take: 50,
      select,
    }),
  ]);
  const incoming = newEvents || [];
  const students = await prisma.student.findMany({
    where: { id: { in: [...new Set([...events, ...incoming].map(e => e.studentId))] }, isDeleted: false, faceConsent: true },
    select: { id: true, firstName: true, lastName: true },
  });
  const studentsById = new Map(students.map(student => [student.id, student]));
  const toScan = (e: typeof events[number], live: boolean): LiveScan[] => {
    const student = studentsById.get(e.studentId);
    if (!student) return [];
    return [{ id: e.eventId, firstName: device.showStudentName ? [student.firstName, student.lastName].join(" ") : "",
      time: device.showScanTime ? formatBangkokTime(e.capturedAt) : "", direction: e.result.endsWith("_out") ? "out" : "in",
      alreadyRecorded: e.result.startsWith("already"), visibleForMs: (live ? e.createdAt.getTime() : Math.min(e.createdAt.getTime(), e.capturedAt.getTime())) + displayTimeMs - Date.now() }];
  };
  const seen = new Set<string>();
  const rows = events.flatMap(e => {
    const key = e.studentId + (e.result.endsWith("_out") ? ":out" : ":in");
    if (seen.has(key)) return [];
    const scans = toScan(e, false);
    if (scans.length) seen.add(key);
    return scans;
  });
  const last = incoming.at(-1);
  const latest = rows[0];
  const scan = latest && (reportActive || latest.visibleForMs > 0) ? latest : null;
  return { paused, reportActive, slideSeconds: device.slideSeconds, slides: holdLatest || paused ? [] : device.slides?.map(slide => slide.id) ?? [], scan, showHistory,
    updates: {
      cursor: last ? { at: last.createdAt.toISOString(), id: last.eventId } : cursor ?? { at: now.toISOString() },
      scans: incoming.flatMap(e => toScan(e, true)),
      showName: Boolean(device.showStudentName),
      showTime: Boolean(device.showScanTime),
    },
    history: showHistory ? rows.filter(row => reportActive || row !== scan).slice(0, 5) : [] };
}
