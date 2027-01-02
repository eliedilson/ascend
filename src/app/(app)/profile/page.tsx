import { DeleteAccount } from "./delete-account";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonClass } from "@/components/ui/button";
import { DreamProgress } from "@/components/dream-card";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Fold } from "@/components/ui/fold";
import { FoldHash } from "@/components/ui/fold-hash";
import { getLevels, getSession } from "@/lib/data";
import { getDreams } from "@/lib/dream-data";
import { DREAM_CATEGORY_LABELS } from "@/lib/dreams";
import { tx } from "@/lib/plan";
import { getNotificationPrefs } from "@/lib/coach-data";
import { getConnections } from "@/lib/integration-data";
import { APPS } from "@/lib/integration-meta";
import { FramePicker } from "./frame-picker";
import { pushConfigured } from "@/lib/push";
import { InstallSection, PushSection, SignOutCleanup } from "./app-settings";
import { DataSaverSwitch } from "@/lib/data-saver/client";
import { OfflineSection } from "@/components/offline/offline-section";
import { NotificationSettings } from "./notification-settings";
import { ProfileForm } from "./profile-form";
import { QuietHours } from "./quiet-hours";
import { EndBreakButton, StartBreak } from "@/components/rhythm-controls";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { getT } from "@/lib/i18n/server";
import { getRhythm } from "@/lib/rhythm";
import { getPremium } from "@/lib/premium";
import { getInviteSettings } from "@/lib/invite-data";
import { InviteSettingsCard } from "./invite-settings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Profile & Settings") };
}

