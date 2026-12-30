import { ArrowRight, Check, Lock, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getRhythm } from "@/lib/rhythm";
import { ChallengeItem } from "@/components/challenge-item";
import { QuickDone, TodayComplete } from "@/components/today-log";
import { CADENCE_LABELS } from "@/lib/challenge-schema";
import { challengeText } from "@/lib/challenge-text";
import { countdownLabel, daysUntil } from "@/lib/dates";
import { getToday, type TodayItem } from "@/lib/today";
import { QuickCreate } from "./new/quick-create";
import type { ChallengeRow } from "@/lib/data";
import { StartDraft } from "./template-button";
import { PageHeader } from "@/components/page-header";
import { ProgrammeList } from "@/components/programme-list";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getLevels, getSession, getTemplates, getUserChallenges, lockedChallengeIds, type Template } from "@/lib/data";
import { getLocale, getT } from "@/lib/i18n/server";
import { getSquad, memberName } from "@/lib/squad-data";
import { DIFFICULTY_LABELS, daysLabel, tx } from "@/lib/plan";
import { TemplateButton, TemplateModeration } from "./template-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Challenges") };
}

const TABS = [
  { id: "active", label: "Running" },
  { id: "drafts", label: "Drafts" },
  { id: "history", label: "History" },
  { id: "library", label: "Library" },
  { id: "programmes", label: "Programmes" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const t = await getT();
  const tab: Tab = TABS.some((item) => item.id === tabParam) ? (tabParam as Tab) : "active";

  const [challenges, rhythm] = await Promise.all([getUserChallenges(), getRhythm()]);
  const locked = lockedChallengeIds(challenges);
  const active = challenges.filter((c) => c.status === "active");
  const drafts = challenges.filter((c) => c.status === "draft").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const history = challenges
    .filter((c) => ["completed", "failed", "abandoned"].includes(c.status))
    .sort((a, b) => (b.completed_at ?? b.failed_at ?? b.created_at).localeCompare(a.completed_at ?? a.failed_at ?? a.created_at));
  const counts: Record<Tab, number | null> = { active: active.length, drafts: drafts.length, history: history.length, library: null, programmes: null };

  // The lists other than what is running. On the first view they sit under it; elsewhere they lead the page.
  const lists = (
      <nav aria-label={t("Challenge lists")} className={cn("tabs-scroll flex gap-1 overflow-x-auto border-b border-line", tab === "active" ? "mt-8" : "mb-5")}>
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={item.id === "active" ? "/challenges" : `/challenges?tab=${item.id}`}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn(
              "-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors",
              tab === item.id ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {tx(t, item.label, "challenges")}
            {counts[item.id] ? <span className="tabular-nums text-xs text-ink-faint">{counts[item.id]}</span> : null}
          </Link>
        ))}
      </nav>
  );
  // What is running, in the order today asks for it: what is open first, then the rest.
  const today = active.length ? await getToday(challenges, rhythm) : null;
  const byId = new Map((today?.items ?? []).map((item, i) => [item.row.id, { item, i }]));
  const running = [...active].sort((a, b) => (byId.get(a.id)?.i ?? 999) - (byId.get(b.id)?.i ?? 999));

  return (
    <div>
      <PageHeader
        eyebrow={t("Challenges")}
        title={t("Your challenges")}
        description={t("Every challenge connects to something you said you want.")}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
              {t("AI suggestions")}
            </Link>
            <Link href="/challenges/new" className={buttonClass("primary", "sm")}>
              <Plus size={15} aria-hidden /> {t("New challenge")}
            </Link>
          </div>
        }
      />

      {tab === "active" ? null : lists}

      {tab === "active" ? (
        active.length ? (
          <ul className="space-y-2" data-running-list>
            {running.map((row) => (
              <li key={row.id}>
                <RunningRow row={row} item={byId.get(row.id)?.item ?? null} date={today!.date} paused={Boolean(rhythm.paused[row.id])} />
              </li>
            ))}
          </ul>
        ) : (
          <div data-running-empty>
            <QuickCreate locale={(await getLocale()) === "pt" ? "pt" : "en"} />
            <p className="mt-3 text-sm text-ink-muted">
              {drafts.length ? (
                <>
                  {t("You have drafts waiting. Start one, or create something new.")}{" "}
                  <Link href="/challenges?tab=drafts" className="font-medium text-primary hover:underline">
                    {t("See your drafts")}
                  </Link>
                </>
              ) : (
                t("Or pick one from the library, or ask ASCEND AI for suggestions.")
              )}
            </p>
          </div>
        )
      ) : null}

      {tab === "active" ? lists : null}

      {tab === "programmes" ? <ProgrammeList /> : null}

      {tab === "drafts" ? (
        drafts.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {drafts.map((row) => (
              <ChallengeItem key={row.id} row={row} detailed locked={locked.has(row.challenge.id)} action={locked.has(row.challenge.id) ? undefined : <StartDraft id={row.id} title={row.challenge.source === "template" ? t(row.challenge.title) : row.challenge.title} />} />
            ))}
          </div>
        ) : (
          <EmptyState title={t("No drafts")} body={t("Drafts are challenges you’ve saved but not started, including AI suggestions you accepted.")} />
        )
      ) : null}

      {tab === "history" ? (
        history.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {history.map((row) => (
              <ChallengeItem key={row.id} row={row} detailed />
            ))}
          </div>
        ) : (
          <EmptyState title={t("Nothing finished yet")} body={t("Completed challenges, and the ones that didn’t work out, are kept here.")} />
        )
      ) : null}

      {tab === "library" ? <Library /> : null}
    </div>
  );
}

