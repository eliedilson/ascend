import Link from "next/link";
import { EmptyState } from "@/components/ui/card";
import { getSquads, shortDate } from "@/lib/admin-data";

export default async function AdminSquadsPage() {
  const squads = await getSquads();
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Squads</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">How active each squad is. What members write to each other stays inside the squad.</p>
      </div>
      {squads.length === 0 ? (
        <EmptyState title="No squads yet" body="Squads appear here when people create them." />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-line bg-surface">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-faint">
                <th scope="col" className="px-4 py-3 font-medium">Squad</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Members</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Posts, 7 days</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Messages, 7 days</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Missions</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Open reports</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {squads.map((s) => (
                <tr key={s.id}>
                  <th scope="row" className="px-4 py-3 text-left font-medium text-ink">
                    {s.name}
                    <span className="block text-xs font-normal text-ink-faint">
                      Created {shortDate(s.created_at)} · {s.admins} admin{s.admins === 1 ? "" : "s"}
                    </span>
                  </th>
                  <td className="px-4 py-3 text-right tabular-nums text-ink">{s.members}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">{s.posts_7d}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">{s.messages_7d}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-ink-muted">{s.missions}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {s.open_reports > 0 ? (
                      <Link href="/admin/reports" className="font-medium text-warning hover:underline">
                        {s.open_reports}
                      </Link>
                    ) : (
                      <span className="text-ink-muted">0</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
