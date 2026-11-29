import { cn } from "@/lib/utils";

const fills = {
  brand: "bg-brand",
  success: "bg-chart-green",
  warning: "bg-chart-amber",
  danger: "bg-chart-rose",
  blue: "bg-chart-blue",
  violet: "bg-chart-violet",
  slate: "bg-chart-slate",
} as const;

export type DistributionItem = {
  label: string;
  value: number;
  tone: keyof typeof fills;
};

export default function StatusDistribution({ label, items, unit, hideLegend = false, className }: {
  label: string;
  items: DistributionItem[];
  unit: string;
  hideLegend?: boolean;
  className?: string;
}): React.ReactNode {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  return (
    <figure className={className}>
      <figcaption className="sr-only">{label}</figcaption>
      <div
        role={hideLegend ? "img" : undefined}
        aria-label={hideLegend ? items.map((item) => `${item.label} ${item.value.toLocaleString("th-TH")} ${unit}`).join(" · ") : undefined}
        aria-hidden={hideLegend ? undefined : true}
        className="flex h-2.5 overflow-hidden rounded-full bg-surface-sunken"
      >
        {total > 0 && items.map((item) => item.value > 0 && (
          <span
            key={item.label}
            className={cn("h-full shrink-0", fills[item.tone])}
            style={{ width: `${item.value / total * 100}%` }}
          />
        ))}
      </div>
      {!hideLegend && (
        <ul aria-label={label} className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
          {items.map((item) => (
            <li key={item.label} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", fills[item.tone])} />
              <span>{item.label}</span>
              <strong className="tabular-nums text-ink">{item.value.toLocaleString("th-TH")} {unit}</strong>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
