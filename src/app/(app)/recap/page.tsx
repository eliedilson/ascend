import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PillarIcon } from "@/components/pillar";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";
import { getLevels, getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { PILLAR_META } from "@/lib/pillars";
import { coachLine, getWeekRecap, shiftWeek, weekLabel, weekParam } from "@/lib/recap";
import { DataImage } from "@/lib/data-saver/client";
import { ShareCard } from "./share-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Your week in ASCEND") };
}

export default async function RecapPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const [{ week }, t, { profile }, levels] = await Promise.all([searchParams, getT(), getSession(), getLevels()]);
  const recap = await getWeekRecap(weekParam(week));

  if (!recap) {
    return (
      <div className="mx-auto max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{t("Your week in ASCEND")}</h1>
        <div className="mt-4">
          <Notice>{t("The weekly recap is not ready on this server yet. Its database file has to be run first.")}</Notice>
        </div>
      </div>
    );
  }

  const top = recap.pillars[0] ?? null;
  const level = levels.find((l) => l.level === profile.level);
  const name = profile.display_name || profile.username;
  const quiet = recap.verified === 0;

  return (
    <div className="mx-auto max-w-2xl" data-recap={recap.week_start}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{recap.current ? t("Your week so far") : t("Your week in ASCEND")}</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{weekLabel(recap.week_start, t)}</h1>
        </div>
        <nav className="flex shrink-0 gap-1" aria-label={t("Other weeks")}>
          <Link href={`/recap?week=${shiftWeek(recap.week_start, -1)}`} className={buttonClass("ghost", "sm")} aria-label={t("The week before")} data-recap-previous>
            <ChevronLeft size={16} aria-hidden />
          </Link>
          {recap.current ? null : (
            <Link href={`/recap?week=${shiftWeek(recap.week_start, 1)}`} className={buttonClass("ghost", "sm")} aria-label={t("The week after")} data-recap-next>
              <ChevronRight size={16} aria-hidden />
            </Link>
          )}
        </nav>
      </div>

      <p className="mt-4 text-lg leading-relaxed text-ink" data-recap-line>
        {coachLine(recap, t)}
      </p>
      <p className="mt-2 text-sm">
        <Link href="/coach?tab=reports" className="font-medium text-primary hover:text-primary-hover" data-recap-report>
          {t("Your three priorities for next week")}
        </Link>
      </p>

      <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" data-recap-facts>
        <Fact label={t("Challenges verified")} value={t.num(recap.verified)} />
        <Fact label={t("XP earned")} value={t.num(recap.xp)} />
        <Fact label={t("Streak")} value={t.n(recap.streak, "{n} week", "{n} weeks", { n: String(recap.streak) })} />
        <div className="rounded-[10px] bg-surface-2/60 p-4">
          <dt className="text-xs text-ink-faint">{t("Moved most")}</dt>
          <dd className="mt-1 flex items-center gap-1.5 text-base font-semibold text-ink" data-recap-pillar={top?.pillar ?? ""}>
            {top ? (
              <>
                <span style={{ color: PILLAR_META[top.pillar].fill }}>
                  <PillarIcon pillar={top.pillar} size={16} />
                </span>
                <span className="truncate">{t(PILLAR_META[top.pillar].short)}</span>
              </>
            ) : (
              "–"
            )}
          </dd>
        </div>
      </dl>

      {recap.pillars.length > 1 ? (
        <ul className="mt-2 space-y-2 rounded-[10px] bg-surface-2/60 p-4" data-recap-pillars>
          {recap.pillars.map((p) => (
            <li key={p.pillar} className="flex items-center gap-3 text-sm">
              <span className="w-24 shrink-0 truncate text-ink-muted">{t(PILLAR_META[p.pillar].short)}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full" style={{ width: `${Math.max(6, Math.round((p.points / recap.pillars[0].points) * 100))}%`, background: PILLAR_META[p.pillar].fill }} />
              </span>
              <span className="w-8 text-right tabular-nums text-ink-muted">+{p.points}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {recap.challenges.length ? (
        <Card className="mt-4">
          <CardHeader title={t("What you verified")} />
          <ul className="space-y-2" data-recap-challenges>
            {recap.challenges.map((c) => (
              <li key={c.id}>
                <Link href={`/challenges/${c.id}`} className="text-sm text-ink underline-offset-2 hover:underline">
                  {c.source === "template" ? t(c.title) : c.title}
                </Link>
              </li>
            ))}
          </ul>
          {recap.photo ? (
            <figure className="mt-4" data-recap-photo>
              <DataImage src={recap.photo.url} alt={t("Proof photo for {title}", { title: recap.photo.source === "template" ? t(recap.photo.title) : recap.photo.title })} loading="lazy" className="max-h-80 w-full rounded-[10px] object-cover" />
              <figcaption className="mt-2 text-xs text-ink-faint">{t("A proof photo from this week. Only you can see it here, and it is never on the card you share.")}</figcaption>
            </figure>
          ) : null}
        </Card>
      ) : null}

      {quiet ? (
        <Card className="mt-4" data-recap-quiet>
          <p className="text-sm leading-relaxed text-ink-muted">
            {recap.on_break
              ? t("Nothing is expected of you this week. Your challenges and their dates wait until you are back.")
              : t("A quiet week takes away nothing you have earned: your level, XP and badges stay. When you are ready, one small verified challenge makes the next week count.")}
          </p>
          {recap.on_break ? null : (
            <Link href="/challenges" className={buttonClass("secondary", "sm", "mt-4")}>
              {t("See my challenges")}
            </Link>
          )}
        </Card>
      ) : (
        <Card className="mt-4">
          <CardHeader title={t("Share your week")} />
          <ShareCard week={recap.week_start} name={name} />
          <p className="mt-4 text-xs leading-relaxed text-ink-faint">
            {t("The card shows your name, your level ({level}), the challenges you verified and your streak. It never shows money, proof or the titles of your challenges.", { level: level ? t(level.title) : String(profile.level) })}
          </p>
        </Card>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[10px] bg-surface-2/60 p-4">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-1 text-base font-semibold tabular-nums text-ink">{value}</dd>
    </div>
  );
}
