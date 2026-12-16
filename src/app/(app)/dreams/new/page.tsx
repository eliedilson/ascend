import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { getT } from "@/lib/i18n/server";
import { DreamForm, EMPTY_DREAM } from "../dream-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("New dream") };
}

export default async function NewDreamPage() {
  const t = await getT();
  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow={t("Dream Builder")} title={t("New dream")} description={t("Say it plainly. ASCEND builds the roadmap from here.")} />
      <DreamForm initial={EMPTY_DREAM} />
    </div>
  );
}
