"use client";

import { Award, Flag, HandHeart, Trash2, TrendingUp, Trophy } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { timeAgo } from "@/app/(app)/squad/feed";
import { Avatar } from "@/components/avatar";
import { BadgeIcon } from "@/components/badge-icon";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Input, Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { CommunityPost } from "@/lib/community-data";
import { isPillar } from "@/lib/pillars";
import { deleteUpdate, postUpdate, reportPublic, toggleRespect, type CommunityResult } from "./actions";

export function Composer() {
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="rounded-[14px] border border-line bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const result = await postUpdate(body);
          if (!result.ok) return setError(result.error);
          setBody("");
        });
      }}
    >
      <label htmlFor="community-post" className="sr-only">
        Share an update with the community
      </label>
      <Textarea id="community-post" rows={2} maxLength={500} className="min-h-16!" value={body} onChange={(e) => setBody(e.target.value)} placeholder="Share a win or a lesson with the community…" />
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-ink-faint">Every ASCEND member can read this. Up to three a day.</p>
        <Button type="submit" size="sm" disabled={pending || body.trim().length < 3}>
          {pending ? "Posting…" : "Post"}
        </Button>
      </div>
    </form>
  );
}

export function PostList({ posts }: { posts: CommunityPost[] }) {
  return (
    <ul className="space-y-3">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </ul>
  );
}

function PostCard({ post }: { post: CommunityPost }) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const name = post.display_name || post.username;
  const pillars = (post.meta.pillars ?? []).filter(isPillar);

  const run = (action: () => Promise<CommunityResult>, after?: () => void) =>
    start(async () => {
      setNote(null);
      const result = await action();
      if (!result.ok) return setNote({ tone: "error", text: result.error });
      after?.();
    });

  return (
    <li className="rounded-[14px] border border-line bg-surface p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <Link href={`/community/u/${post.username}`} className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar url={post.avatar_url} name={name} size={36} frame={post.frame} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium text-ink hover:underline">{name}</span>
            <span className="block text-xs text-ink-faint">
              Level {post.level} · {timeAgo(post.created_at)}
            </span>
          </span>
        </Link>
        {post.mine ? (
          <button type="button" aria-label="Delete this post" disabled={pending} onClick={() => run(() => deleteUpdate(post.id))} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50">
            <Trash2 size={15} aria-hidden />
          </button>
        ) : (
          <button type="button" aria-label="Report this post" aria-expanded={reporting} onClick={() => setReporting((v) => !v)} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink">
            <Flag size={15} aria-hidden />
          </button>
        )}
      </div>

      <div className="mt-3">
        {post.kind === "update" ? <p className="whitespace-pre-wrap break-words leading-relaxed text-ink">{post.body}</p> : null}
        {post.kind === "challenge_completed" ? (
          <Line icon={<Trophy size={16} className="text-success" aria-hidden />}>
            Completed <span className="font-medium text-ink">“{post.meta.title}”</span>
            {post.meta.level === "peer" ? " — verified by their squad" : ""} <span className="font-mono text-ink">+{post.meta.xp} XP</span>
          </Line>
        ) : null}
        {post.kind === "level_up" ? (
          <Line icon={<TrendingUp size={16} className="text-primary" aria-hidden />}>
            Reached <span className="font-medium text-ink">Level {post.meta.level} · {post.meta.title}</span>
          </Line>
        ) : null}
        {post.kind === "badge" ? (
          <Line icon={post.meta.icon ? <BadgeIcon icon={post.meta.icon} size={16} className="text-primary" /> : <Award size={16} className="text-primary" aria-hidden />}>
            Earned the badge <span className="font-medium text-ink">{post.meta.name}</span>
          </Line>
        ) : null}
        {pillars.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {pillars.map((p) => (
              <PillarChip key={p} pillar={p} />
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4">
        <button
          type="button"
          aria-pressed={post.respected}
          disabled={pending}
          onClick={() => run(() => toggleRespect(post.id))}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors disabled:opacity-60",
            post.respected ? "border-primary/50 bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink",
          )}
        >
          <HandHeart size={15} aria-hidden /> Respect{post.respects ? <span className="font-mono text-xs">{post.respects}</span> : null}
        </button>
      </div>

      {reporting ? (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => reportPublic({ type: "community_post", id: post.id, reason }),
              () => {
                setReporting(false);
                setReason("");
                setNote({ tone: "success", text: "Reported to the ASCEND admins." });
              },
            );
          }}
        >
          <label htmlFor={`report-${post.id}`} className="sr-only">
            What is wrong with this post?
          </label>
          <Input id={`report-${post.id}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is wrong with this post?" />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            Send report
          </Button>
        </form>
      ) : null}
      {note ? (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}
    </li>
  );
}

function Line({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 leading-relaxed text-ink-muted">
      <span className="mt-1 shrink-0">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
