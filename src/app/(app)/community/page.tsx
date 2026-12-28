import { Flame, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { PageHeader } from "@/components/page-header";
import { SeasonCard } from "@/components/season-card";
import { SeasonSquadBoard } from "@/components/season-squad-board";
import { getSeason, getSquadBoard } from "@/lib/season-data";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import { PERIODS, SORTS, getCommunityFeed, getCommunityLeaderboard, getMembers, getMembership, getMyBlocks, type Period, type Sort } from "@/lib/community-data";
import { FollowButton, JoinCard, LeaveButton, UnblockButton } from "./controls";
import { Composer, PostList } from "./feed";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Community") };
}

const TABS = [
  { id: "feed", label: "Feed" },
  { id: "people", label: "People" },
  { id: "leaderboard", label: "Leaderboard" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const PERIOD_LABELS: Record<Period, string> = { week: "This week", month: "This month", all: "All time" };
const SORT_LABELS: Record<Sort, string> = { active: "Most active", level: "Highest level", new: "Newest" };

const pill = (active: boolean) =>
  cn("inline-flex h-9 items-center rounded-[8px] border px-3.5 text-sm transition-colors", active ? "border-primary/50 bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink");

type Search = { tab?: string; scope?: string; q?: string; sort?: string; period?: string };

export default async function CommunityPage({ searchParams }: { searchParams: Promise<Search> }) {
  const sp = await searchParams;
  const tab: Tab = TABS.some((x) => x.id === sp.tab) ? (sp.tab as Tab) : "feed";
  const [membership, season, t] = await Promise.all([getMembership(), getSeason(), getT()]);
  // Only for a season that has started, and only if the board belongs to the season on show.
  const squadBoard = season && tab === "feed" && season.phase !== "upcoming" ? await getSquadBoard() : null;

  return (
    <>
      <PageHeader
        eyebrow={t("Community")}
        title={t("Everyone on the climb")}
        description={t("Verified wins, level-ups and updates from ASCEND members who chose to share them. Only signed-in members can see this.")}
        action={
          membership.joined ? (
            <Link href={`/community/u/${membership.username}`} className={buttonClass("secondary", "sm")}>
              {t("My public profile")}
            </Link>
          ) : null
        }
      />

      {membership.joined ? null : (
        <div className="mb-6">
          <JoinCard hidden={membership.hidden} />
        </div>
      )}

      {season && tab === "feed" ? (
        <div className="mb-6">
          <SeasonCard season={season} />
          {squadBoard && squadBoard.season_id === season.id ? (
            <div className="mt-4">
              <SeasonSquadBoard board={squadBoard} />
            </div>
          ) : null}
        </div>
      ) : null}

      <nav aria-label={t("Community sections")} className="mb-6 tabs-scroll flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={item.id === "feed" ? "/community" : `/community?tab=${item.id}`}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn(
              "-mb-px flex h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors",
              tab === item.id ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink",
            )}
          >
            {t(item.label)}
          </Link>
        ))}
      </nav>

      {tab === "feed" ? <FeedTab scope={sp.scope === "following" ? "following" : "all"} joined={membership.joined} /> : null}
      {tab === "people" ? <PeopleTab query={(sp.q ?? "").slice(0, 40)} sort={SORTS.includes(sp.sort as Sort) ? (sp.sort as Sort) : "active"} /> : null}
      {tab === "leaderboard" ? <LeaderboardTab period={PERIODS.includes(sp.period as Period) ? (sp.period as Period) : "week"} joined={membership.joined} /> : null}

      {membership.joined ? (
        <div className="mt-10 border-t border-line pt-4">
          <LeaveButton />
        </div>
      ) : null}
    </>
  );
}

async function FeedTab({ scope, joined }: { scope: "all" | "following"; joined: boolean }) {
  const [posts, t] = await Promise.all([getCommunityFeed(scope), getT()]);
  return (
    <div className="space-y-4">
      {joined ? <Composer /> : null}
      <div className="flex gap-2">
        <Link href="/community" aria-current={scope === "all" ? "true" : undefined} className={pill(scope === "all")}>
          {t("Everyone")}
        </Link>
        <Link href="/community?scope=following" aria-current={scope === "following" ? "true" : undefined} className={pill(scope === "following")}>
          {t("Following")}
        </Link>
      </div>
      {posts.length ? (
        <PostList posts={posts} />
      ) : scope === "following" ? (
        <EmptyState
          title={t("Nothing from the people you follow yet")}
          body={t("Follow members from the People tab and their wins show up here.")}
          action={
            <Link href="/community?tab=people" className={buttonClass("secondary", "sm")}>
              {t("Find people")}
            </Link>
          }
        />
      ) : (
        <EmptyState title={t("The community is quiet")} body={t("When a member completes a challenge they marked Public, levels up or earns a badge, it shows up here.")} />
      )}
    </div>
  );
}

