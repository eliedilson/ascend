import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/cn";
import { getConversations, getMessages, getReports } from "@/lib/coach-data";
import { getT } from "@/lib/i18n/server";
import { getInsights } from "@/lib/insights";
import { getPremium } from "@/lib/premium";
import { isFree } from "@/lib/premium-limits";
import { tx } from "@/lib/plan";
import { Chat } from "./chat";
import { TabConversations } from "./conversations";
import { Patterns } from "./patterns";
import { Reports } from "./reports";

export const metadata: Metadata = { title: "ASCEND AI" };

const TABS = [
  { id: "chat", label: "Coach" },
  { id: "reports", label: "Reports" },
  { id: "patterns", label: "Patterns" },
] as const;

export default async function CoachPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string }> }) {
  const [params, t] = await Promise.all([searchParams, getT()]);
  const tab = params.tab === "reports" ? "reports" : params.tab === "patterns" ? "patterns" : "chat";
  const conversationId = params.c && /^[0-9a-f-]{36}$/.test(params.c) ? params.c : null;

  return (
    <div>
      <PageHeader eyebrow="ASCEND AI" title={t("Your coach")} description={t("It knows your goals, your challenges, your history and your scores, and tells you the truth about them.")} />
      <nav aria-label={t("Coach sections")} className="tabs-scroll mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((item) => (
          <Link
            key={item.id}
            href={item.id === "chat" ? "/coach" : `/coach?tab=${item.id}`}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 pb-2.5 text-sm font-medium transition-colors", tab === item.id ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink")}
          >
            {tx(t, item.label, "coach")}
          </Link>
        ))}
      </nav>
      {tab === "chat" ? <ChatTab conversationId={conversationId} /> : tab === "patterns" ? <Patterns {...(await getInsights())} /> : <Reports reports={await getReports()} free={isFree(await getPremium())} />}
      {tab === "chat" ? null : <TabConversations conversations={await getConversations()} />}
    </div>
  );
}

async function ChatTab({ conversationId }: { conversationId: string | null }) {
  const [conversations, messages, premium] = await Promise.all([getConversations(), conversationId ? getMessages(conversationId) : Promise.resolve([]), getPremium()]);
  if (messages === null) notFound();
  return <Chat key={conversationId ?? "new"} conversationId={conversationId} conversations={conversations} initial={messages} locked={isFree(premium)} />;
}
