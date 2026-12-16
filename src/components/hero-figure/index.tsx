"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FigureKind, HeroScene } from "./scene";

const ORDER: FigureKind[] = ["man", "woman"];
const LABEL: Record<FigureKind, string> = { man: "Him", woman: "Her" };

export function HeroFigure() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<HeroScene | null>(null);
  const kindRef = useRef<FigureKind>("man");
  const [kind, setKind] = useState<FigureKind>("man");
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    import("./scene")
      .then(({ createHeroScene }) => {
        if (cancelled) return;
        const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        sceneRef.current = createHeroScene(canvas, { kind: kindRef.current, still });
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("unavailable");
      });
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  function step(direction: 1 | -1) {
    const next = ORDER[(ORDER.indexOf(kindRef.current) + direction + ORDER.length) % ORDER.length];
    kindRef.current = next;
    setKind(next);
    setSwapping(true);
    window.setTimeout(() => {
      sceneRef.current?.setKind(next);
      setSwapping(false);
    }, 160);
  }

  const arrow =
    "grid size-10 place-items-center rounded-full border border-line bg-surface-2 text-ink-muted transition-colors hover:border-line-strong hover:text-ink";

  return (
    <div className="relative mx-auto w-full max-w-[420px]" data-figure={kind} data-figure-state={state}>
      <div
        className="pointer-events-none absolute inset-x-6 top-10 bottom-28 rounded-full bg-primary/15 blur-3xl"
        aria-hidden
      />
      <div className="relative aspect-[3/4] w-full">
        {state === "unavailable" ? (
          <p className="absolute inset-0 grid place-items-center px-8 text-center text-sm text-ink-faint">
            The 3D figure can’t be shown on this device.
          </p>
        ) : (
          <canvas
            ref={canvasRef}
            role="img"
            tabIndex={0}
            aria-label={`Animated 3D figure of an athletic ${kind} in training clothes. Drag, or use the left and right arrow keys, to turn it.`}
            onKeyDown={(event) => {
              if (event.key === "ArrowLeft") sceneRef.current?.turn(-0.3);
              else if (event.key === "ArrowRight") sceneRef.current?.turn(0.3);
              else return;
              event.preventDefault();
            }}
            className="size-full cursor-grab touch-pan-y rounded-[14px] transition-opacity duration-150"
            style={{ opacity: state === "ready" && !swapping ? 1 : 0 }}
          />
        )}
      </div>

      <div className="relative mt-2 flex items-center justify-center gap-4">
        <button type="button" className={arrow} onClick={() => step(-1)} aria-label="Show the other figure">
          <ChevronLeft size={18} aria-hidden />
        </button>
        <div className="min-w-36 text-center" aria-live="polite">
          <p className="eyebrow">The standard</p>
          <p className="mt-1 text-sm font-medium text-ink">{LABEL[kind]}</p>
        </div>
        <button type="button" className={arrow} onClick={() => step(1)} aria-label="Show the other figure">
          <ChevronRight size={18} aria-hidden />
        </button>
      </div>
      <p className="relative mt-3 text-center text-xs text-ink-faint">
        Strong, disciplined, balanced. Drag to turn.
      </p>
    </div>
  );
}
