import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { FeedbackForm } from "./feedback-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Send feedback") };
}

export default async function FeedbackPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const t = await getT();
  const { from } = await searchParams;
  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow={t("Feedback")} title={t("Tell us what you think")} description={t("ASCEND is shaped by the people who use it.")} />
      <FeedbackForm from={typeof from === "string" ? from : null} />
    </div>
  );
}
