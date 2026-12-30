import { DataImage } from "@/lib/data-saver/client";
import { libraryTitle } from "@/lib/challenge-text";
import { badgeDescription } from "@/lib/badge-text";
import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BadgeIcon } from "@/components/badge-icon";
import { LevelCard } from "@/components/level-card";
import { LifeRadar } from "@/components/life-radar";
import { PageHeader } from "@/components/page-header";
import { PillarIcon } from "@/components/pillar";
import { Card, CardHeader } from "@/components/ui/card";
import { Fold } from "@/components/ui/fold";
import { FoldHash } from "@/components/ui/fold-hash";
import { cn } from "@/lib/cn";
import { getBadges, getJourneyAnalytics } from "@/lib/coach-data";
import { getLevels, getPillarScores, getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/translate";
import { frameOf } from "@/lib/frames";
import { levelState } from "@/lib/levels";
import { getSkillSummary } from "@/lib/pillar-journey";
import { pillarRank } from "@/lib/pillar-rank";
import { RECORD_LABEL, getRecords, recordUnit } from "@/lib/records";
import { PILLARS, PILLAR_META } from "@/lib/pillars";
import { getProofPictures } from "@/lib/squad-data";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("My Journey") };
}

/** Timeline lines arrive as English sentences built around a title; the fixed part is translated here. */
function timelineLabel(label: string, t: T): string {
  if (t.locale === "en") return label;
  const verified = /^Verified “([\s\S]*)” · \+(\d+) XP$/.exec(label);
  if (verified) return t("Verified “{title}” · +{xp} XP", { title: verified[1], xp: verified[2] });
  const badge = /^Earned the badge ([\s\S]*)$/.exec(label);
  if (badge) return t("Earned the badge {badge}", { badge: t(badge[1]) });
  const dream = /^Made a dream real: ([\s\S]*)$/.exec(label);
  if (dream) return t("Made a dream real: {title}", { title: dream[1] });
  return t(label);
}

