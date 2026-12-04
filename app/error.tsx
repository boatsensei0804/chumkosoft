"use client";

import BrandMark from "@/features/dashboard/components/brand-mark";
import PageLoadError, { type PageLoadErrorProps } from "@/components/ui/page-load-error";

export default function Error(props: PageLoadErrorProps): React.ReactNode {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-surface px-4 py-10">
      <BrandMark />
      <PageLoadError {...props} />
    </main>
  );
}
