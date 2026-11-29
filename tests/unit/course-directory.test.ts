import { beforeEach, expect, it, vi } from "vitest";
import { listCoursesPaginated } from "@/services/course-service";

const course = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: { course } }));

beforeEach(() => vi.resetAllMocks());

it.each([["open", "some"], ["unopened", "none"]] as const)(
  "filters %s courses before paginating and counts the same matching records",
  async (status, relation) => {
    course.findMany.mockResolvedValue([]);
    course.count.mockResolvedValue(31);

    const result = await listCoursesPaginated({ page: 2, search: "คณิต", status });

    expect(result).toMatchObject({ page: 2, total: 31, pageCount: 2 });
    const where = {
      isDeleted: false,
      offerings: { [relation]: { isDeleted: false, term: { isActive: true, isDeleted: false } } },
      OR: [{ code: { contains: "คณิต", mode: "insensitive" } }, { name: { contains: "คณิต", mode: "insensitive" } }],
    };
    expect(course.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 20, take: 20 }));
    expect(course.count).toHaveBeenCalledWith({ where });
  },
);

it("loads the last remaining page after the previous last page disappears", async () => {
  course.count.mockResolvedValue(20);
  course.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{
    id: "one", code: "C01", name: "คณิต", credits: null, description: null, _count: { offerings: 0 },
  }]);

  const result = await listCoursesPaginated({ page: 2, search: "", status: "unopened" });

  expect(result).toMatchObject({ page: 1, pageCount: 1, rows: [{ id: "one" }] });
  expect(course.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ skip: 0 }));
});
