import type { Metadata } from "next";
import { redirect } from "next/navigation";
import PageHeader from "@/features/dashboard/components/page-header";
import PortalHeader from "@/features/portal/components/portal-header";
import ScannerDeviceManagement from "@/features/kiosk/components/scanner-device-management";
import { requireRoles } from "@/lib/dal";

export const metadata: Metadata = { title: "จัดการเครื่องสแกน · chumkosoft" };
export const dynamic = "force-dynamic";

export default async function ScannerDevicesPage() {
  const user = await requireRoles(["ADMIN", "KIOSK"]);
  if (user.role === "ADMIN") redirect("/dashboard/kiosk?view=devices");

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <PortalHeader user={user} />
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
        <PageHeader pose="scan" title="จัดการอุปกรณ์สแกน" subtitle="เปิดจอและตั้งค่าเครื่องสแกนที่บัญชีนี้ดูแล" />
        <ScannerDeviceManagement user={user} />
      </main>
    </div>
  );
}
