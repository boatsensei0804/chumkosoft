"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ClockPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { createTeacherLateRequestAction } from "@/features/leave/actions";

export default function TeacherLateRequestDialog({ date, start, end, students, initiallyOpen }: {
  initiallyOpen: boolean; date: string; start: string; end: string; students: { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await createTeacherLateRequestAction(form);
      if (!result.ok) { setMessage(result.message); return; }
      toast.success(result.message);
      setOpen(false);
      router.push(`/dashboard/leave-requests?${new URLSearchParams({ date: String(form.get("date")), status: "pending" })}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => {
      if (pending) return;
      setOpen(next);
      if (next) setMessage("");
    }}>
      <DialogTrigger asChild><Button className="min-h-11"><ClockPlus aria-hidden="true" /> ยื่นขอมาสายแทน</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>ยื่นขอมาสายแทนนักเรียน</DialogTitle>
          <DialogDescription>คำขอจะเข้ารอพิจารณา เวลาที่สแกนเข้าโรงเรียนจริงจะยังแสดงตามบันทึก</DialogDescription>
        </DialogHeader>
        {open && <form onSubmit={submit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="staff-late-student">นักเรียน</Label>
            <NativeSelect id="staff-late-student" name="studentId" required defaultValue="" disabled={pending} className="min-h-11">
              <option value="">เลือกจากห้องที่คุณดูแล</option>
              {students.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </NativeSelect>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="staff-late-date">วันที่ขอมาสาย</Label>
              <Input id="staff-late-date" name="date" type="date" required min={start} max={end} defaultValue={date >= start && date <= end ? date : start} disabled={pending} className="min-h-11" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="staff-late-time">เวลาที่คาดว่าจะถึง</Label>
              <Input id="staff-late-time" name="time" type="time" required disabled={pending} className="min-h-11" />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="staff-late-reason">เหตุผล</Label>
            <Textarea id="staff-late-reason" name="reason" required minLength={3} maxLength={500} disabled={pending} />
          </div>
          {message && <p role="alert" className="text-sm text-danger">{message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>ยกเลิก</Button>
            <Button type="submit" disabled={pending}>{pending ? "กำลังยื่นคำขอ…" : "ส่งคำขอ"}</Button>
          </DialogFooter>
        </form>}
      </DialogContent>
    </Dialog>
  );
}
