import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export default function WorkspaceNav({ label, active, items }: {
  label: string;
  active: string;
  items: { id: string; label: string; href: string; icon: LucideIcon }[];
}) {
  return (
    <nav aria-label={label} className="mb-5 flex flex-wrap gap-1.5 rounded-xl border border-line bg-card p-1.5">
      {items.map(({ id, label, href, icon: Icon }) => (
        <Link key={id} href={href} aria-current={active === id ? "page" : undefined} prefetch={false}
          className={cn(
            "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand sm:px-4",
            active === id ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-surface-2 hover:text-ink",
          )}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />{label}
        </Link>
      ))}
    </nav>
  );
}
