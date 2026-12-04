"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

interface LoadingBannerProps {
  title: string;
  description: string;
}

export default function LoadingBanner({ title, description }: LoadingBannerProps): React.ReactNode {
  const [waitingLonger, setWaitingLonger] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setWaitingLonger(true), 8000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section className="flex items-center gap-4 rounded-2xl border border-line bg-card px-4 py-5 sm:gap-8 sm:px-7">
      <div className="min-w-0 flex-1" role="status" aria-live="polite" aria-atomic="true">
        <h1 className="text-xl font-bold leading-tight text-ink-strong sm:text-2xl">
          {waitingLonger ? "กำลังโหลดนานกว่าปกติ" : title}
        </h1>
        <p className="mt-2 max-w-lg text-sm leading-relaxed text-muted">
          {waitingLonger ? "ระบบยังพยายามโหลดข้อมูลอยู่ คุณสามารถเปิดหน้าอื่นจากเมนูได้ถ้าต้องการ" : description}
        </p>
        <div aria-hidden="true" className="mt-4 h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-brand-soft">
          <div className="loading-progress-bar h-full w-[35%] rounded-full bg-brand" />
        </div>
      </div>
      <Image src="/mascot/dashboard/attendance.webp" alt="" width={144} height={144}
        sizes="(min-width: 640px) 144px, 88px" className="size-22 shrink-0 object-contain sm:size-36" />
    </section>
  );
}
