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
    <header className="@container mb-5 overflow-hidden rounded-2xl border border-line bg-surface sm:mb-6">
      <div className={cn("grid items-stretch", showIllustration && "grid-cols-[minmax(0,1fr)_minmax(4.75rem,27%)] @md:grid-cols-[minmax(0,1fr)_minmax(9rem,30%)]")}>
        <div className={cn("flex min-w-0 flex-col justify-center px-4 py-5 sm:px-6", compact ? "@md:min-h-32" : "@md:min-h-40")}>
          <h1 className={cn("text-pretty wrap-anywhere font-bold leading-[1.22] tracking-tight text-ink-strong", compact ? "text-2xl" : "text-2xl @lg:text-3xl")}>{title}</h1>
          {subtitle && <div className="mt-2 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">{subtitle}</div>}
          {actions && <div className="mt-4 flex min-w-0 flex-wrap items-center gap-2 [&_a]:min-h-11 [&_button]:min-h-11">{actions}</div>}
        </div>
        {showIllustration && (
          <div aria-hidden="true" className="flex min-w-0 items-center justify-center pe-3 @md:py-2 @md:pe-5">
            {artwork ? (
              <Image
                src={`/mascot/dashboard/${sceneArtwork[artwork]}.webp`}
                alt=""
                width={360}
                height={360}
                sizes="(min-width: 768px) 180px, 26vw"
                className={cn("aspect-square w-full object-contain", compact ? "max-w-36" : "max-w-44")}
              />
            ) : (
              <Mascot pose={pose} size={176} decorative className="aspect-square w-full max-w-36" />
            )}
          </div>
        )}
      </div>
    </header>
  );
}
