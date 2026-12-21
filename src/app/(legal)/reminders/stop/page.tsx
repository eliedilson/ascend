import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { StopForm } from "./stop-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Stop reminder emails"), robots: { index: false } };
}

export default async function StopRemindersPage({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const t = await getT();
  const token = ((await searchParams).t ?? "").slice(0, 60);
  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{t("Stop reminder emails")}</h1>
      <p className="mt-3 text-base leading-relaxed text-ink-muted">
        {t("We emailed you because you created an ASCEND account and have not finished setting it up. Press the button and we won’t remind you again. Your account stays as it is.")}
      </p>
      <StopForm token={token} />
    </div>
  );
}
