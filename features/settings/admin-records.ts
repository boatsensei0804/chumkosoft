export const trashKinds = {
  course: "รายวิชา",
  room: "ห้องและสถานที่",
  classroom: "ห้องเรียน",
  offering: "รายวิชาที่เปิดสอน",
  slot: "คาบในตารางสอน",
  student: "นักเรียน",
  staff: "ครูและบุคลากร",
  guardian: "ผู้ปกครอง",
  enrollment: "การลงทะเบียนเรียน",
  period: "คาบเรียน",
  term: "ภาคเรียน",
  year: "ปีการศึกษา",
  admin: "บัญชีแอดมิน",
} as const;

export type TrashKind = keyof typeof trashKinds;
export type TrashScope = TrashKind | "all";
export type AdminChange = "enable" | "disable" | "archive" | "restore";

export type ArchivedRecord = { id: string; label: string; deletedAt: Date | null };

export function isTrashKind(value: unknown): value is TrashKind {
  return typeof value === "string" && Object.hasOwn(trashKinds, value);
}

export type ArchiveParent = { kind: "course" | "room" | "classroom" | "offering" | "staff"; id: string };
export type TrashParent = ArchiveParent | { kind: "student"; id: string };
export type RelatedTrash =
  | { token: string; offerings: number; slots: number; enrollments?: number }
  | { token: string; enrollments: number; guardians: number };
export type TrashReference = { label: string; count: number; archived?: number; trashKind?: "offering" | "slot" | "enrollment" | "guardian" };

export function parseArchiveParent(value: unknown, childKind: TrashKind): TrashParent | undefined {
  if (typeof value !== "string") return undefined;
  const match = /^(course|room|classroom|offering|staff|student):([\w-]{1,100})$/u.exec(value);
  if (!match) return undefined;
  const kind = match[1] as TrashParent["kind"];
  if (kind === "student") {
    return childKind === "enrollment" || childKind === "guardian" ? { kind, id: match[2] } : undefined;
  }
  if (childKind === "offering" && kind !== "offering" || childKind === "slot" || childKind === "enrollment" && kind === "classroom") {
    return { kind, id: match[2] };
  }
  return undefined;
}

export function trashHref(kind: TrashScope, parent?: string, page?: number): string {
  const params = new URLSearchParams({ section: "administration" });
  if (kind !== "all") params.set("kind", kind);
  if (parent) params.set("parent", parent);
  if (page && page > 1) params.set("page", String(page));
  return `/dashboard/settings?${params}#trash`;
}
