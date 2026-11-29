"use client";

import { useEffect, useState, useTransition } from "react";
import { ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { VerificationSessionView } from "@/features/faces/services/zkteco-verification";
import { readAdmsVerificationAction, startAdmsVerificationAction, stopAdmsVerificationAction } from "./actions";

const outcomes: Record<string, string> = {
  matched: "ตรงกับนักเรียนที่เลือก", mismatch: "ตรงกับรหัสนักเรียนคนอื่น",
  missing: "ไม่พบรหัสในทะเบียน", ambiguous: "รหัสตรงกับหลายรายการ", unsupported: "เครื่องไม่ระบุวิธีที่ยืนยันได้",
};

export default function LiveVerificationDialog({ deviceId, deviceName }: { deviceId: string; deviceName: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild><Button variant="outline" className="min-h-11"><ScanFace aria-hidden="true" /> ทดสอบจากเครื่อง</Button></DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="leading-snug">ทดสอบ User ID จากเครื่อง</DialogTitle>
          <DialogDescription>{deviceName} · ทดสอบได้ทั้งใบหน้าและลายนิ้วมือ</DialogDescription>
        </DialogHeader>
        <VerificationForm deviceId={deviceId} />
      </DialogContent>
    </Dialog>
  );
}

function VerificationForm({ deviceId }: { deviceId: string }) {
  const [loaded, setLoaded] = useState(false);
  const [code, setCode] = useState("");
  const [session, setSession] = useState<VerificationSessionView | null>(null);
  const [message, setMessage] = useState("");
  const [now, setNow] = useState(Date.now);
  const [pending, run] = useTransition();
  const seconds = session ? Math.max(0, Math.ceil((new Date(session.endsAt).getTime() - now) / 1000)) : 0;
  const ready = session && now >= new Date(session.startedAt).getTime();

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    async function refresh() {
      try {
        const next = await readAdmsVerificationAction(deviceId);
        if (!cancelled) { setSession(next); setLoaded(true); }
      } catch {
        if (!cancelled) setMessage("อ่านผลทดสอบไม่ได้ ระบบกำลังลองใหม่");
      } finally {
        if (!cancelled) timer = window.setTimeout(refresh, 2000);
      }
    }
    void refresh();
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [deviceId]);

  return <div className="space-y-4">
    <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">เริ่มเมื่อจุดสแกนว่างและเครื่องส่งรายการค้างหมดแล้ว ช่วงทดสอบสงวนเครื่องนี้ไว้สูงสุด 2 นาที ผลในช่วงนั้นไม่ลงเวลาเข้า–ออกหรือส่ง LINE</p>
    {message && <p role="status" className="text-sm text-warning">{message}</p>}
    {!loaded ? <p className="text-sm text-muted">กำลังตรวจสถานะเครื่อง…</p> : seconds > 0 && session ? (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-brand-soft p-3">
        <div>
          <p className="font-semibold text-brand-ink">{session.expectedName} · {session.expectedCode}</p>
          <p className="text-sm text-muted">{ready ? "สแกนที่เครื่องได้เลย" : "กำลังเตรียมรอบทดสอบ"} · เหลือ {seconds} วินาที</p>
        </div>
        <Button variant="outline" disabled={pending} onClick={() => run(async () => {
          setMessage("");
          try { setSession(await stopAdmsVerificationAction(deviceId, session.id)); }
          catch { setMessage("หยุดรอบทดสอบไม่สำเร็จ กรุณาลองใหม่"); }
        })}>จบการทดสอบ</Button>
      </div>
    ) : (
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
        event.preventDefault();
        setMessage("");
        run(async () => {
          try {
            const result = await startAdmsVerificationAction(deviceId, code);
            if (result.ok) { setSession(result.session); setNow(Date.now()); }
            else setMessage(result.message);
          } catch { setMessage("เริ่มทดสอบไม่สำเร็จ กรุณาลองใหม่"); }
        });
      }}>
        <label className="grid flex-1 gap-1.5 text-sm font-medium">รหัสนักเรียนที่ต้องการทดสอบ
          <Input type="text" inputMode="numeric" placeholder="เช่น 006902" value={code} onChange={(event) => setCode(event.target.value)} required maxLength={10} />
        </label>
        <Button type="submit" className="min-h-11" disabled={pending || !code.trim()}>เริ่มทดสอบ</Button>
      </form>
    )}
    {session && <section aria-label="ผลทดสอบจากเครื่อง" className="overflow-hidden rounded-xl border border-line">
      <h3 className="border-b border-line bg-surface px-3 py-2 text-sm font-semibold">ผลจากเครื่อง · {session.expectedCode}</h3>
      {session.observations.length ? <ul className="max-h-56 divide-y divide-line overflow-y-auto">
        {session.observations.map((scan, index) => (
          <li key={index} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 text-sm">
            <span>{scan.method === "face" ? "ใบหน้า" : scan.method === "fingerprint" ? "ลายนิ้วมือ" : "วิธีอื่น"} · User ID <strong>{scan.userId}</strong></span>
            <span className={scan.outcome === "matched" ? "font-semibold text-success" : "text-warning"}>
              {outcomes[scan.outcome] ?? scan.outcome}{scan.outcome === "mismatch" && scan.matchedCode ? ` · ${scan.matchedCode}` : ""}
            </span>
          </li>
        ))}
      </ul> : <p className="p-3 text-sm text-muted">{seconds > 0 ? "ยังไม่ได้รับผลจากเครื่อง" : "รอบนี้ยังไม่มีผลสแกนที่เครื่องส่งมา"}</p>}
    </section>}
    {seconds > 0 && <p className="text-xs text-muted">หากปิดหน้าต่างนี้โดยไม่กดจบ เครื่องจะกลับมาเช็กชื่อปกติเมื่อหมดเวลา</p>}
  </div>;
}
