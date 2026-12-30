import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { getFeedback, requireAdmin } from "@/lib/admin-data";
import { cn } from "@/lib/cn";
import { ReplyBox } from "./reply-box";
import { FeedbackDone } from "./resolve-button";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Luanda" });

export default async function AdminFeedbackPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireAdmin();
  const status = (await searchParams).status === "done" ? "done" : "open";
  const rows = await getFeedback(status);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Feedback</h1>
        <p className="mt-2 max-w-2xl text-ink-muted">What people wrote from “Send feedback” in the app, newest first. Answering one notifies the person and marks it done. Times are Luanda time.</p>
      </div>

      {rows === null ? (
        <Card data-feedback="missing">
          <CardHeader title="Feedback is not set up yet" />
          <p className="-mt-2 text-sm text-ink-muted">Run supabase/migrations/20270129000001_feedback.sql in the Supabase SQL Editor.</p>
        </Card>
      ) : (
        <>
          <nav aria-label="Filter feedback" className="flex gap-2">
            {(["open", "done"] as const).map((s) => (
              <Link
                key={s}
                href={s === "open" ? "/admin/feedback" : "/admin/feedback?status=done"}
                aria-current={status === s ? "page" : undefined}
                className={cn("inline-flex h-9 items-center rounded-[8px] border px-4 text-sm", status === s ? "border-line-strong bg-surface-2 text-ink" : "border-line text-ink-muted hover:text-ink")}
              >
                {s === "open" ? "To read" : "Done"}
              </Link>
            ))}
          </nav>

          {rows.length ? (
            <ul className="space-y-3" data-feedback="list">
              {rows.map((f) => (
                <li key={f.id} className="flex items-start gap-4 rounded-[14px] border border-line bg-surface p-5" data-feedback-row>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-ink-faint">
                      <Link href={`/admin/users/${f.user_id}`} className="font-medium text-ink-muted hover:text-ink">
                        {f.name}
                      </Link>{" "}
                      · {when(f.created_at)}
                      {f.page ? ` · from ${f.page}` : ""}
                      {f.locale ? ` · ${f.locale.toUpperCase()}` : ""}
                    </p>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{f.message}</p>
                    {f.reply ? (
                      <div className="mt-3 border-l-2 border-primary pl-3" data-feedback-answer>
                        <p className="text-xs text-ink-faint">Answered{f.replied_at ? ` · ${when(f.replied_at)}` : ""}</p>
                        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-muted">{f.reply}</p>
                      </div>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-start gap-2">
                      <ReplyBox id={f.id} name={f.name} current={f.reply ?? null} />
                    </div>
                  </div>
                  <FeedbackDone id={f.id} done={f.status === "done"} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted" data-feedback="empty">
              {status === "open" ? "Nothing waiting to be read." : "Nothing marked done yet."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
