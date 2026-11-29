export function parseScannerUserIds(value: string): string[] | null {
  if (value.length > 110_000) return null;
  const entries = value.split(/\r?\n/u).map((line) => line.trim()).filter(Boolean);
  if (!entries.length || entries.length > 10_000 || entries.some((entry) => !/^\d{1,9}$/u.test(entry))) return null;
  return [...new Set(entries)];
}
