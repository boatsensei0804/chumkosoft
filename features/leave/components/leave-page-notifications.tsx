"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { REQUEST_KIND_LABELS, type AttendanceRequestKind } from "@/features/leave/request-kind";

type NotificationSnapshot = { checkedAt: string; counts: Record<AttendanceRequestKind, number> };
const refreshInterval = 30_000;
const number = new Intl.NumberFormat("th-TH");

export default function LeavePageNotifications({ since, date, onOpen }: {
  since: string;
  date: string;
  onOpen: () => void;
}) {
  const cursor = useRef(since);
  const [snapshot, setSnapshot] = useState<NotificationSnapshot | null>(null);

  useEffect(() => {
    let inFlight: AbortController | null = null;
    async function check() {
      if (inFlight || document.visibilityState !== "visible") return;
      const controller = new AbortController();
      const since = cursor.current;
      inFlight = controller;
      try {
        const response = await fetch(`/api/leave/notifications?${new URLSearchParams({ since })}`, {
          cache: "no-store", redirect: "error",
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
        });
        if (!response.ok) return;
        const result: NotificationSnapshot = await response.json();
        if (!controller.signal.aborted && cursor.current === since) setSnapshot(result);
      } catch {
        // A later check retries without clearing the current notice.
      } finally {
        inFlight = null;
      }
    }

    const timer = window.setInterval(() => void check(), refreshInterval);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void check();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      inFlight?.abort();
    };
  }, []);

  const counts = snapshot?.counts;
  const total = counts ? counts.SICK + counts.PERSONAL + counts.LATE : 0;
  const breakdown = counts ? (["SICK", "PERSONAL", "LATE"] as const)
    .filter((kind) => counts[kind] > 0)
    .map((kind) => `${REQUEST_KIND_LABELS[kind]} ${number.format(counts[kind])}`).join(" · ") : "";
  const href = `/dashboard/leave-requests?${new URLSearchParams({ date, view: "all", status: "pending" })}#leave-list`;

  return (
    <div className={total > 0 ? "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-brand-softer p-3" : "contents"}>
      <div role="status" aria-atomic="true" className={total > 0 ? "flex min-w-0 items-start gap-3" : "sr-only"}>
        {total > 0 && <>
          <Bell className="mt-0.5 size-5 shrink-0 text-brand-ink" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-ink-strong">มีคำขอใหม่ {number.format(total)} รายการ</p>
            <p className="mt-0.5 text-sm text-muted">{breakdown}</p>
          </div>
        </>}
      </div>
      {total > 0 && snapshot && (
        <Button asChild variant="outline" className="min-h-11">
          <Link href={href} prefetch={false} onNavigate={() => {
            cursor.current = snapshot.checkedAt;
            setSnapshot(null);
            onOpen();
          }}>ดูคำขอที่รอพิจารณา</Link>
        </Button>
      )}
    </div>
  );
}
