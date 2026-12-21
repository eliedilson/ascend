"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/field";
import type { ReminderOverview, ReminderState } from "@/lib/admin-data";
import { sendOnboardingReminders } from "../actions";


const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Everyone who stopped before their plan was made: how many, and one button to email those who can be reminded. */
export function OnboardingReminders({ overview, emailReady }: { overview: ReminderOverview; emailReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const send = () =>
    start(async () => {
      setError(null);
      setDone(null);
      const result = await sendOnboardingReminders();
      setConfirm(false);
      if (!result.ok) return setError(result.error);
      setDone(`${result.sent} ${result.sent === 1 ? "reminder" : "reminders"} sent${result.failed ? `, ${result.failed} refused by the email provider` : ""}.`);
      router.refresh();
    });

  return (
    <section className="rounded-[10px] bg-surface-2/60 p-4" aria-labelledby="onboarding-reminders" data-onboarding-reminders>
      <h2 id="onboarding-reminders" className="text-sm font-medium text-ink">
        Remind people to finish onboarding
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">
        <span data-reminders-waiting>{people(overview.waiting)}</span> created an account and stopped before their plan was made.{" "}
        <span data-reminders-can-send>{people(overview.can_send)}</span> can be emailed now. Each person gets at most two reminders, a week apart, in their language, and can stop them from the
        email.
      </p>
      <p className="mt-1 text-sm text-ink-faint" data-reminders-history>
        {overview.last_sent_at ? `Last sent ${day(overview.last_sent_at)}. ` : ""}
        {overview.reminded} reminded and still waiting · {overview.finished_after} finished after a reminder · {overview.stopped} asked not to be reminded
      </p>
      <p className="mt-1 text-sm">
        <Link href="/admin/emails#onboarding-reminder" className="text-primary hover:underline" data-preview-reminder>
          See the email they receive
        </Link>
      </p>
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {done ? (
        <div className="mt-3" data-reminders-done>
          <Notice tone="success">{done}</Notice>
        </div>
      ) : null}
      {!emailReady ? (
        <p className="mt-3 text-sm text-ink-muted" data-reminders-no-email>
          The button is off because email is not set up on the server. Add RESEND_API_KEY and EMAIL_FROM in the hosting settings, redeploy, and it will work.
        </p>
      ) : null}
      {emailReady && confirm ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={pending} onClick={send} data-confirm-reminders>
            {pending ? "Sending…" : `Send to ${people(overview.can_send)}`}
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="secondary" className="mt-3" disabled={!emailReady || overview.can_send === 0} onClick={() => setConfirm(true)} data-send-reminders>
          Send reminder emails
        </Button>
      )}
    </section>
  );
}

/** The same for one person, on their page. No one-day wait here: the admin is looking at this account on purpose. */
export function OnboardingReminderOne({ id, name, state, emailReady }: { id: string; name: string; state: ReminderState; emailReady: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  if (state.onboarded) return null;

  const why = state.stopped
    ? `${name} asked not to be reminded.`
    : state.sent_count >= 2
      ? "Both reminders have been sent. No more will go out."
      : !state.can_send && state.last_sent_at
        ? `Reminders are sent at least a week apart, so the second and last one can go from ${day(new Date(new Date(state.last_sent_at).getTime() + 7 * 86_400_000).toISOString())}.`
        : !state.can_send
          ? "This account cannot be emailed (suspended, or no email address)."
          : null;

  return (
    <div className="rounded-[10px] bg-surface-2/60 p-4" data-onboarding-reminder>
      <p className="text-sm font-medium text-ink">Has not finished onboarding</p>
      <p className="mt-1 text-sm text-ink-muted" data-reminder-count>
        {state.sent_count === 0 ? "No reminder sent yet." : `${state.sent_count} of 2 reminders sent${state.last_sent_at ? `, the last on ${day(state.last_sent_at)}` : ""}.`}
      </p>
      {error ? (
        <div className="mt-3">
          <Notice>{error}</Notice>
        </div>
      ) : null}
      {done ? (
        <div className="mt-3" data-reminder-done>
          <Notice tone="success">Reminder sent.</Notice>
        </div>
      ) : null}
      {why ? (
        <p className="mt-2 text-sm text-ink-faint" data-reminder-why>
          {why}
        </p>
      ) : (
        <Button
          size="sm"
          variant="secondary"
          className="mt-3"
          disabled={pending || !emailReady}
          data-send-reminder
          onClick={() =>
            start(async () => {
              setError(null);
              setDone(false);
              const result = await sendOnboardingReminders(id);
              if (!result.ok) return setError(result.error);
              setDone(true);
              router.refresh();
            })
          }
        >
          {pending ? "Sending…" : "Send a reminder email"}
        </Button>
      )}
      {!why && !emailReady ? (
        <p className="mt-2 text-sm text-ink-faint" data-reminder-no-email>
          The button is off because email is not set up on the server. Add RESEND_API_KEY and EMAIL_FROM in the hosting settings, redeploy, and it will work.
        </p>
      ) : null}
    </div>
  );
}
