"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { idleAction } from "@/types/form";
import { saveAdmsInventoryAction } from "./actions";

export default function ScannerInventoryForm({ deviceId, inventoryAt }: { deviceId: string; inventoryAt: Date | null }) {
  const [result, submit, pending] = useActionState(saveAdmsInventoryAction, idleAction);
  return (
    <details className="rounded-2xl border border-line bg-card p-4 sm:px-5">
      <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-brand-ink">อัปเดตรายการ User ID จากเครื่อง</summary>
      <form action={submit} className="mt-2 space-y-3">
        <input type="hidden" name="deviceId" value={deviceId} />
        <p className="text-sm text-muted">{inventoryAt ? `รายการล่าสุด ${new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(inventoryAt))}` : "ยังไม่เคยนำเข้ารายการของเครื่องนี้"}</p>
        <label className="grid gap-2 text-sm font-semibold">
          วางรายการ User ID ทั้งหมดของเครื่อง คนละหนึ่งบรรทัด
          <Textarea required name="userIds" rows={4} maxLength={110000} placeholder={"006902\n006903"} />
        </label>
        <p className="text-xs text-muted">เก็บเฉพาะตัวเลข User ID การบันทึกจะแทนรายการเดิมสำหรับใช้เทียบรายห้อง</p>
        {result.message && <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-success" : "text-warning"}`}>{result.message}</p>}
        <Button type="submit" disabled={pending} className="min-h-11">{pending ? "กำลังบันทึก…" : "บันทึกรายการ"}</Button>
      </form>
    </details>
  );
}
