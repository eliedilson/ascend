import { DeleteAccount } from "./delete-account";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { DreamProgress } from "@/components/dream-card";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { getLevels, getSession } from "@/lib/data";
import { getDreams } from "@/lib/dream-data";
import { DREAM_CATEGORY_LABELS } from "@/lib/dreams";
import { getNotificationPrefs } from "@/lib/coach-data";
import { getConnections } from "@/lib/integration-data";
import { APPS } from "@/lib/integration-meta";
import { FramePicker } from "./frame-picker";
import { pushConfigured } from "@/lib/push";
import { InstallSection, PushSection, SignOutCleanup } from "./app-settings";
import { NotificationSettings } from "./notification-settings";
import { ProfileForm } from "./profile-form";
import { QuietHours } from "./quiet-hours";
import { EndBreakButton, StartBreak } from "@/components/rhythm-controls";
import { formatDate } from "@/lib/dates";
import { getRhythm } from "@/lib/rhythm";

export const metadata: Metadata = { title: "Profile & Settings" };

export default async function ProfilePage() {
  const [{ profile, user }, allDreams, prefs, levels, connections, rhythm] = await Promise.all([getSession(), getDreams(), getNotificationPrefs(), getLevels(), getConnections(), getRhythm()]);
  const dreams = allDreams.filter((d) => d.status !== "archived");

  return (
    <div className="rise-in max-w-3xl">
      <PageHeader eyebrow="Profile & Settings" title={profile.display_name || `@${profile.username}`} description={user.email ?? undefined} />

      <ProfileForm profile={profile} />

      <Card className="mt-4 scroll-mt-24" id="frame">
        <CardHeader eyebrow="Profile frame" title="How your photo appears" />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">Each level you reach unlocks a frame. Your squad sees the one you wear.</p>
        <FramePicker
          key={profile.frame}
          level={profile.level}
          current={profile.frame}
          name={profile.display_name || profile.username}
          avatarUrl={profile.avatar_url}
          titles={Object.fromEntries(levels.map((l) => [l.level, l.title]))}
        />
      </Card>

      <Card className="mt-4">
        <CardHeader
          eyebrow="Dreams"
          title="What you’re building toward"
          action={
            <Link href="/dreams" className="text-sm text-ink-muted hover:text-ink">
              Dream Builder
            </Link>
          }
        />
        {dreams.length ? (
          <ul className="space-y-4">
            {dreams.map((d) => (
              <li key={d.id}>
                <Link href={`/dreams/${d.id}`} className="group block">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium text-ink group-hover:underline">{d.title}</span>
                    <span className="shrink-0 text-sm tabular-nums text-ink-muted">{d.status === "achieved" ? "Achieved" : `${d.progress}%`}</span>
                  </div>
                  <DreamProgress value={d.progress} label={`Progress on ${d.title}`} />
                  <p className="mt-1.5 text-xs text-ink-faint">
                    {DREAM_CATEGORY_LABELS[d.category]} · {d.visibility === "private" ? "Private" : "Shared with your squad"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="No dreams yet"
            body="Add a dream and its progress shows here."
            action={
              <Link href="/dreams/new" className={buttonClass("secondary", "sm")}>
                Add a dream
              </Link>
            }
          />
        )}
      </Card>

      <Card className="mt-4">
        <CardHeader eyebrow="Connected apps" title="Strava, Fitbit and Open Library" />
        <p className="-mt-2 text-sm text-ink-muted">
          {connections.length
            ? `Connected: ${connections.map((c) => APPS[c.provider].name).join(", ")}. Your workouts, sleep and finished books are logged on matching challenges.`
            : "Connect an app and your workouts, sleep or finished books are logged on your matching challenges for you."}
        </p>
        <Link href="/profile/integrations" className={buttonClass("secondary", "sm", "mt-4")}>
          {connections.length ? "Manage connected apps" : "Connect an app"}
        </Link>
      </Card>

      <Card className="mt-4 scroll-mt-24" id="app">
        <CardHeader eyebrow="App" title="ASCEND on your phone" />
        <div className="-mt-1 space-y-5">
          <InstallSection />
          <PushSection configured={pushConfigured()} vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />
        </div>
      </Card>

      <Card className="mt-4 scroll-mt-24" id="notifications">
        <CardHeader eyebrow="Notifications" title="What ASCEND tells you about" />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">Choose each kind separately. Emails go to {user.email ?? "your sign-in address"}.</p>
        <NotificationSettings initial={prefs} />
      </Card>

      {rhythm.ready ? (
        <Card className="mt-4 scroll-mt-24" id="rhythm">
          <CardHeader eyebrow="Rhythm" title="Breaks and quiet hours" />
          <div className="-mt-1 space-y-6">
            <div data-break-state={rhythm.onBreak ? "on" : "off"}>
              <h3 className="text-sm font-medium text-ink">Take a break</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {rhythm.onBreak
                  ? `You are on a break until ${formatDate(rhythm.onBreak.untilOn)}. Nothing is due, no reminders go out and your streak is held. Ending it moves every running date forward by the days you took.`
                  : "Illness, travel, a hard month. A break pauses every mission at once: nothing is due, no reminders go out and your streak is held. When it ends, every running date moves forward by the days you took."}
              </p>
              <div className="mt-3">{rhythm.onBreak ? <EndBreakButton /> : <StartBreak />}</div>
            </div>
            <div className="border-t border-line pt-5">
              <h3 className="text-sm font-medium text-ink">Quiet hours</h3>
              <p className="mb-3 mt-1 text-sm leading-relaxed text-ink-muted">
                No push and no email during these hours. Anything that would have been sent waits, and goes out with the next send afterwards.
              </p>
              <QuietHours start={rhythm.quiet.start} end={rhythm.quiet.end} timezone={rhythm.quiet.timezone} />
            </div>
          </div>
        </Card>
      ) : null}

      <Card className="mt-4">
        <CardHeader eyebrow="Onboarding" title="Your answers" />
        <p className="text-sm text-ink-muted">
          Life changes. Revisit your onboarding answers any time — ASCEND AI will draft an updated mission and a fresh
          set of challenges for you to review. Your earned scores and XP are never reset.
        </p>
        <Link href="/onboarding" className={buttonClass("secondary", "sm", "mt-4")}>
          Revisit onboarding
        </Link>
      </Card>

      <Card className="mt-4">
        <CardHeader eyebrow="Account" title="Session" />
        <form id="signout-form" action="/auth/signout" method="post">
          <SignOutCleanup formId="signout-form" />
          <button type="submit" className={buttonClass("danger", "sm")}>
            Sign out
          </button>
        </form>
        <p className="mt-4 text-sm text-ink-muted">
          <Link href="/privacy" className="hover:text-ink hover:underline">
            Privacy policy
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="hover:text-ink hover:underline">
            Terms of use
          </Link>
        </p>
      </Card>

      <Card className="mt-4 scroll-mt-24" id="delete">
        <CardHeader eyebrow="Account" title="Delete account" />
        <DeleteAccount />
      </Card>
    </div>
  );
}
