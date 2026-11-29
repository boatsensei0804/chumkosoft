import { redirect } from "next/navigation";
import { lineWorkspaceHref } from "@/features/line/workspace-links";
import type { MessageFilters } from "@/features/line/components/line-messages-panel";

export default async function LineMessagesPage({ searchParams }: { searchParams: Promise<MessageFilters> }) {
  const { kind, status, date } = await searchParams;
  redirect(`${lineWorkspaceHref("history", { kind, status, date })}#delivery-history`);
}
