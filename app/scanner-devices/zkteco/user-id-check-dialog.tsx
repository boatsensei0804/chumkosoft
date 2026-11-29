"use client";

import { useActionState, useId, useState } from "react";
import { CircleAlert, CircleCheck, UserRoundSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { checkAdmsUserIdAction } from "./actions";

export default function UserIdCheckDialog({ deviceId, deviceName }: { deviceId: string; deviceName: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="min-h-11">
          <UserRoundSearch aria-hidden="true" /> ตรวจการจับคู่ User ID
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="leading-snug">ตรวจการจับคู่ User ID</DialogTitle>
          <DialogDescription>{deviceName} · กรอกรหัสตามที่ตั้งไว้บนเครื่องสแกน</DialogDescription>
        </DialogHeader>
        <UserIdCheckForm deviceId={deviceId} />
      </DialogContent>
    </Dialog>
  );
}

function UserIdCheckForm({ deviceId }: { deviceId: string }) {
  const fieldId = useId();
  const [userId, setUserId] = useState("");
  const [result, submit, pending] = useActionState(checkAdmsUserIdAction, null);
  const visible = !pending && result && (result.status === "error" || result.userId === userId.trim()) ? result : null;

  return (
    <form action={submit} className="space-y-4">
      <input type="hidden" name="deviceId" value={deviceId} />
      <div className="grid gap-2">
        <Label htmlFor={fieldId}>User ID บนเครื่องสแกน</Label>
        <Input id={fieldId} name="userId" type="text" inputMode="numeric" autoComplete="off" required
          maxLength={9} pattern="[0-9]{1,9}" value={userId} readOnly={pending}
          onChange={(event) => setUserId(event.target.value)} placeholder="เช่น 006902" />
        <p className="text-xs text-muted">กรอกรหัสนักเรียนเต็มตามที่ตั้งไว้ รวมเลข 0 ด้านหน้าถ้ามี</p>
      </div>
      {visible && (
        <div role={visible.status === "error" ? "alert" : "status"} className={`rounded-xl p-3 text-sm ${visible.status === "matched" ? "bg-success-soft text-success" : "bg-warning-soft text-warning"}`}>
          <p className="flex items-start gap-2 font-semibold">
            {visible.status === "matched" ? <CircleCheck className="size-5 shrink-0" aria-hidden="true" /> : <CircleAlert className="size-5 shrink-0" aria-hidden="true" />}
            {visible.status === "matched" ? "พบข้อมูลที่ตรงกัน" : visible.status === "ambiguous" ? "รหัสตรงกับนักเรียนมากกว่าหนึ่งคน" : visible.status === "missing" ? "ไม่พบรหัสนักเรียนที่ตรงกัน" : visible.message}
          </p>
          {visible.status === "matched" && (
            <dl className="mt-3 grid gap-2 border-t border-success/20 pt-3 text-ink sm:grid-cols-2">
              <div><dt className="text-xs text-muted">นักเรียน</dt><dd className="wrap-anywhere font-semibold">{visible.studentName}</dd></div>
              <div><dt className="text-xs text-muted">รหัสนักเรียนบนเว็บ</dt><dd className="font-semibold tabular-nums">{visible.studentCode}</dd></div>
            </dl>
          )}
          {visible.status === "ambiguous" && <p className="mt-1">ตรวจรหัส {visible.userId} ในทะเบียนนักเรียนก่อนใช้สแกนจริง</p>}
          {visible.status === "missing" && <p className="mt-1">ตรวจว่า {visible.userId} ตรงกับรหัสในทะเบียนนักเรียน รวมเลข 0 ด้านหน้า</p>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted">ตรวจจากทะเบียนนักเรียนบนเว็บ โดยไม่ลงเวลาเข้า–ออก</p>
        <Button type="submit" className="min-h-11" disabled={pending || !userId}>{pending ? "กำลังตรวจ…" : "ตรวจการจับคู่"}</Button>
      </div>
    </form>
  );
}
