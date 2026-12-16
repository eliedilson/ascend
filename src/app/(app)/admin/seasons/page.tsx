import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { addDays, formatDate, todayIso } from "@/lib/dates";
import { PILLAR_META } from "@/lib/pillars";
import { getAdminSeasons } from "@/lib/season-data";
import { RemoveSeason, SeasonForm } from "./season-form";

export default async function AdminSeasonsPage() {
  const seasons = await getAdminSeasons();
  const today = todayIso();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Seasons</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          A season is one shared mission for everyone who chooses to join: a number of verified challenges to reach together by a date. It gives no XP and ranks nobody.
          Reaching it earns each contributor a badge.
        </p>
      </div>
      {seasons === null ? (
        <EmptyState title="Seasons are not set up yet" body="Run supabase/migrations/20261229000001_seasons.sql in the Supabase SQL Editor, then reload this page." />
      ) : (
        <>
          <Card>
            <CardHeader eyebrow="New" title="Create a season" />
            <SeasonForm today={today} defaultEnd={addDays(today, 30)} />
          </Card>
          {seasons.length === 0 ? (
            <EmptyState title="No seasons yet" body="Create the first one above. Only one season can run at a time." />
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
              <table className="w-full min-w-[680px] text-sm" data-season-table>
                <thead>
                  <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                    <th scope="col" className="px-4 py-3 font-medium">Season</th>
                    <th scope="col" className="px-4 py-3 font-medium">Dates</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Joined</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">Progress</th>
                    <th scope="col" className="px-4 py-3 font-medium">State</th>
                    <th scope="col" className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {seasons.map((s) => {
                    const state = s.completed_at ? "Completed" : s.ends_on < today ? "Ended" : s.starts_on > today ? "Upcoming" : "Running";
                    return (
                      <tr key={s.id} data-season-row={s.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-ink">{s.title}</p>
                          <p className="text-xs text-ink-faint">{s.pillar ? PILLAR_META[s.pillar].label : "Any pillar"}</p>
                        </td>
                        <td className="px-4 py-3 text-ink-muted">
                          {formatDate(s.starts_on)} to {formatDate(s.ends_on)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">{s.members}</td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-ink">
                          {s.progress} / {s.target}
                        </td>
                        <td className="px-4 py-3 text-ink-muted">{state}</td>
                        <td className="px-4 py-3 text-right">{s.ends_on > today || (s.ends_on === today && s.members === 0) ? <RemoveSeason id={s.id} hasMembers={s.members > 0} /> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
