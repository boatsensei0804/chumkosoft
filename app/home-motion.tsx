"use client";

import { Pause, Play } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./home-hero.module.css";

const MotionPreference = createContext({ paused: false, toggle: () => {} });
const clamp = (value: number) => Math.max(-1, Math.min(1, value));

function animateStage(
  stage: HTMLElement,
  { paused, lightweight, reduced, pointer }: {
    paused: boolean;
    lightweight: boolean;
    reduced: MediaQueryList;
    pointer: MediaQueryList;
  },
) {
  const layers = Array.from(stage.querySelectorAll<HTMLElement>("[data-depth]"), (element) => ({
    element, depth: Number(element.dataset.depth),
  }));
  let visible = false;
  let frame = 0;
  let bounds: DOMRect | undefined;
  let x = 0;
  let y = 0;
  let targetX = 0;
  let targetY = 0;

  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    bounds = undefined;
    x = y = targetX = targetY = 0;
    for (const { element } of layers) element.style.removeProperty("transform");
  }

  function render() {
    x += (targetX - x) * 0.16;
    y += (targetY - y) * 0.16;
    const moving = Math.abs(x - targetX) + Math.abs(y - targetY) > 0.004;
    if (!moving) { x = targetX; y = targetY; }
    for (const { element, depth } of layers) {
      element.style.transform = `translate3d(${x * depth * 12}px, ${y * depth * 9}px, 0) rotateY(${x * depth * 2.3}deg) rotateX(${-y * depth * 1.8}deg)`;
    }
    frame = moving ? requestAnimationFrame(render) : 0;
  }

  function updateActivity() {
    const active = visible && document.visibilityState === "visible" && !paused && !reduced.matches;
    stage.dataset.active = String(active);
    if (!active || !pointer.matches) reset();
  }

  function move(event: PointerEvent) {
    if (event.pointerType !== "mouse" || stage.dataset.active !== "true" || !pointer.matches || lightweight) return;
    bounds ??= stage.getBoundingClientRect();
    targetX = clamp((event.clientX - bounds.left) * 2 / bounds.width - 1);
    targetY = clamp((event.clientY - bounds.top) * 2 / bounds.height - 1);
    if (!frame) frame = requestAnimationFrame(render);
  }

  function leave() {
    bounds = undefined;
    targetX = targetY = 0;
    if (!frame && (x || y)) frame = requestAnimationFrame(render);
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    updateActivity();
  }, { threshold: 0.15 });
  visibility.observe(stage);
  updateActivity();

  stage.addEventListener("pointermove", move);
  stage.addEventListener("pointerleave", leave);
  window.addEventListener("resize", leave);
  window.addEventListener("scroll", leave, { passive: true });
  document.addEventListener("visibilitychange", updateActivity);
  reduced.addEventListener("change", updateActivity);
  pointer.addEventListener("change", updateActivity);
  return () => {
    visibility.disconnect();
    stage.removeEventListener("pointermove", move);
    stage.removeEventListener("pointerleave", leave);
    window.removeEventListener("resize", leave);
    window.removeEventListener("scroll", leave);
    document.removeEventListener("visibilitychange", updateActivity);
    reduced.removeEventListener("change", updateActivity);
    pointer.removeEventListener("change", updateActivity);
    reset();
  };
}

export function HomeMotion({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const page = root.current;
    if (!page) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = matchMedia("(hover: hover) and (pointer: fine)");
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const lightweight = (memory !== undefined && memory <= 4) ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4);
    page.dataset.lightweight = String(lightweight);

    const entrance = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.setAttribute("data-entered", "");
        entrance.unobserve(target);
      }
    }, { threshold: 0.14 });
    for (const element of page.querySelectorAll("[data-scroll-reveal]:not([data-entered])")) entrance.observe(element);

    const cleanups = Array.from(page.querySelectorAll<HTMLElement>("[data-home-stage]"),
      (stage) => animateStage(stage, { paused, lightweight, reduced, pointer }));
    return () => {
      entrance.disconnect();
      for (const cleanup of cleanups) cleanup();
    };
  }, [paused]);

  return (
    <MotionPreference.Provider value={{ paused, toggle: () => setPaused((current) => !current) }}>
      <div ref={root} data-home-motion={paused ? "paused" : "playing"} className={`${styles.motionRoot} min-h-dvh bg-card text-ink`}>{children}</div>
    </MotionPreference.Provider>
  );
}

export function HomeMotionToggle() {
  const { paused, toggle } = useContext(MotionPreference);
  const Icon = paused ? Play : Pause;
  return (
    <button type="button" onClick={toggle} className={`${styles.motionToggle} inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-brand-ink hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand`}>
      <Icon className="size-3.5 shrink-0" aria-hidden="true" /> {paused ? "เล่นภาพเคลื่อนไหว" : "หยุดภาพเคลื่อนไหว"}
    </button>
  );
}
