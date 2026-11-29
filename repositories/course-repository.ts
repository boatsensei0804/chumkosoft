import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { CourseStatus } from "@/features/courses/types";
import type { CourseInput } from "@/features/courses/schemas/course-schema";

const activeOffering = { isDeleted: false, term: { isActive: true, isDeleted: false } } satisfies Prisma.CourseOfferingWhereInput;

function courseWhere(search: string, status: CourseStatus): Prisma.CourseWhereInput {
  const q = search.trim();
  return {
    isDeleted: false,
    ...(status !== "all" && { offerings: status === "open" ? { some: activeOffering } : { none: activeOffering } }),
    ...(q
      ? { OR: [{ code: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] }
      : {}),
  };
}

/** Courses with how many classes they are offered to in the active term (paged). */
export async function findCourses(params: { skip: number; take: number; search: string; status?: CourseStatus }) {
  return prisma.course.findMany({
    where: courseWhere(params.search, params.status ?? "all"),
    orderBy: { code: "asc" },
    skip: params.skip,
    take: params.take,
    select: {
      id: true,
      code: true,
      name: true,
      credits: true,
      description: true,
      _count: {
        select: {
          offerings: { where: activeOffering },
        },
      },
    },
  });
}

export async function countCourses(search: string, status: CourseStatus = "all"): Promise<number> {
  return prisma.course.count({ where: courseWhere(search, status) });
}

/** Courses with at least one offering in the current term. */
export async function countCoursesWithActiveOfferings(): Promise<number> {
  return countCourses("", "open");
}

/** Whether a course code is already taken (optionally ignoring one row for edits). */
export async function courseCodeExists(code: string, excludeId?: string): Promise<boolean> {
  const existing = await prisma.course.findFirst({
    where: { code, isDeleted: false, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return existing !== null;
}

export async function createCourse(data: CourseInput): Promise<{ id: string }> {
  return prisma.course.create({ data, select: { id: true } });
}

export async function updateCourse(id: string, data: CourseInput): Promise<void> {
  await prisma.course.update({ where: { id }, data });
}
