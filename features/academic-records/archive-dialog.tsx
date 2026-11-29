"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { archiveAcademicRecordAction } from "./actions";
import type { AcademicArchiveResult, AcademicRecordKind } from "./types";

export default function AcademicArchiveDialog({ kind, id, label, relatedOnly = false, onClose, onArchived }: {
  kind: AcademicRecordKind;
  id: string;
  label: string;
  relatedOnly?: boolean;
  onClose: () => void;
  onArchived?: () => void;
}): React.ReactNode {
  const [result, setResult] = useState<AcademicArchiveResult | null>(null);
  const [pending, startTransition] = useTransition();
  const preview = result?.preview;

  useEffect(() => {
    let active = true;
    archiveAcademicRecordAction(kind, id)
      .then((response) => { if (active) setResult(response); })
      .catch(() => { if (active) setResult({ ok: false, message: "โหลดรายการที่เกี่ยวข้องไม่สำเร็จ กรุณาลองใหม่" }); });
    return () => { active = false; };
  }, [kind, id]);

  function confirm(token: string) {
    startTransition(async () => {
      try {
        const response = await archiveAcademicRecordAction(kind, id, token);
        if (response.ok) {
          toast.success(response.message);
          onArchived?.();
          onClose();
        } else {
          setResult(response);
        }
      } catch {
        setResult({ ok: false, message: "ไม่ได้รับผลการดำเนินการ กรุณาโหลดหน้าใหม่เพื่อตรวจสอบ" });
      }
    });
  }

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !pending) onClose(); }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{relatedOnly ? "ย้ายรายการที่เกี่ยวข้องไปถังขยะ" : "ย้ายไปถังขยะ"}</DialogTitle>
          <DialogDescription>รายการ “{label}” รวมข้อมูลที่ผูกไว้จากทุกภาคเรียน</DialogDescription>
        </DialogHeader>
        {preview && (
          <>
            <dl className="space-y-2 rounded-xl bg-surface p-4 text-sm text-ink">
              <div className="flex justify-between gap-3"><dt>รายการเปิดสอน</dt><dd>{preview.offerings.toLocaleString("th-TH")} รายการ</dd></div>
              <div className="flex justify-between gap-3"><dt>คาบในตารางสอน</dt><dd>{preview.slots.toLocaleString("th-TH")} คาบ</dd></div>
              {kind === "classroom" && <div className="flex justify-between gap-3"><dt>การลงทะเบียนเรียน</dt><dd>{preview.enrollments.toLocaleString("th-TH")} รายการ</dd></div>}
            </dl>
            {preview.terms.length > 0 && (
              <details className="text-sm text-ink">
                <summary className="w-fit cursor-pointer rounded-sm font-semibold text-brand-ink focus-visible:outline-2 focus-visible:outline-brand">ดูจำนวนแยกตามภาคเรียน</summary>
                <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
                  {preview.terms.map((term) => (
                    <li key={term.id} className="wrap-anywhere border-t border-line pt-2">
                      <strong>{term.name}</strong>
                      <p className="text-muted">{[
                        term.offerings > 0 && `เปิดสอน ${term.offerings} รายการ`,
                        term.slots > 0 && `ตารางสอน ${term.slots} คาบ`,
                        term.enrollments > 0 && `ลงทะเบียน ${term.enrollments} รายการ`,
                      ].filter(Boolean).join(" · ")}</p>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <p className="text-sm text-muted">รายการที่ย้ายจะออกจากตารางสอนและรายการใช้งาน ระบบจะเก็บประวัติเช็กชื่อ คะแนน และคำขอลาไว้</p>
          </>
        )}
        <p role="status" className="text-sm text-muted">{result ? result.message : "กำลังตรวจสอบรายการที่เกี่ยวข้อง…"}</p>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={pending}>{preview ? "ยกเลิก" : "ปิด"}</Button>
          {preview && <Button type="button" variant="destructive" disabled={pending} onClick={() => confirm(preview.token)}>
            {pending ? "กำลังย้าย…" : "ยืนยันย้ายไปถังขยะ"}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
