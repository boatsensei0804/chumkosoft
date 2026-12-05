import { NextResponse } from "next/server";
import { verifyLineSignature } from "@/lib/line";
import { handleTeacherLineMessage, handleTeacherLinePostback, isTeacherLineMessage } from "@/features/line/services/teacher-line-workspace";
import { handleParentAttendancePostback, isParentAttendanceMessage, showParentAttendance } from "@/features/line/services/parent-line-attendance";
import { handleLinkMessage } from "@/features/line/services/line-service";
import { handleQrLoginLineMessage } from "@/features/auth/services/qr-login-line";
import { handleLeaveLineMessage } from "@/features/leave/services/line-leave-service";
import { handleLeavePostback, startLineLeaveChoices, showLineLeaveHistory } from "@/features/leave/services/line-leave-quick-reply";

/**
 * LINE Messaging API webhook — the one REST endpoint in the app, because LINE is
 * an external consumer that must POST here. Verifies the request signature, then
 * routes text messages to leave requests or the account-linking handler.
 * Leave processing failures return 503 so LINE may redeliver the event.
 */

interface LineTextMessageEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
  source?: { type?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string };
  postback?: { data?: string; params?: { date?: string; time?: string } };
}

function isPostback(event: unknown): event is LineTextMessageEvent & {
  webhookEventId: string; replyToken: string; source: { userId: string }; postback: { data: string; params?: { date?: string; time?: string } };
} {
  if (typeof event !== "object" || event === null) return false;
  const e = event as LineTextMessageEvent;
  return e.type === "postback" && typeof e.webhookEventId === "string" &&
    typeof e.replyToken === "string" && typeof e.source?.userId === "string" && typeof e.postback?.data === "string";
}

function isTextMessage(event: unknown): event is Required<Pick<LineTextMessageEvent, "replyToken">> & {
  source: { userId: string; type?: string };
  message: { id: string; text: string };
} {
  if (typeof event !== "object" || event === null) return false;
  const e = event as LineTextMessageEvent;
  return (
    e.type === "message" &&
    e.message?.type === "text" &&
    typeof e.message.text === "string" &&
    typeof e.message.id === "string" &&
    typeof e.source?.userId === "string" &&
    typeof e.replyToken === "string"
  );
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();

  if (!verifyLineSignature(rawBody, request.headers.get("x-line-signature"))) {
    return new NextResponse("invalid signature", { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ ok: true });
  }

  const events =
    typeof payload === "object" && payload !== null && Array.isArray((payload as { events?: unknown }).events)
      ? (payload as { events: unknown[] }).events
      : [];

  let processingFailed = false;
  await Promise.all(
    events.map(async (event) => {
      if (isTextMessage(event)) {
        try {
          if (isParentAttendanceMessage(event.message.text)) {
            if (event.source.type === "user") await showParentAttendance(event.source.userId, event.replyToken);
            return;
          }
          if (isTeacherLineMessage(event.message.text)) {
            if (event.source.type === "user") await handleTeacherLineMessage(event.source.userId, event.message.text, event.replyToken, event.message.id);
            return;
          }
          if (event.source.type === "user" && await handleQrLoginLineMessage(event.source.userId, event.message.text, event.replyToken)) {
            // QR login is separate from guardian link codes and leave requests.
          } else if (["แจ้งลา", "ลา", "แจ้งมาสาย", "ขอมาสาย"].includes(event.message.text.trim())) {
            await startLineLeaveChoices(event.source.userId, event.replyToken);
          } else if (["สถานะการลา", "คำขอล่าสุด"].includes(event.message.text.trim())) {
            await showLineLeaveHistory(event.source.userId, event.replyToken);
          } else if (!await handleLeaveLineMessage(event.source.userId, event.message.text, event.replyToken, event.message.id)) {
            await handleLinkMessage(event.source.userId, event.message.text, event.replyToken);
          }
        } catch (error) {
          console.error("[line webhook] message processing failed", error);
          if (isParentAttendanceMessage(event.message.text) || isTeacherLineMessage(event.message.text) || /^(?:แจ้งลา|ลา|แจ้งมาสาย|ขอมาสาย)(?:\s|$)/u.test(event.message.text.trim())) processingFailed = true;
        }
      } else if (isPostback(event)) {
        try {
          if (event.postback.data.startsWith("parent-attendance|")) {
            if (event.source.type === "user") await handleParentAttendancePostback(event.source.userId, event.postback.data, event.postback.params?.date, event.replyToken);
            return;
          }
          if (event.postback.data.startsWith("teacher|")) {
            if (event.source.type === "user") await handleTeacherLinePostback(event.source.userId, event.postback.data, event.replyToken, event.postback.params?.date, event.postback.params?.time, event.webhookEventId);
            return;
          }
          await handleLeavePostback(event.source.userId, event.postback.data, event.postback.params?.date, event.replyToken, event.webhookEventId, event.postback.params?.time);
        } catch (error) {
          console.error("[line webhook] postback processing failed", error);
          processingFailed = true;
        }
      }
    }),
  );

  // LINE can redeliver failed leave events; lineMessageId prevents duplicates.
  return processingFailed ? new NextResponse("retry event", { status: 503 }) : NextResponse.json({ ok: true });
}
