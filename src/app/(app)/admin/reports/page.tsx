import Link from "next/link";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { getReports, shortDate } from "@/lib/admin-data";
import { ReportActions } from "./report-actions";

const TYPE_LABELS = { post: "Post", comment: "Comment", message: "Chat message", member: "Member", template: "Template", community_post: "Community post", community_comment: "Community comment", profile: "Public profile" } as const;

export default async function AdminReportsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const status = (await searchParams).status === "resolved" ? "resolved" : "open";
  const reports = await getReports(status);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Reports</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Reports from every squad. Squad admins usually handle their own; step in when one is marked as needing you or has waited too long.
        </p>
      </div>

      <div className="flex gap-2" role="tablist" aria-label="Report status">
        {(["open", "resolved"] as const).map((s) => (
          <Link
            key={s}
            href={s === "open" ? "/admin/reports" : "/admin/reports?status=resolved"}
            role="tab"
            aria-selected={status === s}
            className={cn("rounded-[8px] border px-3.5 py-1.5 text-sm font-medium", status === s ? "border-primary bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink")}
          >
            {s === "open" ? "Open" : "Closed"}
          </Link>
        ))}
      </div>

      {reports.length === 0 ? (
        <EmptyState title={status === "open" ? "No open reports" : "No closed reports yet"} body={status === "open" ? "Nothing is waiting for review." : "Closed reports will be listed here."} />
      ) : (
        <ul className="space-y-3">
          {reports.map((r) => (
            <li key={r.id} className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-[8px] bg-surface-3 px-2 py-0.5 font-medium text-ink">{TYPE_LABELS[r.target_type]}</span>
                {r.status === "open" && r.needs_platform ? (
                  <span className="rounded-[8px] bg-danger-soft px-2 py-0.5 font-medium text-danger">{r.squad === "Community" ? "Needs you: public content" : "Needs you: no squad admin can close it"}</span>
                ) : null}
                {r.status === "open" && r.stale ? <span className="rounded-[8px] bg-warning/15 px-2 py-0.5 font-medium text-warning">Waiting over 3 days</span> : null}
                {r.status === "resolved" ? (
                  <span className="rounded-[8px] bg-surface-3 px-2 py-0.5 font-medium text-ink-muted">{r.resolution === "removed" ? "Removed" : "Dismissed"}</span>
                ) : null}
                <span className="ml-auto text-ink-faint">
                  {r.squad} · {shortDate(r.created_at)}
                </span>
              </div>
              {r.excerpt ? <blockquote className="mt-3 border-l-2 border-line-strong pl-3 text-sm text-ink-muted">{r.excerpt}</blockquote> : null}
              <p className="mt-3 text-sm text-ink">
                <span className="text-ink-muted">Reason:</span> {r.reason}
              </p>
              <p className="mt-2 text-xs text-ink-faint">
                Reported by {r.reporter ?? "a former member"}
                {r.target_user_id ? (
                  <>
                    {" · about "}
                    <Link href={`/admin/users/${r.target_user_id}`} className="text-primary hover:underline">
                      {r.target_user ?? "this account"}
                    </Link>
                  </>
                ) : null}
              </p>
              {r.status === "open" ? <ReportActions id={r.id} canRemove={r.target_type !== "member" && r.target_type !== "profile"} /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
