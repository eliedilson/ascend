"use client";

import { Check, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { unlockSkill } from "@/app/(app)/journey/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { Skill, SkillTree as Tree } from "@/lib/pillar-journey";

type State = "unlocked" | "available" | "short" | "locked";

function stateOf(skill: Skill, tree: Tree): State {
  if (skill.unlocked_at) return "unlocked";
  const parent = skill.parent_id ? tree.skills.find((s) => s.id === skill.parent_id) : null;
  if (parent && !parent.unlocked_at) return "locked";
  return tree.available >= skill.cost ? "available" : "short";
}

/**
 * The skill tree of one pillar: three branches of three skills. Each branch unlocks in
 * order. On a phone the branches stack and each one reads left to right.
 */
export function SkillTree({ tree, color }: { tree: Tree; color: string }) {
  const router = useRouter();
  const t = useT();
  const first = tree.skills.find((s) => stateOf(s, tree) === "available") ?? tree.skills.find((s) => !s.unlocked_at) ?? tree.skills[0];
  const [selected, setSelected] = useState<string | null>(first?.id ?? null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [just, setJust] = useState<string | null>(null);

  const branches = [...new Set(tree.skills.map((s) => s.branch))].map((b) => tree.skills.filter((s) => s.branch === b).sort((a, z) => a.tier - z.tier));
  const current = tree.skills.find((s) => s.id === selected) ?? null;
  const currentState = current ? stateOf(current, tree) : null;
  const parent = current?.parent_id ? tree.skills.find((s) => s.id === current.parent_id) : null;

  const unlock = (id: string) =>
    start(async () => {
      setMessage(null);
      const result = await unlockSkill(id);
      if (!result.ok) return setMessage({ ok: false, text: result.error });
      setMessage({ ok: true, text: t("{skill} unlocked.", { skill: t(result.name) }) });
      setJust(id);
      router.refresh();
    });

  return (
    <div data-skill-tree>
      <p className="text-sm text-ink-muted">
        {t.rich(
          tree.available === 1
            ? "<n>{n}</n> skill point to spend · {earned} earned from verified challenges"
            : "<n>{n}</n> skill points to spend · {earned} earned from verified challenges",
          {
            n: (c) => (
              <span key="points" className="tabular-nums text-ink" data-skill-points>
                {c}
              </span>
            ),
          },
          { n: tree.available, earned: tree.earned },
        )}
      </p>

      <div className="stagger mt-5 grid grid-cols-1 gap-5 md:grid-cols-3" role="group" aria-label={t("Skill tree")}>
        {branches.map((branch) => (
          <div key={branch[0].branch} data-branch={branch[0].branch}>
            <h4 className="text-sm font-medium text-ink-muted">{t(branch[0].branch_name)}</h4>
            <ol className="mt-3 flex items-stretch md:flex-col">
              {branch.map((skill, i) => {
                const state = stateOf(skill, tree);
                const on = state === "unlocked";
                return (
                  <li key={skill.id} className="flex min-w-0 flex-1 items-center md:flex-col md:items-stretch">
                    {i > 0 ? (
                      <span
                        aria-hidden
                        className="h-px w-3 shrink-0 md:mx-auto md:h-4 md:w-px"
                        style={{ background: branch[i - 1].unlocked_at ? color : "var(--border)" }}
                      />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(skill.id);
                        setMessage(null);
                      }}
                      aria-pressed={selected === skill.id}
                      data-skill={skill.id}
                      data-state={state}
                      className={cn(
                        "skill-node flex min-h-[4.75rem] min-w-0 flex-1 flex-col items-start justify-center gap-1 rounded-[10px] border px-2.5 py-2 text-left md:min-h-[4.25rem] md:flex-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:px-3",
                        state === "locked" && "border-line bg-surface-2/40 text-ink-faint",
                        state === "short" && "border-line bg-surface-2/60 text-ink-muted",
                        selected === skill.id && "ring-2 ring-primary/60 ring-offset-2 ring-offset-surface",
                        just === skill.id && on && "skill-pop",
                      )}
                      style={
                        on
                          ? { borderColor: color, background: `color-mix(in srgb, ${color} 16%, transparent)`, color: "var(--text)" }
                          : state === "available"
                            ? { borderColor: `color-mix(in srgb, ${color} 60%, transparent)`, color: "var(--text)" }
                            : undefined
                      }
                    >
                      <span className="flex items-center gap-1 text-[10px] font-medium uppercase tracking-[0.08em] sm:gap-1.5 sm:text-xs sm:tracking-[0.1em]" style={on || state === "available" ? { color } : undefined}>
                        {on ? <Check size={12} aria-hidden /> : state === "locked" ? <Lock size={11} aria-hidden /> : null}
                        {/* On a narrow phone the tick or padlock says it; the word would run out of the box. */}
                        {on ? <span className="sr-only sm:not-sr-only">{t("Unlocked")}</span> : state === "locked" ? <span className="sr-only sm:not-sr-only">{t("Locked")}</span> : t.n(skill.cost, "{n} pt", "{n} pts")}
                      </span>
                      <span className="line-clamp-3 block w-full hyphens-auto break-words text-[13px] font-medium leading-tight sm:line-clamp-2 sm:text-sm">{t(skill.name)}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>

      {current && currentState ? (
        <div className="mt-5 rounded-[10px] bg-surface-2/60 p-4" data-skill-detail aria-live="polite">
          <p className="text-sm font-medium text-ink-muted">
            {t("{branch} · step {n} of 3", { branch: t(current.branch_name), n: current.tier })}
          </p>
          <p className="mt-1.5 font-medium text-ink">{t(current.name)}</p>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t(current.description)}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {currentState === "unlocked" ? (
              <p className="text-sm text-ink-muted">
                {t("Unlocked {date}.", {
                  date: new Date(current.unlocked_at as string).toLocaleDateString(t.locale === "en" ? "en-GB" : t.intl, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
                })}
              </p>
            ) : currentState === "available" ? (
              <Button size="sm" disabled={pending} onClick={() => unlock(current.id)} data-skill-unlock>
                {t.n(current.cost, "Unlock for {n} point", "Unlock for {n} points")}
              </Button>
            ) : currentState === "short" ? (
              <p className="text-sm text-ink-muted">
                {t.n(
                  current.cost,
                  "Needs {n} point; you have {available}. Each verified challenge in this pillar earns 1, or 2 with proof or peer review.",
                  "Needs {n} points; you have {available}. Each verified challenge in this pillar earns 1, or 2 with proof or peer review.",
                  { available: tree.available },
                )}
              </p>
            ) : (
              <p className="text-sm text-ink-muted">{t("Opens after {skill}.", { skill: parent ? t(parent.name) : t("the step before it") })}</p>
            )}
            {message ? (
              <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-sm text-success" : "text-sm text-danger"}>
                {message.text}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
