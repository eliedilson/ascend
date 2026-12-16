"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Kind = "man" | "woman";
const ORDER: Kind[] = ["man", "woman"];
const FIGURES: Record<Kind, { label: string; src: string; width: number; height: number; alt: string }> = {
  man: {
    label: "Him",
    src: "/figures/man.webp",
    width: 464,
    height: 1200,
    alt: "A muscular man in dark jeans, standing with one hand on his hip.",
  },
  woman: {
    label: "Her",
    src: "/figures/woman.webp",
    width: 716,
    height: 1200,
    alt: "A fit woman in a red hoodie, leggings and trainers.",
  },
};

const MAX_TURN = 32;
const MAX_TILT = 10;
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));

/**
 * The hero figure. The pictures are flat, so "moving" them means tilting the
 * picture in 3D: it follows the pointer, and can be dragged further.
 */
export function HeroFigure() {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<Kind>("man");
  const motion = useRef({ turn: 0, tilt: 0, wantTurn: 0, wantTilt: 0, dragging: false, lastX: 0, lastY: 0, frame: 0 });

  useEffect(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return;
    const m = motion.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const paint = () => {
      m.frame = 0;
      m.turn += (m.wantTurn - m.turn) * 0.12;
      m.tilt += (m.wantTilt - m.tilt) * 0.12;
      card.style.transform = `rotateY(${m.turn.toFixed(2)}deg) rotateX(${m.tilt.toFixed(2)}deg)`;
      card.dataset.turn = m.turn.toFixed(1);
      if (Math.abs(m.wantTurn - m.turn) > 0.05 || Math.abs(m.wantTilt - m.tilt) > 0.05) wake();
    };
    const wake = () => {
      if (!m.frame) m.frame = requestAnimationFrame(paint);
    };

    // follow the pointer anywhere on the page, gently
    const follow = (event: PointerEvent) => {
      if (m.dragging || still || event.pointerType === "touch") return;
      const rect = stage.getBoundingClientRect();
      const x = (event.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2);
      const y = (event.clientY - (rect.top + rect.height / 2)) / (window.innerHeight / 2);
      m.wantTurn = clamp(x * 16, 16);
      m.wantTilt = clamp(-y * 6, 6);
      wake();
    };
    const down = (event: PointerEvent) => {
      m.dragging = true;
      m.lastX = event.clientX;
      m.lastY = event.clientY;
      stage.setPointerCapture(event.pointerId);
      stage.dataset.dragging = "true";
    };
    const move = (event: PointerEvent) => {
      if (!m.dragging) return;
      m.wantTurn = clamp(m.wantTurn + (event.clientX - m.lastX) * 0.35, MAX_TURN);
      m.wantTilt = clamp(m.wantTilt - (event.clientY - m.lastY) * 0.12, MAX_TILT);
      m.lastX = event.clientX;
      m.lastY = event.clientY;
      wake();
    };
    const up = (event: PointerEvent) => {
      if (!m.dragging) return;
      m.dragging = false;
      delete stage.dataset.dragging;
      if (stage.hasPointerCapture(event.pointerId)) stage.releasePointerCapture(event.pointerId);
      // settle back to face the viewer
      m.wantTurn = 0;
      m.wantTilt = 0;
      wake();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      m.wantTurn = clamp(m.wantTurn + (event.key === "ArrowLeft" ? -12 : 12), MAX_TURN);
      wake();
    };

    window.addEventListener("pointermove", follow, { passive: true });
    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointermove", move);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);
    stage.addEventListener("keydown", key);
    return () => {
      if (m.frame) cancelAnimationFrame(m.frame);
      m.frame = 0;
      window.removeEventListener("pointermove", follow);
      stage.removeEventListener("pointerdown", down);
      stage.removeEventListener("pointermove", move);
      stage.removeEventListener("pointerup", up);
      stage.removeEventListener("pointercancel", up);
      stage.removeEventListener("keydown", key);
    };
  }, []);

  function step(direction: 1 | -1) {
    setKind((current) => ORDER[(ORDER.indexOf(current) + direction + ORDER.length) % ORDER.length]);
  }

  const arrow =
    "grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-ink-muted transition-colors hover:border-line-strong hover:text-ink";

  return (
    <div className="relative mx-auto w-full max-w-[400px]" data-figure={kind}>
      <div
        className="pointer-events-none absolute inset-x-8 top-12 bottom-32 rounded-full bg-primary/20 blur-3xl"
        aria-hidden
      />
      <div
        ref={stageRef}
        tabIndex={0}
        role="group"
        aria-label="The standard. Drag, or use the left and right arrow keys, to turn the figure."
        className="hero-stage relative h-[440px] w-full cursor-grab touch-pan-y select-none rounded-[14px] data-[dragging]:cursor-grabbing sm:h-[540px]"
      >
        <div className="hero-pedestal" aria-hidden />
        <div ref={cardRef} className="absolute inset-x-0 top-0 bottom-7 [transform-style:preserve-3d]">
          {ORDER.map((name) => {
            const figure = FIGURES[name];
            return (
              <Image
                key={name}
                src={figure.src}
                alt={name === kind ? figure.alt : ""}
                aria-hidden={name !== kind}
                width={figure.width}
                height={figure.height}
                priority={name === "man"}
                draggable={false}
                sizes="(min-width: 640px) 330px, 270px"
                className={`hero-figure absolute bottom-0 left-1/2 h-full w-auto max-w-none -translate-x-1/2 transition-opacity duration-300 ${
                  name === kind ? "opacity-100" : "opacity-0"
                }`}
              />
            );
          })}
        </div>
      </div>

      <div className="relative mt-4 flex items-center justify-center gap-4">
        <button type="button" className={arrow} onClick={() => step(-1)} aria-label="Show the other figure">
          <ChevronLeft size={18} aria-hidden />
        </button>
        <div className="min-w-36 text-center" aria-live="polite">
          <p className="eyebrow">The standard</p>
          <p className="mt-1 text-sm font-medium text-ink">{FIGURES[kind].label}</p>
        </div>
        <button type="button" className={arrow} onClick={() => step(1)} aria-label="Show the other figure">
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>
      <p className="relative mt-3 text-center text-xs text-ink-faint">Strong, disciplined, balanced. Drag to turn.</p>
    </div>
  );
}
