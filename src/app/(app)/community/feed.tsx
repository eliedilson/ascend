"use client";

import { Award, Flag, HandHeart, MessageCircle, Trash2, TrendingUp, Trophy } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { TimeAgo } from "@/components/time-ago";
import { Avatar } from "@/components/avatar";
import { BadgeIcon } from "@/components/badge-icon";
import { PillarChip } from "@/components/pillar";
import { Button } from "@/components/ui/button";
import { Input, Notice, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import type { CommunityComment, CommunityPost } from "@/lib/community-data";
import { useT } from "@/lib/i18n/client";
import { isPillar } from "@/lib/pillars";
import { addComment, deleteComment, deleteUpdate, loadComments, postUpdate, reportPublic, toggleRespect, type CommunityResult } from "./actions";

export function Composer() {
  const t = useT();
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
        {t("Share an update with the community")}
      </label>
      <Textarea id="community-post" rows={2} maxLength={500} className="min-h-16!" value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Share a win or a lesson with the community…")} />
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-ink-faint">{t("Every ASCEND member can read this. Up to three a day.")}</p>
        <Button type="submit" size="sm" disabled={pending || body.trim().length < 3}>
          {pending ? t("Posting…") : t("Post")}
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
  const t = useT();
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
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
              {t("Level {n}", { n: post.level })} · <TimeAgo iso={post.created_at} />
            </span>
          </span>
        </Link>
        {post.mine ? (
          <button type="button" aria-label={t("Delete this post")} disabled={pending} onClick={() => run(() => deleteUpdate(post.id))} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50">
            <Trash2 size={15} aria-hidden />
          </button>
        ) : (
          <button type="button" aria-label={t("Report this post")} aria-expanded={reporting} onClick={() => setReporting((v) => !v)} className="grid size-9 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink">
            <Flag size={15} aria-hidden />
          </button>
        )}
      </div>

      <div className="mt-3">
        {post.kind === "update" ? <p className="whitespace-pre-wrap break-words leading-relaxed text-ink">{post.body}</p> : null}
        {post.kind === "challenge_completed" ? (
          <Line icon={<Trophy size={16} className="text-ink-muted" aria-hidden />}>
            {t.rich(post.meta.level === "peer" ? "Completed <title></title>, verified by their squad <xp></xp>" : "Completed <title></title> <xp></xp>", {
              title: () => <span key="title" className="font-medium text-ink">“{t(post.meta.title ?? "")}”</span>,
              xp: () => <span key="xp" className="tabular-nums text-ink">+{post.meta.xp} {t("XP")}</span>,
            })}
          </Line>
        ) : null}
        {post.kind === "level_up" ? (
          <Line icon={<TrendingUp size={16} className="text-primary" aria-hidden />}>
            {t.rich("Reached <level></level>", {
              level: () => <span key="level" className="font-medium text-ink">{t("Level {n}", { n: post.meta.level ?? "" })} · {t(post.meta.title ?? "")}</span>,
            })}
          </Line>
        ) : null}
        {post.kind === "badge" ? (
          <Line icon={post.meta.icon ? <BadgeIcon icon={post.meta.icon} size={16} className="text-primary" /> : <Award size={16} className="text-primary" aria-hidden />}>
            {t.rich("Earned the badge <name></name>", { name: () => <span key="name" className="font-medium text-ink">{t(post.meta.name ?? "")}</span> })}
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

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={post.respected}
          disabled={pending}
          onClick={() => run(() => toggleRespect(post.id))}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-sm transition-colors disabled:opacity-60",
            post.respected ? "border-primary/50 bg-primary-soft text-ink" : "border-line text-ink-muted hover:text-ink",
          )}
        >
          <HandHeart size={15} aria-hidden /> {t("Respect")}{post.respects ? <span className="tabular-nums text-xs">{post.respects}</span> : null}
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`comments-${post.id}`}
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex h-9 items-center gap-1.5 rounded-[8px] border px-3 text-sm transition-colors",
            open ? "border-line-strong bg-surface-2 text-ink" : "border-line text-ink-muted hover:text-ink",
          )}
        >
          <MessageCircle size={15} aria-hidden /> {t("Comments")}{post.comments ? <span className="tabular-nums text-xs">{post.comments}</span> : null}
        </button>
      </div>

      {open ? <Comments postId={post.id} /> : null}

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
                setNote({ tone: "success", text: t("Reported to the ASCEND admins.") });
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
    </li>
  );
}

