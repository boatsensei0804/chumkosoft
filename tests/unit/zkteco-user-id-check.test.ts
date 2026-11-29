import { beforeEach, describe, expect, it, vi } from "vitest";
import { checkAdmsUserIdAction } from "@/app/scanner-devices/zkteco/actions";

const mocks = vi.hoisted(() => ({
  requireRoles: vi.fn(), device: vi.fn(), codes: vi.fn(), student: vi.fn(), processBatch: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ requireRoles: mocks.requireRoles }));
vi.mock("@/lib/prisma", () => ({ default: {
  scannerDevice: { findFirst: mocks.device },
  student: { findMany: mocks.codes, findFirst: mocks.student },
} }));
vi.mock("@/features/faces/services/scanner-sync", () => ({ processScannerBatch: mocks.processBatch }));

const id = "1fcadb26-361f-4c77-9dde-759cb13d861f";

function check(userId: string) {
  const form = new FormData();
  form.set("deviceId", id);
  form.set("userId", userId);
  return checkAdmsUserIdAction(null, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireRoles.mockResolvedValue({ role: "ADMIN" });
  mocks.device.mockResolvedValue({ id });
  mocks.codes.mockResolvedValue([]);
});

describe("ZKTeco User ID check", () => {
  it("compares an exact student code with no dash and preserves leading zeros", async () => {
    mocks.codes.mockResolvedValue([{ studentCode: "006902" }]);
    mocks.student.mockResolvedValue({ studentCode: "006902", prefix: "เด็กหญิง", firstName: "สมมติ", lastName: "ตัวอย่าง" });
    expect(await check("006902")).toMatchObject({ status: "matched", userId: "006902", studentCode: "006902", studentName: "เด็กหญิง สมมติ ตัวอย่าง" });
    expect(mocks.requireRoles).toHaveBeenCalledWith(["ADMIN"]);
    expect(mocks.codes).toHaveBeenCalledWith(expect.objectContaining({
      where: { isDeleted: false, studentCode: { in: expect.arrayContaining(["006902"]) } },
    }));
    expect(mocks.processBatch).not.toHaveBeenCalled();
  });

  it("distinguishes unknown and ambiguous IDs without returning a student name", async () => {
    expect(await check("690422")).toMatchObject({ status: "missing", userId: "690422" });
    mocks.codes.mockResolvedValue([{ studentCode: "690422" }, { studentCode: "69-0422" }]);
    expect(await check("690422")).toMatchObject({ status: "ambiguous", userId: "690422" });
    expect(mocks.student).not.toHaveBeenCalled();
  });

  it("rejects invalid input and a removed or unregistered device", async () => {
    expect(await check("69-0422")).toMatchObject({ status: "error" });
    expect(mocks.device).not.toHaveBeenCalled();
    mocks.device.mockResolvedValue(null);
    expect(await check("690422")).toMatchObject({ status: "error" });
    expect(mocks.device).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ removedAt: null, id }) }));
    expect(mocks.codes).not.toHaveBeenCalled();
  });
});
