"use client";

import { usePathname } from "next/navigation";
import PageLoadError, { type PageLoadErrorProps } from "@/components/ui/page-load-error";

export default function DashboardError(props: PageLoadErrorProps): React.ReactNode {
  const pathname = usePathname();

  return (
    <PageLoadError {...props}
      backHref={pathname === "/dashboard" ? undefined : "/dashboard"}
      backLabel="กลับหน้าภาพรวม" />
  );
}
