"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PillarIcon } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { premiumLink } from "@/components/premium/premium-note";
import { Card, EmptyState } from "@/components/ui/card";
import { Notice } from "@/components/ui/field";
import { libraryTitle } from "@/lib/challenge-text";
import type { MonthlyNarrative, Report, WeeklyNarrative } from "@/lib/coach";
import { useT } from "@/lib/i18n/client";
import { PILLARS, PILLAR_META } from "@/lib/pillars";

const OPTIONS = [
  { kind: "weekly", period: "previous", label: "Last week" },
  { kind: "weekly", period: "current", label: "This week so far" },
  { kind: "monthly", period: "previous", label: "Last month" },
  { kind: "monthly", period: "current", label: "This month so far" },
] as const;

export function Reports({ reports, free = false }: { reports: Report[]; /** Subscriptions are on and this person has no premium: reports come from the built-in rules. */ free?: boolean }) {
  const router = useRouter();
  const t = useT();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(reports[0]?.id ?? null);

  async function build(kind: string, period: string) {
    setBusy(`${kind}-${period}`);
    setError(null);
    try {
      const response = await fetch("/api/coach/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, period }) });
      const data = (await response.json().catch(() => null)) as { id?: string; error?: string } | null;
      if (!response.ok || !data?.id) setError(data?.error ?? t("The report could not be built. Try again."));
      else {
        setOpen(data.id);
        router.refresh();
      }
    } catch {
      setError(t("The report could not be built. Check your connection and try again."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <Card>
        <p className="eyebrow">{t("Build a report")}</p>
        <p className="mt-1.5 text-sm text-ink-muted">{t("The numbers come straight from your records. Building one again refreshes it.")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {OPTIONS.map((o) => (
            <Button key={o.label} variant="secondary" size="sm" disabled={busy !== null} onClick={() => build(o.kind, o.period)}>
              {busy === `${o.kind}-${o.period}` ? t("Building…") : t(o.label)}
            </Button>
          ))}
        </div>
        {error ? (
          <div className="mt-4">
            <Notice>{error}</Notice>
          </div>
        ) : null}
      </Card>

      {reports.length ? (
        <ul className="mt-4 space-y-3">
          {reports.map((r) => (
            <li key={r.id}>
              <ReportCard report={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} free={free} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-4">
          <EmptyState title={t("No reports yet")} body={t("Build your first one above. Weekly reports end with three priorities; monthly reports look at every pillar.")} />
        </div>
      )}
    </div>
  );
}

function ReportCard({ report: r, open, onToggle, free }: { report: Report; open: boolean; onToggle: () => void; free: boolean }) {
  const t = useT();
  const s = r.stats;
  const title =
    r.kind === "weekly"
      ? t("Week of {date}", { date: t.date(r.period_start) })
      : new Date(`${r.period_start}T00:00:00Z`).toLocaleDateString(t.locale === "en" ? "en" : t.intl, { month: "long", year: "numeric", timeZone: "UTC" });
  const gained = PILLARS.filter((p) => s.pillar_gains[p] > 0);
  return (
    <article className="rounded-[14px] border border-line bg-surface" data-report={r.kind}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left sm:px-6">
        <span>
          <span className="eyebrow block">{r.kind === "weekly" ? t("Weekly report") : t("Monthly report")}</span>
          <span className="mt-1 block font-semibold tracking-tight text-ink">{title}</span>
        </span>
        <span className="shrink-0 text-sm tabular-nums text-ink-muted">
          {t("{count} verified", { count: s.completed.length })} · {s.xp.toLocaleString(t.locale === "en" ? "en" : t.intl)} {t("XP")}
        </span>
      </button>
      {open ? (
        <div className="border-t border-line px-5 pb-6 pt-5 sm:px-6">
          {r.source === "library" && free ? (
            <div className="mb-4" data-premium-note-lock="report">
              <Notice tone="info">{t.rich("This commentary was written from your numbers by ASCEND’s built-in rules. <a>Premium</a> adds the report written by ASCEND AI.", { a: premiumLink })}</Notice>
            </div>
          ) : r.source === "library" ? (
            <div className="mb-4">
              <Notice tone="info">{t("ASCEND AI is unavailable right now, so the commentary was written from your numbers by ASCEND’s built-in rules. Rebuild it any time.")}</Notice>
            </div>
          ) : null}
          <p className="leading-relaxed text-ink">{r.narrative.summary}</p>

          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat label={t("Verified")} value={String(s.completed.length)} />
            <Stat label={t("Missed")} value={String(s.failed.length)} />
            <Stat label={t("XP earned")} value={s.xp.toLocaleString(t.locale === "en" ? "en" : t.intl)} />
            <Stat label={t("Streak")} value={t("{weeks} wk", { weeks: s.streak_weeks })} />
          </dl>

          {s.completed.length || s.failed.length ? (
            <Section title={t("Challenges")}>
              <ul className="space-y-1.5 text-sm">
                {s.completed.map((c, i) => (
                  <li key={`c${i}`} className="flex justify-between gap-3">
                    <span className="text-ink">{libraryTitle(c.title, t)}</span>
                    <span className="shrink-0 tabular-nums text-ink-muted">+{c.xp} {t("XP")}</span>
                  </li>
                ))}
                {s.failed.map((f, i) => (
                  <li key={`f${i}`} className="flex justify-between gap-3">
                    <span className="text-ink-muted">{libraryTitle(f.title, t)}</span>
                    <span className="shrink-0 text-ink-faint">{t("missed")}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title={t("Pillar changes")}>
            {gained.length ? (
              <ul className="flex flex-wrap gap-2 text-sm">
                {gained.map((p) => (
                  <li key={p} className="flex items-center gap-1.5 rounded-[8px] border border-line px-2.5 py-1" style={{ color: PILLAR_META[p].color }}>
                    <PillarIcon pillar={p} size={14} />
                    <span className="text-ink">{t(PILLAR_META[p].label)}</span>
                    <span className="tabular-nums">+{s.pillar_gains[p]}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-muted">{t("No pillar score changed in this period.")}</p>
            )}
          </Section>

          {r.kind === "weekly" ? <Weekly n={r.narrative as WeeklyNarrative} /> : <Monthly n={r.narrative as MonthlyNarrative} />}
          <p className="mt-5 text-xs text-ink-faint">
            {t("Covers {start} to {end} · built {built}", { start: t.date(r.period_start), end: t.date(r.period_end), built: t.date(r.created_at) })}
          </p>
        </div>
      ) : null}
    </article>
  );
}

function Weekly({ n }: { n: WeeklyNarrative }) {
  const t = useT();
  return (
    <>
      {n.patterns.length ? (
        <Section title={t("Patterns")}>
          <List items={n.patterns} />
        </Section>
      ) : null}
      <Section title={t("Three priorities for next week")}>
        <ol className="space-y-2 text-sm text-ink">
          {n.priorities.map((p, i) => (
            <li key={i} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-3 text-xs tabular-nums text-ink-muted">{i + 1}</span>
              <span>{p}</span>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}

function Monthly({ n }: { n: MonthlyNarrative }) {
  const t = useT();
  return (
    <>
      <Section title={t("Pillar by pillar")}>
        <ul className="space-y-2 text-sm">
          {n.pillars.map((p) => (
            <li key={p.pillar} className="flex gap-2.5">
              <span className="mt-0.5 shrink-0" style={{ color: PILLAR_META[p.pillar].color }}>
                <PillarIcon pillar={p.pillar} size={15} />
              </span>
              <span className="text-ink-muted">
                <span className="font-medium text-ink">{t(PILLAR_META[p.pillar].label)}:</span> {p.note}
              </span>
            </li>
          ))}
        </ul>
      </Section>
      {n.financial ? (
        <Section
          title={t("Financial progress")}
          tag={
            <span className="inline-flex items-center gap-1 rounded-[8px] border border-line px-2 py-0.5 text-xs font-normal text-ink-faint">
              <Lock size={11} aria-hidden /> {t("Only you")}
            </span>
          }
        >
          <p className="text-sm text-ink-muted">{n.financial}</p>
        </Section>
      ) : null}
      <Section title={t("Books and learning")}>
        <p className="text-sm text-ink-muted">{n.learning}</p>
      </Section>
      <Section title={t("Consistency")}>
        <p className="text-sm text-ink-muted">{n.consistency}</p>
      </Section>
      {n.reconsider.length ? (
        <Section title={t("Challenges to reconsider")}>
          <List items={n.reconsider} />
        </Section>
      ) : null}
      <Section title={t("Next month’s roadmap")}>
        <List items={n.roadmap} />
      </Section>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[10px] bg-surface-2/50 px-3 py-2.5">
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-lg tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function Section({ title, tag, children }: { title: string; tag?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-ink">
        {title}
        {tag}
      </h3>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5 text-sm text-ink-muted">
      {items.map((s, i) => (
        <li key={i} className="flex gap-2">
          <span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
          {s}
        </li>
      ))}
    </ul>
  );
}
