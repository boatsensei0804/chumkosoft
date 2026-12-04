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
  working: "attendance",
  conduct: "attendance",
  students: "students",
  staff: "staff",
  family: "guardians",
  notify: "communication",
  settings: "settings",
};

export default function PageHeader({
  title, subtitle, actions, compact = false, pose = "welcome", scene, showIllustration = true,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
  pose?: MascotPose;
  scene?: Scene;
  showIllustration?: boolean;
}): ReactNode {
  const artwork = scene ?? sceneByPose[pose];
  return (
    <header className="@container mb-5 rounded-2xl border border-line bg-card sm:mb-6">
      <div className={cn(
        "grid items-center gap-x-3 gap-y-3 px-4 py-4 sm:px-6 sm:py-5",
        showIllustration && "grid-cols-[minmax(0,1fr)_3.75rem] @sm:grid-cols-[minmax(0,1fr)_5rem] @md:grid-cols-[minmax(0,1fr)_8rem]",
      )}>
        <div className="min-w-0">
          <h1 className={cn("text-pretty wrap-anywhere text-2xl font-bold leading-tight tracking-tight text-ink-strong", !compact && "@lg:text-3xl")}>{title}</h1>
          {subtitle && <div className="mt-1.5 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">{subtitle}</div>}
        </div>
        {showIllustration && (
          <div aria-hidden="true" className={cn("flex min-w-0 items-center justify-center rounded-xl bg-brand-softer px-1 @md:col-start-2 @md:row-start-1", actions && "@md:row-span-2")}>
            {artwork ? (
              <Image src={`/mascot/dashboard/${sceneArtwork[artwork]}.webp`} alt="" width={360} height={360} loading="eager"
                sizes="(min-width: 768px) 128px, 80px" className="aspect-square w-full object-contain" />
            ) : (
              <Mascot pose={pose} size={128} decorative className="aspect-square w-full object-contain" />
            )}
          </div>
        )}
        {actions && <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2 border-t border-line pt-3 [&_a]:min-h-11 [&_button]:min-h-11 @md:col-span-1 @md:col-start-1 @md:border-t-0 @md:pt-0">{actions}</div>}
      </div>
    </header>
  );
}
