import { beforeEach, describe, expect, it, vi } from "vitest";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ default: { scannerAdmsQueueItem: { findMany } } }));

import { listAdmsQueuePage } from "@/features/faces/services/zkteco-devices";
import { scannerQueueHref, scannerQueueView } from "@/features/faces/zkteco-queue-view";

describe("ZKTeco queue view", () => {
  beforeEach(() => findMany.mockReset());

  it("filters failed batches in the database before applying the page limit", async () => {
    const olderFailure = { id: "failed-old", status: "FAILED" };
    findMany.mockResolvedValue([olderFailure]);
    const result = await listAdmsQueuePage("device-a", "FAILED", 1);
    expect(result).toEqual([olderFailure]);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { deviceId: "device-a", status: "FAILED" },
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
      skip: 0,
      take: 50,
    }));
  });

  it("pages within the chosen status and validates shared links", async () => {
    findMany.mockResolvedValue([]);
    await listAdmsQueuePage("device-a", "PENDING", 2);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { deviceId: "device-a", status: "PENDING" }, skip: 50, take: 50,
    }));
    expect(scannerQueueView("FAILED", "2")).toEqual({ filter: "FAILED", page: 2, open: true });
    expect(scannerQueueView(["FAILED"], "9007199254740992")).toEqual({ filter: "ALL", page: 1, open: false });
    expect(scannerQueueHref("device-a", "FAILED", 2)).toBe("/dashboard/kiosk?scanner=device-a&queue=FAILED&queuePage=2#queue-details-device-a");
  });
});
