import Image from "next/image";
import { cn } from "@/lib/utils";

export default function BrandMark({ inverse = false, compact = false }: { inverse?: boolean; compact?: boolean }): React.ReactNode {
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <Image
        src="/brand/chumkosoft-cks-rabbit-blue.png"
        width={44}
        height={44}
        alt=""
        loading="eager"
        className="size-11 shrink-0 rounded-xl"
      />
      {!compact && <span className="min-w-0">
        <span className={cn("block truncate text-[17px] font-bold leading-tight", inverse ? "text-white" : "text-ink-strong")}>
          Chumkosoft
        </span>
        <span className={cn("block truncate text-[11px] leading-tight", inverse ? "text-nav-muted" : "text-muted")}>ระบบโรงเรียน</span>
      </span>}
    </span>
  );
}
