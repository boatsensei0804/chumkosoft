import "server-only";
import { isLinePushEnabled } from "@/features/line/services/line-delivery-settings";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { LineFlexMessage } from "@/features/line/flex-types";
import type { announcementCard } from "@/features/line/announcement-card";

/**
 * LINE Messaging API client. Every function degrades gracefully when the channel
 * is not configured (no access token) so the app runs fine without LINE set up —
 * pushes simply no-op and the webhook rejects. Set LINE_CHANNEL_ACCESS_TOKEN and
 * LINE_CHANNEL_SECRET to enable.
 */

const PUSH_URL = "https://api.line.me/v2/bot/message/push";
const REPLY_URL = "https://api.line.me/v2/bot/message/reply";
const MULTICAST_URL = "https://api.line.me/v2/bot/message/multicast";

export type LineQuickReplyAction =
  | { type: "postback"; label: string; data: string; displayText?: string }
  | { type: "datetimepicker"; label: string; data: string; mode: "date" | "time"; initial?: string; min?: string; max?: string };

export interface LineTextMessage {
  type: "text";
  text: string;
  quickReply?: { items: { type: "action"; action: LineQuickReplyAction }[] };
}

export interface LineImageMessage {
  type: "image";
  originalContentUrl: string;
  previewImageUrl: string;
}

type LineAnnouncementCard = ReturnType<typeof announcementCard>;

export function isLineConfigured(): boolean {
  return Boolean(process.env.LINE_CHANNEL_ACCESS_TOKEN);
}

/** LINE accepts up to 500 IDs per multicast request. A stable retry key keeps
 * a retried request from sending the same announcement twice. */
export async function sendLineMessageToUsers(to: string[], message: LineTextMessage | LineAnnouncementCard | LineFlexMessage | LineImageMessage | (LineTextMessage | LineAnnouncementCard | LineFlexMessage | LineImageMessage)[], retryKey: string): Promise<{ accepted: boolean; code: string; requestId: string | null; acceptedRequestId: string | null }> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return { accepted: false, code: "NOT_CONFIGURED", requestId: null, acceptedRequestId: null };
  if (to.length < 1 || to.length > 500) return { accepted: false, code: "INVALID_RECIPIENT_COUNT", requestId: null, acceptedRequestId: null };
  const messages = Array.isArray(message) ? message : [message];
  if (messages.length < 1 || messages.length > 5) return { accepted: false, code: "INVALID_MESSAGE_COUNT", requestId: null, acceptedRequestId: null };
  if (!(await isLinePushEnabled())) return { accepted: false, code: "SENDING_PAUSED", requestId: null, acceptedRequestId: null };
  try {
    const response = await fetch(to.length === 1 ? PUSH_URL : MULTICAST_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "X-Line-Retry-Key": retryKey,
      },
      body: JSON.stringify({ ...(to.length === 1 ? { to: to[0] } : { to }), messages }),
      signal: AbortSignal.timeout(15_000),
    });
    // LINE returns 409 when this retry key was already accepted.
    return { accepted: response.ok || response.status === 409, code: `HTTP_${response.status}`, requestId: response.headers.get("x-line-request-id"), acceptedRequestId: response.headers.get("x-line-accepted-request-id") };
  } catch {
    return { accepted: false, code: "NETWORK_ERROR", requestId: null, acceptedRequestId: null };
  }
}

export async function sendLineTextToUsers(to: string[], text: string, retryKey: string): Promise<{ accepted: boolean; code: string; requestId: string | null; acceptedRequestId: string | null }> {
  return sendLineMessageToUsers(to, { type: "text", text }, retryKey);
}

export async function pushText(to: string, text: string): Promise<boolean> {
  return pushLineMessage(to, { type: "text", text });
}

export async function pushLineMessage(to: string, message: LineTextMessage | LineFlexMessage): Promise<boolean> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return false;
  if (!(await isLinePushEnabled())) return false;
  try {
    const res = await fetch(PUSH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ to, messages: [message] }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function replyText(replyToken: string, text: string): Promise<boolean> {
  return replyLineMessage(replyToken, { type: "text", text });
}

export async function replyLineMessage(
  replyToken: string,
  message: LineTextMessage | LineFlexMessage | LineFlexMessage[],
): Promise<boolean> {
  const messages = Array.isArray(message) ? message : [message];
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token || messages.length < 1 || messages.length > 5 ||
      messages.some((item) => "quickReply" in item && item.quickReply && (item.quickReply.items.length < 1 || item.quickReply.items.length > 13))) return false;
  try {
    const res = await fetch(REPLY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ replyToken, messages }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Verifies the X-Line-Signature header (HMAC-SHA256 of the raw body, base64). */
export function verifyLineSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("base64");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}
