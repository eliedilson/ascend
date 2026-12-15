import { Plus, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChallengeItem } from "@/components/challenge-item";
import { PageHeader } from "@/components/page-header";
import { PillarChip } from "@/components/pillar";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getTemplates, getUserChallenges, lockedChallengeIds } from "@/lib/data";
import { DIFFICULTY_LABELS } from "@/lib/plan";
import { TemplateButton } from "./template-button";

export const metadata: Metadata = { title: "Challenges" };

const TABS = [
  { id: "active", label: "Active" },
  { id: "drafts", label: "Drafts" },
  { id: "history", label: "History" },
  { id: "library", label: "Library" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: tabParam } = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === tabParam) ? (tabParam as Tab) : "active";

  const challenges = await getUserChallenges();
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

      <nav aria-label="Challenge lists" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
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
          <div className="grid gap-3 md:grid-cols-2">
            {active.map((row) => (
              <ChallengeItem key={row.id} row={row} detailed />
            ))}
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
  const templates = await getTemplates();
  if (!templates.length) {
    return <EmptyState title="The library is empty" body="Challenge templates haven’t been loaded into this project yet." />;
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {templates.map((t) => (
        <li key={t.id} className="flex flex-col rounded-[12px] border border-line bg-surface-2/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {t.pillars.map((p) => (
              <PillarChip key={p} pillar={p} />
            ))}
            <span className="ml-auto font-mono text-xs text-ink-faint">
              {DIFFICULTY_LABELS[t.difficulty]} · {t.verification_level === "self" ? t.xp_reward / 2 : t.xp_reward} XP
            </span>
          </div>
          <h3 className="mt-3 font-medium text-ink">{t.title}</h3>
          <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-muted">{t.description}</p>
          <p className="mt-3 font-mono text-xs text-ink-muted">
            {Number(t.target_value).toLocaleString("en-US")} {t.unit} · {t.duration_days} days
          </p>
          <div className="mt-4">
            <TemplateButton templateId={t.id} title={t.title} />
          </div>
        </li>
      ))}
    </ul>
  );
}
