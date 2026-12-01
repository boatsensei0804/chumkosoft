import { Monitor } from "lucide-react";
import { openScannerDisplay } from "@/app/scanner-devices/actions";
import { Button } from "@/components/ui/button";

export default function DisplayModeButtons({ deviceId, from }: { deviceId: string; from?: "points" }) {
  return (
    <form action={openScannerDisplay} aria-label="เปิดจอทีวี" className="grid w-full gap-3 sm:grid-cols-2">
      <input type="hidden" name="deviceId" value={deviceId} />
      {from && <input type="hidden" name="from" value={from} />}
      <Button type="submit" className="min-h-11"><Monitor aria-hidden="true" /> เปิดจอของเครื่องนี้</Button>
    </form>
  );
}