function Comments({ postId }: { postId: string }) {
  const t = useT();
  const [comments, setComments] = useState<CommunityComment[] | null>(null);
  const [body, setBody] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const refresh = async () => {
    const result = await loadComments(postId);
    if (!result.ok) return setNote({ tone: "error", text: result.error });
    setComments(result.comments);
  };
  useEffect(() => {
    let live = true;
    loadComments(postId).then((result) => {
      if (!live) return;
      if (result.ok) setComments(result.comments);
      else setNote({ tone: "error", text: result.error });
    });
    return () => {
      live = false;
    };
  }, [postId]);

  const run = (action: () => Promise<CommunityResult>, after?: () => void) =>
    start(async () => {
      setNote(null);
      const result = await action();
      if (!result.ok) return setNote({ tone: "error", text: result.error });
      after?.();
      await refresh();
    });

  return (
    <div id={`comments-${postId}`} className="mt-4 border-t border-line pt-4">
      {comments === null ? (
        note ? null : <p className="text-sm text-ink-faint">{t("Loading comments…")}</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-ink-faint">{t("No comments yet. Be the first to say something.")}</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => {
            const who = comment.display_name || comment.username;
            return (
              <li key={comment.id} className="flex items-start gap-2.5" data-comment>
                <Link href={`/community/u/${comment.username}`} className="mt-0.5 shrink-0">
                  <Avatar url={comment.avatar_url} name={who} size={28} frame={comment.frame} />
                </Link>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-ink-faint">
                    <Link href={`/community/u/${comment.username}`} className="font-medium text-ink hover:underline">
                      {who}
                    </Link>{" "}
                    · <TimeAgo iso={comment.created_at} />
                  </p>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">{comment.body}</p>
                  {reporting === comment.id ? (
                    <form
                      className="mt-2 flex flex-wrap gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        run(
                          () => reportPublic({ type: "community_comment", id: comment.id, reason }),
                          () => {
                            setReporting(null);
                            setReason("");
                            setNote({ tone: "success", text: t("Reported to the ASCEND admins.") });
                          },
                        );
                      }}
                    >
                      <label htmlFor={`report-${comment.id}`} className="sr-only">
                        {t("What is wrong with this comment?")}
                      </label>
                      <Input id={`report-${comment.id}`} className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with this comment?")} />
                      <Button type="submit" size="sm" variant="secondary" disabled={pending}>
                        {t("Send report")}
                      </Button>
                    </form>
                  ) : null}
                </div>
                {comment.can_delete ? (
                  <button type="button" aria-label={t("Delete this comment")} disabled={pending} onClick={() => run(() => deleteComment(comment.id))} className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-danger disabled:opacity-50">
                    <Trash2 size={14} aria-hidden />
                  </button>
                ) : null}
                {!comment.mine ? (
                  <button
                    type="button"
                    aria-label={t("Report this comment")}
                    aria-expanded={reporting === comment.id}
                    onClick={() => {
                      setReason("");
                      setReporting((v) => (v === comment.id ? null : comment.id));
                    }}
                    className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-faint hover:bg-surface-2 hover:text-ink"
                  >
                    <Flag size={14} aria-hidden />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addComment(postId, body),
            () => setBody(""),
          );
        }}
      >
        <label htmlFor={`comment-${postId}`} className="sr-only">
          {t("Write a comment")}
        </label>
        <Input id={`comment-${postId}`} className="h-9 min-w-0 flex-1" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder={t("Write a comment…")} />
        <Button type="submit" size="sm" disabled={pending || body.trim().length < 1}>
          {pending ? t("Sending…") : t("Comment")}
        </Button>
      </form>
      {note ? (
        <div className="mt-3">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}
    </div>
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
