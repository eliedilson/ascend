import Link from "next/link";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/admin-data";
import { notificationEmail, onboardingReminderEmail, type EmailContent } from "@/lib/email";
import { siteOrigin } from "@/lib/origin";

const LANGUAGES = { pt: "Portuguese", en: "English" } as const;
type Lang = keyof typeof LANGUAGES;

/** How each email ASCEND sends looks, with sample names. Nothing is sent from this page. */
export default async function AdminEmailsPage({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  await requireAdmin();
  const lang: Lang = (await searchParams).lang === "en" ? "en" : "pt";
  const origin = await siteOrigin();
  const sample = lang === "pt" ? "Ana" : "Anna";
  const templates: { id: string; title: string; when: string; mail: EmailContent }[] = [
    {
      id: "onboarding-reminder",
      title: "Onboarding reminder",
      when: "Sent when an admin presses a reminder button on the Users page. At most twice per person, a week apart.",
      mail: onboardingReminderEmail({ name: sample, stopToken: "00000000-0000-4000-8000-000000000000" }, origin, lang),
    },
    {
      id: "notification",
      title: "Notification",
      when: "Sent by the daily job for each notification type a member switched email on for. The heading and text change with the notification; this one is a deadline.",
      mail: notificationEmail({ title: "Due tomorrow: Run 5 km", body: "Log your progress and add your proof before the deadline.", link: "/challenges" }, origin, lang),
    },
  ];
  const from = process.env.EMAIL_FROM || null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Emails</h1>
        <p className="mt-2 text-ink-muted">How each email looks to the person who receives it, with a sample name. Nothing is sent from this page.</p>
      </div>

      <nav aria-label="Language of the preview" className="flex items-center gap-2 text-sm">
        <span className="text-ink-muted">Show in</span>
        {(Object.keys(LANGUAGES) as Lang[]).map((l) => (
          <Link
            key={l}
            href={`/admin/emails?lang=${l}`}
            aria-current={l === lang ? "page" : undefined}
            data-email-lang={l}
            className={`rounded-[8px] px-3 py-1.5 ${l === lang ? "bg-surface-2 font-medium text-ink" : "text-ink-muted hover:text-ink"}`}
          >
            {LANGUAGES[l]}
          </Link>
        ))}
      </nav>

      {templates.map(({ id, title, when, mail }) => (
        <Card key={id} id={id} data-email-template={id}>
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-muted">{when}</p>
          <dl className="mt-4 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[5rem_1fr]">
            <dt className="text-ink-faint">From</dt>
            <dd className="break-words text-ink" data-email-from>
              {from ?? "Not set yet (EMAIL_FROM)"}
            </dd>
            <dt className="text-ink-faint">Subject</dt>
            <dd className="break-words font-medium text-ink" data-email-subject>
              {mail.subject}
            </dd>
          </dl>
          {/* The email is drawn in its own sandboxed frame: its styles stay its own, and its links and scripts cannot act on this page. */}
          <iframe
            title={`${title}: preview`}
            sandbox=""
            srcDoc={`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><base target="_blank"></head><body style="margin:0;background:#ffffff">${mail.html}</body></html>`}
            className="mt-4 h-[430px] w-full rounded-[10px] border-0 bg-white"
            data-email-frame
          />
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-ink-muted hover:text-ink">Plain-text version, for mail apps that show no formatting</summary>
            <pre className="mt-3 whitespace-pre-wrap break-words rounded-[10px] bg-surface-2/60 p-4 font-sans text-sm leading-relaxed text-ink" data-email-text>
              {mail.text}
            </pre>
          </details>
        </Card>
      ))}
    </div>
  );
}
