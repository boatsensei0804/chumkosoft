"use client";

import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/types/form";

export default function DeviceSettingsDialog({
  title,
  description = "ค่าจะส่งไปยังแอปเมื่อเครื่องสแกนเชื่อมต่ออินเทอร์เน็ต",
  children,
  action,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  action: (data: FormData) => Promise<void | ActionResult>;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError("");
    startTransition(async () => {
      try {
        const result = await action(data);
        if (result && !result.ok) {
          const errors = Object.values(result.fieldErrors ?? {});
          setError(errors.length ? errors.join(" · ") : result.message || "บันทึกไม่สำเร็จ กรุณาลองอีกครั้ง");
          return;
        }
        setSaved(true);
        setOpen(false);
      } catch {
        setError("บันทึกไม่สำเร็จ กรุณาตรวจข้อมูลแล้วลองอีกครั้ง");
      }
    });
  }

  return (
    <div className="mt-5">
      <Button variant="outline" onClick={() => { setError(""); setSaved(false); setOpen(true); }}>ตั้งค่า {title}</Button>
      {!open && saved && <p role="status" className="mt-2 text-sm text-brand-ink">บันทึกการตั้งค่าแล้ว</p>}
      <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>ตั้งค่า {title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
            <fieldset disabled={pending} className="col-span-full grid gap-4 sm:grid-cols-2">{children}</fieldset>
            {error && <p role="alert" className="col-span-full text-sm text-danger">{error}</p>}
            <Button type="submit" disabled={pending} className="sm:col-span-2">{pending ? "กำลังบันทึก…" : "บันทึกการตั้งค่า"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
