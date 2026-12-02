import type { ScanSettingView } from "./types";

const eveningDurationMinutes = 90;

export function reportWindows(setting: ScanSettingView) {
  const dismissal = setting.dismissalTime ?? "16:30";
  const [hour, minute] = dismissal.split(":").map(Number);
  const end = Math.min(hour * 60 + minute + eveningDurationMinutes, 24 * 60);
  const eveningEnd = [Math.floor(end / 60), end % 60].map(value => String(value).padStart(2, "0")).join(":");

  return [
    { start: setting.scanStartTime, end: setting.lateAfterTime },
    { start: dismissal, end: eveningEnd },
  ].sort((a, b) => a.start.localeCompare(b.start));
}

export function reportSchedule(time: string, setting: ScanSettingView) {
  const windows = reportWindows(setting);
  const active = windows.some(({ start, end }) => time >= start && time < end);
  const next = windows.find(({ start }) => start > time);
  return {
    active,
    nextReport: next ? `วันนี้ ${next.start} น.` : `พรุ่งนี้ ${windows[0].start} น.`,
  };
}
