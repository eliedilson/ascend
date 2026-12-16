import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/ui/field";
import { getIntegrationsPage } from "@/lib/integration-data";
import { APPS, isAppId } from "@/lib/integration-meta";
import { ConnectedApps } from "./connected-apps";

export const metadata: Metadata = { title: "Connected apps" };

const ERRORS: Record<string, (app: string) => string> = {
  denied: (app) => `You did not allow ASCEND to read from ${app}, so nothing was connected.`,
  scope: (app) => `${app} was not connected because the permission to read your activities was switched off. Try again and leave it ticked.`,
  state: () => "That sign-in took too long or was started in another browser. Try again.",
  taken: (app) => `That ${app} account is already connected to another ASCEND account.`,
  not_configured: (app) => `${app} is not set up on this ASCEND yet.`,
  failed: (app) => `${app} could not be connected. Try again in a moment.`,
};

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string; app?: string }> }) {
  const [data, params] = await Promise.all([getIntegrationsPage(), searchParams]);
  const app = isAppId(params.app) ? APPS[params.app].name : "The app";
  const error = params.error && ERRORS[params.error] ? ERRORS[params.error](app) : null;

  return (
    <div className="rise-in max-w-3xl">
      <Link href="/profile" className="mb-4 inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> Profile &amp; Settings
      </Link>
      <PageHeader
        eyebrow="Connected apps"
        title="Let your apps log progress for you"
        description="Connect an app and what you do there is logged on your matching running challenges. Proof and verification still work the same way."
      />
      {error ? (
        <div className="mb-4">
          <Notice>{error}</Notice>
        </div>
      ) : params.connected ? (
        <div className="mb-4">
          <Notice tone="success">{app} is connected.</Notice>
        </div>
      ) : null}
      <ConnectedApps {...data} />
    </div>
  );
}
