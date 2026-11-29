import { redirect } from "next/navigation";
import { isTrashKind, trashHref } from "@/features/settings/admin-records";
import type { AdminRecordsFilters } from "@/features/settings/components/admin-records-workspace";
import { parsePage } from "@/types/pagination";

export default async function AdminRecordsPage({ searchParams }: {
  searchParams: Promise<AdminRecordsFilters & { view?: string }>;
}) {
  const params = await searchParams;
  if (params.view === "trash") {
    redirect(trashHref(isTrashKind(params.kind) ? params.kind : "course", params.parent, parsePage(params.page)));
  }
  redirect("/dashboard/settings?section=administration#admin-accounts");
}
