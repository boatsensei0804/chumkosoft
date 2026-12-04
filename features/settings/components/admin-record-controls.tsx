"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { idleAction, type ActionResult } from "@/types/form";
import { trashHref, trashKinds, type AdminChange, type TrashKind, type TrashScope } from "../admin-records";
import type { BulkTrashResult } from "../services/admin-records-service";
import type { LinkedTrashResult } from "../services/linked-trash-service";
import { changeAdminAction, purgeLinkedRecordAction, purgeTrashAction, retryTrashFilesAction, saveAdminAction } from "../admin-records-actions";

const captions: Record<AdminChange, string> = {
  enable: "เปิดใช้งาน", disable: "ปิดใช้งาน", archive: "ย้ายไปถังขยะ", restore: "กู้บัญชี",
};

export function RecordActionButton({ change, id, item }: { change: AdminChange; id: string; item: string }): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const label = captions[change];
  const destructive = change === "archive";

  function confirm() {
    start(async () => {
      try {
        const result = await changeAdminAction(id, change);
        if (result.ok) toast.success(result.message);
        else toast.error(result.message ?? "ดำเนินการไม่สำเร็จ");
      } catch {
        toast.error("ไม่ได้รับผลการดำเนินการ กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ");
      } finally {
        setOpen(false);
      }
    });
  }

  return <>
    <Button variant={destructive ? "destructive" : "outline"} className="min-h-10" disabled={pending} onClick={() => setOpen(true)}>{label}</Button>
    <ConfirmDialog open={open} title={label} message={`${label}บัญชี ${item}${change === "restore" ? " บัญชีจะยังปิดใช้งานหลังการกู้คืน" : ""}`}
      pending={pending} destructive={destructive} confirmLabel={label} onClose={() => setOpen(false)} onConfirm={confirm} />
  </>;
}

export function LinkedTrashButton({ kind, id, item }: { kind: TrashKind; id: string; item: string }): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<LinkedTrashResult | null>(null);
  const [pending, start] = useTransition();
  const preview = result?.preview;
  const count = preview?.rows.reduce((total, row) => total + row.count, 0) ?? 0;

  function submit(token?: string) {
    start(async () => {
      try {
        const next = await purgeLinkedRecordAction(kind, id, token);
        setResult(next);
        if (next.ok) {
          toast.success(next.message);
          setOpen(false);
        }
      } catch {
        setResult({ ok: false, message: "ไม่ได้รับผลการดำเนินการ กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ" });
      }
    });
  }

  return <Dialog open={open} onOpenChange={next => {
    if (pending) return;
    setOpen(next);
    if (next) {
      setResult(null);
      submit();
    }
  }}>
    <DialogTrigger asChild>
      <Button type="button" variant="outline" className="min-h-11 text-destructive" aria-label={`ตรวจรายการที่จะลบ · ${item}`}>ตรวจและลบถาวร</Button>
    </DialogTrigger>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] overflow-y-auto overscroll-contain">
      <DialogHeader>
        <DialogTitle>ตรวจรายการที่จะลบ</DialogTitle>
        <DialogDescription className="wrap-anywhere">{trashKinds[kind]} · {item}</DialogDescription>
      </DialogHeader>
      {preview && <>
        <p className="rounded-lg border border-warning bg-warning-soft p-3 text-sm text-ink">การลบครั้งนี้รวมรายการที่เกี่ยวข้องแม้ยังอยู่นอกถังขยะ เมื่อลบแล้วจะกู้คืนไม่ได้</p>
        <dl className="divide-y divide-line rounded-lg border border-line px-3 text-sm">
          {preview.rows.map(({ label, count }) => <div key={label} className="flex justify-between gap-3 py-2">
            <dt className="wrap-anywhere">{label}</dt><dd className="shrink-0 tabular-nums">{count.toLocaleString("th-TH")} รายการ</dd>
          </div>)}
        </dl>
        {preview.files > 0 && <p className="text-sm text-muted">ไฟล์รูปที่จะลบ {preview.files.toLocaleString("th-TH")} ไฟล์</p>}
        {preview.detached > 0 && <p className="text-sm text-muted">ตัดการเชื่อมโยง {preview.detached.toLocaleString("th-TH")} จุด โดยเก็บรายการปลายทางไว้</p>}
      </>}
      {(pending || result?.message) && <p role="status" className="text-sm text-muted">
        {pending ? preview ? "กำลังลบข้อมูล…" : "กำลังตรวจรายการที่เกี่ยวข้อง…" : result?.message}
      </p>}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>{preview ? "ยกเลิก" : "ปิด"}</Button>
        {preview && <Button type="button" variant="destructive" disabled={pending} onClick={() => submit(preview.token)}>
          ยืนยันลบถาวร {count.toLocaleString("th-TH")} รายการ
        </Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function TrashFileCleanupButton() {
  const [pending, start] = useTransition();
  return <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => {
    try {
      const result = await retryTrashFilesAction();
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      toast.error("ตรวจผลการลบไฟล์ไม่ได้ กรุณาลองอีกครั้ง");
    }
  })}>{pending ? "กำลังลบไฟล์…" : "ลองลบไฟล์อีกครั้ง"}</Button>;
}