/**
 * One running challenge on one line: what it is, how far along, and the one thing to do
 * about it today. Tapping the name opens the whole challenge.
 */
async function RunningRow({ row, item, date, paused }: { row: ChallengeRow; item: TodayItem | null; date: string; paused: boolean }) {
  const t = await getT();
  const c = row.challenge;
  const title = challengeText(c, c.title, t);
  const unit = challengeText(c, c.unit, t);
  const target = Number(c.target_value);
  const progress = Number(row.progress);
  const pct = target > 0 ? Math.min(100, Math.round((progress / target) * 100)) : 0;
  const days = row.deadline && !paused ? daysUntil(row.deadline) : null;
  const overdue = days !== null && days < 0;

  return (
    <article className="relative flex items-center gap-4 rounded-[12px] bg-surface-2/60 px-4 py-3.5" data-running={item?.kind ?? (paused ? "paused" : "idle")}>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-medium text-ink">
          <Link href={`/challenges/${row.id}`} className="after:absolute after:inset-0 after:rounded-[12px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary">
            {title}
          </Link>
        </h2>
        <p className={cn("mt-0.5 truncate text-xs tabular-nums", overdue ? "text-danger" : "text-ink-muted")}>
          {t.num(progress)} / {t.num(target)} {unit} · {t(CADENCE_LABELS[c.cadence as keyof typeof CADENCE_LABELS])}
          {" · "}
          {paused ? <span data-paused>{t("Paused")}</span> : row.deadline ? countdownLabel(row.deadline, t) : null}
        </p>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={t("Progress on {title}", { title })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="relative z-10 shrink-0">
        {!item || paused ? null : item.kind === "complete" && c.verification_level === "self" ? (
          <TodayComplete id={row.id} title={title} />
        ) : item.kind === "complete" ? (
          <Link href={`/challenges/${row.id}`} className={buttonClass("primary", "sm")}>
            {t("Add proof")} <ArrowRight size={14} aria-hidden />
          </Link>
        ) : item.kind === "done_today" ? (
          <span className="inline-flex items-center gap-1 text-xs text-ink-muted" data-row-done>
            <Check size={14} aria-hidden /> {t("Done today")}
          </span>
        ) : item.kind === "waiting" ? (
          <span className="text-xs text-ink-muted">{t("With your squad")}</span>
        ) : item.suggested > 0 ? (
          <QuickDone id={row.id} unit={unit} suggested={item.suggested} date={date} title={title} />
        ) : null}
      </div>
    </article>
  );
}

async function Library() {
  const [{ standard, special, community, shared }, { profile, user }, levels, squad, t] = await Promise.all([getTemplates(), getSession(), getLevels(), getSquad(), getT()]);
  if (!standard.length && !special.length && !community.length && !shared.length) {
    return <EmptyState title={t("The library is empty")} body={t("Challenge templates haven’t been loaded into this project yet.")} />;
  }
  // "used by 1 person" — the count is shown as it is stored.
  const usedBy = (uses: number) => t.n(uses, "used by {n} person", "used by {n} people", { n: String(uses) });
  const levelTitle = (n: number) => levels.find((l) => l.level === n)?.title ?? "";
  const isAdmin = squad?.role === "admin";

  return (
    <div className="space-y-8">
      {community.length ? (
        <section aria-labelledby="library-squad">
          <h2 id="library-squad" className="eyebrow mb-3">
            {t("From your squad")}
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {community.map((tpl) => {
              const mine = tpl.author_id === user.id;
              const who = mine
                ? tpl.share_scope === "public"
                  ? t("Published by you · shared with everyone")
                  : t("Published by you")
                : t("By {name}", { name: memberName(squad?.profiles[tpl.author_id!], t) });
              return (
                <TemplateCard key={tpl.id} tpl={tpl} byline={`${who} · ${usedBy(tpl.uses)}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    {mine ? null : <TemplateButton templateId={tpl.id} title={tpl.title} />}
                    <TemplateModeration templateId={tpl.id} title={tpl.title} canRemove={mine || isAdmin} canReport={!mine} />
                  </div>
                </TemplateCard>
              );
            })}
          </ul>
        </section>
      ) : null}

      {shared.length ? (
        <section aria-labelledby="library-community">
          <h2 id="library-community" className="eyebrow mb-1">
            {t("From the community")}
          </h2>
          <p className="mb-3 text-sm text-ink-muted">{t("Challenges other ASCEND members shared with everyone.")}</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {shared.map((tpl) => (
              <TemplateCard key={tpl.id} tpl={tpl} byline={`${t("By {name}", { name: tpl.author_name ?? t("a member") })} · ${usedBy(tpl.uses)}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <TemplateButton templateId={tpl.id} title={tpl.title} />
                  <TemplateModeration templateId={tpl.id} title={tpl.title} canRemove={false} canReport reportTo="admins" />
                </div>
              </TemplateCard>
            ))}
          </ul>
        </section>
      ) : null}

      {special.length ? (
        <section aria-labelledby="library-special">
          <h2 id="library-special" className="eyebrow mb-1">
            {t("Special missions")}
          </h2>
          <p className="mb-3 text-sm text-ink-muted">{t("One unlocks with each level you reach. You are level {level}.", { level: profile.level })}</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {special.map((tpl) => {
              const unlocked = tpl.min_level <= profile.level;
              return (
                <TemplateCard key={tpl.id} tpl={tpl} official locked={!unlocked} byline={`${t("Level {n}", { n: tpl.min_level })} · ${t(levelTitle(tpl.min_level))}`}>
                  {unlocked ? (
                    <TemplateButton templateId={tpl.id} title={t(tpl.title)} />
                  ) : (
                    <p className="flex items-center gap-1.5 text-sm text-ink-faint">
                      <Lock size={14} aria-hidden /> {t("Unlocks at level {level}", { level: tpl.min_level })}
                    </p>
                  )}
                </TemplateCard>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="library-ascend">
        <h2 id="library-ascend" className="eyebrow mb-3">
          {t("ASCEND templates")}
        </h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {standard.map((tpl) => (
            <TemplateCard key={tpl.id} tpl={tpl} official>
              <TemplateButton templateId={tpl.id} title={t(tpl.title)} />
            </TemplateCard>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-faint">{t("Open one of your own challenges to publish it here for your squad, or for every member.")}</p>
      </section>
    </div>
  );
}

/** `official` marks ASCEND's own templates, whose text is translated; what members wrote is shown as they wrote it. */
async function TemplateCard({ tpl, byline, official = false, locked = false, children }: { tpl: Template; byline?: string; official?: boolean; locked?: boolean; children: React.ReactNode }) {
  const t = await getT();
  const own = (text: string) => (official ? t(text) : text);
  return (
    <li className={cn("flex flex-col rounded-[10px] bg-surface-2/60 p-4", locked && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2">
        {tpl.pillars.map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
        <span className="ml-auto tabular-nums text-xs text-ink-faint">
          {t(DIFFICULTY_LABELS[tpl.difficulty])} · {tpl.verification_level === "self" ? tpl.xp_reward / 2 : tpl.xp_reward} {t("XP")}
        </span>
      </div>
      <h3 className="mt-3 font-medium text-ink">{own(tpl.title)}</h3>
      {byline ? <p className="mt-0.5 text-xs text-ink-faint">{byline}</p> : null}
      <p className="mt-1.5 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{own(tpl.description)}</p>
      <p className="mt-3 tabular-nums text-xs text-ink-muted">
        {t.num(tpl.target_value)} {own(tpl.unit)} · {daysLabel(tpl.duration_days, t)}
      </p>
      <div className="mt-4">{children}</div>
    </li>
  );
}
