import { ChevronDown } from "lucide-react";
import type { Metadata } from "next";
import { ChallengeForm, EMPTY_CHALLENGE } from "@/components/challenge-form";
import { PageHeader } from "@/components/page-header";
import { getLocale, getT } from "@/lib/i18n/server";
import { QuickCreate } from "./quick-create";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("New challenge") };
}

/**
 * One line starts a challenge; the full form is one tap away under "More options". The
 * Library's reader links here with `?title=…`, which opens the full form with the title
 * filled in (only the title can be prefilled). `?full=1` opens the full form too.
 */
export default async function NewChallengePage({ searchParams }: { searchParams: Promise<{ title?: string | string[]; full?: string | string[] }> }) {
  const [t, locale] = await Promise.all([getT(), getLocale()]);
  const { title, full } = await searchParams;
  const prefill = (typeof title === "string" ? title : "").trim().slice(0, 120);
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow={t("Challenges")} title={t("New challenge")} />
      <QuickCreate locale={locale === "pt" ? "pt" : "en"} />
      <details className="group mt-4" open={Boolean(prefill) || full === "1"} data-full-form>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[14px] border border-line bg-surface px-5 py-4 text-sm font-medium text-ink hover:bg-surface-2/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
          <span>
            {t("More options")}
            <span className="ml-2 font-normal text-ink-muted">{t("Proof, difficulty, who sees it, save as a draft")}</span>
          </span>
          <ChevronDown size={16} className="shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mt-4">
          <ChallengeForm initial={EMPTY_CHALLENGE} prefillTitle={prefill || undefined} />
        </div>
      </details>
    </div>
  );
}
