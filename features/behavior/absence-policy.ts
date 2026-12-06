import { formatBangkokTime } from "@/utils/thai-date";

const bangkokDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" });
export const absenceWeekdays = [null, "MON", "TUE", "WED", "THU", "FRI", null] as const;

export function isNonInstructionDay(date: Date, excludedDates: readonly string[]): boolean {
  return !absenceWeekdays[date.getUTCDay()] || excludedDates.includes(date.toISOString().slice(0, 10));
}

export function absenceRoundDate(now: Date, rule: {
  effectiveFrom: Date;
  cutoffTime: string;
  excludedDates: string[];
}, reviewDate?: Date, { allowBeforeCutoff = false } = {}): Date | null {
  const today = bangkokDate.format(now);
  const date = reviewDate ?? new Date(today + "T00:00:00Z");
  const iso = date.toISOString().slice(0, 10);
  if (date < rule.effectiveFrom || iso > today || (!allowBeforeCutoff && iso === today && formatBangkokTime(now) < rule.cutoffTime)) return null;
  return isNonInstructionDay(date, rule.excludedDates) ? null : date;
}

type ScannerHealth = {
  ready: boolean;
  lastSeen: Date | null;
  failureAt: Date | null;
  pendingCount: number;
  maxHeartbeatAgeMs?: number;
};

export function scannersReadyForAbsence(devices: ScannerHealth[], now: Date, monitoredFrom: Date): boolean {
  return devices.length > 0 && devices.every(({ ready, lastSeen, failureAt, pendingCount, maxHeartbeatAgeMs = 120_000 }) =>
    ready && lastSeen !== null && lastSeen <= now
    && now.getTime() - lastSeen.getTime() <= maxHeartbeatAgeMs
    && pendingCount === 0 && (failureAt === null || failureAt < monitoredFrom));
}

export function absenceCandidates(enrollments: { studentId: string; classroomId: string }[], exemptGroups: string[][]) {
  const seen = new Set(exemptGroups.flat());
  return enrollments.filter(({ studentId }) => {
    if (seen.has(studentId)) return false;
    seen.add(studentId);
    return true;
  });
}
