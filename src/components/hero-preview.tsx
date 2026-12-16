"use client";

import { Check, CircleUser, Globe, Home, Target, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HeroInstall } from "@/components/hero-install";
import { useT } from "@/lib/i18n/client";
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

// 0 to do · 1 marked done with proof · 2 verified by the squad · 3 XP lands
const STEP_MS = [2200, 1700, 1700, 3000];
const LAST = STEP_MS.length - 1;

const TABS = [
  { icon: Home, label: "Home" },
  { icon: Target, label: "Challenges" },
  { icon: Users, label: "Squad" },
  { icon: Globe, label: "Community" },
  { icon: CircleUser, label: "Profile" },
];

export function HeroPreview() {
  const t = useT();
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
  const xp = XP_START + (rewarded ? XP_GAIN : 0);
  const progress = ((xp - LEVEL_FLOOR) / (LEVEL_NEXT - LEVEL_FLOOR)) * 100;
  const scores = { ...SCORES, body: SCORES.body + (rewarded ? 2 : 0) };

  return (
    <div className="relative mx-auto w-full max-w-[400px]">
      <div
        className="pointer-events-none absolute inset-x-6 top-10 bottom-16 rounded-full bg-primary/10 blur-3xl"
        aria-hidden
      />
      <div
        ref={stageRef}
        role="img"
        aria-label={t("Example of the ASCEND app on a phone: a daily challenge is marked done, verified by a squad member, and earns experience points toward the next level.")}
        className="hero-stage relative flex justify-center pb-2"
        data-preview-step={step}
      >
        <div
          ref={phoneRef}
          aria-hidden
          className="relative w-[286px] rounded-[38px] border border-line-strong bg-[#05080f] p-2.5 shadow-[0_30px_70px_-30px_rgba(47,123,255,0.35)] will-change-transform"
          style={{ transform: "rotateY(-8deg) rotateX(3deg)" }}
        >
          <div className="absolute left-1/2 top-4 z-10 h-4 w-20 -translate-x-1/2 rounded-full bg-black" />
          <div className="relative flex h-[578px] flex-col overflow-hidden rounded-[29px] bg-bg">
            <div className="min-h-0 flex-1 overflow-hidden px-4 pt-10">
              {/* greeting */}
              <p className="text-[11px] text-ink-faint">{t("Good morning")}</p>
              <p className="text-[15px] font-semibold text-ink">Amara</p>

              {/* level */}
              <div className="mt-4 rounded-[14px] border border-line bg-surface p-3.5">
                <div className="flex items-baseline justify-between">
                  <p className="text-[13px] font-medium text-ink">{t("Level {n}", { n: 3 })} · {t("Builder")}</p>
                  <p className="font-mono text-[10px] text-ink-faint">
                    <span data-preview="xp">{t.num(xp)}</span> / {t.num(LEVEL_NEXT)} XP
                  </p>
                </div>
                <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-3">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-700 ease-out"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between text-[10px] text-ink-faint">
                  <span>{t("Next: {level}", { level: t("Achiever") })}</span>
                  {rewarded ? (
                    <span className="preview-pop font-medium text-ink">
                      +{XP_GAIN} XP
                    </span>
                  ) : null}
                </div>
              </div>

              {/* pillars */}
              <div className="mt-3 rounded-[14px] border border-line bg-surface p-3.5">
                <p className="text-[13px] font-medium text-ink">{t("Six pillars")}</p>
                <div className="mt-2 space-y-1.5">
                  {PILLARS.map((pillar) => (
                    <div key={pillar} className="flex items-center gap-2.5">
                      <span className="w-14 text-[11px] text-ink-muted">{t(PILLAR_META[pillar].label)}</span>
                      <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface-3">
                        <div
                          className="h-full rounded-full bg-ink-muted transition-[width] duration-700 ease-out"
                          style={{ width: `${scores[pillar]}%` }}
                        />
                      </div>
                      <span className="w-5 text-right font-mono text-[10px] text-ink-faint">{scores[pillar]}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* today's challenge */}
              <p className="eyebrow mt-4">{t("Today")}</p>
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
                      {t("Morning run · 5 km")}
                    </p>
                    <p className="mt-0.5 text-[10px] text-ink-faint">{t("{pillar} · Day {day} of {total}", { pillar: t("Physical"), day: 7, total: 30 })}</p>
                  </div>
                </div>
                <p className="mt-2 pl-[30px] text-[10px] text-ink-faint">
                  {verified ? (
                    <span className="preview-pop inline-block text-ink-muted">{t("Verified by {name}", { name: "Kofi" })}</span>
                  ) : done ? (
                    <span className="preview-pop inline-block">{t("Proof sent to your squad")}</span>
                  ) : (
                    t("Add proof when you finish")
                  )}
                </p>
              </div>
            </div>

            {/* tab bar */}
            <div className="grid grid-cols-5 border-t border-line bg-surface px-1 pb-3 pt-2">
              {TABS.map(({ icon: Icon, label }, i) => (
                <div key={label} className={`flex flex-col items-center gap-1 ${i === 0 ? "text-primary" : "text-ink-faint"}`}>
                  <Icon size={16} />
                  <span className="text-[8px]">{t(label)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="relative mt-4 text-center text-xs text-ink-faint">
        {still ? t("A look inside the app. Example data.") : t("A look inside the app, playing on a loop. Example data.")}
      </p>
      <HeroInstall layout="stack" className="relative mt-6 lg:hidden" />
    </div>
  );
}
