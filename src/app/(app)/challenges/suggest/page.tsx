import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getChallengeDetail } from "@/lib/data";
import { SuggestFlow } from "./suggest-flow";

export const metadata: Metadata = { title: "AI suggestions" };

export default async function SuggestPage({ searchParams }: { searchParams: Promise<{ smaller?: string }> }) {
  const { smaller } = await searchParams;
  const detail = smaller ? await getChallengeDetail(smaller) : null;
  const failed = detail && (detail.row.status === "failed" || detail.row.status === "abandoned") ? { id: detail.row.id, title: detail.row.challenge.title } : null;

  return (
    <div className="rise-in max-w-3xl">
      <Link href="/challenges" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> All challenges
      </Link>
      <PageHeader
        eyebrow="ASCEND AI"
        title="Find your next challenge"
        description="Suggestions are drafts. Edit them, drop the ones you don’t want, and nothing starts until you start it."
      />
      <SuggestFlow failed={failed} />
    </div>
  );
}
