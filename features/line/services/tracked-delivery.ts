import "server-only";

import type { LineOutboundMessage } from "@prisma/client";
import prisma from "@/lib/prisma";
import { sendLineMessageToUsers, sendLineTextToUsers } from "@/lib/line";
import type { LineFlexMessage } from "@/features/line/flex-types";
import { isLineRetryExpired } from "@/features/line/retry-window";

export const LEAVE_RESULT_KIND = "LEAVE_RESULT";
export const NOT_ATTEMPTED = "NOT_ATTEMPTED";

export type SavedLineDelivery = Pick<LineOutboundMessage, "id" | "kind" | "status" | "body" | "recipientId" | "retryKey" | "createdAt" | "emergencyIncidentId">;

export async function sendTrackedLineDelivery(row: SavedLineDelivery) {
  if (row.status !== "FAILED") return { ok: false, message: "รายการนี้ถูกส่งไปแล้ว" };
  if (row.kind === "EMERGENCY" || row.emergencyIncidentId) return { ok: false, message: "เลิกใช้ระบบแจ้งเหตุฉุกเฉินแล้ว" };
  if (isLineRetryExpired(row.createdAt)) return { ok: false, message: "หมดเวลาส่งต่อ 24 ชั่วโมง กรุณาตรวจสถานะเดิมก่อนแจ้งผู้รับอีกครั้ง" };

  // Leave decisions store the exact Flex payload. Older notifications store plain text.
  const result = row.kind === LEAVE_RESULT_KIND
    ? await sendLineMessageToUsers([row.recipientId], JSON.parse(row.body) as LineFlexMessage, row.retryKey)
    : await sendLineTextToUsers([row.recipientId], row.body, row.retryKey);
  if (result.code === "SENDING_PAUSED") return { ok: false, message: "กำลังพักการส่ง LINE อยู่" };
  await prisma.lineOutboundMessage.updateMany({
    where: { id: row.id, status: "FAILED" },
    data: {
      status: result.accepted ? "ACCEPTED" : "FAILED", errorCode: result.accepted ? null : result.code,
      attempts: { increment: 1 }, requestId: result.requestId, acceptedRequestId: result.acceptedRequestId,
    },
  });
  return {
    ok: result.accepted,
    message: result.accepted
      ? result.code === "HTTP_409" ? "LINE รับคำขอเดิมไว้แล้ว" : "LINE รับคำขอส่งแล้ว"
      : `LINE ไม่รับคำขอ (${result.code})`,
  };
}
