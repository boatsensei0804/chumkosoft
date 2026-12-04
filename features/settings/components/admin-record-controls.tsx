"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import AcademicArchiveDialog from "@/features/academic-records/archive-dialog";
import { isAcademicRecordKind } from "@/features/academic-records/types";
import { idleAction, type ActionResult } from "@/types/form";
import { trashHref, trashKinds, type AdminChange, type TrashKind, type TrashScope } from "../admin-records";
import type { BulkTrashResult, PurgeResult } from "../services/admin-records-service";
import { archiveStudentTrashLinksAction, changeAdminAction, listRelatedTrashAction, purgeRecordAction, purgeTrashAction, saveAdminAction } from "../admin-records-actions";

type RecordOperation = { change: AdminChange } | { purge: TrashKind };

const captions: Record<AdminChange, string> = {
  enable: "เปิดใช้งาน", disable: "ปิดใช้งาน", archive: "ย้ายไปถังขยะ", restore: "กู้บัญชี",
};

export function RecordActionButton({ operation, id, item, onRemoved }: { operation: RecordOperation; id: string; item: string; onRemoved?: () => void }): React.ReactNode {
  const [confirmation, setConfirmation] = useState<"single" | "related" | null>(null);
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<PurgeResult | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const references = failure?.references ?? [];
  const related = failure?.related;
  const purge = "purge" in operation;
  const destructive = purge || ("change" in operation && operation.change === "archive");
  const label = purge ? "ลบถาวร" : captions[operation.change];
  const includingRelated = confirmation === "related" && related;
  const confirmLabel = includingRelated ? "ลบถาวรพร้อมรายการที่เกี่ยวข้อง" : label;
  const message = includingRelated
    ? "guardians" in includingRelated
      ? `ลบ “${item}” พร้อม${[
        includingRelated.enrollments > 0 && `การลงทะเบียนเรียนในถังขยะ ${includingRelated.enrollments} รายการ`,
        includingRelated.guardians > 0 && `ข้อมูลผู้ปกครองในถังขยะ ${includingRelated.guardians} รายการ`,
      ].filter(Boolean).join(" และ")} ทั้งชุดจะกู้คืนไม่ได้`
      : `ลบ “${item}” พร้อม${[
        includingRelated.offerings > 0 && `รายการเปิดสอน ${includingRelated.offerings} รายการ`,
        includingRelated.slots > 0 && `คาบสอน ${includingRelated.slots} คาบ`,
        (includingRelated.enrollments ?? 0) > 0 && `การลงทะเบียนเรียน ${includingRelated.enrollments} รายการ`,
      ].filter(Boolean).join(" และ")} ในถังขยะ ทั้งชุดจะกู้คืนไม่ได้`
    : purge
    ? `ลบ “${item}” ออกจากระบบถาวร รายการที่ลบแล้วจะกู้คืนไม่ได้`
    : `${label}บัญชี ${item}${operation.change === "restore" ? " บัญชีจะยังปิดใช้งานหลังการกู้คืน" : ""}`;

  function confirm(): void {
    startTransition(async () => {
      let result: PurgeResult;
      try {
        result = "purge" in operation
          ? await purgeRecordAction(operation.purge, id, includingRelated ? includingRelated.token : undefined)
          : await changeAdminAction(id, operation.change);
      } catch {
        result = { ok: false, message: "ไม่ได้รับผลการดำเนินการ กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ" };
      }
      setFailure(purge && !result.ok ? result : null);
      if (result.ok) {
        toast.success(result.message);
        if (purge) onRemoved?.();
      }
      else if (!purge) toast.error(result.message ?? "ดำเนินการไม่สำเร็จ");
      setConfirmation(purge && result.related ? "related" : null);
    });
  }

  return <>
    <Button variant={destructive ? "destructive" : "outline"} className="min-h-10" disabled={pending} onClick={() => setConfirmation("single")}>{label}</Button>
    <ConfirmDialog open={confirmation !== null} title={confirmLabel} message={message} pending={pending} destructive={destructive}
      confirmLabel={confirmLabel} onClose={() => setConfirmation(null)} onConfirm={confirm} />
    {purge && failure && (
      <div role="alert" className="w-full rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <p className="font-semibold">{failure.message ?? "ดำเนินการไม่สำเร็จ"}</p>
        {references.length > 0 && <ul className="mt-1 space-y-1">
          {references.map(({ label, count, archived, trashKind }) => (
            <li key={label}>
              {label} {count.toLocaleString("th-TH")} รายการ
              {archived !== undefined && <> · ยังอยู่นอกถังขยะ {(count - archived).toLocaleString("th-TH")} รายการ</>}
              {trashKind && (archived ?? 0) > 0 && (
                <RelatedTrashList kind={trashKind} parent={`${operation.purge}:${id}`} />
              )}
            </li>
          ))}
        </ul>}
        {related && <Button size="sm" variant="destructive" className="mt-3 h-auto min-h-10 whitespace-normal"
          disabled={pending} onClick={() => setConfirmation("related")}>
          ตรวจสอบและยืนยันลบพร้อมรายการที่เกี่ยวข้อง
        </Button>}
        {operation.purge === "student" && references.some(ref => ref.archived !== undefined && ref.count > ref.archived) && (
          <StudentRelatedArchiveButton id={id} onArchived={() => setFailure(null)} />
        )}
        {!related && isAcademicRecordKind(operation.purge) && references.some(({ trashKind }) => trashKind) && (
          <Button size="sm" variant="outline" className="mt-3 h-auto min-h-10 whitespace-normal" onClick={() => setArchiveOpen(true)}>
            ย้ายรายการที่เกี่ยวข้องไปถังขยะ
          </Button>
        )}
      </div>
    )}
    {archiveOpen && purge && isAcademicRecordKind(operation.purge) && (
      <AcademicArchiveDialog kind={operation.purge} id={id} label={item} relatedOnly
        onClose={() => setArchiveOpen(false)} onArchived={() => setFailure(null)} />
    )}
  </>;
}

