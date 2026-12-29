import { Check, ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeIcon } from "@/components/badge-icon";
import { PillarIcon } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { PILLAR_META } from "@/lib/pillars";
import { tx } from "@/lib/plan";
import { getPremium } from "@/lib/premium";
import { isFree } from "@/lib/premium-limits";
import { getMyProgrammes, getProgrammes, getSquadProgrammes } from "@/lib/programme-data";
import { PACE_META, WEEKS } from "@/lib/programmes";
import { onOffer } from "@/lib/programmes";
import { InviteSquad, LeaveProgramme, RetryStep, StartProgramme } from "./programme-forms";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [{ id }, t, { programmes }] = await Promise.all([params, getT(), getProgrammes()]);
  const programme = programmes.find((p) => p.id === id);
  return { title: programme ? t(programme.title) : t("Programmes") };
}

export default async function ProgrammePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, t, { programmes, steps: allSteps }] = await Promise.all([params, getT(), getProgrammes()]);
  const programme = programmes.find((p) => p.id === id);
  if (!programme) notFound();
  const steps = allSteps.filter((s) => s.programme_id === programme.id);
  const [{ current, finished }, mates, premium, { supabase, user }] = await Promise.all([getMyProgrammes(allSteps), getSquadProgrammes(), getPremium(), getSession()]);
  const mine = current?.programme_id === programme.id ? current : null;
  const past = finished.find((f) => f.programme_id === programme.id) ?? null;
  const other = current && !mine ? programmes.find((p) => p.id === current.programme_id) : null;
  // A second month waits for its first.
  const first = programme.follows && !finished.some((f) => f.programme_id === programme.follows) ? (programmes.find((p) => p.id === programme.follows) ?? null) : null;
  const fill = PILLAR_META[programme.pillar].fill;
  const here = mates.filter((m) => m.programme_id === programme.id);
  const { data: badge } = programme.badge_id ? await supabase.from("badges").select("name, icon").eq("id", programme.badge_id).maybeSingle() : { data: null };
  const { data: member } = await supabase.from("squad_members").select("squad_id").eq("user_id", user.id).maybeSingle();
  // After finishing, the month that follows this one comes first.
  const next = onOffer(programmes, finished.map((f) => f.programme_id))
    .filter((p) => p.id !== programme.id && !finished.some((f) => f.programme_id === p.id))
    .sort((a, b) => Number(b.follows === programme.id) - Number(a.follows === programme.id))
    .slice(0, 2);

  return (
    <div data-programme-page={programme.id} data-programme-state={mine ? "active" : past ? "finished" : "open"}>
      <Link href="/challenges?tab=programmes" className="mb-4 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ChevronLeft size={15} aria-hidden /> {t("All programmes")}
      </Link>

      <Card>
        <p className="flex items-center gap-1.5 text-xs text-ink-muted">
          <PillarIcon pillar={programme.pillar} size={14} />
          {t("30-day programme")} · {t(PILLAR_META[programme.pillar].label)}
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t(programme.title)}</h1>
        <p className="mt-2 max-w-2xl leading-relaxed text-ink-muted">{t(programme.summary)}</p>
        <p className="mt-4 max-w-2xl rounded-[10px] bg-surface-2/60 px-4 py-3 text-sm leading-relaxed text-ink" data-programme-outcome>
          <span className="text-ink-muted">{t("After thirty days:")}</span> {t(programme.outcome)}
        </p>

        {mine ? (
          <div className="mt-6" data-programme-progress>
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
              <p className="font-medium text-ink">{t("Week {n} of 4", { n: mine.week })}</p>
              <p className="tabular-nums text-ink-muted">
                {t.n(mine.total, "{done} of {n} step verified", "{done} of {n} steps verified", { done: mine.done, n: mine.total })} · {tx(t, PACE_META[mine.pace].label, "pace")}
              </p>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={t("Programme progress")} aria-valuemin={0} aria-valuemax={mine.total} aria-valuenow={mine.done}>
              <div className="bar-fill h-full rounded-full" data-pillar-fill={programme.pillar} style={{ width: `${mine.total ? (mine.done / mine.total) * 100 : 0}%`, background: fill }} />
            </div>
          </div>
        ) : null}

        {past && !mine ? (
          <div className="mt-6 flex items-center gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3" data-programme-finished>
            {badge ? <BadgeIcon icon={badge.icon} size={22} className="shrink-0 text-ink" /> : <Check size={20} className="shrink-0 text-ink" aria-hidden />}
            <p className="text-sm text-ink">
              {t("You finished this programme on {date}.", { date: t.date(past.completed_at ?? past.started_at) })}{" "}
              <span className="text-ink-muted">{t.n(past.done, "{n} step verified.", "{n} steps verified.", { n: past.done })}</span>
            </p>
          </div>
        ) : null}
      </Card>

      {mine ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <Card>
            <CardHeader title={t("Your thirty days")} />
            <ol className="space-y-5">
              {WEEKS.map((week) => {
                const open = week <= mine.week;
                return (
                  <li key={week} data-week={week} data-week-state={week < mine.week ? "done" : week === mine.week ? "current" : "ahead"}>
                    <h3 className={cn("flex items-center gap-2 text-sm font-semibold", open ? "text-ink" : "text-ink-faint")}>
                      {t("Week {n}", { n: week })}
                      {week < mine.week ? <Check size={14} aria-hidden /> : null}
                      {week === mine.week ? <span className="text-xs font-normal text-primary">{t("you are here")}</span> : null}
                      {week > mine.week ? <span className="text-xs font-normal">{t("opens when week {n} is done", { n: week - 1 })}</span> : null}
                    </h3>
                    <ul className="mt-2 space-y-2">
                      {steps
                        .filter((s) => s.week === week)
                        .map((s) => {
                          const st = mine.steps[s.id];
                          const pct = st.target > 0 ? Math.min(100, Math.round((st.progress / st.target) * 100)) : 0;
                          return (
                            <li key={s.id} className={cn("rounded-[10px] bg-surface-2/60 px-4 py-3", (st.state === "ahead" || st.state === "left-out") && "opacity-60")} data-step={s.id} data-step-state={st.state}>
                              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                                <p className="min-w-0 font-medium text-ink">
                                  {st.userChallengeId ? (
                                    <Link href={`/challenges/${st.userChallengeId}`} className="hover:underline" data-step-link>
                                      {t(s.title)}
                                    </Link>
                                  ) : (
                                    t(s.title)
                                  )}
                                </p>
                                {st.state === "done" ? (
                                  <span className="flex items-center gap-1 text-xs text-ink">
                                    <Check size={13} aria-hidden /> {tx(t, "Verified", "step")}
                                  </span>
                                ) : st.state === "running" && st.userChallengeId ? (
                                  <Link href={`/challenges/${st.userChallengeId}`} className={buttonClass(pct >= 100 ? "primary" : "secondary", "sm")}>
                                    {pct >= 100 ? t("Complete it") : t("Log progress")}
                                  </Link>
                                ) : st.state === "closed" ? (
                                  <RetryStep programme={programme.id} step={s.id} />
                                ) : st.state === "left-out" ? (
                                  <span className="text-xs text-ink-muted">{t("Left out")}</span>
                                ) : null}
                              </div>
                              {st.state === "running" ? (
                                <div className="mt-2.5 flex items-center gap-3">
                                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
                                    <div className="bar-fill h-full rounded-full" data-pillar-fill={programme.pillar} style={{ width: `${pct}%`, background: fill }} />
                                  </div>
                                  <span className="shrink-0 tabular-nums text-xs text-ink-muted">
                                    {t.num(st.progress)} / {t.num(st.target)} {t(s.unit)}
                                  </span>
                                </div>
                              ) : st.state === "closed" ? (
                                <p className="mt-1.5 text-sm text-ink-muted">{t("This step was closed before it was verified. The programme waits: start it again whenever you are ready.")}</p>
                              ) : s.description && st.state !== "done" ? (
                                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{t(s.description)}</p>
                              ) : null}
                            </li>
                          );
                        })}
                    </ul>
                  </li>
                );
              })}
            </ol>
          </Card>

          <div className="space-y-4">
            <Card data-programme-squad>
              <CardHeader title={t("Together")} />
              {here.length ? (
                <ul className="mb-4 space-y-2">
                  {here.map((m) => (
                    <li key={m.user_id} className="flex items-baseline justify-between gap-3 text-sm" data-squad-mate>
                      <span className="truncate text-ink">{m.display_name || m.username}</span>
                      <span className="shrink-0 text-xs text-ink-muted">{t("Week {n} of 4", { n: m.week })}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {member ? (
                <>
                  <p className="mb-3 text-sm leading-relaxed text-ink-muted">{t("Thirty days are easier with company. Let your squad know you have begun, so they can start it too.")}</p>
                  <InviteSquad programme={programme.id} />
                </>
              ) : (
                <p className="text-sm leading-relaxed text-ink-muted">
                  {t("In a squad you can do a programme side by side.")}{" "}
                  <Link href="/squad" className="font-medium text-primary hover:underline">
                    {t("Start or join one.")}
                  </Link>
                </p>
              )}
            </Card>
            <Card>
              <CardHeader title={t("How it works")} />
              <ul className="space-y-2 text-sm leading-relaxed text-ink-muted">
                <li>{t("Each step is one of your own challenges: log it, then complete it.")}</li>
                <li>{t("The next week opens when this week’s steps are verified.")}</li>
                <li>{t("A slow week costs nothing. The programme waits for you.")}</li>
              </ul>
              <div className="mt-4">
                <LeaveProgramme programme={programme.id} />
              </div>
            </Card>
          </div>
        </div>
      ) : (
        <Card className="mt-4">
          {other ? (
            <Notice tone="info">
              {t("You are on “{title}”. One programme runs at a time: finish it or leave it before starting this one.", { title: t(other.title) })}{" "}
              <Link href={`/programmes/${other.id}`} className="font-medium underline">
                {t("Open it")}
              </Link>
            </Notice>
          ) : first ? (
            <Notice tone="info">
              <span data-programme-second>{t("This is a second month. It opens when you finish “{title}”.", { title: t(first.title) })}</span>{" "}
              <Link href={`/programmes/${first.id}`} className="font-medium underline">
                {t("Open it")}
              </Link>
            </Notice>
          ) : programme.premium && isFree(premium) ? (
            <Notice tone="info">
              {t("This programme is part of premium.")}{" "}
              <Link href="/premium" className="font-medium underline">
                {t("See premium")}
              </Link>
            </Notice>
          ) : (
            <>
              <CardHeader title={past ? t("Do it again") : t("The whole programme, before you begin")} />
              {here.length ? (
                <p className="mb-5 text-sm text-ink-muted" data-squad-here>
                  {t.n(here.length, "{names} from your squad is on this programme.", "{names} from your squad are on this programme.", { names: here.map((m) => m.display_name || m.username).join(", ") })}
                </p>
              ) : null}
              <StartProgramme programme={programme.id} steps={steps} />
            </>
          )}
          {other || first || (programme.premium && isFree(premium)) ? (
            <ol className="mt-5 space-y-4">
              {WEEKS.map((week) => (
                <li key={week}>
                  <h3 className="text-sm font-semibold text-ink">{t("Week {n}", { n: week })}</h3>
                  <ul className="mt-1.5 space-y-1 text-sm text-ink-muted">
                    {steps.filter((s) => s.week === week).map((s) => (
                      <li key={s.id}>{t(s.title)}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          ) : null}
        </Card>
      )}

      {past && !mine && next.length ? (
        <Card className="mt-4" data-programme-next>
          <CardHeader title={t("What could come next")} />
          <ul className="grid gap-2 sm:grid-cols-2">
            {next.map((p) => (
              <li key={p.id} className="relative rounded-[10px] bg-surface-2/60 px-4 py-3">
                <p className="flex items-center gap-1.5 text-xs text-ink-muted">
                  <PillarIcon pillar={p.pillar} size={13} /> {t(PILLAR_META[p.pillar].label)}
                </p>
                <Link href={`/programmes/${p.id}`} className="mt-1 block font-medium text-ink after:absolute after:inset-0 after:rounded-[10px]">
                  {t(p.title)}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
