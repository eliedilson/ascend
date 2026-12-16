import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/cn";
import { getConversations, getMessages, getReports } from "@/lib/coach-data";
import { getInsights } from "@/lib/insights";
import { Chat } from "./chat";
import { Patterns } from "./patterns";
import { Reports } from "./reports";

export const metadata: Metadata = { title: "ASCEND AI" };

const TABS = [
  { id: "chat", label: "Coach" },
  { id: "reports", label: "Reports" },
  { id: "patterns", label: "Patterns" },
] as const;

export default async function CoachPage({ searchParams }: { searchParams: Promise<{ tab?: string; c?: string }> }) {
  const params = await searchParams;
  const tab = params.tab === "reports" ? "reports" : params.tab === "patterns" ? "patterns" : "chat";
  const conversationId = params.c && /^[0-9a-f-]{36}$/.test(params.c) ? params.c : null;

  return (
    <div className="rise-in">
      <PageHeader eyebrow="ASCEND AI" title="Your coach" description="It knows your goals, your challenges, your history and your scores — and tells you the truth about them." />
      <nav aria-label="Coach sections" className="tabs-scroll mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "chat" ? "/coach" : `/coach?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={cn("-mb-px border-b-2 px-3 pb-2.5 text-sm font-medium transition-colors", tab === t.id ? "border-primary text-ink" : "border-transparent text-ink-muted hover:text-ink")}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "chat" ? <ChatTab conversationId={conversationId} /> : tab === "patterns" ? <Patterns {...(await getInsights())} /> : <Reports reports={await getReports()} />}
    </div>
  );
}

async function ChatTab({ conversationId }: { conversationId: string | null }) {
  const [conversations, messages] = await Promise.all([getConversations(), conversationId ? getMessages(conversationId) : Promise.resolve([])]);
  if (messages === null) notFound();
  return <Chat key={conversationId ?? "new"} conversationId={conversationId} conversations={conversations} initial={messages} />;
}