export default async function JourneyPage() {
  const [{ profile }, scores, levels, badges, analytics, skills, pictures] = await Promise.all([getSession(), getPillarScores(), getLevels(), getBadges(), getJourneyAnalytics(), getSkillSummary(PILLARS), getProofPictures()]);
  const records = await getRecords();
  const t = await getT();
  const earned = badges.filter((b) => b.earned_at).length;
  const lastBadge = badges.filter((b) => b.earned_at).sort((a, b) => (b.earned_at ?? "").localeCompare(a.earned_at ?? ""))[0];
  const maxXp = Math.max(1, ...analytics.weeks.map((w) => w.xp));
  const maxPillar = Math.max(1, ...PILLARS.map((p) => analytics.byPillar[p]));
  const state = levelState(levels, profile.level, profile.xp, scores);
  const gate = levels.find((l) => l.level > profile.level && l.min_pillar_score > 0)?.min_pillar_score ?? null;

  return (
    <div>
      <PageHeader eyebrow={t("My Journey")} title={t("Where you stand")} description={t("Levels measure effort and verified accomplishment, never income or appearance.")} />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title={t("Life Radar")} />
          <LifeRadar muted scores={scores} gate={gate} height={340} />
        </Card>

        <div className="min-w-0 space-y-4">
          <LevelCard muted state={state} xp={profile.xp} scores={scores} />
          <Link href="/recap" className="flex items-center justify-between gap-3 rounded-[10px] bg-surface-2/60 px-4 py-3 text-sm" data-recap-link>
            <span className="text-ink-muted">{t("Your week in ASCEND: what you verified, and a card to share.")}</span>
            <span className="shrink-0 font-medium text-primary">{t("See my week")}</span>
          </Link>
          <Card>
            <CardHeader title={t("Pillars")} />
            <ul className="space-y-3.5">
              {PILLARS.map((p) => (
                <li key={p}>
                  <Link href={`/journey/${p}`} className="group -mx-2 block rounded-[10px] px-2 py-1 transition-colors hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:outline-primary" data-pillar-link={p}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-ink">
                      <span className="truncate group-hover:underline">{t(PILLAR_META[p].label)}</span>
                      <span className="hidden truncate text-xs font-normal text-ink-faint sm:inline">
                        {t(pillarRank(scores[p]).name)}
                        {skills[p]
                          ? ` · ${t("{unlocked} of {total} skills", { unlocked: skills[p]!.unlocked, total: skills[p]!.total })}${skills[p]!.available ? ` · ${t("{n} to spend", { n: skills[p]!.available })}` : ""}`
                          : ""}
                      </span>
                    </span>
                    <span className="tabular-nums text-ink-muted">
                      {scores[p]}
                      <span className="text-ink-faint"> / 100</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3">
                    <div className="bar-fill h-full rounded-full" data-pillar-fill={p} style={{ width: `${scores[p]}%`, background: PILLAR_META[p].fill }} />
                  </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      <FoldHash />
      <Fold id="levels" className="mt-4" title={t("Levels")} summary={state.next ? t("Next: {title} at {xp} XP", { title: t(state.next.title), xp: t.num(state.next.xp_required) }) : t("You are at the top level.")}>
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {levels.map((l) => {
            const reached = l.level <= profile.level;
            const isCurrent = l.level === profile.level;
            return (
              <li
                key={l.level}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "rounded-[10px] border px-3.5 py-3",
                  isCurrent ? "border-line-strong bg-surface-2" : "border-line bg-surface-2/50",
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="tabular-nums text-xs text-ink-faint">{t("LV {n}", { n: l.level })}</span>
                  {reached ? <Check size={14} className="text-primary" aria-label={t("Reached")} /> : <Lock size={13} className="text-ink-faint" aria-label={t("Locked")} />}
                </div>
                <p className={cn("mt-1.5 font-medium", reached ? "text-ink" : "text-ink-muted")}>{t(l.title)}</p>
                <p className="mt-0.5 text-xs tabular-nums text-ink-faint">
                  {t.num(l.xp_required)} {t("XP")}{l.min_pillar_score > 0 ? ` · ${t("{n}+ each", { n: l.min_pillar_score })}` : ""}
                </p>
                {l.level > 1 ? <p className="mt-1 text-xs text-ink-faint">{t("Unlocks the {frame} frame and a special mission", { frame: t(frameOf(l.level).name) })}</p> : null}
              </li>
            );
          })}
        </ol>
      </Fold>

      <Fold
        id="numbers"
        className="mt-4"
        title={t("Your numbers")}
        summary={t.n(analytics.totals.activeDays30, "{verified} verified · {n} active day in the last 30", "{verified} verified · {n} active days in the last 30", { verified: String(analytics.totals.verified), n: String(analytics.totals.activeDays30) })}
      >
      {records.length ? (
        <section className="mb-6" data-records>
          <h3 className="text-sm font-semibold text-ink">{t("Personal records")}</h3>
          <p className="mb-3 mt-0.5 text-sm text-ink-muted">{t("Measured against nobody but you.")}</p>
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((r) => (
              <div key={r.key} className="min-w-0 rounded-[10px] bg-surface-2/60 px-3.5 py-3" data-record={r.key}>
                <dt className="text-xs text-ink-muted">{t(RECORD_LABEL[r.key].label)}</dt>
                <dd className="mt-1 text-sm text-ink">
                  <span className="text-lg font-semibold tabular-nums">{t.num(r.value)}</span> {recordUnit(r.key, r.value, t)}
                </dd>
                <dd className="mt-0.5 truncate text-xs text-ink-faint">
                  {r.key === "longest" && r.title ? `${libraryTitle(r.title, t)} · ` : ""}
                  {r.key === "longest"
                    ? t.date(r.on)
                    : r.key === "month_verified"
                      ? new Date(`${r.on}T00:00:00Z`).toLocaleDateString(t.locale === "en" ? "en-GB" : t.intl, { month: "long", year: "numeric", timeZone: "UTC" })
                      : t("week ending {date}", { date: t.date(r.on) })}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        <section className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold text-ink">{t("XP earned, last 8 weeks")}</h3>
          {analytics.weeks.some((w) => w.xp > 0) ? (
            <ol className="flex h-40 items-end gap-2" aria-label={t("XP earned per week")}>
              {analytics.weeks.map((w) => (
                <li key={w.start} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
                  <span className="text-xs tabular-nums text-ink-muted">{w.xp || ""}</span>
                  <span className="bar-fill w-full rounded-t-[6px] bg-primary" style={{ height: `${Math.max(w.xp ? 6 : 2, (w.xp / maxXp) * 100)}%`, opacity: w.xp ? 1 : 0.25 }} />
                  <span className="text-xs text-ink-faint">
                    <span className="sr-only">{t("Week of ")}</span>
                    {t.locale === "en" ? t.date(w.start).replace(/,? \d{4}$/, "") : t.date(w.start, { year: undefined })}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-muted">{t("No XP in the last eight weeks yet. Verify a challenge and it shows here.")}</p>
          )}
          <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4 text-sm">
            <div>
              <dt className="text-ink-faint">{t("Verified")}</dt>
              <dd className="mt-0.5 text-lg tabular-nums text-ink">{analytics.totals.verified}</dd>
            </div>
            <div>
              <dt className="text-ink-faint">{t("Completion rate")}</dt>
              <dd className="mt-0.5 text-lg tabular-nums text-ink">{analytics.totals.completionRate === null ? "—" : `${analytics.totals.completionRate}%`}</dd>
            </div>
            <div>
              <dt className="text-ink-faint">{t("Active days (30)")}</dt>
              <dd className="mt-0.5 text-lg tabular-nums text-ink">{analytics.totals.activeDays30}</dd>
            </div>
          </dl>
        </section>
        <section className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold text-ink">{t("Verified challenges by pillar")}</h3>
          <ul className="space-y-3">
            {PILLARS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm">
                <span className="flex w-24 shrink-0 items-center gap-2 text-ink">
                  <PillarIcon pillar={p} muted />
                  {t(PILLAR_META[p].label)}
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-3">
                  <span className="bar-fill block h-full rounded-full" data-pillar-fill={p} style={{ width: `${(analytics.byPillar[p] / maxPillar) * 100}%`, background: PILLAR_META[p].fill }} />
                </span>
                <span className="w-6 text-right tabular-nums text-ink-muted">{analytics.byPillar[p]}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      </Fold>

      <Fold
        id="achievements"
        className="mt-4"
        title={t("Badges · {earned} of {total}", { earned, total: badges.length })}
        summary={lastBadge ? t("Latest: {name}", { name: t(lastBadge.name) }) : t("None earned yet. The first comes with your first verified challenge.")}
      >
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {badges.map((b) => {
            return (
              <li key={b.id} className={cn("flex items-start gap-3 rounded-[10px] border px-3.5 py-3", b.earned_at ? "border-line bg-surface-2/60" : "border-dashed border-line opacity-60")}>
                <span
                  className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-line bg-surface-2 text-ink-muted"
                  data-badge-tile={b.earned_at ? "earned" : "locked"}
                >
                  {b.earned_at ? <BadgeIcon icon={b.icon} size={18} /> : <Lock size={15} className="text-ink-faint" aria-hidden />}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink">{t(b.name)}</p>
                  <p className="text-sm text-ink-muted">{badgeDescription(b.description, t)}</p>
                  <p className="mt-0.5 text-xs text-ink-faint">{b.earned_at ? t("Earned {date}", { date: t.date(b.earned_at.slice(0, 10)) }) : t("Not earned yet")}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </Fold>

      {pictures.length ? (
        <Fold id="pictures" className="mt-4" title={t("What you did, in pictures")} summary={t.n(pictures.length, "{n} photo", "{n} photos", { n: String(pictures.length) })}>
          <p className="mb-4 text-sm text-ink-muted">{t("The photos you gave as proof for challenges you verified. Only you can see them.")}</p>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" data-proof-pictures>
            {pictures.map((p) => {
              const title = p.source === "template" ? t(p.title) : p.title;
              return (
                <li key={p.id}>
                  <DataImage src={p.url} alt={title} href={`/challenges/${p.challengeId}`} linkLabel={t("Open “{title}”", { title })} loading="lazy" className="aspect-square w-full rounded-[8px] bg-surface-2 object-cover" />
                </li>
              );
            })}
          </ul>
        </Fold>
      ) : null}

      <Fold id="history" className="mt-4" title={t("How you got here")} summary={analytics.timeline[0] ? timelineLabel(analytics.timeline[0].label, t) : undefined}>
        <ol className="space-y-3">
          {analytics.timeline.map((e, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span aria-hidden className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", e.kind === "badge" || e.kind === "dream" ? "bg-ink-muted" : e.kind === "challenge" ? "bg-primary" : "bg-ink-faint")} />
              <span className="min-w-0 flex-1 text-ink">{timelineLabel(e.label, t)}</span>
              <time dateTime={e.date} className="shrink-0 text-ink-faint">
                {t.date(e.date.slice(0, 10))}
              </time>
            </li>
          ))}
        </ol>
      </Fold>
    </div>
  );
}
