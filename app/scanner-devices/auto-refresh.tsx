"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function ScannerDevicesAutoRefresh({ fast = false }: { fast?: boolean }): null {
  const router = useRouter();
  useEffect(() => {
    const timer = window.setInterval(() => router.refresh(), fast ? 2_000 : 15_000);
    return () => window.clearInterval(timer);
  }, [fast, router]);
  return null;
}
