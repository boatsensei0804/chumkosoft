"use client";

import { Children, useId, useState, type ReactNode } from "react";
import { LayoutList, ChevronRight } from "lucide-react";

export default function RecordSections({ labels, children, initialIndex = 0 }: { labels: string[]; children: ReactNode; initialIndex?: number }): ReactNode {
  const [selected, setSelected] = useState<number | "all">(initialIndex);
  const sectionId = useId();
  const sections = Children.toArray(children);
  return <div className="grid items-start gap-4 lg:grid-cols-[210px_minmax(0,1fr)]">
    <nav aria-label="หมวดข้อมูลรายละเอียด" className="rounded-2xl school-card p-2 lg:sticky lg:top-3"><p className="px-3 pb-2 pt-1 text-[11px] font-semibold text-muted">หมวดข้อมูล · {labels.length} หมวด</p><div className="flex flex-wrap gap-1 lg:flex-col">{labels.map((label, index) => <button key={label} type="button" aria-pressed={selected === index} aria-controls={`${sectionId}-${index}`} onClick={() => setSelected(index)} className={`flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold ${selected === index ? "bg-brand-soft text-brand-ink" : "text-muted hover:bg-surface"}`}><span>{label}</span><ChevronRight aria-hidden="true" className="hidden size-3.5 shrink-0 lg:block" /></button>)}<button type="button" aria-pressed={selected === "all"} onClick={() => setSelected("all")} className={`flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-semibold ${selected === "all" ? "bg-brand-soft text-brand-ink" : "text-brand-ink hover:bg-surface"}`}><LayoutList aria-hidden="true" className="size-3.5" />แสดงข้อมูลทั้งหมด</button></div></nav>
    <div className="min-w-0 space-y-4">{sections.map((section, index) => <div key={labels[index] ?? index} id={`${sectionId}-${index}`} hidden={selected !== "all" && selected !== index}>{section}</div>)}</div>
  </div>;
}
