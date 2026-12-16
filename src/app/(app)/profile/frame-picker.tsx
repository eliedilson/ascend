"use client";

import { Lock } from "lucide-react";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { cn } from "@/lib/cn";
import { FRAMES } from "@/lib/frames";
import { useT } from "@/lib/i18n/client";
import { setFrame } from "./actions";

/** Every level unlocks its frame. The person wears any frame they have reached. */
export function FramePicker({ level, current, name, avatarUrl, titles }: { level: number; current: number; name: string; avatarUrl: string | null; titles: Record<number, string> }) {
  const t = useT();
  const [selected, setSelected] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label={t("Profile frame")}>
        {FRAMES.map((f) => {
          const unlocked = f.level <= level;
          const on = selected === f.level;
          return (
            <li key={f.level}>
              <button
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={unlocked ? t("{frame} frame", { frame: t(f.name) }) : t("{frame} frame, unlocks at level {n}", { frame: t(f.name), n: f.level })}
                disabled={!unlocked || pending}
                onClick={() => {
                  if (on) return;
                  const previous = selected;
                  setSelected(f.level);
                  setError(null);
                  start(async () => {
                    const result = await setFrame(f.level);
                    if (!result.ok) {
                      setSelected(previous);
                      setError(result.error ?? t("The frame could not be saved."));
                    }
                  });
                }}
                className={cn(
                  "flex w-full flex-col items-center gap-2 rounded-[12px] border px-2 py-3 text-center transition-colors",
                  on ? "border-primary/60 bg-primary-soft" : "border-line hover:border-line-strong",
                  !unlocked && "cursor-not-allowed opacity-45 hover:border-line",
                )}
              >
                <Avatar url={avatarUrl} name={name} size={44} frame={f.level} />
                <span className="text-xs font-medium text-ink">{t(f.name)}</span>
                <span className="flex items-center gap-1 text-[11px] text-ink-faint">
                  {unlocked ? null : <Lock size={10} aria-hidden />}
                  {f.level === 1 ? t("Everyone") : `${t("Level {n}", { n: f.level })}${titles[f.level] ? ` · ${t(titles[f.level])}` : ""}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className="mt-3 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
