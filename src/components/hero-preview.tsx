"use client";

import { Award, Check, CircleUser, Flame, Globe, Home, ShieldCheck, Target, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PillarIcon } from "@/components/pillar";
import { PILLARS, PILLAR_META, type Pillar } from "@/lib/pillars";

/**
 * A small, scripted look at the app for people who have not signed up yet.
 * The person and numbers are an example; the levels and pillars are the real ones.
 */
const SCORES: Record<Pillar, number> = { wealth: 31, body: 42, mind: 55, spirit: 28, heart: 37, freedom: 24 };
const XP_START = 5880;
const XP_GAIN = 120;
const LEVEL_FLOOR = 3000; // Builder
const LEVEL_NEXT = 7000; // Achiever

// 0 to do · 1 marked done with proof · 2 verified by the squad · 3 XP lands · 4 badge
const STEP_MS = [2200, 1700, 1700, 1900, 2600];
const LAST = STEP_MS.length - 1;

const TABS = [
  { icon: Home, label: "Home" },
  { icon: Target, label: "Challenges" },
  { icon: Users, label: "Squad" },
  { icon: Globe, label: "Community" },
  { icon: CircleUser, label: "Profile" },
];

export function HeroPreview() {
  const stageRef = useRef<HTMLDivElement>(null);
  const phoneRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const [still, setStill] = useState(false);

  // play the little story on a loop
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = window.setTimeout(() => {
        setStill(true);
        setStep(LAST);
      }, 0);
      return () => window.clearTimeout(id);
    }
    const id = window.setTimeout(() => {
      setStep((current) => (current + 1) % STEP_MS.length);
    }, STEP_MS[step]);
    return () => window.clearTimeout(id);
  }, [step]);

  // lean toward the pointer
  useEffect(() => {
    const stage = stageRef.current;
    const phone = phoneRef.current;
    if (!stage || !phone || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    let turn = -8;
    let tilt = 3;
    let wantTurn = turn;
    let wantTilt = tilt;
    const paint = () => {
      frame = 0;
      turn += (wantTurn - turn) * 0.1;
      tilt += (wantTilt - tilt) * 0.1;
      phone.style.transform = `rotateY(${turn.toFixed(2)}deg) rotateX(${tilt.toFixed(2)}deg)`;
      phone.dataset.turn = turn.toFixed(1);
      if (Math.abs(wantTurn - turn) > 0.05 || Math.abs(wantTilt - tilt) > 0.05) frame = requestAnimationFrame(paint);
    };
    const follow = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const rect = stage.getBoundingClientRect();
      const x = (event.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2);
      const y = (event.clientY - (rect.top + rect.height / 2)) / (window.innerHeight / 2);
      wantTurn = Math.max(-14, Math.min(14, x * 14));
      wantTilt = Math.max(-7, Math.min(7, -y * 7));
      if (!frame) frame = requestAnimationFrame(paint);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", follow);
    };
  }, []);

  const done = step >= 1;
  const verified = step >= 2;
  const rewarded = step >= 3;
  const badge = step >= 4;
  const xp = XP_START + (rewarded ? XP_GAIN : 0);
  const progress = ((xp - LEVEL_FLOOR) / (LEVEL_NEXT - LEVEL_FLOOR)) * 100;
  const scores = { ...SCORES, body: SCORES.body + (rewarded ? 2 : 0) };

  return (
    <div className="relative mx-auto w-full max-w-[400px]">
      <div
        className="pointer-events-none absolute inset-x-6 top-10 bottom-16 rounded-full bg-primary/20 blur-3xl"
        aria-hidden
      />
      <div
        ref={stageRef}
        role="img"
        aria-label="Example of the ASCEND app on a phone: a daily challenge is marked done, verified by a squad member, earns experience points toward the next level, and unlocks a badge."
        className="hero-stage relative flex justify-center py-2"
        data-preview-step={step}
      >
        <div
          ref={phoneRef}
          aria-hidden
          className="relative w-[286px] rounded-[38px] border border-line-strong bg-[#05080f] p-2.5 shadow-[0_30px_80px_-20px_rgba(47,123,255,0.45)] will-change-transform"
          style={{ transform: "rotateY(-8deg) rotateX(3deg)" }}
        >
          <div className="absolute left-1/2 top-4 z-10 h-4 w-20 -translate-x-1/2 rounded-full bg-black" />
          <div className="relative flex h-[540px] flex-col overflow-hidden rounded-[29px] bg-bg">
            <div className="flex-1 px-4 pt-10">
              {/* greeting */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-ink-faint">Good morning</p>
                  <p className="text-[15px] font-semibold text-ink">Amara</p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-1 text-[11px] font-medium text-ink">
                  <Flame size={12} className="text-[var(--pillar-body)]" />7 day streak
                </span>
              </div>

              {/* level */}
              <div className="mt-4 rounded-[14px] border border-line bg-surface p-3.5">
                <div className="flex items-baseline justify-between">
                  <p className="text-[13px] font-medium text-ink">Level 3 · Builder</p>
                  <p className="font-mono text-[10px] text-ink-faint">
                    <span data-preview="xp">{xp.toLocaleString("en-US")}</span> / {LEVEL_NEXT.toLocaleString("en-US")} XP
                  </p>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] text-ink-faint">
                  <span>Next: Achiever</span>
                  {rewarded ? (
                    <span className="preview-pop font-medium text-success">
                      +{XP_GAIN} XP
                    </span>
                  ) : null}
                </div>
              </div>

              {/* pillars */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                {PILLARS.map((pillar) => (
                  <div key={pillar} className="rounded-[12px] border border-line bg-surface px-2.5 py-2">
                    <div className="flex items-center justify-between">
                      <PillarIcon pillar={pillar} size={13} />
                      <span className="font-mono text-[10px] text-ink-muted">{scores[pillar]}</span>
                    </div>
                    <p className="mt-1.5 text-[10px] text-ink-muted">{PILLAR_META[pillar].label}</p>
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3">
                      <div
                        className="h-full rounded-full transition-[width] duration-700 ease-out"
                        style={{ width: `${scores[pillar]}%`, background: PILLAR_META[pillar].color }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* today's challenge */}
              <p className="eyebrow mt-4">Today</p>
              <div className="mt-2 rounded-[14px] border border-line bg-surface p-3">
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border transition-colors duration-300 ${
                      done ? "border-primary bg-primary text-white" : "border-line-strong text-transparent"
                    }`}
                  >
                    <Check size={12} strokeWidth={3} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`text-[13px] font-medium ${done ? "text-ink-muted line-through" : "text-ink"}`}>
                      Morning run · 5 km
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-faint">Body · Day 7 of 30</p>
                  </div>
                </div>
                <div className="mt-2.5 flex h-6 items-center">
                  {verified ? (
                    <span className="preview-pop inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-1 text-[10px] font-medium text-success">
                      <ShieldCheck size={12} />
                      Verified by Kofi
                    </span>
                  ) : done ? (
                    <span className="preview-pop inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-1 text-[10px] font-medium text-primary">
                      Proof sent to your squad
                    </span>
                  ) : (
                    <span className="text-[10px] text-ink-faint">Add proof when you finish</span>
                  )}
                </div>
              </div>
            </div>

            {/* badge */}
            {badge ? (
              <div className="preview-pop absolute inset-x-3 top-9 z-10 flex items-center gap-2.5 rounded-[14px] border border-[color-mix(in_srgb,var(--pillar-wealth)_40%,transparent)] bg-surface-2 p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
                <span className="grid size-8 place-items-center rounded-full bg-[color-mix(in_srgb,var(--pillar-wealth)_18%,transparent)] text-[var(--pillar-wealth)]">
                  <Award size={17} />
                </span>
                <div>
                  <p className="text-[12px] font-semibold text-ink">Badge unlocked</p>
                  <p className="text-[10px] text-ink-muted">Seven days in a row</p>
                </div>
              </div>
            ) : null}

            {/* tab bar */}
            <div className="grid grid-cols-5 border-t border-line bg-surface px-1 pb-3 pt-2">
              {TABS.map(({ icon: Icon, label }, i) => (
                <div key={label} className={`flex flex-col items-center gap-1 ${i === 0 ? "text-primary" : "text-ink-faint"}`}>
                  <Icon size={16} />
                  <span className="text-[8px]">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="relative mt-4 text-center text-xs text-ink-faint">
        {still ? "A look inside the app. Example data." : "A look inside the app, playing on a loop. Example data."}
      </p>
    </div>
  );
}
