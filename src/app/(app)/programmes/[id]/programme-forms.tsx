"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import { tx } from "@/lib/plan";
import { PACES, PACE_META, WEEKS, programmeTarget, type Pace, type ProgrammeStep } from "@/lib/programmes";
import { inviteSquadToProgramme, leaveProgramme, retryProgrammeStep, startProgramme } from "../actions";

/**
 * Before starting: the whole programme, week by week. The person chooses a pace, leaves out
 * any step they do not want (each week keeps at least one), and starts it with one tap.
 */
export function StartProgramme({ programme, steps }: { programme: string; steps: ProgrammeStep[] }) {
  const t = useT();
  const router = useRouter();
  const [pace, setPace] = useState<Pace>("steady");
  const [skip, setSkip] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const kept = (week: number) => steps.filter((s) => s.due_week === week && !skip.includes(s.id)).length;
  const toggle = (step: ProgrammeStep) => {
    setError(null);
    if (skip.includes(step.id)) return setSkip(skip.filter((id) => id !== step.id));
    if (kept(step.due_week) <= 1) return setError(t("Keep at least one step in every week."));
    setSkip([...skip, step.id]);
  };

  return (
    <div data-programme-start>
      <fieldset>
        <legend className="text-sm font-medium text-ink">{t("Your pace")}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {PACES.map((p) => (
            <label
              key={p}
              className={cn(
                "cursor-pointer rounded-[10px] border px-3.5 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
                pace === p ? "border-line-strong bg-surface-2" : "border-line hover:border-line-strong",
              )}
            >
              <input type="radio" name="pace" value={p} checked={pace === p} onChange={() => setPace(p)} className="sr-only" data-pace={p} />
              <span className="block text-sm font-medium text-ink">{tx(t, PACE_META[p].label, "pace")}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">{t(PACE_META[p].hint)}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <ol className="mt-6 space-y-5">
        {WEEKS.map((week) => (
          <li key={week} data-week={week}>
            <h3 className="text-sm font-semibold text-ink">{t("Week {n}", { n: week })}</h3>
            <ul className="mt-2 space-y-2">
              {steps
                .filter((s) => s.week === week)
                .map((s) => {
                  const out = skip.includes(s.id);
                  return (
                    <li key={s.id} className={cn("rounded-[10px] bg-surface-2/60 px-4 py-3", out && "opacity-55")} data-step={s.id} data-step-kept={out ? "no" : "yes"}>
                      <label className="flex cursor-pointer items-start gap-3">
                        <input type="checkbox" checked={!out} onChange={() => toggle(s)} className="mt-1 size-4 shrink-0 accent-[var(--primary)]" aria-label={t("Include “{title}”", { title: t(s.title) })} />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <span className={cn("font-medium text-ink", out && "line-through")}>{t(s.title)}</span>
                            <span className="tabular-nums text-xs text-ink-muted" data-step-target>
                              {t.num(programmeTarget(s, pace))} {t(s.unit)}
                              {s.due_week > s.week ? ` · ${t("the whole programme")}` : ""}
                            </span>
                          </span>
                          {s.description ? <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{t(s.description)}</span> : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
            </ul>
          </li>
        ))}
      </ol>

      {error ? (
        <div className="mt-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button
          size="lg"
          disabled={pending}
          data-start-programme
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await startProgramme({ programme, pace, skip });
              if (!result.ok) return setError(result.error);
              router.refresh();
            })
          }
        >
          {pending ? t("Starting…") : t("Start this programme")}
        </Button>
        <p className="text-sm text-ink-muted">{t("Week 1 begins today. Nothing later starts until the week before it is done.")}</p>
      </div>
    </div>
  );
}

export function RetryStep({ programme, step }: { programme: string; step: string }) {
  const t = useT();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        data-retry-step
        onClick={() =>
          start(async () => {
            const result = await retryProgrammeStep(programme, step);
            if (!result.ok) return setError(result.error);
            router.refresh();
          })
        }
      >
        {pending ? t("Starting…") : t("Try it again")}
      </Button>
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </span>
  );
}

export function InviteSquad({ programme }: { programme: string }) {
  const t = useT();
  const [note, setNote] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <Button
        size="sm"
        variant="secondary"
        disabled={pending || note?.tone === "success"}
        data-invite-squad
        onClick={() =>
          start(async () => {
            const result = await inviteSquadToProgramme(programme);
            if (!result.ok) return setNote({ tone: "error", text: result.error });
            setNote({
              tone: "success",
              text: result.sent ? t.n(result.sent, "{n} squad mate was told.", "{n} squad mates were told.", { n: result.sent }) : t("Everyone in your squad is already on a programme."),
            });
          })
        }
      >
        {t("Tell my squad")}
      </Button>
      {note ? (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}
    </div>
  );
}

export function LeaveProgramme({ programme }: { programme: string }) {
  const t = useT();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <Button size="sm" variant="ghost" onClick={() => setAsking(true)} data-leave-programme>
        {t("Leave this programme")}
      </Button>
    );
  }
  return (
    <div className="rounded-[10px] bg-surface-2/60 px-4 py-3" data-leave-confirm>
      <p className="text-sm text-ink">{t("Leave the programme? The steps you are on stay as your own challenges, and what you verified stays verified.")}</p>
      <div className="mt-3 flex gap-2">
        <Button
          size="sm"
          variant="danger"
          disabled={pending}
          data-leave-yes
          onClick={() =>
            start(async () => {
              const result = await leaveProgramme(programme);
              if (!result.ok) return setError(result.error);
              router.refresh();
            })
          }
        >
          {pending ? t("Leaving…") : t("Leave")}
        </Button>
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(false)}>
          {t("Stay")}
        </Button>
      </div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
