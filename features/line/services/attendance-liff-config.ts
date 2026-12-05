import "server-only";

export function getAttendanceLiffConfig() {
  const liffId = process.env.LINE_ATTENDANCE_LIFF_ID;
  const channelId = process.env.LINE_LOGIN_CHANNEL_ID;
  if (!liffId || !channelId || !/^\d+$/u.test(channelId) ||
      !/^\d+-[a-zA-Z0-9_-]+$/u.test(liffId) || !liffId.startsWith(`${channelId}-`)) return null;
  return { liffId, channelId };
}
