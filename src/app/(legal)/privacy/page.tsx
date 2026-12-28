import type { Metadata } from "next";
import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { MIN_AGE, legalInfo, legalUpdated } from "@/lib/legal";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Privacy policy"),
    description: t("What ASCEND collects, why, who it is shared with, and how to delete it."),
  };
}
export const dynamic = "force-dynamic";

const b = (c: string) => <strong key={c}>{c}</strong>;
const to = (href: string) => {
  const link = (c: string) => (
    <Link key={href} href={href}>
      {c}
    </Link>
  );
  return link;
};

export default async function PrivacyPage() {
  const t = await getT();
  const { operator, email, country } = legalInfo();
  const who = operator ?? t("the operator of this site");
  return (
    <article>
      <p className="eyebrow">{t("Legal")}</p>
      <h1 className="mt-3">{t("Privacy policy")}</h1>
      <p>{t("Last updated {date}.", { date: legalUpdated(t) })}</p>

      <p>
        {t.rich(
          "ASCEND is run by <operator></operator><country></country>, who decides how your personal data is used (the “controller”). This page explains, in plain words, what is collected, why, who else handles it, and what you can do about it. Contact: <contact></contact>.",
          {
            operator: () => (
              <strong key="operator" data-legal="operator">
                {who}
              </strong>
            ),
            country: () => (country ? ` (${country})` : ""),
            contact: () =>
              email ? (
                <a key="contact" href={`mailto:${email}`} data-legal="email">
                  {email}
                </a>
              ) : (
                <span key="contact" data-legal="email">
                  {t("use the contact details on the site you signed up from")}
                </span>
              ),
          },
        )}
      </p>

      <h2 id="summary">{t("The short version")}</h2>
      <ul>
        <li>{t("ASCEND has no advertising and no tracking for advertising. Your data is not sold.")}</li>
        <li>{t("Money amounts are private by default. You choose, item by item, whether something is private, visible to your squad, or public.")}</li>
        <li>{t("Leaderboards never rank people by money.")}</li>
        <li>
          {t.rich("You can delete your account, and what belongs to it, yourself at any time from <a>Profile → Delete account</a>.", {
            a: to("/profile#delete"),
          })}
        </li>
      </ul>

      <h2 id="collect">{t("What is collected")}</h2>
      <h3>{t("What you give")}</h3>
      <ul>
        <li>
          {t.rich(
            "<b>Account:</b> your email address and a password (stored only as a one-way hash). If you sign in with Google, Google provides your email address, name and profile picture.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Profile and onboarding answers:</b> username, display name, photo, bio, mission, goals, hours you can give each week, and anything else you write about yourself. Some of this can be sensitive, for example what you write about your health, your finances or your spiritual path. You decide what to write; none of it is required beyond a username.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Your work in the app:</b> challenges, check-ins, proof you add (notes, links, photos and files), dreams and their savings figures, journal-style notes, streaks, XP, levels, badges and skills, pauses and breaks you take, community missions you join, and your quiet hours with the time zone they apply in.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>What you share with others:</b> squad posts, comments, chat messages, duels, respects, and anything you post to the public community, including comments.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Your money log, only if you use it:</b> the amounts you write down, their category, date, how you paid and your note, and the budget you set. It is visible only to you, has no squad or public setting, and is never used for a ranking.",
            { b },
          )}
        </li>
        <li>{t.rich("<b>Conversations with the AI coach,</b> and the requests you make for AI plans and suggestions.", { b })}</li>
        <li>
          {t.rich(
            "<b>Connected apps, only if you connect them:</b> from Strava, your activities (type, distance, duration, date); from Fitbit, daily activity and sleep summaries; from Open Library, the books on the public “already read” shelf of the username you give. Access keys for Strava and Fitbit are stored so imports can continue, and are removed when you disconnect.",
            { b },
          )}
        </li>
        <li>{t.rich("<b>Reports</b> you send about other people’s content.", { b })}</li>
      </ul>
      <h3>{t("What is collected automatically")}</h3>
      <ul>
        <li>
          {t.rich(
            "<b>Sign-in cookies.</b> These keep you signed in. They are strictly necessary; there are no advertising or analytics cookies. The installed app also keeps a small note in your browser about whether you dismissed the install prompt.",
            { b },
          )}
        </li>
        <li>
          {t.rich("<b>Push notifications, only if you turn them on:</b> the address your browser gives for delivering notifications to that device.", {
            b,
          })}
        </li>
        <li>
          {t.rich(
            "<b>Error reports.</b> When something breaks, the error message, the page it happened on, your browser type and, if you are signed in, your account are recorded so it can be fixed. These are deleted after 90 days.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Server logs.</b> The hosting providers below keep standard technical logs (such as IP address and time of request) for security and reliability.",
            { b },
          )}
        </li>
      </ul>

      <h2 id="why">{t("Why it is used")}</h2>
      <ul>
        <li>
          {t(
            "To provide the service you signed up for: your account, your challenges and progress, your squad, and the community (performance of a contract with you).",
          )}
        </li>
        <li>
          {t(
            "To run the features you switch on: AI coaching, connected apps, push and email notifications (your consent, which you can withdraw by switching the feature off).",
          )}
        </li>
        <li>
          {t("To keep the service safe and working: moderation, handling reports, preventing abuse, fixing errors, and backups (legitimate interests).")}
        </li>
        <li>{t("To meet legal obligations where they apply.")}</li>
      </ul>
      <p>
        {t(
          "Sensitive things you choose to write about yourself are used only to show them back to you, to the people you chose to share them with, and to personalise your plans. If you would rather not have them processed, leave them out or delete them.",
        )}
      </p>

      <h2 id="visible">{t("Who can see what")}</h2>
      <ul>
        <li>
          {t.rich("<b>Private</b> is the default for money amounts and for your profile. Private items are visible only to you.", { b })}
        </li>
        <li>
          {t.rich(
            "<b>Squad</b> items are visible to members of your squad. Proof you send for verification is visible to the squad members who review it.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Public</b> items, and anything you post to the public community, are visible to every signed-in ASCEND member. A public profile shows your name, photo, level and badges, never your email address.",
            { b },
          )}
        </li>
        <li>{t("Administrators can see reported content and account details needed for moderation and support.")}</li>
      </ul>

      <h2 id="processors">{t("Who else handles your data")}</h2>
      <p>{t("These companies process data on the operator’s behalf, only to provide their part of the service:")}</p>
      <ul>
        <li>{t.rich("<b>Supabase</b>: database, sign-in and file storage.", { b })}</li>
        <li>{t.rich("<b>Vercel</b>: hosting of the website and app.", { b })}</li>
        <li>
          {t.rich(
            "<b>An AI provider (Anthropic, OpenAI or Google)</b>: when you use the AI coach or ask for AI plans and suggestions, the text needed to answer is sent to the provider: your question and relevant context such as your goals, challenges, progress and, when you ask about money, your savings progress. If no AI provider is configured, built-in answers are used and nothing is sent.",
            { b },
          )}
        </li>
        <li>{t.rich("<b>Resend</b>: delivery of notification emails, if emails are switched on.", { b })}</li>
        <li>
          {t.rich("<b>Your browser’s push service</b> (run by Apple, Google or Mozilla): delivery of push notifications you turned on.", { b })}
        </li>
        <li>
          {t.rich(
            "<b>Strava, Fitbit (Google) and Open Library (Internet Archive)</b>: only if you connect them; requests are made to fetch your data from them. Book searches are sent to Open Library.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Attachments for ASCEND AI</b>: a picture you attach is made smaller on your device and sent to the AI provider for that one answer; ASCEND does not keep it. A document you attach is read on your device, and its text (not the file) is sent to the AI provider and kept with your conversation so that you can ask about it again. It is private to you and deleted when you delete the conversation or your account.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Dictation and reading aloud</b>: if you dictate a message to ASCEND AI by voice, or have an answer read aloud, your browser does that, not ASCEND. Depending on the browser, your voice may be sent to its maker (for example Google or Apple) to be turned into text. ASCEND receives only the text you send, never the sound.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>The Library</b>: what you type in the Library’s search is sent, without your name or account, to Project Gutenberg (through Gutendex), the Internet Archive, Open Library and Wikisource, and the books you open are fetched from them by our server. Cover pictures load in your browser straight from those libraries, which therefore see your internet address, as any website does. The book you are reading and the page you reached are stored so you can continue; only you can see them, and they are deleted with your account.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Books you add yourself</b>: a file you add to the Library is read on your own device and is not sent to us. Only the book’s text and its cover picture are stored, privately: only you can see or read them, and nobody else in ASCEND can. They are deleted when you remove the book or delete your account.",
            { b },
          )}
        </li>
        <li>
          {t.rich(
            "<b>Payment receipts</b>: if you pay for premium, the receipt you upload is stored privately. Only you and ASCEND’s admins can see it, and it is used only to confirm your payment. It is deleted when you delete your account. When a receipt arrives, a short notice with no personal details may be sent to the operator over WhatsApp or Telegram.",
            { b },
          )}
        </li>
        <li>{t.rich("<b>GitHub</b>: stores encrypted database backups.", { b })}</li>
      </ul>
      <p>
        {t(
          "Some of these companies are outside your country, including in the United States. Where the law requires it, transfers rely on the safeguards those providers offer, such as standard contractual clauses.",
        )}
      </p>
      <p>{t("Your data may also be disclosed if the law requires it, or to protect someone’s safety.")}</p>

      <h2 id="retention">{t("How long it is kept")}</h2>
      <ul>
        <li>{t("Your account and its content are kept until you delete them or delete your account.")}</li>
        <li>
          {t(
            "When you delete your account, your profile, challenges, proof files, dreams, coach conversations, squad and community posts, comments, messages, connections and notification settings are deleted straight away.",
          )}
        </li>
        <li>{t("Encrypted backups are kept for about 30 days and then expire, so deleted data can remain in a backup for up to that long.")}</li>
        <li>{t("Error reports are kept for 90 days.")}</li>
        <li>{t("A record of moderation decisions may be kept without your name where needed to keep the community safe.")}</li>
      </ul>

      <h2 id="rights">{t("Your choices and rights")}</h2>
      <ul>
        <li>{t.rich("<b>See and correct</b> your information on your profile and throughout the app.", { b })}</li>
        <li>
          {t.rich("<b>Delete</b> individual items where they appear, or everything from <a>Profile → Delete account</a>.", {
            b,
            a: to("/profile#delete"),
          })}
        </li>
        <li>
          {t.rich("<b>Switch off</b> emails and push in <a>notification settings</a>, and disconnect apps from your profile.", {
            b,
            a: to("/profile#notifications"),
          })}
        </li>
        <li>
          {t.rich(
            "<b>Ask for a copy</b> of your data, or object to or restrict a use of it, by writing to the contact above. You will get an answer within one month.",
            { b },
          )}
        </li>
        <li>
          {t("Depending on where you live (for example in the EU or UK), you may also have the right to complain to your data protection authority.")}
        </li>
      </ul>

      <h2 id="security">{t("Security")}</h2>
      <p>
        {t(
          "Access to every table is restricted in the database itself, so members can only read what privacy settings allow. Connections are encrypted, secret keys are kept on the server, and backups are encrypted. No system is perfectly secure; if a breach affects you, you will be told as the law requires.",
        )}
      </p>

      <h2 id="children">{t("Age")}</h2>
      <p>
        {t("ASCEND is for people aged {age} and over. If you believe someone younger has an account, write to the contact above and it will be removed.", {
          age: MIN_AGE,
        })}
      </p>

      <h2 id="changes">{t("Changes")}</h2>
      <p>
        {t(
          "If this policy changes in a way that matters, members are told in the app before the change takes effect. The date at the top shows the latest version.",
        )}
      </p>

      <p>{t.rich("See also the <a>Terms of use</a>.", { a: to("/terms") })}</p>
    </article>
  );
}
