import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { createClient } from "@/lib/supabase/server";
import { FeedbackForm } from "./feedback-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Send feedback") };
}

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const t = await getT();
  const { from } = await searchParams;
  // Before the answering database file is run there is no list: the form still works.
  const { data } = await (await createClient()).rpc("my_feedback");
  const mine = (Array.isArray(data) ? data : []) as { id: string; message: string; created_at: string; reply: string | null }[];
  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow={t("Feedback")} title={t("Tell us what you think")} description={t("ASCEND is shaped by the people who use it.")} />
      <FeedbackForm from={typeof from === "string" ? from : null} />
      {mine.length ? (
        <section className="mt-8" aria-labelledby="my-feedback" data-my-feedback>
          <h2 id="my-feedback" className="text-sm font-semibold text-ink">
            {t("What you sent")}
          </h2>
          <ul className="mt-3 space-y-2">
            {mine.map((f) => (
              <li key={f.id} className="rounded-[12px] bg-surface-2/60 px-4 py-3.5">
                <p className="text-xs text-ink-faint">{t.date(f.created_at.slice(0, 10))}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{f.message}</p>
                {f.reply ? (
                  <div className="mt-3 border-l-2 border-primary pl-3" data-my-answer>
                    <p className="text-xs font-medium text-ink-muted">{t("The ASCEND team answered")}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink">{f.reply}</p>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
