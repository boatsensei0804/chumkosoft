"use client";

import { useActionState } from "react";
import { Monitor } from "lucide-react";
import { openScannerDisplayAction } from "@/app/scanner-devices/actions";
import { idleAction } from "@/types/form";
import { Button } from "@/components/ui/button";

export default function DisplayModeButtons({ deviceId, from }: { deviceId: string; from?: "points" }) {
  const [result, submit, pending] = useActionState(openScannerDisplayAction, idleAction);
  return (
    <form action={submit} aria-label="เปิดจอทีวี" className="grid w-full gap-2 sm:w-auto">
      <input type="hidden" name="deviceId" value={deviceId} />
      {from && <input type="hidden" name="from" value={from} />}
      <Button type="submit" disabled={pending} className="min-h-11"><Monitor aria-hidden="true" /> {pending ? "กำลังเปิดจอ…" : "เปิดจอของเครื่องนี้"}</Button>
      {result.message && <p role="alert" className="max-w-sm text-sm text-danger">{result.message}</p>}
    </form>
  );
}
