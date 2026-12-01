import { Clock3, Monitor } from "lucide-react";
import { openScannerDisplay } from "@/app/scanner-devices/actions";
import { Button } from "@/components/ui/button";

export default function DisplayModeButtons({ deviceId, from }: { deviceId: string; from?: "points" }) {
  return (
    <form action={openScannerDisplay} aria-label="เลือกหน้าจอสำหรับทีวี" className="grid w-full gap-3 sm:grid-cols-2">
      <input type="hidden" name="deviceId" value={deviceId} />
      {from && <input type="hidden" name="from" value={from} />}
      <div>
        <Button type="submit" aria-describedby={`brief-${deviceId}`} className="min-h-11">
          <Clock3 aria-hidden="true" /> เปิดจอแสดงผล 15 วินาที
        </Button>
        <p id={`brief-${deviceId}`} className="mt-2 text-sm text-muted">เมื่อสแกน ทีวีจะแสดงผล 15 วินาที แล้วกลับไปแสดงภาพวนหรือหน้ารอสแกน</p>
      </div>
      <div>
        <Button type="submit" name="view" value="latest" variant="outline" aria-describedby={`latest-${deviceId}`} className="min-h-11">
          <Monitor aria-hidden="true" /> เปิดจอรายงานเข้า–ออก
        </Button>
        <p id={`latest-${deviceId}`} className="mt-2 text-sm text-muted">ค้างรายงานเวลา 06:00–08:00 และ 16:30–18:00 น. ทุกวัน แสดงชื่อ–นามสกุล เวลา และสถานะเข้า–ออกตามรายการสแกน</p>
      </div>
      <p className="text-xs text-muted sm:col-span-2">จอรายงานจะแสดงเวลาเริ่มรอบถัดไปเมื่ออยู่นอกช่วงรายงาน</p>
    </form>
  );
}
