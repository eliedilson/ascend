import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { getSession } from "@/lib/data";
import { getT } from "@/lib/i18n/server";
import { TranslateFlow } from "./translate-flow";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Translate my saved text") };
}

export default async function TranslateSavedPage() {
  await getSession();
  const t = await getT();
  return (
    <div className="max-w-3xl">
      <Link href="/profile#language" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t("Profile & Settings")}
      </Link>
      <PageHeader
        eyebrow={t("Language")}
        title={t.locale === "pt" ? t("Translate my saved text to Portuguese") : t("Translate my saved text to English")}
        description={t(
          "Your own challenges, your dreams and their milestones, and your mission and goals stay in the language they were written in. ASCEND AI can translate them into the language you use now.",
        )}
      />
      <TranslateFlow />
    </div>
  );
}
