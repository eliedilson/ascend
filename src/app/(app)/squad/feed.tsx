"use client";

import { badgeDescription } from "@/lib/badge-text";
import { TimeAgo } from "@/components/time-ago";
import { Award, Flag, HandHeart, MessageCircle, ShieldCheck, Swords, Target, Trash2, TrendingUp, Trophy } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { PillarChip } from "@/components/pillar";
import { Button, buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/card";
import { Input, Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/translate";
import { isPillar } from "@/lib/pillars";
import { ProofGallery, ReviewButtons, ReviewDone } from "@/components/review-card";
import type { FeedPost, MemberProfile, ProofMedia, ReviewDetail } from "@/lib/squad-data";
import { addComment, createPost, deleteComment, deletePost, report, toggleRespect } from "./actions";

type Props = { posts: FeedPost[]; profiles: Record<string, MemberProfile>; me: string; isAdmin: boolean; reviews?: Record<string, ReviewDetail>; media?: ProofMedia };

const nameOf = (profiles: Record<string, MemberProfile>, id: string | null, t: T) => {
  const p = id ? profiles[id] : null;
  return p ? p.display_name || p.username : id ? t("Former member") : "ASCEND";
};

export function Feed({ posts, profiles, me, isAdmin, reviews = {}, media = {} }: Props) {
  const t = useT();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      <form
        className="rounded-[14px] border border-line bg-surface p-4"
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          start(async () => {
            const result = await createPost(body);
            if (!result.ok) return setError(result.error);
            setBody("");
          });
        }}
      >
        <label htmlFor="post-body" className="sr-only">
          {t("Share an update with your squad")}
        </label>
        <Textarea id="post-body" rows={2} maxLength={2000} className="min-h-16!" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Share an update with your squad…")} />
        {error ? (
          <div className="mt-3">
            <Notice>{error}</Notice>
          </div>
        ) : null}
        <div className="mt-3 flex justify-end">
          <Button type="submit" size="sm" disabled={pending || !body.trim()}>
            {pending ? t("Posting…") : t("Post")}
          </Button>
        </div>
      </form>

      {posts.length ? (
        <ul className="space-y-3">
          {posts.map((post) => (
            <PostCard key={post.id} post={post} profiles={profiles} me={me} isAdmin={isAdmin} reviews={reviews} media={media} />
          ))}
        </ul>
      ) : (
        <EmptyState title={t("Nothing here yet")} body={t("Verified challenges, level-ups and updates from your squad show up here. Say hello to get it started.")} />
      )}
    </div>
  );
}

