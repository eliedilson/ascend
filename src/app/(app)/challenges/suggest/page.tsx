import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { challengeText } from "@/lib/challenge-text";
import { getChallengeDetail } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { SuggestFlow } from "./suggest-flow";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("AI suggestions") };
}

export default async function SuggestPage({ searchParams }: { searchParams: Promise<{ smaller?: string }> }) {
  const { smaller } = await searchParams;
  const t = await getT();
  const detail = smaller ? await getChallengeDetail(smaller) : null;
  const failed = detail && (detail.row.status === "failed" || detail.row.status === "abandoned") ? { id: detail.row.id, title: challengeText(detail.row.challenge, detail.row.challenge.title, t) } : null;

  return (
    <div className="max-w-3xl">
      <Link href="/challenges" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t("All challenges")}
      </Link>
      <PageHeader
        eyebrow="ASCEND AI"
        title={t("Find your next challenge")}
        description={t("Suggestions are drafts. Edit them, drop the ones you don’t want, and nothing starts until you start it.")}
      />
      <SuggestFlow failed={failed} />
    </div>
  );
}
