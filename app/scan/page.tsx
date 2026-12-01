import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { logoutDisplay } from "@/features/auth/actions";
import { Button } from "@/components/ui/button";
import LiveScanDisplay from "@/features/faces/components/live-scan-display";
import { getDisplayViewer, listLiveScanDevices } from "@/features/faces/services/live-scan-service";

export const metadata: Metadata = { title: "จอแสดงผลการสแกน · Chumkosoft" };

export default async function ScanPage({ searchParams }: { searchParams: Promise<{ device?: string; from?: string; view?: string }> }) {
  const [viewer, params] = await Promise.all([getDisplayViewer(), searchParams]);
  if (!viewer) redirect(params.device ? `/kiosk/login?device=${encodeURIComponent(params.device)}` : "/kiosk/login");
  const devices = await listLiveScanDevices(viewer);
  const device = params.device ? devices.find(({ id }) => id === params.device) : devices[0];
  const backHref = params.from === "points" ? `/dashboard/kiosk${device ? `#scanner-${device.id}` : ""}`
    : params.from === "devices" ? `/dashboard/kiosk?view=devices${device ? `#equipment-${device.id}` : ""}`
    : params.from === "kiosk" ? `/scanner-devices${device ? `#equipment-${device.id}` : ""}` : null;

  return (
    <LiveScanDisplay
      key={device?.id ?? "none"}
      deviceId={device?.id ?? null}
      holdLatest={params.view === "latest"}
      deviceName={device?.name}
      controls={(
          <footer className="mt-2 flex flex-wrap items-center justify-end gap-2 border-t border-line pt-2">
            {backHref && <Button asChild variant="ghost" className="mr-auto min-h-11"><Link href={backHref}>กลับไปจัดการเครื่อง</Link></Button>}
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
            <form action={logoutDisplay}><Button type="submit" variant="ghost" className="min-h-11">ออกจากจอ Kiosk</Button></form>
          </footer>
      )}
    />
  );
}
