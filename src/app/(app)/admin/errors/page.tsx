import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { getAdminErrors, requireAdmin } from "@/lib/admin-data";
import { cn } from "@/lib/cn";
import { emailConfigured } from "@/lib/email";
import { monitoringConfigured } from "@/lib/errors";
import { ResolveButton } from "./resolve-button";
import { TestErrorButton } from "./test-button";

function when(iso: string): string {
  return (
    new Date(iso).toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "UTC",
    }) + " UTC"
  );
}

export default async function AdminErrorsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireAdmin();
  const status =
    (await searchParams).status === "resolved" ? "resolved" : "open";
  const errors = await getAdminErrors(status);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Errors
        </h1>
        <p className="mt-2 max-w-2xl text-ink-muted">
          Problems the server and people’s browsers ran into, grouped so one bug
          is one row. Kept for 90 days.
        </p>
      </div>

      {!monitoringConfigured() ? (
        <Card>
          <CardHeader title="Errors are not being recorded yet" />
          <p className="-mt-2 text-sm text-ink-muted">
            Set SUPABASE_SERVICE_ROLE_KEY in Vercel and redeploy. Until then
            errors only appear in Vercel’s logs.
          </p>
        </Card>
      ) : !emailConfigured() ? (
        <p className="text-sm text-ink-muted">
          Email is not set up, so new errors appear here but nobody is emailed
          about them.
        </p>
      ) : (
        <p className="text-sm text-ink-muted">
          Admins are emailed the first time a problem appears, and again if it
          returns after being resolved.
        </p>
      )}

      {monitoringConfigured() ? <TestErrorButton /> : null}

      <nav aria-label="Filter errors" className="flex gap-2">
        {(["open", "resolved"] as const).map((s) => (
          <Link
            key={s}
            href={
              s === "open" ? "/admin/errors" : "/admin/errors?status=resolved"
            }
            aria-current={status === s ? "page" : undefined}
            className={cn(
              "inline-flex h-9 items-center rounded-[8px] border px-4 text-sm",
              status === s
                ? "border-line-strong bg-surface-2 text-ink"
                : "border-line text-ink-muted hover:text-ink",
            )}
          >
            {s === "open" ? "Open" : "Resolved"}
          </Link>
        ))}
      </nav>

      {errors === null ? (
        <Card>
          <CardHeader title="One database file still has to be run" />
          <p className="-mt-2 text-sm text-ink-muted">
            Run{" "}
            <span className="font-mono text-ink">
              supabase/migrations/20261225000001_comments_monitoring.sql
            </span>{" "}
            in the Supabase SQL Editor, then reload this page.
          </p>
        </Card>
      ) : errors.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">
            {status === "open"
              ? "No open errors. Nothing has gone wrong that still needs a look."
              : "Nothing has been marked resolved yet."}
          </p>
        </Card>
      ) : (
        <ul className="space-y-4">
          {errors.map((e) => (
            <li key={e.id} data-error>
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-faint">
                      {e.source === "client" ? "Browser" : "Server"} · seen{" "}
                      {e.count} time{e.count === 1 ? "" : "s"} · last{" "}
                      {when(e.last_seen)}
                      {e.count > 1 ? ` · first ${when(e.first_seen)}` : ""}
                    </p>
                    <p className="mt-1 break-words font-medium text-ink">
                      {e.message}
                    </p>
                    <p className="mt-1 break-words text-sm text-ink-muted">
                      {e.path ? (
                        <>
                          Where:{" "}
                          <span className="font-mono text-xs">{e.path}</span>
                        </>
                      ) : (
                        "Where: unknown"
                      )}
                      {e.last_user ? ` · last seen by ${e.last_user}` : ""}
                      {e.digest ? ` · reference ${e.digest}` : ""}
                    </p>
                  </div>
                  <ResolveButton id={e.id} resolved={status === "resolved"} />
                </div>
                {e.stack || e.user_agent ? (
                  <details className="mt-3">
                    <summary className="cursor-pointer text-sm text-ink-muted hover:text-ink">
                      Technical detail
                    </summary>
                    {e.stack ? (
                      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-[10px] bg-surface-2 p-3 font-mono text-xs text-ink-muted">
                        {e.stack}
                      </pre>
                    ) : null}
                    {e.user_agent ? (
                      <p className="mt-2 break-words text-xs text-ink-faint">
                        Browser: {e.user_agent}
                      </p>
                    ) : null}
                  </details>
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
