"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CheckCircle2, Clock3, History, LogIn, LogOut, Maximize, Minimize, ScanFace } from "lucide-react";
import { Button } from "@/components/ui/button";
import Mascot from "@/components/ui/mascot";
import BrandMark from "@/features/dashboard/components/brand-mark";
import type { LiveScan, LiveScanResponse } from "@/features/faces/live-scan";

export default function LiveScanDisplay({ deviceId, deviceName, controls }: {
  deviceId: string | null;
  deviceName?: string;
  controls: ReactNode;
}) {
  const hasDevice = deviceId !== null;
  const [scan, setScan] = useState<LiveScan | null>(null);
  const [history, setHistory] = useState<LiveScan[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [reportMode, setReportMode] = useState(false);
  const [nextReport, setNextReport] = useState("");
  const [paused, setPaused] = useState(false);
  const [connection, setConnection] = useState<"connecting" | "ready" | "error" | "expired">("connecting");
  const [fullScreen, setFullScreen] = useState(false);
  const [fullScreenError, setFullScreenError] = useState(false);
  const [slides, setSlides] = useState<string[]>([]);
  const [slideSeconds, setSlideSeconds] = useState(8);
  const [slideIndex, setSlideIndex] = useState(0);
  useEffect(() => {
    if (slides.length < 2) return;
    const timer = window.setInterval(() => setSlideIndex(i => (i + 1) % slides.length), slideSeconds * 1000);
    return () => window.clearInterval(timer);
  }, [slides.length, slideSeconds]);
  const screen = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () => setFullScreen(document.fullscreenElement === screen.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!hasDevice) return;
    let active = true;
    let request: AbortController | undefined;
    let pollTimer: number | undefined;
    let clearTimer: number | undefined;

    async function poll() {
      const started = performance.now();
      request = new AbortController();
      const requestTimeout = window.setTimeout(() => request?.abort(), 6000);
      try {
        const query = deviceId ? `?device=${encodeURIComponent(deviceId)}` : "";
        const response = await fetch(`/api/scanner/live${query}`, {
          cache: "no-store",
          signal: request.signal,
        });
        if (!active) return;
        if (response.status === 401 || response.status === 403) {
          setShowHistory(false);
          setHistory([]);
          setScan(null);
          setConnection("expired");
          return;
        }
        if (!response.ok) throw new Error("Live scan unavailable");
        const { scan: next, history: recent, paused: asleep, nextReport: upcoming, reportActive: activeReport, slides: playlist, slideSeconds: interval, showHistory }: LiveScanResponse = await response.json();
        if (!active) return;
        setShowHistory(showHistory);
        setHistory(recent);
        setPaused(asleep);
        setSlides(playlist ?? []);
        setSlideSeconds(interval ?? 8);
        const remaining = next ? next.visibleForMs - (performance.now() - started) : 0;
        const hold = Boolean(activeReport);
        setReportMode(hold || Boolean(upcoming));
        setNextReport(upcoming ?? "");
        setScan(hold || remaining > 0 ? next : null);
        setConnection("ready");
        window.clearTimeout(clearTimer);
        if (!hold && remaining > 0) clearTimer = window.setTimeout(() => setScan(null), remaining);
      } catch {
        if (!active) return;
        setScan(null);
        setHistory([]);
        setShowHistory(false);
        setConnection("error");
      } finally {
        window.clearTimeout(requestTimeout);
      }
      pollTimer = window.setTimeout(poll, 1800);
    }

    void poll();
    return () => {
      active = false;
      request?.abort();
      window.clearTimeout(pollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [deviceId, hasDevice]);

  const status = !hasDevice ? { label: "ยังไม่ได้เลือกเครื่อง", dot: "bg-slate-300" }
    : connection === "ready" ? { label: "จอพร้อมรับผล", dot: "bg-emerald-300" }
    : connection === "expired" ? { label: "หมดเวลาการเข้าสู่ระบบ", dot: "bg-amber-300" }
    : connection === "error" ? { label: "เชื่อมต่อจอขัดข้อง", dot: "bg-rose-300" }
    : { label: "กำลังเชื่อมต่อจอ", dot: "bg-sky-300" };
  const leaving = scan?.direction === "out";
  const heading = scan ? (scan.firstName || "สแกนสำเร็จ")
    : !hasDevice ? "ยังไม่มีเครื่องสแกน"
    : connection === "ready" ? (nextReport ? "รอรอบรายงานถัดไป" : "พร้อมสแกนแล้ว")
    : connection === "expired" ? "เข้าสู่จออีกครั้ง"
    : connection === "error" ? "กำลังเชื่อมต่อใหม่" : "กำลังเปิดจอแสดงผล";
  const directions = scan ? (leaving ? "บันทึกออกโรงเรียนแล้ว" : "บันทึกเข้าโรงเรียนแล้ว") : "สแกนเข้า–ออกโรงเรียน";
  const ResultIcon = scan ? CheckCircle2 : ScanFace;

  async function toggleFullScreen() {
    const element = screen.current;
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else if (element?.requestFullscreen) await element.requestFullscreen();
      else throw new Error("Fullscreen unavailable");
      setFullScreenError(false);
    } catch {
      setFullScreenError(true);
    }
  }

  return (
    <main ref={screen} className="flex min-h-dvh flex-col bg-surface text-ink fullscreen:h-dvh fullscreen:overflow-y-auto">
      {!reportMode && !scan && connection === "ready" && (paused || slides.length > 0) ? (
        <button type="button" onClick={toggleFullScreen} aria-label="สลับโหมดเต็มจอ" className="fixed inset-0 h-dvh w-full bg-black">
          {!paused && slides.length > 0 && <img src={`/api/scanner/slides/${slides[slideIndex % slides.length]}`} alt="ภาพพักจอ" className="size-full object-contain" />}
        </button>
      ) : (
        <>
          <header className="bg-nav-surface text-nav-ink">
            <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-4 px-4 py-3 sm:px-6 lg:px-[3.5vw] lg:pt-[3vh] lg:pb-[1.8vh]">
              <div className="flex min-w-0 items-center gap-3.5">
                <BrandMark compact inverse />
                <div className="min-w-0">
                  <h1 className="text-lg font-bold sm:text-xl lg:text-[clamp(1.4rem,1.8vw,3rem)]">จอสแกนเข้า–ออกโรงเรียน</h1>
                  <p className="wrap-break-word text-sm text-nav-muted lg:text-[clamp(1rem,1.2vw,2rem)]">{deviceName ?? "Chumkosoft Kiosk"}</p>
                </div>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-3 sm:gap-4">
                <span className="inline-flex items-center gap-2 rounded-full border border-nav-line px-3 py-1.5 text-sm font-medium">
                  <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${status.dot}`} />
                  {status.label}
                </span>
                <BangkokClock />
                <Button variant="ghost" className="min-h-11 px-2 text-nav-ink hover:bg-nav-hover hover:text-nav-ink focus-visible:ring-sky-accent" onClick={toggleFullScreen}>
                  {fullScreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
                  {fullScreen ? "ออกจากเต็มจอ" : "เปิดเต็มจอ"}
                </Button>
              </div>
            </div>
          </header>

          <div className="flex w-full flex-1 flex-col px-3 pt-3 pb-2 sm:px-5 sm:pt-4 lg:px-[3.5vw] lg:pb-[3vh]">
            {fullScreenError && <p className="mb-3 text-sm text-muted" role="status">เบราว์เซอร์นี้เปิดโหมดเต็มจอไม่ได้</p>}
            <div className={`grid flex-1 items-stretch gap-3 lg:gap-4 ${showHistory ? "lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]" : ""}`}>
              <section aria-label="ผลสแกนปัจจุบัน" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-school-panel-border bg-card">
                <div className="flex items-center gap-2 border-b border-line px-4 py-3.5 text-sm font-semibold text-brand-ink sm:px-6">
                  <ScanFace className="size-5" aria-hidden="true" /> {reportMode ? "รายงานเข้า–ออกโรงเรียนวันนี้" : "โหมดแสดงผลสแกน 15 วินาที"}
                </div>
                <div className={`grid min-h-[19rem] flex-1 grid-cols-1 items-center gap-x-3 gap-y-2 px-5 py-6 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] sm:px-7 xl:px-9 ${scan && !leaving ? "bg-success-soft" : "bg-brand-softer"}`}>
                  <div role="status" aria-live="polite" aria-atomic="true" className="min-w-0">
                    <span className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm lg:text-[clamp(1.15rem,1.5vw,2.6rem)] font-bold ${scan && !leaving ? "bg-card text-success" : "bg-brand-soft text-brand-ink"}`}>
                      <ResultIcon className="size-5 shrink-0" aria-hidden="true" /> {directions}
                    </span>
                    <h2 className="mt-4 wrap-break-word text-3xl leading-tight font-bold text-ink-strong sm:text-4xl lg:text-[clamp(3rem,4.4vw,8rem)] lg:leading-[1.18]">{heading}</h2>
                    {scan && (scan.time || scan.alreadyRecorded) && (
                      <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-lg lg:text-[clamp(1.5rem,2.2vw,4rem)] font-semibold text-ink">
                        {scan.time && <span className="inline-flex items-center gap-2 tabular-nums"><Clock3 className="size-5" aria-hidden="true" /> {scan.time} น.</span>}
                        {scan.alreadyRecorded && <span className="rounded-md bg-card px-2 py-1 text-sm text-muted">บันทึกไว้แล้ว</span>}
                      </p>
                    )}
                    {!scan && connection === "ready" && <p className="mt-3 max-w-[30ch] text-base text-muted sm:text-lg lg:text-[clamp(1.15rem,1.5vw,2.5rem)]">{nextReport ? `เริ่มรอบถัดไป ${nextReport}` : "มองกล้องที่เครื่องสแกน แล้วดูผลการบันทึกบนจอนี้"}</p>}
                    {connection === "expired" && <a href={deviceId ? `/kiosk/login?device=${encodeURIComponent(deviceId)}` : "/kiosk/login"} className="mt-3 inline-flex min-h-11 items-center font-semibold text-brand-ink underline underline-offset-4">เข้าสู่จอแสดงผล</a>}
                  </div>
                  <Mascot pose={scan ? (leaving ? "checkout" : "success") : "scan"} size={320} decorative priority className="mx-auto size-40 max-w-full sm:size-56 lg:size-[min(19vw,32vh)]" />
                </div>
              </section>
              {showHistory && <ScanHistory rows={history} />}
            </div>
            {!fullScreen && controls}
          </div>
        </>
      )}
    </main>
  );
}

