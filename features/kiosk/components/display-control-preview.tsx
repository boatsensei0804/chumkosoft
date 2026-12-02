"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import Mascot from "@/components/ui/mascot";
import { setScannerDisplayOverride } from "@/app/scanner-devices/actions";

import { reportWindows } from "@/features/kiosk/report-schedule";
import type { ScanSettingView } from "@/features/kiosk/types";

const choices = [
  { mode: "AUTO", label: "ตามตาราง" },
  { mode: "ON", label: "เปิดจอ" },
  { mode: "REPORT", label: "รายงานเข้า–ออก" },
  { mode: "OFF", label: "พักจอ" },
] as const;
type Mode = typeof choices[number]["mode"];
type Scene = "open" | "rest" | "scan";

export default function DisplayControlPreview({ id, name, current, scheduled, on, off, hasSlides, showName, showTime, scanTime }: {
  id: string; name: string; current: string; scheduled: boolean; on: string; off: string;
  scanTime: ScanSettingView;
  hasSlides: boolean; showName: boolean; showTime: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [scene, setScene] = useState<Scene>("open");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const dark = mode === "OFF" || scene === "rest";
  const label = choices.find(choice => choice.mode === mode)?.label;

  function apply() {
    if (!mode) return;
    const data = new FormData();
    data.set("deviceId", id);
    data.set("mode", mode);
    start(async () => {
      try {
        await setScannerDisplayOverride(data);
        setMessage("บันทึกคำสั่งแล้ว จอจะรับค่าเมื่อออนไลน์");
      } catch {
        setMessage("บันทึกคำสั่งไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    });
  }

  return <section aria-label="ควบคุมหน้าจอ" className="mt-4 rounded-xl border border-line bg-surface p-4">
    <h4 className="font-semibold">ควบคุมหน้าจอ · โหมดปัจจุบัน {choices.find(choice => choice.mode === current)?.label}</h4>
    <p className="mt-1 text-sm text-muted">เลือกปุ่มเพื่อดูตัวอย่างก่อนใช้กับทีวี</p>
    <div className="mt-3 flex flex-wrap gap-2">
      {choices.map(choice => <Button key={choice.mode} type="button" disabled={pending} aria-pressed={mode === choice.mode}
        variant={mode === choice.mode ? "default" : "outline"} onClick={() => { setMode(choice.mode); setScene("open"); setMessage(""); }}>
        {choice.label}
      </Button>)}
    </div>
    {mode && <div className="mt-4 space-y-3">
      <p className="text-sm font-semibold">ตัวอย่างจอทีวี · {label}</p>
      {mode === "REPORT" && <p className="text-sm text-muted">รายงานค้างเวลา {reportWindows(scanTime).map(({ start, end }) => `${start}–${end}`).join(" และ ")} น. นอกช่วงนี้ทีวีแสดงเวลารอบถัดไป</p>}
      {mode === "AUTO" && <p className="text-sm text-muted">{scheduled ? `ช่วงเปิดจอ ${on}–${off} น. นอกช่วงนี้จอจะพัก` : "เครื่องนี้ยังไม่เปิดใช้ตาราง จอจะเปิดตลอดวัน"}</p>}
      {mode !== "OFF" && <div className="flex flex-wrap gap-2">
        {([{ value: "open", text: "ระหว่างรอสแกน" }, ...(mode === "AUTO" && scheduled ? [{ value: "rest", text: "ช่วงพักตามตาราง" }] : []),
          { value: "scan", text: "เมื่อมีคนสแกน" }] as { value: Scene; text: string }[]).map(item => <Button key={item.value} type="button" variant="outline"
          aria-pressed={scene === item.value} className="aria-pressed:border-brand aria-pressed:bg-brand-soft" onClick={() => setScene(item.value)}>{item.text}</Button>)}
      </div>}
      <figure className="max-w-lg">
        <div aria-label={dark ? "ตัวอย่างจอดำ" : "ตัวอย่างจอสแกน"} className={`flex aspect-video flex-col overflow-hidden rounded-xl border-4 border-slate-800 ${dark ? "bg-black" : "bg-brand-softer"}`}>
          {!dark && <>
            <div className="bg-nav-surface px-3 py-2 text-xs font-semibold text-nav-ink">{name}</div>
            <div className="flex flex-1 items-center justify-center gap-3 px-3">
              <Mascot pose={scene === "scan" ? "success" : "scan"} size={80} decorative />
              <div>{scene === "scan" && <p className="text-xs text-success">บันทึกเข้าโรงเรียนแล้ว</p>}
                <strong>{scene === "scan" ? showName ? "มะลิ ตัวอย่าง" : "สแกนสำเร็จ" : mode === "REPORT" ? "รายงานเข้า–ออกโรงเรียนวันนี้" : hasSlides ? "ภาพประกาศตัวอย่าง" : "พร้อมสแกนแล้ว"}</strong>
                {scene === "scan" && showTime && <p>07:45 น.</p>}
              </div>
            </div>
          </>}
        </div>
        <figcaption className="mt-2 text-xs text-muted">{mode === "OFF" ? "จอจะแสดงสีดำ เครื่องยังบันทึกการสแกนได้" : dark ? "จอดำระหว่างพัก เมื่อมีผลสแกนใหม่จะแสดงผลชั่วครู่" : "ภาพจำลองด้วยข้อมูลสมมติ"}</figcaption>
      </figure>
      <Button type="button" onClick={apply} disabled={pending}>{pending ? "กำลังบันทึก…" : `ใช้โหมด “${label}” กับจอจริง`}</Button>
    </div>}
    <p role="status" className="mt-2 text-sm">{message}</p>
  </section>;
}
