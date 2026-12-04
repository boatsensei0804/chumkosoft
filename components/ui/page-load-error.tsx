"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import Mascot from "@/components/ui/mascot";

export type PageLoadErrorProps = {
  error: Error & { digest?: string };
  unstable_retry: () => void;
};

export default function PageLoadError({ error, unstable_retry, backHref, backLabel }: PageLoadErrorProps & {
  backHref?: string;
  backLabel?: string;
}): React.ReactNode {
  const [pending, startRetry] = useTransition();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col items-center gap-5 rounded-2xl border border-line bg-card p-5 text-center sm:flex-row sm:gap-7 sm:p-8 sm:text-left">
      <Mascot pose="error" size={144} decorative className="size-24 sm:size-36" />
      <div className="min-w-0">
        <div role="alert">
          <h1 className="text-xl font-bold text-ink-strong sm:text-2xl">โหลดหน้านี้ไม่สำเร็จ</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">ลองโหลดหน้านี้อีกครั้ง หากยังเปิดไม่ได้ ให้แจ้งผู้ดูแลพร้อมเวลาที่พบปัญหาและรหัสด้านล่างถ้ามี</p>
        </div>
        {error.digest && <p className="mt-2 wrap-anywhere text-xs text-muted">รหัสอ้างอิง <code className="select-all text-ink">{error.digest}</code></p>}
        <div className="mt-4 flex flex-wrap justify-center gap-2 sm:justify-start">
          <Button type="button" className="min-h-11" disabled={pending} onClick={() => startRetry(() => unstable_retry())}>
            <RefreshCw aria-hidden="true" className={pending ? "motion-safe:animate-spin" : undefined} />
            {pending ? "กำลังโหลดใหม่…" : "ลองโหลดอีกครั้ง"}
          </Button>
          {backHref && backLabel && (
            <Button variant="outline" asChild className="min-h-11">
              <Link href={backHref}><ArrowLeft aria-hidden="true" /> {backLabel}</Link>
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
