"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createChallenge } from "@/app/(app)/challenges/actions";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import type { LinkedChallenge } from "@/lib/money-data";
import { setMoneyLink } from "./actions";

type Starter = { id: "track" | "budget"; title: string; description: string; target: number; unit: string; difficulty: number };
/** Two challenges the money log can count by itself. They are written in the person's language when created. */
const STARTERS: Starter[] = [
  { id: "track", title: "Track every expense for 14 days", description: "Write down everything you spend for two weeks. No judgement, just the record.", target: 14, unit: "days tracked", difficulty: 1 },
  { id: "budget", title: "Follow your budget for 30 days", description: "Stay inside the budget you set for the month, one day at a time. Adjust the plan if it was unrealistic.", target: 30, unit: "days on budget", difficulty: 2 },
];

/** The person's running Financial challenges, and whether this log counts days on each of them. */
export function LinkedChallenges({ challenges, hasBudget }: { challenges: LinkedChallenge[]; hasBudget: boolean }) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // The box answers at once; if the change cannot be saved it goes back.
  const [chosen, setChosen] = useState<Record<string, boolean>>({});
  const counted = challenges.filter((c) => c.counts);
  const others = challenges.filter((c) => !c.counts);
  // A starter is offered until a challenge with the same unit is running.
  const offered = STARTERS.filter((s) => !challenges.some((c) => c.counts && (c.unit === s.unit || c.unit === t(s.unit))));

  const begin = (s: Starter) =>
    start(async () => {
      setError(null);
      const result = await createChallenge(
        {
          title: t(s.title),
          description: t(s.description),
          pillars: ["wealth"],
          difficulty: s.difficulty,
          cadence: "daily",
          target_value: s.target,
          unit: t(s.unit),
          duration_days: s.target,
          proof_type: "reflection",
          verification_level: "proof",
          visibility: "private",
          goal_link: "",
          tag: "budget",
        },
        true,
      );
      if (!result.ok) return setError(result.error);
      router.push(`/challenges/${result.id}`);
    });

  return (
    <div data-money-challenges>
      <p className="-mt-1 text-sm leading-relaxed text-ink-muted">
        {t("On a budget challenge measured in days, every day you keep this record counts as one day. The challenge still needs its proof before it is verified.")}
      </p>
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}

      {counted.length ? (
        <ul className="mt-4 space-y-2">
          {counted.map((c) => (
            <li key={c.id} className="rounded-[10px] bg-surface-2/60 p-3" data-money-linked={(chosen[c.id] ?? c.auto) ? "on" : "off"}>
              <Link href={`/challenges/${c.id}`} className="block text-sm font-medium text-ink hover:text-primary">
                {c.title}
              </Link>
              <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
                {t.num(c.progress)} / {t.num(c.target)} {c.unit}
              </p>
              <label className="mt-2 flex items-center gap-2 text-xs text-ink-muted">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--primary)]"
                  checked={chosen[c.id] ?? c.auto}
                  disabled={pending}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setChosen((now) => ({ ...now, [c.id]: on }));
                    start(async () => {
                      setError(null);
                      const result = await setMoneyLink(c.id, on);
                      if (!result.ok) {
                        setError(result.error);
                        setChosen((now) => ({ ...now, [c.id]: !on }));
                      }
                    });
                  }}
                />
                {t("Count the days from this log")}
              </label>
            </li>
          ))}
        </ul>
      ) : null}

      {offered.length ? (
        <ul className="mt-4 space-y-2">
          {offered.map((s) => {
            const blocked = s.id === "budget" && !hasBudget;
            return (
              <li key={s.id} className="rounded-[10px] bg-surface-2/60 p-3" data-money-starter={s.id}>
                <p className="text-sm font-medium text-ink">{t(s.title)}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{blocked ? t("Set a budget for the month first, then start this one.") : t(s.description)}</p>
                <Button variant="secondary" size="sm" className="mt-2" disabled={pending || blocked} onClick={() => begin(s)}>
                  {t("Start this challenge")}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}

      {others.length ? (
        <div className="mt-4">
          <p className="text-xs font-medium text-ink-faint">{t("Your other Financial challenges")}</p>
          <ul className="mt-1.5 space-y-1">
            {others.map((c) => (
              <li key={c.id}>
                <Link href={`/challenges/${c.id}`} className="text-sm text-ink-muted hover:text-primary">
                  {c.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
