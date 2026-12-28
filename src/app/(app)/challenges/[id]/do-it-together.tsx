"use client";

import { useState, useTransition } from "react";
import { ShareInvite } from "@/components/share-invite";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import { createChallengeInvite, removeChallengeInvite } from "../actions";

/** "Do this with me": a link that gives a friend their own copy of this challenge, and a place in the squad. */
export function DoItTogether({ id, title, origin, initialToken, inSquad }: { id: string; title: string; origin: string; initialToken: string | null; inSquad: boolean }) {
  const t = useT();
  const [token, setToken] = useState(initialToken);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div data-do-together>
      <p className="-mt-2 text-sm leading-relaxed text-ink-muted">
        {inSquad
          ? t("Send a link to someone, even if they are not on ASCEND yet. They get their own copy of this challenge and join your squad. They see its title, description and target, never your progress or proof.")
          : t("Send a link to someone, even if they are not on ASCEND yet. They get their own copy of this challenge. They see its title, description and target, never your progress or proof.")}
      </p>
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {token ? (
        <div className="mt-4">
          <ShareInvite id="challenge-invite-link" link={`${origin}/join/challenge/${token}`} message={t("Do this with me on ASCEND: “{title}”.", { title })} />
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const result = await removeChallengeInvite(id);
                if (!result.ok) return setError(result.error);
                setToken(null);
              })
            }
            data-stop-sharing
          >
            {t("Stop sharing (the link stops working)")}
          </Button>
        </div>
      ) : (
        <Button
          className="mt-4"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const result = await createChallengeInvite(id);
              if (!result.ok) return setError(result.error);
              setToken(result.token);
            })
          }
          data-make-invite
        >
          {pending ? t("One moment…") : t("Do this with me")}
        </Button>
      )}
    </div>
  );
}
