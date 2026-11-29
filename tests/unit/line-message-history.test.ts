import { afterEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  count: vi.fn().mockResolvedValue(0),
  outbound: vi.fn(),
  findOutbound: vi.fn(),
  send: vi.fn(),
  sendFlex: vi.fn(), update: vi.fn(),
  announcements: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/prisma", () => ({
  default: {
    lineOutboundMessage: { count: db.count, findMany: db.outbound, findUnique: db.findOutbound, updateMany: db.update },
    lineAnnouncement: { findMany: db.announcements },
  },
}));

vi.mock("@/features/line/services/line-delivery-settings", () => ({ isLinePushEnabled: vi.fn().mockResolvedValue(true) }));
vi.mock("@/lib/line", () => ({ sendLineTextToUsers: db.send, sendLineMessageToUsers: db.sendFlex }));

import { getLineApiSummary, retryFailedLineDelivery } from "@/features/line/services/message-api-summary";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("keeps local delivery history available when the external quota API is offline", async () => {
  vi.stubEnv("LINE_CHANNEL_ACCESS_TOKEN", "test-token");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  const localRow = { id: "outbound-1", status: "FAILED", kind: "ATTENDANCE" };
  db.outbound.mockResolvedValueOnce([localRow]).mockResolvedValueOnce([]);

  const result = await getLineApiSummary({ kind: "ATTENDANCE", status: "FAILED", date: "2026-11-22" });

  expect(result.quota).toBeNull();
  expect(result.error).toBeTruthy();
  expect(result.recent).toEqual([localRow]);
  expect(db.outbound).toHaveBeenNthCalledWith(1, expect.objectContaining({
    where: {
      kind: "ATTENDANCE",
      status: "FAILED",
      createdAt: { gte: new Date("2026-11-21T17:00:00Z"), lt: new Date("2026-11-22T17:00:00Z") },
    },
  }));
});


it("preserves failed emergency history without retrying its messages", async () => {
  db.findOutbound.mockResolvedValue({ kind: "EMERGENCY", status: "FAILED", createdAt: new Date() });
  const result = await retryFailedLineDelivery("retired-incident");
  expect(result).toMatchObject({ ok: false, message: expect.stringContaining("เลิกใช้") });
  expect(db.send).not.toHaveBeenCalled();
});


it("reuses the saved leave decision Flex card and retry key", async () => {
  const message = { type: "flex", altText: "แจ้งผลคำขอลา", contents: { type: "bubble" } };
  db.findOutbound.mockResolvedValue({ id: "leave-result", status: "FAILED", kind: "LEAVE_RESULT",
    recipientId: "guardian", retryKey: "retry-key", createdAt: new Date(), body: JSON.stringify(message) });
  db.sendFlex.mockResolvedValue({ accepted: true, code: "HTTP_409", requestId: "request", acceptedRequestId: "original" });

  expect((await retryFailedLineDelivery("leave-result")).ok).toBe(true);
  expect(db.sendFlex).toHaveBeenCalledWith(["guardian"], message, "retry-key");
  expect(db.update).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: "leave-result", status: "FAILED" },
    data: expect.objectContaining({ status: "ACCEPTED", acceptedRequestId: "original" }),
  }));
});
