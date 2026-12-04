export const ADMS_QUEUE_PAGE_SIZE = 50;
export const admsQueueStatuses = ["PENDING", "PROCESSING", "FAILED", "DONE"] as const;
type AdmsQueueStatus = typeof admsQueueStatuses[number];
export type ScannerQueueFilter = "ALL" | AdmsQueueStatus;

export function scannerQueueView(status: unknown, page: unknown) {
  const filter: ScannerQueueFilter = admsQueueStatuses.find(value => value === status) ?? "ALL";
  const number = typeof page === "string" && /^[1-9]\d*$/u.test(page) ? Number(page) : 1;
  return { filter, page: Number.isSafeInteger(number) ? number : 1, open: status === "ALL" || filter !== "ALL" };
}

export function scannerQueueHref(deviceId: string, filter: ScannerQueueFilter, page = 1) {
  const params = new URLSearchParams({ scanner: deviceId, queue: filter });
  if (page > 1) params.set("queuePage", String(page));
  return `/dashboard/kiosk?${params}#queue-details-${encodeURIComponent(deviceId)}`;
}
