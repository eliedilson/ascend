"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { Avatar } from "@/components/avatar";
import { Button, buttonClass } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { useT } from "@/lib/i18n/client";
import type { InviteCandidate } from "@/lib/invite-data";
import { findPeople, sendInvite } from "./actions";

const MIN = 10;
const MAX = 200;

/** Lines to start from. The member edits them into their own words. */
const STARTERS = [
  "I want someone to keep me honest about my morning runs.",
  "We are working on similar things, and I think we would help each other.",
  "I like how you keep going. Our squad would be better with you in it.",
  "I would like to share my progress with someone I trust.",
];

const nameOf = (p: InviteCandidate) => p.display_name || p.username;

export function InviteForm({ known, preselected, missing }: { known: InviteCandidate[]; preselected: InviteCandidate | null; missing: boolean }) {
  const t = useT();
  const [chosen, setChosen] = useState<InviteCandidate | null>(preselected && !preselected.in_squad && !preselected.invited ? preselected : null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<InviteCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const focusReason = () => document.getElementById("invite-reason")?.focus();
  const latest = useRef(0);

  // Search a moment after the person stops typing; only the newest answer is shown.
  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2) return;
    const turn = ++latest.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      const result = await findPeople(q);
      if (turn !== latest.current) return;
      setSearching(false);
      if (result.ok) setResults(result.people);
      else {
        setResults([]);
        setError(result.error);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const typed = query.trim().replace(/^@/, "").length >= 2;
  const shown = typed ? results : null;
  const length = reason.trim().length;

  const pick = (p: InviteCandidate) => {
    setError(null);
    setChosen(p);
    setTimeout(focusReason, 0);
  };

  if (sentTo) {
    return (
      <div className="rounded-[10px] bg-surface-2/60 p-4" role="status" data-invite-sent>
        <p className="font-medium text-ink">{t("Your invite to {name} is on its way.", { name: sentTo })}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{t("They get one notification and answer whenever they like. Nothing reminds them, and an invite that is not answered closes by itself after 30 days.")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/squad?tab=members" className={buttonClass("secondary", "sm")}>
            {t("Back to the squad")}
          </Link>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSentTo(null);
              setChosen(null);
              setReason("");
              setQuery("");
              setResults(null);
            }}
          >
            {t("Invite someone else")}
          </Button>
        </div>
      </div>
    );
  }

  const row = (p: InviteCandidate) => {
    const blocked = p.in_squad ? t("Already in your squad") : p.invited ? t("Already invited") : null;
    return (
      <li key={p.id}>
        <button
          type="button"
          data-candidate={p.username}
          disabled={blocked !== null}
          onClick={() => pick(p)}
          className="flex w-full items-center gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5 text-left transition-colors hover:bg-surface-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60 disabled:hover:bg-surface-2/60"
        >
          <Avatar url={p.avatar_url} name={nameOf(p)} size={36} frame={p.frame} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">{nameOf(p)}</span>
            <span className="block truncate text-xs text-ink-faint">
              @{p.username} · {t("Level {n}", { n: p.level })}
            </span>
          </span>
          {blocked ? <span className="shrink-0 text-xs text-ink-faint">{blocked}</span> : null}
        </button>
      </li>
    );
  };

  return (
    <form
      data-invite-form
      noValidate
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        if (!chosen) return setError(t("Choose someone to invite first."));
        if (length < MIN || length > MAX) return setError(t("Write a reason of 10 to 200 characters."));
        start(async () => {
          const result = await sendInvite({ userId: chosen.id, reason });
          if (!result.ok) return setError(result.error);
          setSentTo(nameOf(chosen));
        });
      }}
    >
      {chosen ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">{t("You are inviting")}</p>
          <div className="flex items-center gap-3 rounded-[10px] bg-surface-2/60 px-3 py-2.5" data-invite-chosen={chosen.username}>
            <Avatar url={chosen.avatar_url} name={nameOf(chosen)} size={40} frame={chosen.frame} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-ink">{nameOf(chosen)}</span>
              <span className="block truncate text-xs text-ink-faint">
                @{chosen.username} · {t("Level {n}", { n: chosen.level })}
              </span>
            </span>
            <Button
              variant="ghost"
              size="sm"
              data-change-person
              onClick={() => {
                setChosen(null);
                setError(null);
              }}
            >
              {t("Change")}
            </Button>
          </div>
        </div>
      ) : (
        <div>
          {missing ? <p className="mb-4 rounded-[10px] bg-surface-2/60 px-3.5 py-3 text-sm text-ink-muted">{t("That person can’t be found here. You can look for someone else.")}</p> : null}
          <label htmlFor="invite-search" className="mb-1.5 block text-sm font-medium text-ink">
            {t("Who would you like to invite?")}
          </label>
          <Input
            id="invite-search"
            type="search"
            autoComplete="off"
            maxLength={40}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError(null);
            }}
            placeholder={t("Name or username")}
            aria-describedby="invite-search-hint"
          />
          <p id="invite-search-hint" className="mt-1.5 text-sm text-ink-faint">
            {t("Type the first letters of their name or username. Only members who joined the Community can be found; anyone else can use your squad’s link.")}
          </p>
          <p className="sr-only" aria-live="polite" data-invite-results-status>
            {!typed ? "" : searching || shown === null ? t("Searching…") : shown.length ? t.n(shown.length, "{n} person found", "{n} people found") : t("No one found with that name.")}
          </p>
          {typed && shown !== null ? (
            shown.length ? (
              <ul className="mt-3 space-y-2" data-invite-results>
                {shown.map(row)}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-ink-muted" data-invite-results>
                {t("No one found with that name.")}
              </p>
            )
          ) : null}
          {!typed && known.length ? (
            <div className="mt-6">
              <h2 className="mb-2 text-sm font-medium text-ink">{t("People you follow and who follow you")}</h2>
              <ul className="space-y-2" data-invite-known>
                {known.map(row)}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      {chosen ? (
        <div>
          <label htmlFor="invite-reason" className="mb-1.5 block text-sm font-medium text-ink">
            {t("Why them? In your own words")}
          </label>
          <Textarea
            id="invite-reason"
            rows={3}
            maxLength={MAX}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            aria-describedby="invite-reason-hint"
            className="min-h-24!"
          />
          <p id="invite-reason-hint" className="mt-1.5 flex justify-between gap-3 text-sm text-ink-faint">
            <span>{t("They read this before anything else. 10 to 200 characters.")}</span>
            <span className="shrink-0 tabular-nums" data-reason-count>
              {length}/{MAX}
            </span>
          </p>
          <p className="mb-2 mt-4 text-sm text-ink-muted" id="invite-starters">
            {t("Or start from one of these and make it yours:")}
          </p>
          <ul className="space-y-2" aria-labelledby="invite-starters">
            {STARTERS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  data-starter
                  onClick={() => {
                    setReason(t(s));
                    setError(null);
                    focusReason();
                  }}
                  className="w-full rounded-[10px] bg-surface-2/60 px-3.5 py-2.5 text-left text-sm leading-relaxed text-ink-muted transition-colors hover:bg-surface-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  {t(s)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-[10px] bg-danger-soft px-3.5 py-3 text-sm text-danger" role="alert" data-invite-error>
          {error}
        </p>
      ) : null}

      {chosen ? (
        <div>
          <p className="mb-4 text-sm leading-relaxed text-ink-muted">
            {t("{name} gets one notification, sees who is in your squad and what it did this week, and answers whenever they like. If they decline, you are not told: the invite simply closes.", { name: nameOf(chosen) })}
          </p>
          <Button type="submit" disabled={pending} data-send-invite>
            {pending ? t("Sending…") : t("Send invite")}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
