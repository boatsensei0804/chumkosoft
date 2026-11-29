const bangkokDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" });
const dayMs = 86_400_000;

export const behaviorWindows = [7, 30, 90] as const;
export type BehaviorWindow = (typeof behaviorWindows)[number];

export function behaviorTrendStart(now: Date, days: BehaviorWindow): Date {
  return new Date(Date.parse(`${bangkokDate.format(now)}T00:00:00+07:00`) - (days - 1) * dayMs);
}

export function summarizeBehaviorTrend(entries: { createdAt: Date; delta: number }[], now: Date, days: BehaviorWindow) {
  const start = behaviorTrendStart(now, days).getTime();
  const step = days === 7 ? 1 : days / 6;
  const groups = Array.from({ length: Math.ceil(days / step) }, (_, index) => ({
    start: bangkokDate.format(new Date(start + index * step * dayMs)),
    end: bangkokDate.format(new Date(start + ((index + 1) * step - 1) * dayMs)),
    added: 0,
    deducted: 0,
  }));
  for (const { createdAt, delta } of entries) {
    const index = Math.floor((createdAt.getTime() - start) / (step * dayMs));
    const group = groups[index];
    if (!group || createdAt > now) continue;
    if (delta > 0) group.added += delta;
    else group.deducted -= delta;
  }
  return groups;
}
