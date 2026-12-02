import "server-only";

import type { Prisma, Role } from "@prisma/client";
import prisma from "@/lib/prisma";
import { formatBangkokTime } from "@/utils/thai-date";
import { getDisplaySession } from "@/lib/session";
import type { LiveScan, LiveScanResponse } from "@/features/faces/live-scan";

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

export async function getLiveScan(viewer: Viewer, deviceId: string | null): Promise<LiveScanResponse> {
  const empty = { scan: null, history: [], paused: true, showHistory: false };
  if (viewer.displayDeviceId && viewer.displayDeviceId !== deviceId) return empty;
  const device = deviceId && await prisma.scannerDevice.findFirst({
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
  const reportActive = holdLatest && ((time >= "06:00" && time < "08:00") || (time >= "16:30" && time < "18:00"));
  if (holdLatest && !reportActive) {
    const nextReport = time < "06:00" ? "วันนี้ 06:00 น." : time < "16:30" ? "วันนี้ 16:30 น." : "พรุ่งนี้ 06:00 น.";
    return { ...empty, paused: false, reportActive, nextReport, slides: [] };
  }
  const paused = !reportActive && device.displayOverride === "AUTO" && device.displayScheduleEnabled && !inSchedule;
  const midnight = new Date(now.getTime() + 7 * 3600000);
  midnight.setUTCHours(0, 0, 0, 0);
  const showHistory = reportActive || device.showScanHistory;
  const events = await prisma.scannerSyncEvent.findMany({
    where: { deviceId: deviceId!, capturedAt: { gte: new Date(midnight.getTime() - 7 * 3600000), lte: new Date(now.getTime() + 300000) },
      result: { in: ["checked_in", "checked_out", "already_in", "already_out"] } },
    orderBy: [{ capturedAt: "desc" }, { createdAt: "desc" }, { eventId: "desc" }], take: showHistory ? 12 : 1,
    ...(showHistory && { distinct: ["studentId", "result"] as ("studentId" | "result")[] }),
    select: { eventId: true, studentId: true, capturedAt: true, createdAt: true, result: true },
  });
  const students = await prisma.student.findMany({
    where: { id: { in: events.map(e => e.studentId) }, isDeleted: false, faceConsent: true },
    select: { id: true, firstName: true, lastName: true },
  });
  const seen = new Set<string>();
  const rows: LiveScan[] = events.flatMap(e => {
    const student = students.find(s => s.id === e.studentId);
    const key = e.studentId + (e.result.endsWith("_out") ? ":out" : ":in");
    if (!student || seen.has(key)) return [];
    seen.add(key);
    return [{ id: e.eventId, firstName: device.showStudentName ? [student.firstName, student.lastName].join(" ") : "",
      time: device.showScanTime ? formatBangkokTime(e.capturedAt) : "", direction: e.result.endsWith("_out") ? "out" : "in",
      alreadyRecorded: e.result.startsWith("already"), visibleForMs: Math.min(e.createdAt.getTime(), e.capturedAt.getTime()) + displayTimeMs - Date.now() }];
  });
  const latest = rows[0];
  const scan = latest && (reportActive || latest.visibleForMs > 0) ? latest : null;
  return { paused, reportActive, slideSeconds: device.slideSeconds, slides: holdLatest || paused ? [] : device.slides?.map(slide => slide.id) ?? [], scan, showHistory,
    history: showHistory ? rows.filter(row => reportActive || row !== scan).slice(0, 5) : [] };
}
