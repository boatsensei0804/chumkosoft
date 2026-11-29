import {
  findCourses,
  countCourses,
  countCoursesWithActiveOfferings,
  courseCodeExists,
  createCourse,
  updateCourse,
} from "@/repositories/course-repository";
import type { CourseInput } from "@/features/courses/schemas/course-schema";
import type { CourseStatus, CourseSummary } from "@/features/courses/types";
import type { ActionResult } from "@/types/form";
import { paginate, DEFAULT_PAGE_SIZE, type Paginated } from "@/types/pagination";

function toSummary(c: Awaited<ReturnType<typeof findCourses>>[number]): CourseSummary {
  return {
    id: c.id,
    code: c.code,
    name: c.name,
    credits: c.credits,
    description: c.description,
    offeringsCount: c._count.offerings,
  };
}

export async function listCoursesPaginated(params: { page: number; search: string; status?: CourseStatus }): Promise<Paginated<CourseSummary>> {
  const pageSize = DEFAULT_PAGE_SIZE;
  const { search, status } = params;
  const readPage = (page: number) => findCourses({ skip: Math.min((page - 1) * pageSize, 2_147_483_647), take: pageSize, search, status });
  const [rows, total] = await Promise.all([
    readPage(params.page),
    countCourses(search, status),
  ]);
  const page = Math.min(params.page, Math.max(1, Math.ceil(total / pageSize)));
  const pageRows = total > 0 && page < params.page ? await readPage(page) : rows;
  return paginate(pageRows.map(toSummary), total, page, pageSize);
}

/** Totals for the page overview. */
export async function getCourseStats(): Promise<{ total: number; open: number }> {
  const [total, open] = await Promise.all([countCourses(""), countCoursesWithActiveOfferings()]);
  return { total, open };
}

export async function createCourseRecord(input: CourseInput): Promise<ActionResult> {
  if (await courseCodeExists(input.code)) {
    return { ok: false, fieldErrors: { code: "รหัสวิชานี้ถูกใช้แล้ว" } };
  }
  await createCourse(input);
  return { ok: true, message: "เพิ่มรายวิชาเรียบร้อย" };
}

export async function updateCourseRecord(id: string, input: CourseInput): Promise<ActionResult> {
  if (await courseCodeExists(input.code, id)) {
    return { ok: false, fieldErrors: { code: "รหัสวิชานี้ถูกใช้แล้ว" } };
  }
  await updateCourse(id, input);
  return { ok: true, message: "บันทึกการแก้ไขเรียบร้อย" };
}