export default async function ProfilePage() {
  const [{ profile, user }, allDreams, prefs, levels, connections, rhythm, premium, inviteSettings] = await Promise.all([getSession(), getDreams(), getNotificationPrefs(), getLevels(), getConnections(), getRhythm(), getPremium(), getInviteSettings()]);
  const dreams = allDreams.filter((d) => d.status !== "archived");
  const t = await getT();

  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow={t("Profile & Settings")} title={profile.display_name || `@${profile.username}`} description={user.email ?? undefined} />

      <ProfileForm profile={profile} />
      <FoldHash />

      {premium.enabled ? (
        <Card className="mt-4 scroll-mt-24" id="premium" data-premium-card={premium.member ? "active" : premium.pending ? "waiting" : "none"}>
          <CardHeader title={t("Premium")} />
          <p className="-mt-2 text-sm text-ink-muted">
            {premium.member && premium.until
              ? t("Premium is active until {date}.", { date: t.date(premium.until) })
              : premium.pending
                ? t("A receipt is waiting for review.")
                : t("Premium is not active.")}{" "}
            {t("Only you can see this.")}
          </p>
          <Link href="/premium" className={buttonClass("secondary", "sm", "mt-4")}>
            {premium.member ? t("Manage premium") : t("See premium")}
          </Link>
        </Card>
      ) : null}

      <Card className="mt-4 scroll-mt-24" id="language">
        <CardHeader title={t("Language")} />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">{t("This also sets the language of your emails and notifications.")}</p>
        <LanguageSwitch />
        <div className="mt-5 rounded-[10px] bg-surface-2/60 p-4" data-translate-entry>
          <p className="text-sm leading-relaxed text-ink-muted">
            {t("Your own challenges, dreams and mission stay in the language they were written in. ASCEND AI can translate them, and you see every change before anything is saved.")}
          </p>
          <Link href="/profile/translate" className={buttonClass("secondary", "sm", "mt-3 h-auto min-h-9 whitespace-normal! py-1.5 text-left")}>
            {t.locale === "pt" ? t("Translate my saved text to Portuguese") : t("Translate my saved text to English")}
          </Link>
        </div>
      </Card>

      <Card className="mt-4 scroll-mt-24" id="appearance">
        <CardHeader title={t("Appearance")} />
        <p className="-mt-2 mb-4 text-sm text-ink-muted">{t("Light, dark, or the same as your device. Remembered on this device.")}</p>
        <ThemeSwitch />
      </Card>

      <Fold id="frame" className="mt-4" title={t("How your photo appears")} summary={t("Each level you reach unlocks a frame. Your squad sees the one you wear.")}>
        <p className="mb-4 text-sm text-ink-muted">{t("Each level you reach unlocks a frame. Your squad sees the one you wear.")}</p>
        <FramePicker
          key={profile.frame}
          level={profile.level}
          current={profile.frame}
          name={profile.display_name || profile.username}
          avatarUrl={profile.avatar_url}
          titles={Object.fromEntries(levels.map((l) => [l.level, l.title]))}
        />
      </Fold>

      <Fold id="dreams" className="mt-4" title={t("What you’re building toward")} summary={dreams.length ? dreams.map((d) => d.title).join(" · ") : t("No dreams yet")}>
        {dreams.length ? (
          <ul className="space-y-4">
            {dreams.map((d) => (
              <li key={d.id}>
                <Link href={`/dreams/${d.id}`} className="group block">
                  <div className="mb-1.5 flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate text-sm font-medium text-ink group-hover:underline">{d.title}</span>
                    <span className="shrink-0 text-sm tabular-nums text-ink-muted">{d.status === "achieved" ? t("Achieved") : `${d.progress}%`}</span>
                  </div>
                  <DreamProgress value={d.progress} label={t("Progress on {title}", { title: d.title })} />
                  <p className="mt-1.5 text-xs text-ink-faint">
                    {tx(t, DREAM_CATEGORY_LABELS[d.category], "dream")} · {d.visibility === "private" ? t("Private") : t("Shared with your squad")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t("No dreams yet")}
            body={t("Add a dream and its progress shows here.")}
            action={
              <Link href="/dreams/new" className={buttonClass("secondary", "sm")}>
                {t("Add a dream")}
              </Link>
            }
          />
        )}
        <Link href="/dreams" className="mt-4 inline-block text-sm text-ink-muted hover:text-ink">
          {t("Dream Builder")}
        </Link>
      </Fold>

      <Fold id="apps" className="mt-4" title={t("Strava, Fitbit and Open Library")} summary={connections.length ? connections.map((c) => APPS[c.provider].name).join(", ") : t("Connect an app")}>
        <p className="text-sm text-ink-muted">
          {connections.length
            ? t("Connected: {apps}. Your workouts, sleep and finished books are logged on matching challenges.", { apps: connections.map((c) => APPS[c.provider].name).join(", ") })
            : t("Connect an app and your workouts, sleep or finished books are logged on your matching challenges for you.")}
        </p>
        <Link href="/profile/integrations" className={buttonClass("secondary", "sm", "mt-4")}>
          {connections.length ? t("Manage connected apps") : t("Connect an app")}
        </Link>
      </Fold>

      <Fold id="app" className="mt-4" title={t("ASCEND on your phone")} summary={t("Install, notifications, data and offline")}>
        <div className="space-y-5">
          <InstallSection />
          <PushSection configured={pushConfigured()} vapidKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? ""} />
          <DataSaverSwitch />
          <OfflineSection />
        </div>
      </Fold>

      <Fold id="notifications" className="mt-4" title={t("What ASCEND tells you about")} summary={t("Choose each kind separately. Emails go to {email}.", { email: user.email ?? t("your sign-in address") })}>
        <p className="mb-4 text-sm text-ink-muted">{t("Choose each kind separately. Emails go to {email}.", { email: user.email ?? t("your sign-in address") })}</p>
        <NotificationSettings initial={prefs} />
      </Fold>

      {inviteSettings?.from ? <InviteSettingsCard settings={inviteSettings} /> : null}

      {rhythm.ready ? (
        <Fold id="rhythm" className="mt-4" title={t("Breaks and quiet hours")} summary={rhythm.onBreak ? t("On a break until {date}", { date: t.date(rhythm.onBreak.untilOn) }) : undefined} open={Boolean(rhythm.onBreak)}>
          <div className="space-y-6">
            <div data-break-state={rhythm.onBreak ? "on" : "off"}>
              <h3 className="text-sm font-medium text-ink">{t("Take a break")}</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                {rhythm.onBreak
                  ? t("You are on a break until {date}. Nothing is due, no reminders go out and your streak is held. Ending it moves every running date forward by the days you took.", { date: t.date(rhythm.onBreak.untilOn) })
                  : t("Illness, travel, a hard month. A break pauses every mission at once: nothing is due, no reminders go out and your streak is held. When it ends, every running date moves forward by the days you took.")}
              </p>
              <div className="mt-3">{rhythm.onBreak ? <EndBreakButton /> : <StartBreak />}</div>
            </div>
            <div className="border-t border-line pt-5">
              <h3 className="text-sm font-medium text-ink">{t("Quiet hours")}</h3>
              <p className="mb-3 mt-1 text-sm leading-relaxed text-ink-muted">
                {t("No push and no email during these hours. Anything that would have been sent waits, and goes out with the next send afterwards.")}
              </p>
              <QuietHours start={rhythm.quiet.start} end={rhythm.quiet.end} timezone={rhythm.quiet.timezone} />
            </div>
          </div>
        </Fold>
      ) : null}

      <Fold id="answers" className="mt-4" title={t("Your answers")} summary={t("Revisit onboarding")}>
        <p className="text-sm text-ink-muted">
          {t("Life changes. Revisit your onboarding answers any time. ASCEND AI will draft an updated mission and a fresh set of challenges for you to review. Your earned scores and XP are never reset.")}
        </p>
        <Link href="/onboarding" className={buttonClass("secondary", "sm", "mt-4")}>
          {t("Revisit onboarding")}
        </Link>
      </Fold>

      <Card className="mt-4">
        <CardHeader title={t("Session")} />
        <form id="signout-form" action="/auth/signout" method="post">
          <SignOutCleanup formId="signout-form" />
          <button type="submit" className={buttonClass("danger", "sm")}>
            {t("Sign out")}
          </button>
        </form>
        <p className="mt-4 text-sm text-ink-muted">
          <Link href="/privacy" className="hover:text-ink hover:underline">
            {t("Privacy policy")}
          </Link>{" "}
          ·{" "}
          <Link href="/terms" className="hover:text-ink hover:underline">
            {t("Terms of use")}
          </Link>{" "}
          ·{" "}
          <Link href="/contact" className="hover:text-ink hover:underline">
            {t("Contact")}
          </Link>
        </p>
      </Card>

      <Fold id="delete" className="mt-4" title={t("Delete account")}>
        <DeleteAccount />
      </Fold>
    </div>
  );
}
