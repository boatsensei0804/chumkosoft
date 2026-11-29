import type { ActionResult } from "@/types/form";

export type AcademicRecordKind = "classroom" | "course" | "room";

export function isAcademicRecordKind(value: unknown): value is AcademicRecordKind {
  return value === "classroom" || value === "course" || value === "room";
}

export type AcademicArchiveResult = ActionResult & {
  preview?: {
    token: string;
    offerings: number;
    slots: number;
    enrollments: number;
    terms: { id: string; name: string; offerings: number; slots: number; enrollments: number }[];
  };
};
