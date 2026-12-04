"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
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
type Scene = "open" | "rest" | "entry" | "exit" | "waiting";

export default function DisplayControlPreview({ id, name, current, scheduled, on, off, slideIds, showName, showTime, scanTime }: {
  id: string; name: string; current: string; scheduled: boolean; on: string; off: string;
  scanTime: ScanSettingView;
  slideIds: string[]; showName: boolean; showTime: boolean;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [scene, setScene] = useState<Scene>("open");
  const [slideIndex, setSlideIndex] = useState(0);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const dark = mode === "OFF" || scene === "rest";
  const result = scene === "entry" || scene === "exit";
  const slideId = slideIds.length > 0 && scene === "open" && mode !== "OFF" && mode !== "REPORT" ? slideIds[slideIndex % slideIds.length] : undefined;
  const scenes: { value: Scene; text: string }[] = mode === "REPORT"
    ? [{ value: "entry", text: "เข้าโรงเรียน" }, { value: "exit", text: "ออกโรงเรียน" }, { value: "waiting", text: "นอกรอบรายงาน" }]
    : [
      { value: "open", text: "ระหว่างรอสแกน" },
      ...(mode === "AUTO" && scheduled ? [{ value: "rest" as const, text: "ช่วงพักตามตาราง" }] : []),
      { value: "entry", text: "เข้าโรงเรียน" },
      { value: "exit", text: "ออกโรงเรียน" },
    ];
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
        variant="outline" className="min-h-11 aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-ink" onClick={() => { setMode(choice.mode); setScene(choice.mode === "REPORT" ? "entry" : "open"); setSlideIndex(0); setMessage(""); }}>
        {choice.label}
      </Button>)}
    </div>
    {mode && <div className="mt-4 space-y-3">
      <p className="text-sm font-semibold">ตัวอย่างจอทีวี · {label}</p>
      {mode === "REPORT" && <p className="text-sm text-muted">รายงานค้างเวลา {reportWindows(scanTime).map(({ start, end }) => `${start}–${end}`).join(" และ ")} น. นอกช่วงนี้ทีวีแสดงเวลารอบถัดไป</p>}
      {mode === "AUTO" && <p className="text-sm text-muted">{scheduled ? `ช่วงเปิดจอ ${on}–${off} น. นอกช่วงนี้จอจะพัก` : "เครื่องนี้ยังไม่เปิดใช้ตาราง จอจะเปิดตลอดวัน"}</p>}
      {mode !== "OFF" && <div className="flex flex-wrap gap-2">
        {scenes.map(item => <Button key={item.value} type="button" variant="outline" size="sm"
          aria-pressed={scene === item.value} className="min-h-11 aria-pressed:border-brand aria-pressed:bg-brand-soft" onClick={() => setScene(item.value)}>{item.text}</Button>)}
      </div>}
      <figure className="max-w-xl">
        <div className={`relative flex min-h-32 aspect-video flex-col overflow-hidden rounded-xl border-4 border-ink-strong ${dark || slideId ? "bg-black" : result && scene === "entry" ? "bg-success-soft" : "bg-brand-softer"}`}>
          {slideId ? <Image src={`/api/scanner/slides/${encodeURIComponent(slideId)}?preview=manage`} alt={`ภาพพักจอที่ ${slideIndex + 1}`} fill unoptimized sizes="(min-width: 640px) 576px, 90vw" className="object-contain" /> : !dark && <>
            <div className="wrap-anywhere bg-nav-surface px-3 py-2 text-xs font-semibold text-nav-ink">{name}</div>
            <div className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2 sm:gap-4 sm:px-5">
              <div className="min-w-0 flex-1">
                {result && <p className={`text-xs font-semibold sm:text-sm ${scene === "exit" ? "text-brand-ink" : "text-success"}`}>
                  {scene === "exit" ? "บันทึกออกโรงเรียนแล้ว" : "บันทึกเข้าโรงเรียนแล้ว"}
                </p>}
                <p className="mt-1 wrap-anywhere text-sm font-bold text-ink-strong sm:text-xl">
                  {result ? showName ? "มะลิ ตัวอย่าง" : "สแกนสำเร็จ" : scene === "waiting" ? "รอรอบรายงานถัดไป" : "พร้อมสแกนแล้ว"}
                </p>
                {result && showTime && <p className="mt-1 text-xs tabular-nums sm:text-base">{scene === "exit" ? scanTime.dismissalTime ?? "16:30" : scanTime.scanStartTime} น.</p>}
              </div>
              <Mascot pose={result ? "success" : "scan"} size={80} decorative className="size-12 shrink-0 sm:size-20" />
            </div>
          </>}
        </div>
        <figcaption className="mt-2 text-xs text-muted">{mode === "OFF" ? "จอจะแสดงสีดำ เครื่องยังบันทึกการสแกนได้" : dark ? "จอดำระหว่างพัก เมื่อมีผลสแกนใหม่จะแสดงผลชั่วครู่" : slideId ? `ภาพพักจอ ${slideIndex + 1} จาก ${slideIds.length}` : "ภาพจำลองด้วยข้อมูลสมมติ"}</figcaption>
        {slideId && slideIds.length > 1 && <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setSlideIndex((slideIndex + slideIds.length - 1) % slideIds.length)}>ภาพก่อนหน้า</Button>
          <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setSlideIndex((slideIndex + 1) % slideIds.length)}>ภาพถัดไป</Button>
        </div>}
      </figure>
      <Button type="button" onClick={apply} disabled={pending}>{pending ? "กำลังบันทึก…" : `ใช้โหมด “${label}” กับจอจริง`}</Button>
    </div>}
    <p role="status" className="mt-2 text-sm">{message}</p>
  </section>;
}
