const LINE_RETRY_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isLineRetryExpired(createdAt: Date): boolean {
  return Date.now() - createdAt.getTime() >= LINE_RETRY_WINDOW_MS;
}
