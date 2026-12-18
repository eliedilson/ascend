"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button, buttonClass } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import type { ReceivedInvite } from "@/lib/invite-data";
import { answerInvite } from "./actions";

/**
 * Invites waiting for this person. One answered "Not now" stays in the list, shown more
 * quietly. No counts, no dates running out: an invite is answered whenever the person likes.
 */
export function ReceivedInvites({ invites }: { invites: ReceivedInvite[] }) {
  const t = useT();
  if (!invites.length) return null;
  return (
    <section aria-labelledby="received-invites-title" data-received-invites>
      <h2 id="received-invites-title" className="text-base font-semibold tracking-tight text-ink">
        {t("Squad invites")}
      </h2>
      <ul className="mt-3 space-y-2">
        {invites.map((invite) => (
          <li
            key={invite.id}
            data-received-invite={invite.id}
            data-later={invite.later ? "true" : "false"}
            className={invite.later ? "rounded-[10px] bg-surface-2/30 p-4" : "rounded-[10px] bg-surface-2/60 p-4"}
          >
            <div className="flex items-start gap-3">
              <Avatar url={invite.inviter_avatar} name={invite.inviter_name} size={invite.later ? 32 : 40} frame={invite.inviter_frame} />
              <div className="min-w-0 flex-1">
                <p className={invite.later ? "break-words text-sm text-ink-muted" : "break-words text-sm font-medium text-ink"}>
                  {t.rich("<name></name> invited you to <squad></squad>", { name: () => <span key="name" data-user-content>{invite.inviter_name}</span>, squad: () => <span key="squad" data-user-content>{invite.squad_name}</span> })}
                </p>
                <p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-ink-muted" data-user-content>
                  “{invite.reason}”
                </p>
                <Link
                  href={`/squad/invites/${invite.id}`}
                  className={buttonClass(invite.later ? "ghost" : "secondary", "sm", invite.later ? "-ml-3 mt-2" : "mt-3")}
                  aria-label={t("Open the invite from {name}", { name: invite.inviter_name })}
                  data-open-invite
                >
                  {t("Open invite")}
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

type Answer = "join" | "later" | "decline";

/**
 * The three answers on an invite's page. Joining is left out, with a plain explanation,
 * when the person is in another squad or this one is full. Declining asks once more and
 * offers to stop further invites from this person; the inviter is never told.
 */
export function InviteAnswers({ id, inviterName, mySquad, full }: { id: string; inviterName: string; mySquad: string | null; full: boolean }) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [mute, setMute] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Answer | null>(null);
  const [pending, start] = useTransition();
  const confirm = useRef<HTMLDivElement>(null);
  const declineButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (confirming) confirm.current?.focus();
  }, [confirming]);

  const answer = (choice: Answer) => {
    setError(null);
    setSent(choice);
    start(async () => {
      // On success the action sends the browser to the squad page and nothing comes back.
      const result = await answerInvite({ id, answer: choice, mute: choice === "decline" && mute });
      if (result && !result.ok) setError(result.error);
    });
  };

  const closeConfirm = () => {
    setConfirming(false);
    setMute(false);
    declineButton.current?.focus();
  };

  return (
    <div>
      {mySquad ? (
        <div className="rounded-[10px] bg-surface-2/60 p-4" data-already-in-squad>
          <p className="break-words text-sm leading-relaxed text-ink">
            {t.rich("You’re in <name></name> now. A person can be in one squad at a time, so to join this one you would first need to leave your current squad.", { name: () => <span key="name" data-user-content>{mySquad}</span> })}
          </p>
          <Link href="/squad?tab=members" className="mt-2 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">
            {t("Go to my squad")}
          </Link>
        </div>
      ) : full ? (
        <p className="rounded-[10px] bg-surface-2/60 p-4 text-sm leading-relaxed text-ink" data-squad-full>
          {t("This squad has no free place right now, so you can’t join it at the moment.")}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!mySquad && !full ? (
          <Button onClick={() => answer("join")} disabled={pending} data-answer="join">
            {pending && sent === "join" ? t("Joining…") : t("Join squad")}
          </Button>
        ) : null}
        <Button variant="secondary" onClick={() => answer("later")} disabled={pending} data-answer="later">
          {t("Not now")}
        </Button>
        <button
          ref={declineButton}
          type="button"
          onClick={() => setConfirming(true)}
          disabled={pending}
          aria-expanded={confirming}
          aria-controls="decline-confirm"
          className="h-11 rounded-[10px] px-3 text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline disabled:opacity-50"
          data-answer="decline"
        >
          {t("Decline")}
        </button>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-faint">{t("“Not now” simply keeps this invite open. You get no reminders.")}</p>

      {confirming ? (
        <div
          id="decline-confirm"
          ref={confirm}
          tabIndex={-1}
          role="group"
          aria-labelledby="decline-confirm-title"
          className="mt-4 rounded-[10px] bg-surface-2/60 p-4 outline-none"
          data-decline-confirm
        >
          <h3 id="decline-confirm-title" className="text-sm font-medium text-ink">
            {t("Decline this invite?")}
          </h3>
          <p className="mt-1.5 break-words text-sm leading-relaxed text-ink-muted">
            {t.rich("<name></name> is not notified that you declined.", { name: () => <span key="name" data-user-content>{inviterName}</span> })}
          </p>
          <div className="mt-3 flex items-start gap-3">
            <input
              id="invite-mute"
              type="checkbox"
              checked={mute}
              disabled={pending}
              onChange={(e) => setMute(e.target.checked)}
              aria-describedby="invite-mute-hint"
              className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            />
            <div className="min-w-0">
              <label htmlFor="invite-mute" className="cursor-pointer text-sm text-ink">
                {t("Don’t invite me again")}
              </label>
              <p id="invite-mute-hint" className="mt-0.5 break-words text-sm leading-relaxed text-ink-faint">
                {t.rich("<name></name> won’t be able to invite you to a squad again. You can undo this in your profile.", { name: () => <span key="name" data-user-content>{inviterName}</span> })}
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => answer("decline")} disabled={pending} data-confirm-decline>
              {t("Decline invite")}
            </Button>
            <Button variant="ghost" size="sm" onClick={closeConfirm} disabled={pending}>
              {t("Cancel")}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger" data-answer-error>
          {error}
        </p>
      ) : null}
    </div>
  );
}
