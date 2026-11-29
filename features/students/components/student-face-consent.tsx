"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ShieldMinus } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import SemanticStatusBadge from "@/components/ui/semantic-status-badge";
import { setFaceConsentAction } from "@/features/faces/actions";

export default function StudentFaceConsent({
  studentId,
  studentName,
  granted,
  recordedAt,
}: {
  studentId: string;
  studentName: string;
  granted: boolean;
  recordedAt: string | null;
}): React.ReactNode {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const actionLabel = granted ? "ถอนความยินยอม" : "บันทึกความยินยอม";

  function saveConsent(): void {
    startTransition(async () => {
      const result = await setFaceConsentAction(studentId, !granted);
      setConfirming(false);
      if (result.ok) {
        toast.success(result.message ?? "บันทึกสถานะความยินยอมแล้ว");
        router.refresh();
      } else {
        toast.error(result.message ?? "บันทึกความยินยอมไม่สำเร็จ");
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="space-y-1.5">
        <SemanticStatusBadge tone={granted ? "success" : "neutral"}>
          {granted ? "ได้รับความยินยอมแล้ว" : "ยังไม่มีความยินยอม"}
        </SemanticStatusBadge>
        {granted && recordedAt && <p className="text-sm text-muted">บันทึกเมื่อ {recordedAt}</p>}
      </div>
      <AlertDialog open={confirming} onOpenChange={(open) => { if (!pending) setConfirming(open); }}>
        <AlertDialogTrigger asChild>
          <Button type="button" variant={granted ? "outline" : "default"} className="min-h-11" disabled={pending}>
            {granted ? <ShieldMinus aria-hidden="true" /> : <ShieldCheck aria-hidden="true" />}
            {actionLabel}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{actionLabel}</AlertDialogTitle>
            <AlertDialogDescription>
              {granted
                ? `ยืนยันว่าผู้ปกครองของ ${studentName} ถอนความยินยอมเกี่ยวกับข้อมูลใบหน้าแล้ว`
                : `ยืนยันว่าได้รับความยินยอมจากผู้ปกครองของ ${studentName} สำหรับข้อมูลใบหน้าแล้ว`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending} className="min-h-11">ยกเลิก</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              className="min-h-11"
              onClick={(event) => {
                event.preventDefault();
                saveConsent();
              }}
            >
              {pending ? "กำลังบันทึก…" : actionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
