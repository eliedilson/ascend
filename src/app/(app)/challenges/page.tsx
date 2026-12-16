import { Lock, Plus, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getRhythm } from "@/lib/rhythm";
import { ChallengeItem } from "@/components/challenge-item";
import { PageHeader } from "@/components/page-header";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getLevels, getSession, getTemplates, getUserChallenges, lockedChallengeIds, type Template } from "@/lib/data";
import { getSquad, memberName } from "@/lib/squad-data";
import { DIFFICULTY_LABELS } from "@/lib/plan";
import { TemplateButton, TemplateModeration } from "./template-button";

export const metadata: Metadata = { title: "Challenges" };

const TABS = [
  { id: "active", label: "Active" },
  { id: "drafts", label: "Drafts" },
  { id: "history", label: "History" },
  { id: "library", label: "Library" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** Running challenges grouped by the rhythm they are done at. */
const HORIZONS = [
  { id: "daily", title: "Daily", note: "a little every day", cadences: ["daily"] },
  { id: "weekly", title: "This week", note: "a few times a week", cadences: ["weekly"] },
  { id: "monthly", title: "This month", note: "measured over the month", cadences: ["monthly"] },
  { id: "long", title: "Long-term", note: "a quarter, a year, a life", cadences: ["quarterly", "annual", "life"] },
];

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : "active";

  const [challenges, rhythm] = await Promise.all([getUserChallenges(), getRhythm()]);
  const locked = lockedChallengeIds(challenges);
  const active = challenges.filter((c) => c.status === "active");
  const drafts = challenges.filter((c) => c.status === "draft").sort((a, b) => a.created_at.localeCompare(b.created_at));
  const history = challenges
    .filter((c) => ["completed", "failed", "abandoned"].includes(c.status))
    .sort((a, b) => (b.completed_at ?? b.failed_at ?? b.created_at).localeCompare(a.completed_at ?? a.failed_at ?? a.created_at));
  const counts: Record<Tab, number | null> = { active: active.length, drafts: drafts.length, history: history.length, library: null };

  return (
    <div className="rise-in">
      <PageHeader
        eyebrow="Challenges"
        title="Your challenges"
        description="Every challenge connects to something you said you want."
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/challenges/suggest" className={buttonClass("secondary", "sm")}>
              <Sparkles size={15} aria-hidden /> AI suggestions
            </Link>
            <Link href="/challenges/new" className={buttonClass("primary", "sm")}>
              <Plus size={15} aria-hidden /> New challenge
            </Link>
          </div>
        }
      />

      <nav aria-label="Challenge lists" className="mb-5 tabs-scroll flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "active" ? "/challenges" : `/challenges?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn(
              "-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-3 text-sm font-medium transition-colors",
              tab === t.id ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t.label}
            {counts[t.id] ? <span className="font-mono text-xs text-ink-faint">{counts[t.id]}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === "active" ? (
        active.length ? (
          <div className="space-y-7">
            {HORIZONS.map((h) => {
              const rows = active.filter((row) => h.cadences.includes(row.challenge.cadence));
              if (!rows.length) return null;
              return (
                <section key={h.id} aria-labelledby={`horizon-${h.id}`} data-horizon={h.id}>
                  <div className="mb-3 flex items-baseline gap-2">
                    <h2 id={`horizon-${h.id}`} className="text-sm font-semibold text-ink">
                      {h.title}
                    </h2>
                    <span className="font-mono text-xs text-ink-faint">{rows.length}</span>
                    <span className="hidden text-xs text-ink-faint sm:inline">· {h.note}</span>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {rows.map((row) => (
                      <ChallengeItem key={row.id} row={row} detailed paused={Boolean(rhythm.paused[row.id])} />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <EmptyState
            title="No active challenges"
            body={drafts.length ? "You have drafts waiting. Start one, or create something new." : "Create a challenge, pick one from the library, or ask ASCEND AI for suggestions."}
            action={
              <Link href={drafts.length ? "/challenges?tab=drafts" : "/challenges/new"} className={buttonClass("primary", "sm")}>
                {drafts.length ? "See your drafts" : "Create a challenge"}
              </Link>
            }
          />
        )
      ) : null}

      {tab === "drafts" ? (
        drafts.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {drafts.map((row) => (
              <ChallengeItem key={row.id} row={row} detailed locked={locked.has(row.challenge.id)} />
            ))}
          </div>
        ) : (
          <EmptyState title="No drafts" body="Drafts are challenges you’ve saved but not started — including AI suggestions you accepted." />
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
          <EmptyState title="Nothing finished yet" body="Completed challenges, and the ones that didn’t work out, are kept here." />
        )
      ) : null}

      {tab === "library" ? <Library /> : null}
    </div>
  );
}

async function Library() {
  const [{ standard, special, community, shared }, { profile, user }, levels, squad] = await Promise.all([getTemplates(), getSession(), getLevels(), getSquad()]);
  if (!standard.length && !special.length && !community.length && !shared.length) {
    return <EmptyState title="The library is empty" body="Challenge templates haven’t been loaded into this project yet." />;
  }
  const levelTitle = (n: number) => levels.find((l) => l.level === n)?.title ?? "";
  const isAdmin = squad?.role === "admin";

  return (
    <div className="space-y-8">
      {community.length ? (
        <section aria-labelledby="library-squad">
          <h2 id="library-squad" className="eyebrow mb-3">
            From your squad
          </h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {community.map((t) => {
              const mine = t.author_id === user.id;
              return (
                <TemplateCard key={t.id} t={t} byline={`${mine ? `Published by you${t.share_scope === "public" ? " · shared with everyone" : ""}` : `By ${memberName(squad?.profiles[t.author_id!])}`} · used by ${t.uses} ${t.uses === 1 ? "person" : "people"}`}>
                  <div className="flex flex-wrap items-start gap-2">
                    {mine ? null : <TemplateButton templateId={t.id} title={t.title} />}
                    <TemplateModeration templateId={t.id} title={t.title} canRemove={mine || isAdmin} canReport={!mine} />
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
            From the community
          </h2>
          <p className="mb-3 text-sm text-ink-muted">Challenges other ASCEND members shared with everyone.</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {shared.map((t) => (
              <TemplateCard key={t.id} t={t} byline={`By ${t.author_name ?? "a member"} · used by ${t.uses} ${t.uses === 1 ? "person" : "people"}`}>
                <div className="flex flex-wrap items-start gap-2">
                  <TemplateButton templateId={t.id} title={t.title} />
                  <TemplateModeration templateId={t.id} title={t.title} canRemove={false} canReport reportTo="admins" />
                </div>
              </TemplateCard>
            ))}
          </ul>
        </section>
      ) : null}

      {special.length ? (
        <section aria-labelledby="library-special">
          <h2 id="library-special" className="eyebrow mb-1">
            Special missions
          </h2>
          <p className="mb-3 text-sm text-ink-muted">One unlocks with each level you reach. You are level {profile.level}.</p>
          <ul className="grid gap-3 md:grid-cols-2">
            {special.map((t) => {
              const unlocked = t.min_level <= profile.level;
              return (
                <TemplateCard key={t.id} t={t} locked={!unlocked} byline={`Level ${t.min_level} · ${levelTitle(t.min_level)}`}>
                  {unlocked ? (
                    <TemplateButton templateId={t.id} title={t.title} />
                  ) : (
                    <p className="flex items-center gap-1.5 text-sm text-ink-faint">
                      <Lock size={14} aria-hidden /> Unlocks at level {t.min_level}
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
          ASCEND templates
        </h2>
        <ul className="grid gap-3 md:grid-cols-2">
          {standard.map((t) => (
            <TemplateCard key={t.id} t={t}>
              <TemplateButton templateId={t.id} title={t.title} />
            </TemplateCard>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-faint">Open one of your own challenges to publish it here for your squad, or for every member.</p>
      </section>
    </div>
  );
}

function TemplateCard({ t, byline, locked = false, children }: { t: Template; byline?: string; locked?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("flex flex-col rounded-[12px] border border-line bg-surface-2/60 p-4", locked && "opacity-70")}>
      <div className="flex flex-wrap items-center gap-2">
        {t.pillars.map((p) => (
          <PillarChip key={p} pillar={p} />
        ))}
        <span className="ml-auto font-mono text-xs text-ink-faint">
          {DIFFICULTY_LABELS[t.difficulty]} · {t.verification_level === "self" ? t.xp_reward / 2 : t.xp_reward} XP
        </span>
      </div>
      <h3 className="mt-3 font-medium text-ink">{t.title}</h3>
      {byline ? <p className="mt-0.5 text-xs text-ink-faint">{byline}</p> : null}
      <p className="mt-1.5 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink-muted">{t.description}</p>
      <p className="mt-3 font-mono text-xs text-ink-muted">
        {t.target_value.toLocaleString("en-US")} {t.unit} · {t.duration_days} days
      </p>
      <div className="mt-4">{children}</div>
    </li>
  );
}
