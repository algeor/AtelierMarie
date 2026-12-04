"use client";

import { useEffect, useRef } from "react";
import { Portal } from "@/components/ui/Portal";
import { CHRISTMAS_ENABLED, CHRISTMAS_SESSION_KEY } from "@/lib/christmas";
import styles from "./Christmas.module.css";

export function ChristmasEntrance() {
  if (!CHRISTMAS_ENABLED) return null;
  return <Portal><SleighFlight /></Portal>;
}

// The effect belongs to the portal child so its DOM refs exist on mount.
function SleighFlight() {
  const stage = useRef<HTMLDivElement>(null);
  const craft = useRef<HTMLImageElement>(null);
  const flight = useRef<HTMLDivElement>(null);
  const star = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches || document.hidden) return;
    try {
      if (sessionStorage.getItem(CHRISTMAS_SESSION_KEY)) return;
    } catch {
      return;
    }
    if (!flight.current?.animate || !craft.current?.decode) return;

    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const animations: Animation[] = [];
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      animations.forEach((animation) => {
        animation.onfinish = null;
        animation.cancel();
      });
      if (stage.current) stage.current.dataset.phase = "finished";
    };
    const onVisibility = () => { if (document.hidden) stop(); };
    const onMotion = () => { if (motion.matches) stop(); };
    const onScroll = () => { if (window.scrollY > window.innerHeight * 0.5) stop(); };

    const start = () => {
      if (stopped || document.hidden || motion.matches || window.scrollY > window.innerHeight * 0.5) return;
      const flyer = flight.current;
      const sparkle = star.current;
      if (!flyer || !sparkle) return;
      try {
        // Recheck after decoding and the settling delay; StrictMode/remounts share this claim.
        if (sessionStorage.getItem(CHRISTMAS_SESSION_KEY)) return;
        sessionStorage.setItem(CHRISTMAS_SESSION_KEY, "played");
      } catch {
        return;
      }
      const width = window.innerWidth;
      const height = window.innerHeight;
      const points = [
        [-180, height * 0.86],
        [width * 0.28, height * 0.78],
        [width * 0.64, height * 0.33],
        [width * 0.86, Math.max(110, height * 0.17)],
      ] as const;
      const frames = Array.from({ length: 81 }, (_, index) => {
        const t = index / 80;
        const u = 1 - t;
        const x = u ** 3 * points[0][0] + 3 * u ** 2 * t * points[1][0] + 3 * u * t ** 2 * points[2][0] + t ** 3 * points[3][0];
        const y = u ** 3 * points[0][1] + 3 * u ** 2 * t * points[1][1] + 3 * u * t ** 2 * points[2][1] + t ** 3 * points[3][1];
        return { transform: `translate(${x}px, ${y}px) scale(${1 - 0.985 * t ** 1.5})`, opacity: t > 0.97 ? (1 - t) / 0.03 : 1, offset: t };
      });
      if (stage.current) stage.current.dataset.phase = "flying";
      const pass = flyer.animate(frames, { duration: 6400, easing: "linear", fill: "forwards" });
      animations.push(pass);
      pass.onfinish = () => {
        if (stopped) return;
        if (stage.current) stage.current.dataset.phase = "star";
        sparkle.style.left = `${points[3][0]}px`;
        sparkle.style.top = `${points[3][1]}px`;
        const glimmer = sparkle.animate([
          { opacity: 0, transform: "translate(-50%, -50%) scale(.2)" },
          { opacity: 1, transform: "translate(-50%, -50%) scale(1)", offset: 0.35 },
          { opacity: 0, transform: "translate(-50%, -50%) scale(.05)" },
        ], { duration: 850, fill: "forwards", easing: "ease-out" });
        animations.push(glimmer);
        glimmer.onfinish = stop;
      };
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", stop);
    window.addEventListener("scroll", onScroll, { passive: true });
    motion.addEventListener("change", onMotion);
    void craft.current.decode().then(() => {
      if (!stopped) timer = setTimeout(start, 600);
    }).catch(stop);

    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", stop);
      window.removeEventListener("scroll", onScroll);
      motion.removeEventListener("change", onMotion);
    };
  }, []);

  return (
    <div ref={stage} className={styles.sleighStage} data-christmas-entrance data-phase="idle" aria-hidden="true">
      <div ref={flight} className={styles.sleighFlight}>
        {/* A decorative bitmap with decode gating; it must not delay page rendering. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={craft} className={styles.sleighCraft} src="/seasonal/christmas/reference-santa-sleigh.webp" width={800} height={632} alt="" />
      </div>
      <div ref={star} className={styles.sleighStar}>
        <svg viewBox="0 0 80 80"><path d="M40 3 44 32 61 19 48 36 77 40 48 44 61 61 44 48 40 77 36 48 19 61 32 44 3 40 32 36 19 19 36 32Z" fill="#fff9da" /><path d="m40 23 4 13 13 4-13 4-4 13-4-13-13-4 13-4Z" fill="#fff" /></svg>
      </div>
    </div>
  );
}
