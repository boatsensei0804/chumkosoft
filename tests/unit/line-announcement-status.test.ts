import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, requireRoles } = vi.hoisted(() => ({ findUnique: vi.fn(), requireRoles: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: { lineAnnouncement: { findUnique } } }));
vi.mock("@/lib/dal", () => ({ requireRoles }));

import { checkLineAnnouncementStatusAction } from "@/features/line/announcement-actions";

const requestKey = "275ccf14-815f-4d71-84dc-98c3fbf859ce";

describe("announcement status", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    requireRoles.mockResolvedValue({ id: "admin-id" });
  });

  it("only reads the requesting admin's announcement and describes partial delivery", async () => {
    findUnique.mockResolvedValue({ recipientCount: 5, batches: [
      { status: "ACCEPTED", recipientCount: 2 },
      { status: "PENDING", recipientCount: 3 },
    ] });
    expect(await checkLineAnnouncementStatusAction(requestKey)).toBe("LINE รับคำขอแล้ว 2 จาก 5 บัญชี · รอยืนยันผลที่เหลือ");
    expect(requireRoles).toHaveBeenCalledWith(["ADMIN"]);
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { requestKey, createdById: "admin-id", kind: "NEWS", isDeleted: false },
    }));
  });

  it("keeps uncertain requests attached to the same draft when the record is not yet available", async () => {
    findUnique.mockResolvedValue(null);
    expect(await checkLineAnnouncementStatusAction(requestKey)).toContain("หากจะลองส่งให้ใช้ฉบับเดิม");
    findUnique.mockClear();
    await checkLineAnnouncementStatusAction("invalid");
    expect(findUnique).not.toHaveBeenCalled();
  });
});
