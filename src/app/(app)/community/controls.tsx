"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setBlocked } from "@/app/(app)/squad/actions";
import { Button } from "@/components/ui/button";
import { Input, Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { joinCommunity, reportPublic, setFollow } from "./actions";

/** Explains what joining means and lets the person join with one click. */
export function JoinCard({ hidden }: { hidden: boolean }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (hidden) {
    return (
      <div className="rounded-[14px] border border-line bg-surface p-5">
        <p className="font-medium text-ink">{t("Your profile is not shown in the community")}</p>
        <p className="mt-1 text-sm text-ink-muted">{t("An ASCEND admin removed it. You can still read the community; your squad and your own progress are not affected.")}</p>
      </div>
    );
  }
  return (
    <div className="rounded-[14px] border border-primary/30 bg-primary-soft p-5">
      <p className="font-medium text-ink">{t("You’re reading as a guest")}</p>
      <p className="mt-1 max-w-2xl text-sm text-ink-muted">
        {t("Join to post, appear on the leaderboard and get a public profile. Other ASCEND members will then see your name, photo, level, badges, pillar scores and mission statement, plus any challenge or dream you mark Public. Money amounts are never shown. You can leave at any time.")}
      </p>
      {error ? (
        <p className="mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      <Button
        size="sm"
        className="mt-4"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await joinCommunity(true);
            if (!result.ok) setError(result.error);
          })
        }
      >
        {pending ? t("Joining…") : t("Join the community")}
      </Button>
    </div>
  );
}

export function LeaveButton() {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!confirm) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setConfirm(true)}>
        {t("Leave the community")}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-ink-muted">{t("Hide your profile and posts from the community?")}</span>
      <Button
        variant="danger"
        size="sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await joinCommunity(false);
            if (!result.ok) return setError(result.error);
            setConfirm(false);
          })
        }
      >
        {t("Yes, leave")}
      </Button>
      <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirm(false)}>
        {t("Cancel")}
      </Button>
      {error ? (
        <span className="text-sm text-danger" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function FollowButton({ userId, following, name }: { userId: string; following: boolean; name: string }) {
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        variant={following ? "secondary" : "primary"}
        size="sm"
        disabled={pending}
        aria-label={following ? t("Stop following {name}", { name }) : t("Follow {name}", { name })}
        onClick={() =>
          start(async () => {
            setError(null);
            const result = await setFollow(userId, !following);
            if (!result.ok) setError(result.error);
          })
        }
      >
        {following ? t("Following") : t("Follow")}
      </Button>
      {error ? (
        <span className="mt-1 text-xs text-danger" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

/** Report and block, on someone else's public profile. */
export function ProfileSafety({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const t = useT();
  const [mode, setMode] = useState<"idle" | "report" | "block">("idle");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div>
      <div className="flex flex-wrap gap-1">
        <Button variant="ghost" size="sm" aria-expanded={mode === "report"} onClick={() => setMode(mode === "report" ? "idle" : "report")}>
          {t("Report")}
        </Button>
        <Button variant="ghost" size="sm" aria-expanded={mode === "block"} onClick={() => setMode(mode === "block" ? "idle" : "block")}>
          {t("Block")}
        </Button>
      </div>
      {mode === "report" ? (
        <form
          className="mt-2 flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const result = await reportPublic({ type: "profile", id: userId, reason });
              setNote(result.ok ? { tone: "success", text: t("Reported to the ASCEND admins.") } : { tone: "error", text: result.error });
              if (result.ok) {
                setMode("idle");
                setReason("");
              }
            });
          }}
        >
          <label htmlFor="report-profile" className="sr-only">
            {t("What is wrong with this profile?")}
          </label>
          <Input id="report-profile" className="h-9 min-w-0 flex-1" maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("What is wrong with this profile?")} />
          <Button type="submit" size="sm" variant="secondary" disabled={pending}>
            {t("Send report")}
          </Button>
        </form>
      ) : null}
      {mode === "block" ? (
        <div className="mt-2 space-y-2">
          <p className="text-sm text-ink-muted">
            {t("Block {name}? You stop seeing each other in the community, and any following between you ends. You can unblock them later under Community → People.", { name })}
          </p>
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="sm"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await setBlocked(userId, true);
                  if (!result.ok) return setNote({ tone: "error", text: result.error });
                  router.push("/community?tab=people");
                  router.refresh();
                })
              }
            >
              {t("Yes, block")}
            </Button>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setMode("idle")}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      ) : null}
      {note ? (
        <div className="mt-2">
          <Notice tone={note.tone}>{note.text}</Notice>
        </div>
      ) : null}
    </div>
  );
}

export function UnblockButton({ userId, name }: { userId: string; name: string }) {
  const router = useRouter();
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={t("Unblock {name}", { name })}
      onClick={() =>
        start(async () => {
          await setBlocked(userId, false);
          router.refresh();
        })
      }
    >
      {t("Unblock")}
    </Button>
  );
}