export function BulkTrashButton({ scope }: { scope: TrashScope }): React.ReactNode {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<BulkTrashResult | null>(null);
  const [pending, startTransition] = useTransition();
  const label = scope === "all" ? "ล้างถังขยะ" : "ลบทั้งหมวด";
  const title = scope === "all" ? "ล้างถังขยะทุกหมวด" : `ลบทั้งหมวด ${trashKinds[scope]}`;
  const preview = result?.preview;

  function submit(token?: string) {
    startTransition(async () => {
      try {
        setResult(await purgeTrashAction(scope, token));
      } catch {
        setResult({ ok: false, message: "ไม่ได้รับผลการดำเนินการ กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ" });
      }
    });
  }

  return <Dialog open={open} onOpenChange={(next) => {
    if (pending) return;
    setOpen(next);
    if (next) {
      setResult(null);
      submit();
    }
  }}>
    <DialogTrigger asChild><Button variant="outline" className="min-h-11 text-destructive">{label}</Button></DialogTrigger>
    <DialogContent showCloseButton={false} className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>รายการที่ลบแล้วจะกู้คืนไม่ได้ รายการที่มีข้อมูลอ้างอิงให้เปิดตรวจและยืนยันจากแถวนั้น</DialogDescription>
      </DialogHeader>
      {preview && <ul className="grid gap-2 rounded-xl bg-surface p-3 text-sm">
        {preview.groups.map(({ kind, count }) => (
          <li key={kind} className="flex justify-between gap-4"><span>{trashKinds[kind]}</span><span className="shrink-0 tabular-nums">{count.toLocaleString("th-TH")} รายการ</span></li>
        ))}
      </ul>}
      {result?.outcomes && (
        <ul aria-label="ผลลบแยกตามหมวด" className="divide-y divide-line rounded-xl border border-line px-3 text-sm">
          {result.outcomes.map(({ kind, removed, remaining }) => (
            <li key={kind} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="font-semibold text-ink-strong">{trashKinds[kind]}</span>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="tabular-nums text-muted">ลบแล้ว {removed.toLocaleString("th-TH")}</span>
                {remaining > 0 && (
                  <Link href={trashHref(kind)} onClick={() => setOpen(false)}
                    className="inline-flex min-h-10 items-center font-semibold text-brand-ink underline underline-offset-2">
                    ตรวจ {remaining.toLocaleString("th-TH")} รายการที่เหลือ
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div role="status" className={result?.ok ? "text-sm font-semibold text-ink" : "text-sm text-muted"}>
        {pending ? (preview ? "กำลังลบรายการ…" : "กำลังตรวจสอบถังขยะ…") : result?.message}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>{preview ? "ยกเลิก" : "ปิด"}</Button>
        {preview && <Button type="button" variant="destructive" disabled={pending} onClick={() => submit(preview.token)}>ยืนยันลบถาวร</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

export function AdminAccountDialog({ account }: { account?: { id: string; email: string } }): React.ReactNode {
  const [open, setOpen] = useState(false);
  const title = account ? "แก้ไขอีเมล" : "เพิ่มบัญชีแอดมิน";
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant={account ? "outline" : "default"} className="min-h-10">{title}</Button></DialogTrigger>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{account ? "ใช้อีเมลใหม่เพื่อเข้าสู่ระบบครั้งถัดไป" : "บัญชีนี้จะมีสิทธิ์ผู้ดูแลระบบ"}</DialogDescription>
      </DialogHeader>
      {open && <AdminAccountForm account={account} onSaved={() => setOpen(false)} />}
    </DialogContent>
  </Dialog>;
}

function AdminAccountForm({ account, onSaved }: { account?: { id: string; email: string }; onSaved: () => void }): React.ReactNode {
  const [state, submit, pending] = useActionState<ActionResult, FormData>(saveAdminAction, idleAction);
  useEffect(() => {
    if (state.ok) onSaved();
  }, [state.ok, onSaved]);
  return <form action={submit} className="space-y-4">
    {account && <input type="hidden" name="id" value={account.id} />}
    <div className="space-y-1">
      <Label htmlFor="managed-admin-email">อีเมล</Label>
      <Input id="managed-admin-email" name="email" type="email" autoComplete="off" defaultValue={account?.email} required maxLength={254} />
    </div>
    {!account && <div className="space-y-1">
      <Label htmlFor="managed-admin-password">รหัสผ่าน</Label>
      <Input id="managed-admin-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required />
      <p className="text-xs text-muted">อย่างน้อย 12 ตัวอักษร</p>
    </div>}
    {state.message && !state.ok && <p role="alert" className="text-sm text-destructive">{state.message}</p>}
    <DialogFooter><Button type="submit" disabled={pending}>{pending ? "กำลังบันทึก…" : "บันทึกบัญชี"}</Button></DialogFooter>
  </form>;
}