const bangkokClock = new Intl.DateTimeFormat("th-TH", {
  timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

function BangkokClock(): ReactNode {
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () => setTime(bangkokClock.format(new Date()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <span className="inline-flex items-center gap-2 text-nav-muted">
      <Clock3 className="hidden size-4 sm:block" aria-hidden="true" />
      <span className="min-w-[8ch] text-lg font-semibold tabular-nums text-nav-ink sm:text-2xl lg:text-[clamp(2rem,2.6vw,4.5rem)]" aria-label={time ? `เวลาไทย ${time}` : "เวลาไทย"}>{time || "–:–:–"}</span>
    </span>
  );
}

function ScanHistory({ rows }: { rows: LiveScan[] }): ReactNode {
  return (
    <section aria-labelledby="scan-history-heading" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-school-panel-border bg-card">
      <h2 id="scan-history-heading" className="flex items-center gap-2 border-b border-line px-4 py-3.5 text-base font-bold text-ink-strong sm:px-5 lg:text-[clamp(1.2rem,1.6vw,3rem)]">
        <History className="size-5 text-brand-ink" aria-hidden="true" /> รายการสแกนล่าสุด
      </h2>
      {rows.length ? (
        <ol className="divide-y divide-line lg:flex lg:flex-1 lg:flex-col">
          {rows.map((row) => {
            const out = row.direction === "out";
            const Icon = out ? LogOut : LogIn;
            const label = out ? "ออกโรงเรียน" : "เข้าโรงเรียน";
            return (
              <li key={row.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 sm:px-5 lg:min-h-[10vh]">
                <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${out ? "bg-brand-soft text-brand-ink" : "bg-success-soft text-success"}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  {row.firstName && <p className="wrap-break-word text-base lg:text-[clamp(1.2rem,1.65vw,3rem)] font-bold text-ink-strong">{row.firstName}</p>}
                  <p className={row.firstName ? "text-sm text-muted lg:text-[clamp(1rem,1.2vw,2rem)]" : "font-semibold text-ink-strong"}>{label}{row.alreadyRecorded && " · สแกนซ้ำ"}</p>
                </div>
                {row.time && <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums text-ink sm:text-base lg:text-[clamp(1.1rem,1.45vw,2.6rem)]">{row.time} น.</span>}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="px-4 py-8 text-sm text-muted sm:px-5">รายการสแกนของวันนี้จะแสดงที่นี่</p>
      )}
    </section>
  );
}
