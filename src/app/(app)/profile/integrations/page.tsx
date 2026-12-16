import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui/field";
import { getT } from "@/lib/i18n/server";
import { getIntegrationsPage } from "@/lib/integration-data";
import { APPS, isAppId } from "@/lib/integration-meta";
import { ConnectedApps } from "./connected-apps";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Connected apps") };
}

// Sentences with {app} in them; translated where they are shown.
const ERRORS: Record<string, string> = {
  denied: "You did not allow ASCEND to read from {app}, so nothing was connected.",
  scope: "{app} was not connected because the permission to read your activities was switched off. Try again and leave it ticked.",
  state: "That sign-in took too long or was started in another browser. Try again.",
  taken: "That {app} account is already connected to another ASCEND account.",
  not_configured: "{app} is not set up on this ASCEND yet.",
  failed: "{app} could not be connected. Try again in a moment.",
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string; app?: string }> }) {
  const [data, params] = await Promise.all([getIntegrationsPage(), searchParams]);
  const t = await getT();
  const app = isAppId(params.app) ? APPS[params.app].name : t("The app");
  const error = params.error && typeof ERRORS[params.error] === "string" ? t(ERRORS[params.error], { app }) : null;

  return (
    <div className="rise-in max-w-3xl">
      <Link href="/profile" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> {t("Profile & Settings")}
      </Link>
      <PageHeader
        eyebrow={t("Connected apps")}
        title={t("Let your apps log progress for you")}
        description={t("Connect an app and what you do there is logged on your matching running challenges. Proof and verification still work the same way.")}
      />
      {error ? (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      ) : params.connected ? (
        <div className="mb-4">
          <Notice tone="success">{t("{app} is connected.", { app })}</Notice>
        </div>
      ) : null}
      <ConnectedApps {...data} />
    </div>
  );
}