function StudentRelatedArchiveButton({ id, onArchived }: { id: string; onArchived: () => void }) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof archiveStudentTrashLinksAction>> | null>(null);
  const [pending, start] = useTransition();
  const preview = result?.preview;

  function submit(token?: string) {
    start(async () => {
      try {
        const next = await archiveStudentTrashLinksAction(id, token);
        setResult(next);
        if (next.ok) {
          toast.success(next.message);
          setOpen(false);
          onArchived();
        }
      } catch {
        setResult({ ok: false, message: "ดำเนินการไม่สำเร็จ กรุณาโหลดหน้าใหม่แล้วตรวจอีกครั้ง" });
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="mt-3 min-h-10"
          onClick={() => { setResult(null); submit(); }}>ย้ายข้อมูลที่เกี่ยวข้องลงถังขยะ</Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>ย้ายข้อมูลที่เกี่ยวข้องลงถังขยะ</DialogTitle>
          <DialogDescription>ย้ายรายการผู้ปกครองและการลงทะเบียนที่ไม่มีประวัติอ้างอิงของนักเรียนคนนี้</DialogDescription>
        </DialogHeader>
        {preview && <p className="rounded-lg bg-surface p-3 text-sm">ผู้ปกครอง {preview.guardians} รายการ · การลงทะเบียน {preview.enrollments} รายการ</p>}
        <p role="status" className="text-sm text-muted">{pending ? "กำลังดำเนินการ…" : result?.message}</p>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={() => setOpen(false)}>ปิด</Button>
          {preview && <Button type="button" disabled={pending} onClick={() => submit(preview.token)}>ยืนยันย้ายลงถังขยะ</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RelatedTrashList({ kind, parent }: { kind: TrashKind; parent: string }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Awaited<ReturnType<typeof listRelatedTrashAction>>>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  function load(target: number) {
    setError("");
    start(async () => {
      try {
        const next = await listRelatedTrashAction(kind, parent, target);
        if (!next) throw new Error("Related trash unavailable");
        setResult(next);
        setPage(target);
      } catch {
        setError("เปิดรายการที่เกี่ยวข้องไม่ได้ กรุณาลองอีกครั้ง");
      }
    });
  }

  return (
    <div className="mt-1">
      <Button type="button" variant="outline" size="sm" className="min-h-10" aria-expanded={open}
        onClick={() => { setOpen(!open); if (!open) load(1); }}>
        {open ? "ซ่อนรายการในถังขยะ" : "เปิดรายการและลบตรงนี้"}
      </Button>
      {open && (
        <div className="mt-2 rounded-lg border border-line bg-card p-3 text-ink">
          {pending && <p role="status" className="text-muted">กำลังโหลดรายการ…</p>}
          {error && <div role="alert"><p>{error}</p><Button type="button" variant="ghost" onClick={() => load(page)}>ลองใหม่</Button></div>}
          {!pending && !error && result && (
            <>
              {result.rows.length ? (
                <ul className="divide-y divide-line">
                  {result.rows.map(row => (
                    <li key={row.id} className="flex flex-wrap items-start gap-2 py-2">
                      <span className="min-w-0 flex-1 wrap-anywhere">{row.label}</span>
                      <RecordActionButton operation={{ purge: kind }} id={row.id} item={row.label} onRemoved={() => load(page)} />
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted">ไม่มีรายการที่เกี่ยวข้องในหน้านี้</p>}
              {(page > 1 || result.hasNext) && <div className="mt-2 flex gap-2">
                {page > 1 && <Button type="button" variant="outline" onClick={() => load(page - 1)}>ก่อนหน้า</Button>}
                {result.hasNext && <Button type="button" variant="outline" onClick={() => load(page + 1)}>ถัดไป</Button>}
              </div>}
            </>
          )}
        </div>
      )}
    </div>
  );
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
        <DialogDescription>รายการที่ลบแล้วจะกู้คืนไม่ได้ ระบบจะเก็บรายการที่ยังเชื่อมกับข้อมูลที่ต้องรักษาไว้</DialogDescription>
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
