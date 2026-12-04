import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export default function WorkspaceNav({ label, active, items }: {
  label: string;
  active: string;
  items: { id: string; label: string; href: string; icon: LucideIcon }[];
}) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-x-4 gap-y-1 border-b border-line px-1 sm:gap-x-6">
      {items.map(({ id, label, href, icon: Icon }) => (
        <Link key={id} href={href} aria-current={active === id ? "page" : undefined} prefetch={false}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-t-md border-b-2 px-2 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand sm:px-3",
            active === id ? "border-brand bg-brand-softer text-brand-ink" : "border-transparent text-muted hover:bg-surface-2 hover:text-ink",
          )}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />{label}
        </Link>
      ))}
    </nav>
  );
}