function PostCard({ post, profiles, me, isAdmin, reviews = {}, media = {} }: { post: FeedPost } & Omit<Props, "posts">) {
  const t = useT();
  const [open, setOpen] = useState(post.comments.length > 0 && post.comments.length <= 3);
  const [comment, setComment] = useState("");
  const [reporting, setReporting] = useState(false);
  const [reportingComment, setReportingComment] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const author = post.author_id ? profiles[post.author_id] : null;
  const name = nameOf(profiles, post.author_id, t);
  const canDelete = post.author_id === me || isAdmin;
  const pillars = (post.meta.pillars ?? (post.meta.pillar ? [post.meta.pillar] : [])).filter(isPillar);

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) =>
    start(async () => {
      setNote(null);
      const result = await action();
      if (!result.ok) return setNote({ tone: "error", text: result.error });
      after?.();
    });

  return (
    <li className="rounded-[14px] border border-line bg-surface p-4 sm:p-5" data-post-kind={post.kind}>
      <div className="flex items-center gap-3">
        <Avatar url={author?.avatar_url ?? null} name={name} size={36} frame={author?.frame} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-ink">{name}</p>
          <p className="text-xs text-ink-faint">
            {author ? `${t("Level {n}", { n: author.level })} · ` : ""}
            <TimeAgo iso={post.created_at} />
          </p>
        </div>
        {post.author_id && post.author_id !== me ? (
          <button type="button" aria-label={t("Report this post")} aria-expanded={reporting} onClick={() => { setReason(""); setReportingComment(null); setReporting((v) => !v); }} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink">
            <Flag size={15} aria-hidden />
          </button>
        ) : null}
        {canDelete ? (
          <button type="button" aria-label={t("Delete this post")} disabled={pending} onClick={() => run(() => deletePost(post.id))} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50">
            <Trash2 size={15} aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="mt-3">
        {post.kind === "update" ? <p className="whitespace-pre-wrap break-words leading-relaxed text-ink">{post.body}</p> : null}
        {post.kind === "challenge_completed" ? (
          <SystemLine icon={<Trophy size={16} className="text-ink-muted" aria-hidden />}>
            {t.rich(post.meta.level === "peer" ? "Completed <title></title>, verified by the squad <xp></xp>" : "Completed <title></title> <xp></xp>", {
              title: () => <span key="title" className="font-medium text-ink">“{t(post.meta.title ?? "")}”</span>,
              xp: () => <span key="xp" className="tabular-nums text-ink">+{post.meta.xp} {t("XP")}</span>,
            })}
          </SystemLine>
        ) : null}
        {post.kind === "level_up" ? (
          <SystemLine icon={<TrendingUp size={16} className="text-primary" aria-hidden />}>
            {t.rich("Reached <level></level>", {
              level: () => <span key="level" className="font-medium text-ink">{t("Level {n}", { n: post.meta.level ?? "" })} · {t(post.meta.title ?? "")}</span>,
            })}
          </SystemLine>
        ) : null}
        {post.kind === "badge" ? (
          <SystemLine icon={<Award size={16} className="text-primary" aria-hidden />}>
            {t.rich("Earned the badge <name></name>", { name: () => <span key="name" className="font-medium text-ink">{t(post.meta.name ?? "")}</span> })}
            {post.meta.description ? <span className="text-ink-muted">: {badgeDescription(post.meta.description, t)}</span> : null}
          </SystemLine>
        ) : null}
        {post.kind === "duel" ? (
          <SystemLine icon={<Swords size={16} className="text-primary" aria-hidden />}>
            {t.rich(post.meta.outcome === "draw" ? "Drew the duel <title></title> with <name></name>" : "Won the duel <title></title> against <name></name>", {
              title: () => <span key="title" className="font-medium text-ink">“{post.meta.title}”</span>,
              name: () => nameOf(profiles, post.meta.other ?? null, t),
            })}
          </SystemLine>
        ) : null}
        {post.kind === "joined" ? <p className="text-sm text-ink-muted">{t("Joined the squad")}</p> : null}
        {post.kind === "mission_completed" ? (
          <SystemLine icon={<Target size={16} className="text-ink-muted" aria-hidden />}>
            {t.rich("The squad completed the mission <title></title>", { title: () => <span key="title" className="font-medium text-ink">“{post.meta.title}”</span> })}
          </SystemLine>
        ) : null}
        {post.kind === "verification_request" ? (
          <div>
            <SystemLine icon={<ShieldCheck size={16} className="text-primary" aria-hidden />}>
              {t.rich("Asked the squad to verify <title></title>", { title: () => <span key="title" className="font-medium text-ink">“{t(post.meta.title ?? "")}”</span> })}
            </SystemLine>
            {!post.reviewable && post.user_challenge_id ? (
              <div className="mt-3 empty:hidden">
                <ReviewDone id={post.user_challenge_id} />
              </div>
            ) : null}
            {post.reviewable && post.user_challenge_id ? (
              reviews[post.user_challenge_id] ? (
                <div className="mt-3 space-y-3" data-feed-review={post.user_challenge_id}>
                  <ProofGallery proofs={reviews[post.user_challenge_id].proofs} media={media} />
                  <ReviewButtons review={reviews[post.user_challenge_id]} />
                </div>
              ) : (
                <Link href={`/squad/review/${post.user_challenge_id}`} className={buttonClass("primary", "sm", "mt-3")}>
                  {t("Review the proof")}
                </Link>
              )
            ) : null}
          </div>
        ) : null}
        {pillars.length ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {pillars.map((p) => (
              <PillarChip key={p} pillar={p} />
            ))}
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          aria-pressed={post.respected}
          disabled={pending}
          onClick={() => run(() => toggleRespect(post.id, !post.respected))}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-sm transition-colors disabled:opacity-60",
            post.respected ? "border-primary/50 bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink",
          )}
        >
          <HandHeart size={15} aria-hidden /> {t("Respect")}{post.respects ? <span className="tabular-nums text-xs">{post.respects}</span> : null}
        </button>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-line px-3 text-sm text-ink-muted hover:text-ink">
          <MessageCircle size={15} aria-hidden /> {post.comments.length ? t.n(post.comments.length, "{n} comment", "{n} comments") : t("Comment")}
        </button>
      </div>

      {reporting ? (
        <form
          className="mt-3 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => report({ target_type: "post", target_id: post.id, reason }),
              () => {
                setReporting(false);
                setReason("");
                setNote({ tone: "success", text: t("Reported to your squad admins.") });
              },
            );
          }}
        >
          <label htmlFor={`report-${post.id}`} className="sr-only">
            {t("What is wrong with this post?")}
          </label>
          <Input id={`report-${post.id}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with this post?")} />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {t("Send report")}
          </Button>
        </form>
      ) : null}
      {note ? (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}

      {open ? (
        <div className="mt-4 border-t border-line pt-3">
          {post.comments.length ? (
            <ul className="mb-3 space-y-3">
              {post.comments.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start gap-2.5">
                  <Avatar url={(c.author_id && profiles[c.author_id]?.avatar_url) || null} name={nameOf(profiles, c.author_id, t)} size={26} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <span className="font-medium text-ink">{nameOf(profiles, c.author_id, t)}</span> <span className="text-xs text-ink-faint"><TimeAgo iso={c.created_at} /></span>
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm text-ink-muted">{c.body}</p>
                  </div>
                  {c.author_id && c.author_id !== me ? (
                    <button
                      type="button"
                      aria-label={t("Report this comment")}
                      aria-expanded={reportingComment === c.id}
                      onClick={() => {
                        setReason("");
                        setReportingComment((v) => (v === c.id ? null : c.id));
                      }}
                      className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:text-ink"
                    >
                      <Flag size={13} aria-hidden />
                    </button>
                  ) : null}
                  {c.author_id === me || isAdmin ? (
                    <button type="button" aria-label={t("Delete this comment")} disabled={pending} onClick={() => run(() => deleteComment(c.id))} className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:text-danger disabled:opacity-50">
                      <Trash2 size={13} aria-hidden />
                    </button>
                  ) : null}
                  {reportingComment === c.id ? (
                    <form
                      className="flex basis-full flex-wrap gap-2 pl-9"
                      onSubmit={(e) => {
                        e.preventDefault();
                        run(
                          () => report({ target_type: "comment", target_id: c.id, reason }),
                          () => {
                            setReportingComment(null);
                            setReason("");
                            setNote({ tone: "success", text: t("Reported to your squad admins.") });
                          },
                        );
                      }}
                    >
                      <label htmlFor={`report-comment-${c.id}`} className="sr-only">
                        {t("What is wrong with this comment?")}
                      </label>
                      <Input id={`report-comment-${c.id}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with this comment?")} />
                      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
                        {t("Send report")}
                      </Button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => addComment(post.id, comment),
                () => setComment(""),
              );
            }}
          >
            <label htmlFor={`comment-${post.id}`} className="sr-only">
              {t("Write a comment")}
            </label>
            <Input id={`comment-${post.id}`} className="h-9 min-w-0 flex-1" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={t("Write a comment…")} />
            <Button type="submit" size="sm" variant="secondary" disabled={pending || !comment.trim()}>
              {t("Send")}
            </Button>
          </form>
        </div>
      ) : null}
    </li>
  );
}

function SystemLine({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2.5 leading-relaxed text-ink-muted">
      <span className="mt-1 shrink-0">{icon}</span>
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}
