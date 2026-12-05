import Image from "next/image";
import type { ReactNode } from "react";
import Mascot, { type MascotPose } from "@/components/ui/mascot";
import { cn } from "@/lib/utils";

const sceneArtwork = {
  overview: "welcome",
  attendance: "attendance",
  classrooms: "learning",
  courses: "learning",
  rooms: "facilities",
  students: "students",
  staff: "staff",
  scanner: "scanner",
  guardians: "communication",
  communication: "communication",
  personalLine: "communication",
  settings: "settings",
} as const;

type Scene = keyof typeof sceneArtwork;

const sceneByPose: Partial<Record<MascotPose, Scene>> = {
  welcome: "overview",
  scan: "scanner",
  schedule: "attendance",
  students: "students",
  staff: "staff",
  family: "guardians",
  notify: "communication",
  settings: "settings",
};

export default function PageHeader({
  title, subtitle, details, actions, compact = false, layout = "panel", pose = "welcome", scene, showIllustration = true,
}: {
  title: string;
  subtitle?: ReactNode;
  details?: readonly { label: string; value: string }[];
  actions?: ReactNode;
  compact?: boolean;
  layout?: "panel" | "inline";
  pose?: MascotPose;
  scene?: Scene;
  showIllustration?: boolean;
}): ReactNode {
  const artwork = scene ?? sceneByPose[pose];
  const inline = layout === "inline";
  const heading = (
    <div className="min-w-0">
      <h1 className={cn("text-pretty wrap-anywhere font-bold leading-tight tracking-tight text-ink-strong",
        inline ? "text-xl" : "text-2xl", !compact && (inline ? "@md:text-2xl" : "@lg:text-3xl"))}>{title}</h1>
      {subtitle && <div className={cn("max-w-[65ch] text-pretty text-sm text-muted",
        inline ? "mt-1 leading-snug" : "mt-1.5 leading-relaxed")}>{subtitle}</div>}
    </div>
  );
  const illustration = showIllustration && (
    <div aria-hidden="true" className={cn("flex min-w-0 items-center justify-center rounded-xl bg-brand-softer",
      inline ? "size-12 shrink-0 bg-brand-soft p-1 @md:size-14" : "px-1 @md:col-start-2 @md:row-start-1",
      !inline && actions && "@md:row-span-2")}>
      {artwork ? (
        <Image src={`/mascot/dashboard/${sceneArtwork[artwork]}.webp`} alt="" width={360} height={360} loading="eager"
          sizes={inline ? "(min-width: 640px) 56px, 48px" : "(min-width: 768px) 128px, 80px"}
          className="aspect-square w-full object-contain" />
      ) : (
        <Mascot pose={pose} size={inline ? 56 : 128} decorative className="aspect-square w-full object-contain" />
      )}
    </div>
  );
  const actionGroup = actions && (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-2 [&_a]:min-h-11 [&_button]:min-h-11",
      inline ? "w-full @md:w-auto" : "col-span-full border-t border-line pt-3 @md:col-span-1 @md:col-start-1 @md:border-t-0 @md:pt-0")}>
      {actions}
    </div>
  );

  return (
    <header className={cn("@container rounded-2xl border border-line bg-card", inline ? "mb-4 border-s-[3px] border-s-brand" : "mb-5 sm:mb-6")}>
      {inline ? (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-3 py-3 @md:px-4">
          <div className="flex min-w-0 grow basis-full items-center gap-3 @2xl:basis-64">{illustration}{heading}</div>
          {Boolean(details?.length) && (
            <dl className="flex w-full min-w-0 flex-wrap gap-x-4 gap-y-2 rounded-lg bg-brand-softer px-3 py-2 @md:w-auto">
              {details?.map(({ label, value }) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs leading-tight text-muted">{label}</dt>
                  <dd className="mt-0.5 wrap-anywhere text-sm font-semibold leading-snug text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {actionGroup}
        </div>
      ) : <div className={cn(
        "grid items-center gap-x-3 gap-y-3 px-4 py-4 sm:px-6 sm:py-5",
        showIllustration && "grid-cols-[minmax(0,1fr)_3.75rem] @sm:grid-cols-[minmax(0,1fr)_5rem] @md:grid-cols-[minmax(0,1fr)_8rem]",
      )}>
        {heading}
        {illustration}
        {actionGroup}
      </div>}
    </header>
  );
}
