import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/leave/notifications/route";

const { requireRoles, term, groupBy } = vi.hoisted(() => ({ requireRoles: vi.fn(), term: vi.fn(), groupBy: vi.fn() }));
vi.mock("@/lib/dal", () => ({ requireRoles }));
vi.mock("@/lib/prisma", () => ({ default: { term: { findFirst: term }, leaveRequest: { groupBy } } }));

const since = "2026-01-01T00:00:00.000Z";
const url = (cursor = since) => new Request(`https://school.example/api/leave/notifications?since=${cursor}`);

beforeEach(() => {
  vi.resetAllMocks();
  requireRoles.mockResolvedValue({ role: "TEACHER", staffId: "advisor" });
  term.mockResolvedValue({ id: "term", academicYearId: "year" });
  groupBy.mockResolvedValue([{ kind: "SICK", _count: { _all: 2 } }, { kind: "LATE", _count: { _all: 1 } }]);
});

it("returns counts by type using the same teacher and enrollment scope as the leave page", async () => {
  const response = await GET(url());
  expect(requireRoles).toHaveBeenCalledWith(["ADMIN", "TEACHER"]);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  const { counts, checkedAt } = await response.json();
  expect(counts).toEqual({ SICK: 2, PERSONAL: 0, LATE: 1 });
  expect(groupBy).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({
      status: "PENDING", isDeleted: false, termId: "term",
      createdAt: { gt: new Date(since), lte: new Date(checkedAt) },
      classroom: { isDeleted: false, advisors: { some: { staffId: "advisor" } } },
      student: { enrollments: { some: expect.objectContaining({ termId: "term", isDeleted: false, student: { isDeleted: false } }) } },
    }),
  }));
});

it("does not query notifications for an invalid or future cursor", async () => {
  for (const cursor of ["invalid", "2099-01-01T00:00:00.000Z"]) expect((await GET(url(cursor))).status).toBe(400);
  expect(groupBy).not.toHaveBeenCalled();
});
