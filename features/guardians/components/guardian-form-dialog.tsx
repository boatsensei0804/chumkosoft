"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { saveGuardianAction } from "@/features/guardians/actions";
import { idleAction } from "@/types/form";
import { GUARDIAN_RELATIONS, BLOOD_TYPES } from "@/features/students/constants";
import type { GuardianRow } from "@/features/guardians/types";

type GuardianFormRecord = Pick<GuardianRow, "id" | "fullName" | "relation" | "phone" | "prefix" | "nationalId" | "occupation" | "monthlyIncome" | "bloodType">;

export default function GuardianFormDialog({ studentId, studentName, guardian = null }: {
  studentId: string; studentName: string; guardian?: GuardianFormRecord | null;
}): React.ReactNode {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {guardian ? (
          <Button type="button" variant="outline" size="sm" className="min-h-11" aria-label={`แก้ไขผู้ปกครอง ${guardian.fullName}`}>
            <Pencil aria-hidden="true" /> แก้ไข
          </Button>
        ) : (
          <Button type="button" className="min-h-11"><Plus aria-hidden="true" /> เพิ่มผู้ปกครอง</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        {open && <Body studentId={studentId} studentName={studentName} guardian={guardian}
          onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ studentId, studentName, guardian, onClose }: {
  studentId: string; studentName: string; guardian: GuardianFormRecord | null; onClose: () => void;
}): React.ReactNode {
  const [state, formAction, pending] = useActionState(saveGuardianAction, idleAction);
  const isEdit = guardian !== null;
  const err = state.fieldErrors ?? {};
  const legacyRelation = guardian?.relation && !GUARDIAN_RELATIONS.some((relation) => relation === guardian.relation)
    ? guardian.relation
    : null;
  const legacyBloodType = guardian?.bloodType && !BLOOD_TYPES.some((bloodType) => bloodType === guardian.bloodType)
    ? guardian.bloodType
    : null;

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;

    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  useEffect(() => {
    if (state.ok) {
      toast.success(state.message ?? "บันทึกผู้ปกครองเรียบร้อย");
      onClose();
    }
  }, [state.ok, state.message, onClose]);

  return (
    <form onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{isEdit ? "แก้ไขผู้ปกครอง" : "เพิ่มผู้ปกครอง"}</DialogTitle>
        <DialogDescription>นักเรียน {studentName}</DialogDescription>
      </DialogHeader>

      {guardian ? <input type="hidden" name="id" value={guardian.id} /> : <input type="hidden" name="studentId" value={studentId} />}

      {state.message && !state.ok && (
        <p role="alert" className="mt-3 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.message}</p>
      )}

      <div className="flex flex-col gap-4 py-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[110px_1fr]">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-prefix">คำนำหน้า</Label>
            <Input id="guardian-prefix" name="prefix" defaultValue={guardian?.prefix ?? ""} disabled={pending} aria-describedby={err.prefix ? "guardian-error-prefix" : undefined} aria-invalid={Boolean(err.prefix)} placeholder="นาย / นาง" />
            {err.prefix && <p id="guardian-error-prefix" className="text-xs text-destructive">{err.prefix}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-fullname">ชื่อ-นามสกุลผู้ปกครอง</Label>
            <Input id="guardian-fullname" name="fullName" defaultValue={guardian?.fullName ?? ""} disabled={pending} aria-describedby={err.fullName ? "guardian-error-fullName" : undefined} required autoFocus aria-invalid={Boolean(err.fullName)} />
            {err.fullName && <p id="guardian-error-fullName" className="text-xs text-destructive">{err.fullName}</p>}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="guardian-relation">ความสัมพันธ์</Label>
          <NativeSelect id="guardian-relation" name="relation" defaultValue={guardian?.relation ?? ""} disabled={pending} aria-describedby={err.relation ? "guardian-error-relation" : undefined} required invalid={Boolean(err.relation)}>
            <option value="">เลือกความสัมพันธ์…</option>
            {legacyRelation && <option value={legacyRelation}>{legacyRelation}</option>}
            {GUARDIAN_RELATIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </NativeSelect>
          {err.relation && <p id="guardian-error-relation" className="text-xs text-destructive">{err.relation}</p>}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-nid">เลขบัตรประชาชน</Label>
            <Input id="guardian-nid" name="nationalId" defaultValue={guardian?.nationalId ?? ""} disabled={pending} aria-describedby={err.nationalId ? "guardian-error-nationalId" : undefined} aria-invalid={Boolean(err.nationalId)} placeholder="13 หลัก" inputMode="numeric" maxLength={17} />
            {err.nationalId && <p id="guardian-error-nationalId" className="text-xs text-destructive">{err.nationalId}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-blood">กรุ๊ปเลือด</Label>
            <NativeSelect id="guardian-blood" name="bloodType" defaultValue={guardian?.bloodType ?? ""} disabled={pending} aria-describedby={err.bloodType ? "guardian-error-bloodType" : undefined} invalid={Boolean(err.bloodType)}>
              <option value="">ไม่ระบุ</option>
              {legacyBloodType && <option value={legacyBloodType}>{legacyBloodType}</option>}
              {BLOOD_TYPES.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </NativeSelect>
            {err.bloodType && <p id="guardian-error-bloodType" className="text-xs text-destructive">{err.bloodType}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-occupation">อาชีพ</Label>
            <Input id="guardian-occupation" name="occupation" defaultValue={guardian?.occupation ?? ""} disabled={pending} aria-describedby={err.occupation ? "guardian-error-occupation" : undefined} aria-invalid={Boolean(err.occupation)} />
            {err.occupation && <p id="guardian-error-occupation" className="text-xs text-destructive">{err.occupation}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="guardian-income">รายได้ต่อเดือน (บาท)</Label>
            <Input id="guardian-income" name="monthlyIncome" defaultValue={guardian?.monthlyIncome ?? ""} disabled={pending} aria-describedby={err.monthlyIncome ? "guardian-error-monthlyIncome" : undefined} aria-invalid={Boolean(err.monthlyIncome)} inputMode="numeric" />
            {err.monthlyIncome && <p id="guardian-error-monthlyIncome" className="text-xs text-destructive">{err.monthlyIncome}</p>}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="guardian-phone">เบอร์โทร</Label>
          <Input id="guardian-phone" name="phone" defaultValue={guardian?.phone ?? ""} disabled={pending} aria-describedby={err.phone ? "guardian-error-phone" : undefined} aria-invalid={Boolean(err.phone)} />
          {err.phone && <p id="guardian-error-phone" className="text-xs text-destructive">{err.phone}</p>}
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
          ยกเลิก
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "กำลังบันทึก…" : isEdit ? "บันทึก" : "เพิ่มผู้ปกครอง"}
        </Button>
      </DialogFooter>
    </form>
  );
}
