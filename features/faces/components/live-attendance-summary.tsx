"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LogIn, LogOut, Pause, Play, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LiveReportRoom } from "@/features/faces/live-scan";

const summaryIntervalMs = 15_000;
const roomPageIntervalMs = 8_000;
const roomsPerSlide = 2;
const number = new Intl.NumberFormat("th-TH");
const percent = new Intl.NumberFormat("th-TH", { style: "percent", maximumFractionDigits: 1 });
const roomCodeOrder = new Intl.Collator("th-TH", { numeric: true });

function rate(count: number, total: number) {
  return total ? percent.format(count / total) : "—";
}

function RoomCard({ room }: { room: LiveReportRoom }) {
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-school-panel-border bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-x-2 border-b border-line bg-school-panel-tint px-3 py-1.5">
        <h4 className="text-base font-bold wrap-break-word text-ink-strong sm:text-lg">{room.code}</h4>
        <p className="text-xs text-muted sm:text-sm 2xl:text-base">ลงทะเบียน {number.format(room.total)} คน</p>
      </header>
      <dl className="mt-auto grid gap-2 px-3 py-2 text-xs tabular-nums sm:text-sm">
        {[
          { label: "เข้าแล้ว", count: room.present, color: "text-success", fill: "bg-success" },
          { label: "ออกแล้ว", count: room.left, color: "text-brand-ink", fill: "bg-brand" },
        ].map(({ label, count, color, fill }) => (
          <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-1 gap-y-1">
            <dt className="flex flex-wrap items-baseline gap-x-2 font-medium text-ink">
              {label} <span className="whitespace-nowrap font-normal text-muted">{number.format(count)} / {number.format(room.total)} คน</span>
            </dt>
            <dd className="contents">
              <strong className={`justify-self-end text-base leading-none font-bold sm:text-lg ${color}`}>{rate(count, room.total)}</strong>
              <span aria-hidden="true" className="col-span-2 block h-1 overflow-hidden rounded-full bg-surface-2">
                <span className={`block h-full rounded-full ${fill}`} style={{ width: `${room.total ? count / room.total * 100 : 0}%` }} />
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </li>
  );
}

function RoomCarousel({ rooms }: { rooms: LiveReportRoom[] }) {
  const [position, setPosition] = useState(0);
  const [rotationPaused, setRotationPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const track = useRef<HTMLDivElement>(null);
  const pageCount = Math.ceil(rooms.length / roomsPerSlide);
  const page = Math.min(position, pageCount - 1);
  const firstRoom = page * roomsPerSlide + 1;
  const lastRoom = Math.min(firstRoom + roomsPerSlide - 1, rooms.length);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => setReducedMotion(preference.matches);
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => preference.removeEventListener("change", syncPreference);
  }, []);

  function move(offset: number) {
    const element = track.current;
    if (!element) return;
    const target = (page + offset + pageCount) % pageCount;
    const wrap = page + offset !== target;
    element.scrollTo({ left: target * element.clientWidth, behavior: reducedMotion || wrap ? "instant" : "smooth" });
  }

  useEffect(() => {
    if (rotationPaused || reducedMotion || pageCount < 2) return;
    const timer = window.setInterval(() => {
      const element = track.current;
      if (!element || document.visibilityState !== "visible" || element.contains(document.activeElement)) return;
      const next = (page + 1) % pageCount;
      element.scrollTo({ left: next * element.clientWidth, behavior: next ? "smooth" : "instant" });
    }, roomPageIntervalMs);
    return () => window.clearInterval(timer);
  }, [page, pageCount, reducedMotion, rotationPaused]);

  return (
    <section aria-labelledby="kiosk-room-carousel-title" aria-roledescription="ภาพหมุน" className="min-w-0 px-3 py-2">
      <div className="mb-1 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <h3 id="kiosk-room-carousel-title" className="text-sm font-bold text-ink-strong sm:text-base">สรุปเข้า–ออกรายห้อง</h3>
          <p className="text-xs tabular-nums text-muted">
            แสดงลำดับ {number.format(firstRoom)}{lastRoom !== firstRoom && `–${number.format(lastRoom)}`} จาก {number.format(rooms.length)} ห้อง
          </p>
        </div>
        {pageCount > 1 && (
          <div aria-label="ควบคุมการ์ดรายห้อง" role="group" className="flex flex-wrap items-center gap-1">
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="ก่อนหน้า" onClick={() => move(-1)}><ChevronLeft aria-hidden="true" /></Button>
            {!reducedMotion && <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={rotationPaused ? "เล่นต่อ" : "พักการวน"} onClick={() => setRotationPaused(paused => !paused)}>
              {rotationPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </Button>}
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label="ถัดไป" onClick={() => move(1)}><ChevronRight aria-hidden="true" /></Button>
          </div>
        )}
      </div>
      <div ref={track} tabIndex={pageCount > 1 ? 0 : undefined} aria-label="การ์ดสรุปรายห้อง"
        onScroll={event => {
          const { scrollLeft, clientWidth } = event.currentTarget;
          if (clientWidth) setPosition(Math.round(scrollLeft / clientWidth));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-xl [scrollbar-width:none] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand [&::-webkit-scrollbar]:hidden">
        {Array.from({ length: pageCount }, (_, index) => (
          <ul key={index} aria-hidden={page !== index}
            className="grid w-full shrink-0 snap-start snap-always grid-cols-2 gap-2 sm:gap-3">
            {rooms.slice(index * roomsPerSlide, (index + 1) * roomsPerSlide).map(room => <RoomCard key={room.id} room={room} />)}
          </ul>
        ))}
      </div>
    </section>
  );
}

export default function LiveAttendanceSummary({ deviceId }: { deviceId: string }) {
  const [rooms, setRooms] = useState<LiveReportRoom[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let disposed = false;
    let timer: number | undefined;
    let request: AbortController | undefined;

    async function refresh() {
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => controller.abort(), 6000);
      try {
        const query = new URLSearchParams({ device: deviceId });
        const response = await fetch(`/api/scanner/live/summary?${query}`, { cache: "no-store", signal: controller.signal });
        if (disposed) return;
        if ([204, 401, 403].includes(response.status)) {
          setRooms(null);
          setUnavailable(true);
          return;
        }
        if (!response.ok) throw new Error("Attendance summary unavailable");
        const next: LiveReportRoom[] = await response.json();
        if (!disposed) {
          setRooms(next.sort((a, b) => b.total - a.total || roomCodeOrder.compare(a.code, b.code)));
          setUnavailable(false);
        }
      } catch {
        if (!disposed) setUnavailable(true);
      } finally {
        window.clearTimeout(timeout);
        if (!disposed) timer = window.setTimeout(refresh, summaryIntervalMs);
      }
    }

    void refresh();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      request?.abort();
    };
  }, [deviceId]);

  const totals = rooms?.reduce((sum, room) => ({
    total: sum.total + room.total,
    present: sum.present + room.present,
    left: sum.left + room.left,
  }), { total: 0, present: 0, left: 0 });

  return (
    <section aria-labelledby="kiosk-attendance-title" className="mb-3 min-w-0 overflow-hidden rounded-2xl border border-school-panel-border bg-card lg:mb-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-line bg-school-panel-tint px-3 py-1.5 sm:px-4">
        <h2 id="kiosk-attendance-title" className="text-sm font-bold text-ink-strong sm:text-base">สรุปจำนวนนักเรียนเข้า–ออกวันนี้</h2>
        {totals && <p className="text-xs text-muted">เปอร์เซ็นต์เทียบกับจำนวนนักเรียนที่ลงทะเบียน</p>}
      </div>
      {totals && rooms?.length ? (
        <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <section aria-labelledby="kiosk-school-totals-title" className="min-w-0 border-b border-line px-3 py-2 lg:border-e lg:border-b-0">
            <h3 id="kiosk-school-totals-title" className="mb-1 flex items-center text-sm font-bold text-ink-strong sm:text-base lg:min-h-11">ยอดรวมทั้งโรงเรียน</h3>
            <dl className="grid grid-cols-3 gap-2 sm:gap-3">
              {[
                { label: "นักเรียนทั้งหมด", count: totals.total, icon: UsersRound, color: "bg-surface text-ink-strong", detail: `จาก ${number.format(rooms.length)} ห้อง` },
                { label: "เข้าแล้ว", count: totals.present, icon: LogIn, color: "bg-success-soft text-success", detail: rate(totals.present, totals.total) },
                { label: "ออกแล้ว", count: totals.left, icon: LogOut, color: "bg-brand-softer text-brand-ink", detail: rate(totals.left, totals.total) },
              ].map(({ label, count, icon: Icon, color, detail }) => (
                <div key={label} className={`grid min-w-0 grid-rows-[subgrid] row-span-3 gap-y-1 rounded-xl border border-line p-2 ${color}`}>
                  <dt className="flex items-center gap-1.5 text-xs font-semibold sm:text-sm">
                    <Icon aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />{label}
                  </dt>
                  <dd className="text-lg leading-none font-bold tabular-nums sm:text-2xl 2xl:text-3xl">{number.format(count)} <span className="text-xs font-medium">คน</span></dd>
                  <dd className="text-xs font-semibold tabular-nums sm:text-sm">{detail}</dd>
                </div>
              ))}
            </dl>
            <dl className="mt-2 grid gap-x-4 gap-y-1 px-1 text-xs sm:grid-cols-2 sm:text-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt className="text-muted">ยังไม่มีเวลาเข้า</dt>
                <dd className="font-semibold tabular-nums text-ink-strong">{number.format(totals.total - totals.present)} คน</dd>
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <dt className="text-muted">เข้าแล้ว รอบันทึกออก</dt>
                <dd className="font-semibold tabular-nums text-ink-strong">{number.format(totals.present - totals.left)} คน</dd>
              </div>
            </dl>
          </section>
          <RoomCarousel rooms={rooms} />
        </div>
      ) : !unavailable && <p className="px-4 py-3 text-sm text-muted sm:px-6">{rooms ? "ยังไม่มีห้องเรียนในภาคเรียนนี้" : "กำลังโหลดยอดเข้า–ออก…"}</p>}
      {unavailable && <p role="status" className="border-t border-line px-4 py-2 text-sm text-muted sm:px-6">
        {rooms?.length ? "แสดงยอดล่าสุดที่โหลดได้ กำลังลองอัปเดตอีกครั้ง" : "โหลดยอดเข้า–ออกไม่สำเร็จ กำลังลองอีกครั้ง"}
      </p>}
    </section>
  );
}
