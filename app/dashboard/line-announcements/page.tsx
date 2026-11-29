import { redirect } from "next/navigation";
import { lineWorkspaceHref } from "@/features/line/workspace-links";

export default function LineAnnouncementsPage() {
  redirect(lineWorkspaceHref("announcements"));
}
