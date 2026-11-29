import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutDisplay } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import BrandMark from "@/features/dashboard/components/brand-mark";
import LiveScanDisplay from "@/features/faces/components/live-scan-display";
import { listLiveScanDevices } from "@/features/faces/services/live-scan-service";
import { getDisplayViewer } from "@/features/faces/services/live-scan-service";

export const metadata: Metadata = { title: "จอแสดงผลการสแกน · Chumkosoft" };

export default async function ScanPage({ searchParams }: { searchParams: Promise<{ device?: string }> }) {
  const [viewer, params] = await Promise.all([getDisplayViewer(), searchParams]);
  if (!viewer) redirect(params.device ? `/kiosk/login?device=${encodeURIComponent(params.device)}` : "/kiosk/login");
  const devices = await listLiveScanDevices(viewer);
  const device = params.device ? devices.find(({ id }) => id === params.device) : devices[0];

  return (
    <div className="flex min-h-dvh flex-col bg-card text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <BrandMark />
          <div className="flex flex-wrap items-center gap-2">
            {!device && params.device && (
              <Button asChild variant="outline"><Link href={`/kiosk/login?device=${encodeURIComponent(params.device)}`}>เข้าสู่จอของเครื่องที่เลือก</Link></Button>
            )}
            {!viewer.displayDeviceId && devices.length > 1 && (
              <form action="/scan" className="flex items-center gap-2">
                <select aria-label="เลือกเครื่องสแกน" name="device" defaultValue={device?.id ?? ""} className="min-h-10 w-40 rounded-lg border border-line bg-card px-2 text-sm sm:w-52">
                  {devices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
                <Button type="submit" variant="outline" className="min-h-10">เลือก</Button>
              </form>
            )}
            <form action={logoutDisplay}><Button variant="ghost">ออกจากจอ Kiosk</Button></form>
          </div>
        </div>
      </header>
      <LiveScanDisplay key={device?.id ?? "all"} deviceId={device?.id ?? null} deviceName={device?.name} hasDevices={Boolean(device)} />
    </div>
  );
}
