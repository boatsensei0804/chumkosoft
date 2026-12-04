import type { CardAction, FlexComponent, LeaveBubble, LineFlexMessage } from "@/features/line/flex-types";

export type LeaveCardState = "menu" | "student" | "kind" | "date" | "reason" | "review" | "pending" | "approved" | "rejected" | "empty" | "teacher";
const statePose: Record<LeaveCardState, string> = {
  menu: "communication", student: "students", kind: "communication", date: "attendance",
  reason: "learning", review: "attendance", pending: "attendance", approved: "attendance",
  rejected: "attendance", empty: "communication", teacher: "staff",
};

export function leaveBubble(title: string, text: string, actions: CardAction[], tone: "brand" | "success" | "danger" = "brand", state: LeaveCardState = "menu"): LeaveBubble {
  const color = tone === "success" ? "#11725B" : tone === "danger" ? "#9D2339" : "#155E91";
  const tint = tone === "success" ? "#E6F6ED" : tone === "danger" ? "#FFF0F3" : state === "teacher" ? "#DFEFFC" : "#EAF6FC";
  const buttons: FlexComponent[] = actions.map((action, index) => ({ type: "button", style: index === 0 ? "primary" : "secondary", height: "md", ...(index === 0 ? { color } : {}), action }));
  return {
    type: "bubble", size: "mega",
    header: { type: "box", layout: "horizontal", backgroundColor: tint, paddingAll: "16px", spacing: "md", contents: [
      { type: "box", layout: "vertical", flex: 1, spacing: "sm", contents: [{ type: "text", text: state === "teacher" ? "สำหรับครู" : "Chumkosoft", color: "#456782", size: "xxs", weight: "bold", wrap: true }, { type: "text", text: title, color, size: "lg", weight: "bold", wrap: true }] },
      { type: "image", url: `https://chumkosoft.com/line/mascot-${statePose[state]}.png`, size: "76px", aspectMode: "fit", aspectRatio: "1:1", flex: 0 },
    ] },
    body: { type: "box", layout: "vertical", paddingAll: "20px", spacing: "md", contents: [{ type: "text", text: text || title, color: "#243E56", size: "sm", wrap: true }] },
    ...(buttons.length ? { footer: { type: "box" as const, layout: "vertical" as const, paddingAll: "16px", spacing: "sm", contents: buttons } } : {}),
  };
}

export function leaveCard(title: string, text: string, actions: CardAction[], tone: "brand" | "success" | "danger" = "brand", state: LeaveCardState = "menu"): LineFlexMessage {
  let altText = "";
  for (const { segment } of new Intl.Segmenter("th", { granularity: "grapheme" }).segment(`${title}: ${text}`)) {
    if (altText.length + segment.length > 390) break;
    altText += segment;
  }
  return { type: "flex", altText, contents: leaveBubble(title, text, actions, tone, state) };
}
