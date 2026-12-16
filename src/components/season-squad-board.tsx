import Link from "next/link";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getT } from "@/lib/i18n/server";
import type { SquadBoard, SquadBoardRow } from "@/lib/season-data";

/** Squads side by side for one season. Only squads are shown: no person, and never money. */
export async function SeasonSquadBoard({ board }: { board: SquadBoard }) {
  const t = await getT();
  const own = board.own;
  const ownListed = board.rows.some((r) => r.is_own);
  const average = (value: number) => t.num(value, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const row = (r: SquadBoardRow, isOwn: boolean, key: string) => (
    <li key={key} className={cn("flex items-center gap-3 px-4 py-3", isOwn && "bg-surface-2")} data-squad-row data-own={isOwn} data-squad-rank={r.rank ?? ""}>
      <span className={cn("w-7 shrink-0 text-center text-sm tabular-nums", r.rank !== null && r.rank <= 3 ? "font-semibold text-primary" : "text-ink-faint")}>{r.rank ?? "–"}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-ink">
          <span data-squad-name>{r.name}</span>
          {isOwn ? <span className="ml-1.5 text-xs font-normal text-ink-faint">{t("your squad")}</span> : null}
        </span>
        <span className="block truncate text-xs tabular-nums text-ink-faint">{t("{members} taking part · {total} verified", { members: t.num(r.members), total: t.num(r.total) })}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-sm tabular-nums text-ink" data-squad-average>
          {average(r.per_member)}
        </span>
        <span className="block text-xs text-ink-faint">{t("per member")}</span>
      </span>
    </li>
  );

  return (
    <Card data-squad-board={board.phase}>
      <CardHeader title={t("Squads in this mission")} />
      <p className="-mt-2 mb-4 max-w-2xl text-sm leading-relaxed text-ink-muted" data-squad-rule>
        {t("Ranked by verified challenges per member taking part, so a small squad stands level with a large one. Only squads are shown, and money is never counted.")}
      </p>

      {board.rows.length || own ? (
        <ol className="divide-y divide-line overflow-hidden rounded-[10px] border border-line">
          {board.rows.map((r) => row(r, r.is_own, `${r.rank}-${r.name}`))}
          {own && !ownListed ? row(own, true, "own") : null}
        </ol>
      ) : null}

      {board.rows.length === 0 ? (
        <div className={own ? "mt-4" : undefined} data-squad-empty>
          <EmptyState title={t("No squad has a place yet")} body={t("A squad gets a place once two of its members have joined the mission and one of them verifies a challenge.")} />
        </div>
      ) : null}

      {own && own.rank === null && board.rows.length > 0 ? (
        <p className="mt-3 text-sm text-ink-muted" data-squad-hint="unranked">
          {own.members < 2 ? t("Your squad gets a place once two of you have joined the mission.") : t("Your squad gets a place with its first verified challenge in this mission.")}
        </p>
      ) : null}

      {board.has_squad ? null : (
        <p className="mt-3 text-sm text-ink-muted" data-squad-hint="no-squad">
          {t.rich("You are not in a squad. <a>Start or join one</a> to take part together.", {
            a: (children) => (
              <Link key="a" href="/squad" className="font-medium text-primary hover:underline">
                {children}
              </Link>
            ),
          })}
        </p>
      )}
    </Card>
  );
}