async function PeopleTab({ query, sort }: { query: string; sort: Sort }) {
  const [{ rows, total }, blocked, t] = await Promise.all([getMembers(query, sort), getMyBlocks(), getT()]);
  const href = (s: Sort) => `/community?tab=people${query ? `&q=${encodeURIComponent(query)}` : ""}${s === "active" ? "" : `&sort=${s}`}`;
  return (
    <div className="space-y-4">
      <form action="/community" className="flex max-w-md gap-2" role="search">
        <input type="hidden" name="tab" value="people" />
        {sort !== "active" ? <input type="hidden" name="sort" value={sort} /> : null}
        <label htmlFor="member-search" className="sr-only">
          {t("Search members by name")}
        </label>
        <div className="relative min-w-0 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" aria-hidden />
          <Input id="member-search" name="q" defaultValue={query} maxLength={40} placeholder={t("Search by name")} className="pl-9!" />
        </div>
        <button type="submit" className={buttonClass("secondary", "md")}>
          {t("Search")}
        </button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        {SORTS.map((s) => (
          <Link key={s} href={href(s)} aria-current={sort === s ? "true" : undefined} className={pill(sort === s)}>
            {t(SORT_LABELS[s])}
          </Link>
        ))}
        <span className="ml-auto text-sm text-ink-faint">
          {total === 1 ? t("{n} member", { n: total }) : t("{n} members", { n: total })}
        </span>
      </div>

      {rows.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((m) => {
            const name = m.display_name || m.username;
            return (
              <li key={m.id} className="flex items-start gap-3 rounded-[14px] border border-line bg-surface p-4">
                <Link href={`/community/u/${m.username}`} className="flex min-w-0 flex-1 items-start gap-3">
                  <Avatar url={m.avatar_url} name={name} size={44} frame={m.frame} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink hover:underline">
                      {name}
                      {m.is_self ? <span className="ml-1.5 text-xs font-normal text-ink-faint">{t("you")}</span> : null}
                    </span>
                    <span className="block truncate text-xs text-ink-faint">
                      {t("Level {n}", { n: m.level })}
                      {m.level_title ? ` · ${t(m.level_title)}` : ""} · {t("{n} verified in 30 days", { n: m.verified_30d })}
                    </span>
                    {m.about ? <span className="mt-1.5 line-clamp-2 block break-words text-sm text-ink-muted">{m.about}</span> : null}
                  </span>
                </Link>
                {m.is_self ? null : <FollowButton userId={m.id} following={m.following} name={name} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title={query ? t("No member matches that name") : t("No one has joined yet")} body={query ? t("Check the spelling, or clear the search to see everyone.") : t("Be the first: join the community from the card above.")} />
      )}

      {blocked.length ? (
        <section aria-labelledby="blocked-heading" className="pt-6">
          <h2 id="blocked-heading" className="eyebrow mb-2">
            {t("People you blocked")}
          </h2>
          <ul className="max-w-md divide-y divide-line rounded-[14px] border border-line bg-surface">
            {blocked.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="truncate text-sm text-ink">{b.display_name || b.username}</span>
                <UnblockButton userId={b.id} name={b.display_name || b.username} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

async function LeaderboardTab({ period, joined }: { period: Period; joined: boolean }) {
  const [board, t] = await Promise.all([getCommunityLeaderboard(period), getT()]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <Link key={p} href={p === "week" ? "/community?tab=leaderboard" : `/community?tab=leaderboard&period=${p}`} aria-current={period === p ? "true" : undefined} className={pill(period === p)}>
            {t(PERIOD_LABELS[p])}
          </Link>
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        {t("Ranked by XP from verified challenges: effort, never money.")}
        {joined
          ? board.me
            ? ` ${t("You are #{rank} with {xp} XP.", { rank: board.me.rank, xp: t.num(board.me.xp) })}`
            : ` ${t("Verify a challenge in this period to get on the board.")}`
          : ` ${t("Join the community to appear here.")}`}
      </p>
      {board.rows.length ? (
        <ol className="divide-y divide-line rounded-[14px] border border-line bg-surface">
          {board.rows.map((r) => {
            const name = r.display_name || r.username;
            return (
              <li key={r.id} className={cn("flex items-center gap-3 px-4 py-3", r.is_self && "bg-surface-2")}>
                <span className={cn("w-7 shrink-0 text-center tabular-nums text-sm", r.rank <= 3 ? "font-semibold text-primary" : "text-ink-faint")}>{r.rank}</span>
                <Link href={`/community/u/${r.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar url={r.avatar_url} name={name} size={36} frame={r.frame} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink hover:underline">{name}</span>
                    <span className="flex items-center gap-1.5 text-xs text-ink-faint">
                      {t("Level {n}", { n: r.level })}
                      {r.streak_weeks > 0 ? (
                        <>
                          <span aria-hidden>·</span>
                          <Flame size={12} aria-hidden /> {t("{n}-week streak", { n: r.streak_weeks })}
                        </>
                      ) : null}
                    </span>
                  </span>
                </Link>
                <span className="shrink-0 tabular-nums text-sm text-ink">{t.num(r.xp)} {t("XP")}</span>
              </li>
            );
          })}
        </ol>
      ) : (
        <EmptyState title={t("No one is on the board yet")} body={period === "all" ? t("No community member has earned XP yet.") : period === "week" ? t("No community member has earned XP this week.") : t("No community member has earned XP this month.")} />
      )}
    </div>
  );
}
