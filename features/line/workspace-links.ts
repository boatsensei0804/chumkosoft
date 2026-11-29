export const LINE_WORKSPACE_PATH = "/dashboard/line";

export function lineWorkspaceHref(
  view: "notifications" | "announcements" | "history",
  filters?: Record<string, string | undefined>,
): string {
  const params = new URLSearchParams({ view });
  for (const [key, value] of Object.entries(filters ?? {})) {
    if (typeof value === "string" && value) params.set(key, value);
  }
  return `${LINE_WORKSPACE_PATH}?${params}`;
}
