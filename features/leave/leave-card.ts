import type { CardAction, FlexComponent, LeaveBubble, LineFlexMessage } from "@/features/line/flex-types";

export type LeaveCardState = "menu" | "student" | "kind" | "date" | "reason" | "review" | "pending" | "approved" | "rejected" | "empty" | "teacher" | "teacher-requests";
const statePose: Record<LeaveCardState, string> = {
  menu: "communication", student: "students", kind: "communication", date: "attendance",
  reason: "learning", review: "attendance", pending: "attendance", approved: "attendance",
  rejected: "attendance", empty: "communication", teacher: "staff", "teacher-requests": "attendance",
};

export function leaveBubble(title: string, text: string, actions: CardAction[], tone: "brand" | "success" | "danger" = "brand", state: LeaveCardState = "menu"): LeaveBubble {
  const teacher = state === "teacher" || state === "teacher-requests";
  const color = tone === "success" ? "#0E6A55" : tone === "danger" ? "#962438" : "#154E7B";
  const tint = tone === "success" ? "#E2F6EB" : tone === "danger" ? "#FCECF0"
    : state === "teacher-requests" ? "#E3F3EE" : "#E3F1FC";
  const buttons: FlexComponent[] = actions.map((action, index) => ({
    type: "button", style: index === 0 ? "primary" : "secondary", height: "md",
    ...(index === 0 ? { color } : {}), action,
  }));
  return {
    type: "bubble", size: "mega",
    header: {
      type: "box", layout: "horizontal", alignItems: "center", backgroundColor: tint, paddingAll: "16px", spacing: "md",
      contents: [
        { type: "box", layout: "vertical", flex: 1, spacing: "xs", contents: [
          { type: "text", text: teacher ? "Chumkosoft · สำหรับครู" : "Chumkosoft", color: "#385875", size: "xs", wrap: true },
          { type: "text", text: title, color, size: "xl", weight: "bold", wrap: true },
        ] },
        { type: "image", url: `https://chumkosoft.com/line/mascot-${statePose[state]}.png`, size: "84px", aspectMode: "fit", aspectRatio: "1:1", flex: 0 },
      ],
    },
    body: {
      type: "box", layout: "vertical", paddingAll: "16px", backgroundColor: "#FFFFFF",
      contents: [{ type: "text", text: text || title, color: "#233C53", size: "sm", lineSpacing: "5px", wrap: true }],
    },
    ...(buttons.length && { footer: {
      type: "box" as const, layout: "vertical" as const, backgroundColor: "#F4F8FC", paddingAll: "12px", spacing: "xs", contents: buttons,
    } }),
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
