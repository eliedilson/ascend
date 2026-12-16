import type { Metadata } from "next";
import Link from "next/link";
import { LEGAL_UPDATED, MIN_AGE, legalInfo } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "What ASCEND collects, why, who it is shared with, and how to delete it.",
};
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  const { operator, email, country } = legalInfo();
  const who = operator ?? "the operator of this site";
  return (
    <article>
      <p className="eyebrow">Legal</p>
      <h1 className="mt-3">Privacy policy</h1>
      <p>Last updated {LEGAL_UPDATED}.</p>

      <p>
        ASCEND is run by <strong data-legal="operator">{who}</strong>
        {country ? ` (${country})` : ""}, who decides how your personal data is
        used (the “controller”). This page explains, in plain words, what is
        collected, why, who else handles it, and what you can do about it.
        Contact:{" "}
        {email ? (
          <a href={`mailto:${email}`} data-legal="email">
            {email}
          </a>
        ) : (
          <span data-legal="email">
            use the contact details on the site you signed up from
          </span>
        )}
        .
      </p>

      <h2 id="summary">The short version</h2>
      <ul>
        <li>
          ASCEND has no advertising and no tracking for advertising. Your data
          is not sold.
        </li>
        <li>
          Money amounts are private by default. You choose, item by item,
          whether something is private, visible to your squad, or public.
        </li>
        <li>Leaderboards never rank people by money.</li>
        <li>
          You can delete your account, and what belongs to it, yourself at any
          time from <Link href="/profile#delete">Profile → Delete account</Link>
          .
        </li>
      </ul>

      <h2 id="collect">What is collected</h2>
      <h3>What you give</h3>
      <ul>
        <li>
          <strong>Account:</strong> your email address and a password (stored
          only as a one-way hash). If you sign in with Google, Google provides
          your email address, name and profile picture.
        </li>
        <li>
          <strong>Profile and onboarding answers:</strong> username, display
          name, photo, bio, mission, goals, hours you can give each week, and
          anything else you write about yourself. Some of this can be sensitive,
          for example what you write about your health, your finances or your
          spiritual path. You decide what to write; none of it is required
          beyond a username.
        </li>
        <li>
          <strong>Your work in the app:</strong> challenges, check-ins, proof
          you add (notes, links, photos and files), dreams and their savings
          figures, journal-style notes, streaks, XP, levels, badges and skills,
          pauses and breaks you take, community missions you join, and your
          quiet hours with the time zone they apply in.
        </li>
        <li>
          <strong>What you share with others:</strong> squad posts, comments,
          chat messages, duels, respects, and anything you post to the public
          community, including comments.
        </li>
        <li>
          <strong>Conversations with the AI coach,</strong> and the requests you
          make for AI plans and suggestions.
        </li>
        <li>
          <strong>Connected apps, only if you connect them:</strong> from
          Strava, your activities (type, distance, duration, date); from Fitbit,
          daily activity and sleep summaries; from Open Library, the books on
          the public “already read” shelf of the username you give. Access keys
          for Strava and Fitbit are stored so imports can continue, and are
          removed when you disconnect.
        </li>
        <li>
          <strong>Reports</strong> you send about other people’s content.
        </li>
      </ul>
      <h3>What is collected automatically</h3>
      <ul>
        <li>
          <strong>Sign-in cookies.</strong> These keep you signed in. They are
          strictly necessary; there are no advertising or analytics cookies. The
          installed app also keeps a small note in your browser about whether
          you dismissed the install prompt.
        </li>
        <li>
          <strong>Push notifications, only if you turn them on:</strong> the
          address your browser gives for delivering notifications to that
          device.
        </li>
        <li>
          <strong>Error reports.</strong> When something breaks, the error
          message, the page it happened on, your browser type and, if you are
          signed in, your account are recorded so it can be fixed. These are
          deleted after 90 days.
        </li>
        <li>
          <strong>Server logs.</strong> The hosting providers below keep
          standard technical logs (such as IP address and time of request) for
          security and reliability.
        </li>
      </ul>

      <h2 id="why">Why it is used</h2>
      <ul>
        <li>
          To provide the service you signed up for: your account, your
          challenges and progress, your squad, and the community (performance of
          a contract with you).
        </li>
        <li>
          To run the features you switch on: AI coaching, connected apps, push
          and email notifications (your consent, which you can withdraw by
          switching the feature off).
        </li>
        <li>
          To keep the service safe and working: moderation, handling reports,
          preventing abuse, fixing errors, and backups (legitimate interests).
        </li>
        <li>To meet legal obligations where they apply.</li>
      </ul>
      <p>
        Sensitive things you choose to write about yourself are used only to
        show them back to you, to the people you chose to share them with, and
        to personalise your plans. If you would rather not have them processed,
        leave them out or delete them.
      </p>

      <h2 id="visible">Who can see what</h2>
      <ul>
        <li>
          <strong>Private</strong> is the default for money amounts and for your
          profile. Private items are visible only to you.
        </li>
        <li>
          <strong>Squad</strong> items are visible to members of your squad.
          Proof you send for verification is visible to the squad members who
          review it.
        </li>
        <li>
          <strong>Public</strong> items, and anything you post to the public
          community, are visible to every signed-in ASCEND member. A public
          profile shows your name, photo, level and badges, never your email
          address.
        </li>
        <li>
          Administrators can see reported content and account details needed for
          moderation and support.
        </li>
      </ul>

      <h2 id="processors">Who else handles your data</h2>
      <p>
        These companies process data on the operator’s behalf, only to provide
        their part of the service:
      </p>
      <ul>
        <li>
          <strong>Supabase</strong> — database, sign-in and file storage.
        </li>
        <li>
          <strong>Vercel</strong> — hosting of the website and app.
        </li>
        <li>
          <strong>An AI provider (Anthropic or OpenAI)</strong> — when you use
          the AI coach or ask for AI plans and suggestions, the text needed to
          answer is sent to the provider: your question and relevant context
          such as your goals, challenges, progress and, when you ask about
          money, your savings progress. If no AI provider is configured,
          built-in answers are used and nothing is sent.
        </li>
        <li>
          <strong>Resend</strong> — delivery of notification emails, if emails
          are switched on.
        </li>
        <li>
          <strong>Your browser’s push service</strong> (run by Apple, Google or
          Mozilla) — delivery of push notifications you turned on.
        </li>
        <li>
          <strong>
            Strava, Fitbit (Google) and Open Library (Internet Archive)
          </strong>{" "}
          — only if you connect them; requests are made to fetch your data from
          them. Book searches are sent to Open Library.
        </li>
        <li>
          <strong>GitHub</strong> — stores encrypted database backups.
        </li>
      </ul>
      <p>
        Some of these companies are outside your country, including in the
        United States. Where the law requires it, transfers rely on the
        safeguards those providers offer, such as standard contractual clauses.
      </p>
      <p>
        Your data may also be disclosed if the law requires it, or to protect
        someone’s safety.
      </p>

      <h2 id="retention">How long it is kept</h2>
      <ul>
        <li>
          Your account and its content are kept until you delete them or delete
          your account.
        </li>
        <li>
          When you delete your account, your profile, challenges, proof files,
          dreams, coach conversations, squad and community posts, comments,
          messages, connections and notification settings are deleted straight
          away.
        </li>
        <li>
          Encrypted backups are kept for about 30 days and then expire, so
          deleted data can remain in a backup for up to that long.
        </li>
        <li>Error reports are kept for 90 days.</li>
        <li>
          A record of moderation decisions may be kept without your name where
          needed to keep the community safe.
        </li>
      </ul>

      <h2 id="rights">Your choices and rights</h2>
      <ul>
        <li>
          <strong>See and correct</strong> your information on your profile and
          throughout the app.
        </li>
        <li>
          <strong>Delete</strong> individual items where they appear, or
          everything from{" "}
          <Link href="/profile#delete">Profile → Delete account</Link>.
        </li>
        <li>
          <strong>Switch off</strong> emails and push in{" "}
          <Link href="/profile#notifications">notification settings</Link>, and
          disconnect apps from your profile.
        </li>
        <li>
          <strong>Ask for a copy</strong> of your data, or object to or restrict
          a use of it, by writing to the contact above. You will get an answer
          within one month.
        </li>
        <li>
          Depending on where you live (for example in the EU or UK), you may
          also have the right to complain to your data protection authority.
        </li>
      </ul>

      <h2 id="security">Security</h2>
      <p>
        Access to every table is restricted in the database itself, so members
        can only read what privacy settings allow. Connections are encrypted,
        secret keys are kept on the server, and backups are encrypted. No system
        is perfectly secure; if a breach affects you, you will be told as the
        law requires.
      </p>

      <h2 id="children">Age</h2>
      <p>
        ASCEND is for people aged {MIN_AGE} and over. If you believe someone
        younger has an account, write to the contact above and it will be
        removed.
      </p>

      <h2 id="changes">Changes</h2>
      <p>
        If this policy changes in a way that matters, members are told in the
        app before the change takes effect. The date at the top shows the latest
        version.
      </p>

      <p>
        See also the <Link href="/terms">Terms of use</Link>.
      </p>
    </article>
  );
}
