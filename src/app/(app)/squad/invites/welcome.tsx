"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { libraryTitle } from "@/lib/challenge-text";
import { useT } from "@/lib/i18n/client";
import type { SquadWelcome } from "@/lib/invite-data";
import { finishWelcome } from "./actions";

/**
 * Shown once to someone who joined through an invite. One optional step: choose one of
 * their own running challenges to share with the squad. Skipping is just as good.
 */
export function SquadWelcomeCard({ welcome }: { welcome: SquadWelcome }) {
  const t = useT();
  const router = useRouter();
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  if (done) return null;

  const finish = (challengeId: string | null) => {
    setError(null);
    start(async () => {
      const result = await finishWelcome(challengeId);
      if (!result.ok) return setError(result.error);
      setDone(true);
      router.refresh();
    });
  };

  const hasChallenges = welcome.challenges.length > 0;

  return (
    <Card data-squad-welcome>
      <h2 className="break-words text-base font-semibold tracking-tight text-ink">
        {t.rich("Welcome to <squad></squad>", { squad: () => <span key="squad" data-user-content>{welcome.squad_name}</span> })}
      </h2>
      <p className="mt-1.5 break-words text-sm leading-relaxed text-ink-muted">
        {t.rich("You joined through <name></name>’s invite.", { name: () => <span key="name" data-user-content>{welcome.inviter_name}</span> })}
      </p>

      {hasChallenges ? (
        <fieldset className="mt-5 min-w-0" disabled={pending}>
          <legend className="text-sm font-medium text-ink">{t("If you like, share one of your challenges with the squad")}</legend>
          <p className="mt-1 text-sm leading-relaxed text-ink-faint">
            {t("Only the one you choose becomes visible to the squad. You can change this on the challenge at any time.")}
          </p>
          <ul className="mt-3 space-y-2">
            {welcome.challenges.map((challenge) => {
              const inputId = `welcome-challenge-${challenge.id}`;
              return (
                <li key={challenge.id} className="flex items-start gap-3 rounded-[10px] bg-surface-2/60 p-3.5">
                  <input
                    id={inputId}
                    type="radio"
                    name="welcome-challenge"
                    value={challenge.id}
                    checked={chosen === challenge.id}
                    onChange={() => {
                      setChosen(challenge.id);
                      setError(null);
                    }}
                    className="mt-0.5 size-5 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  />
                  <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer break-words text-sm text-ink">
                    {libraryTitle(challenge.title, t)}
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {error ? (
        <p role="alert" className="mt-4 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {hasChallenges ? (
          <Button
            onClick={() => (chosen ? finish(chosen) : setError(t("Choose a challenge to share, or skip for now.")))}
            disabled={pending}
            data-welcome-share
          >
            {t("Share with the squad")}
          </Button>
        ) : null}
        <Button variant={hasChallenges ? "ghost" : "secondary"} onClick={() => finish(null)} disabled={pending} data-welcome-skip>
          {hasChallenges ? t("Skip for now") : t("Close")}
        </Button>
      </div>
    </Card>
  );
}
