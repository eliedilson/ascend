import "server-only";

import type { Locale } from "@/lib/i18n/config";
import { translateNotification } from "@/lib/i18n/notifications";
import { tFor } from "@/lib/i18n/server";

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export type EmailContent = { subject: string; text: string; html: string };

/** Hands one finished email to Resend. False when the provider refuses it or cannot be reached. */
async function deliver(to: string, mail: EmailContent): Promise<boolean> {
  const response = await fetch(`${(process.env.RESEND_BASE_URL || "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject: mail.subject, text: mail.text, html: mail.html }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  return !!response?.ok;
}

/** A notification as an email, in the recipient's language. Also what the admin's preview shows. */
export function notificationEmail(raw: { title: string; body: string; link: string | null }, origin: string, locale: Locale = "en"): EmailContent {
  const t = tFor(locale);
  const said = translateNotification(t, raw.title, raw.body);
  const n = { title: said.title, body: said.body ?? "", link: raw.link };
  const footer = t("You can turn these emails off in your <a>notification settings</a>.");
  const url = n.link ? `${origin}${n.link}` : origin;
  const settings = `${origin}/profile#notifications`;
  return {
      subject: n.title,
      text: `${n.title}\n\n${n.body ? `${n.body}\n\n` : ""}${t("Open ASCEND: {url}", { url })}\n\n${t("You can turn these emails off in your settings: {url}", { url: settings })}`,
      html:
        `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0b1220">` +
        `<p style="font-size:12px;letter-spacing:.18em;color:#2f7bff;margin:0 0 16px">ASCEND</p>` +
        `<h1 style="font-size:20px;margin:0 0 8px">${escape(n.title)}</h1>` +
        (n.body ? `<p style="font-size:15px;line-height:1.5;color:#3b4660;margin:0 0 20px">${escape(n.body)}</p>` : "") +
        `<p style="margin:0 0 28px"><a href="${escape(url)}" style="display:inline-block;background:#2a6fe8;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px">${escape(t("Open ASCEND"))}</a></p>` +
        `<p style="font-size:12px;color:#7a859c;margin:0">${escape(footer).replace("&lt;a&gt;", `<a href="${escape(settings)}" style="color:#7a859c">`).replace("&lt;/a&gt;", "</a>")}</p>` +
        `</div>`,
  };
}

/** Sends one notification email through Resend, in the recipient's language. Returns false when the provider refuses it. */
export async function sendNotificationEmail(
  to: string,
  raw: { title: string; body: string; link: string | null },
  origin: string,
  locale: Locale = "en",
): Promise<boolean> {
  return deliver(to, notificationEmail(raw, origin, locale));
}

/** Sends one plain message and reports what the email provider answered, for the admin's launch check. */
export async function sendTestEmail(to: string, origin: string): Promise<{ ok: boolean; detail: string }> {
  if (!emailConfigured()) return { ok: false, detail: "RESEND_API_KEY or EMAIL_FROM is not set." };
  const response = await fetch(`${(process.env.RESEND_BASE_URL || "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: "ASCEND email is working",
      text: `This is a test from the ASCEND admin dashboard at ${origin}. If you are reading it, notification emails can be delivered.`,
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response) return { ok: false, detail: "The email provider could not be reached." };
  if (response.ok) return { ok: true, detail: "Accepted by the email provider." };
  // The provider's own explanation (for example an unverified sending domain), never the key.
  const body = (await response.json().catch(() => null)) as { message?: string } | null;
  return { ok: false, detail: `The email provider refused it (${response.status})${body?.message ? `: ${String(body.message).slice(0, 200)}` : "."}` };
}

/** A plain-text message to the platform admins (new errors). Quietly does nothing when email is not set up. */
export async function sendAlertEmail(to: string[], subject: string, text: string): Promise<boolean> {
  if (!emailConfigured() || !to.length) return false;
  const response = await fetch(`${(process.env.RESEND_BASE_URL || "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to, subject, text }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  return !!response?.ok;
}

/**
 * One calm email to someone who created an account and stopped before their plan was made.
 * It says how little is left, and carries a link that stops further reminders without signing in.
 */
export async function sendOnboardingReminder(
  to: string,
  person: { name: string; stopToken: string },
  origin: string,
  locale: Locale = "pt",
  wording?: ReminderWording | null,
): Promise<boolean> {
  return deliver(to, onboardingReminderEmail(person, origin, locale, wording));
}

/** The parts of the onboarding reminder an admin can reword. {name} stands for the person's name. */
export type ReminderWording = { subject: string; greeting: string; body: string; button: string };

/** The built-in wording, used until an admin saves their own for that language. */
export function onboardingReminderDefaults(locale: Locale): ReminderWording {
  const t = tFor(locale);
  return {
    subject: t("Your ASCEND plan is three questions away"),
    greeting: t("Hi {name},", { name: "{name}" }),
    body: [
      t("You created your ASCEND account but stopped before your plan was made."),
      t("Three short questions is all it takes: what you want most, where you stand today, and how much time you have. Then you get a first plan with challenges made for you."),
    ].join("\n\n"),
    button: t("Finish setting up"),
  };
}

/** The onboarding reminder itself. Also what the admin's preview shows. */
export function onboardingReminderEmail(
  person: { name: string; stopToken: string },
  origin: string,
  locale: Locale = "pt",
  wording?: ReminderWording | null,
): EmailContent {
  const t = tFor(locale);
  const w = wording ?? onboardingReminderDefaults(locale);
  // {name} is the only thing replaced. Everything else an admin typed is shown as plain text.
  const named = (s: string) => s.replaceAll("{name}", person.name);
  const subject = named(w.subject);
  const hello = named(w.greeting);
  const lines = named(w.body)
    .split(/\n\s*\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const url = `${origin}/onboarding`;
  const stop = `${origin}/reminders/stop?t=${person.stopToken}`;
  const footer = t("We send this at most twice. <a>Stop these reminders</a>.");
  return {
      subject,
      text: `${hello}\n\n${lines.join("\n\n")}\n\n${w.button}: ${url}\n\n${t("We send this at most twice. Stop these reminders: {url}", { url: stop })}`,
      html:
        `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0b1220">` +
        `<p style="font-size:12px;letter-spacing:.18em;color:#2f7bff;margin:0 0 16px">ASCEND</p>` +
        `<h1 style="font-size:20px;margin:0 0 12px">${escape(subject)}</h1>` +
        `<p style="font-size:15px;line-height:1.5;color:#3b4660;margin:0 0 12px">${escape(hello)}</p>` +
        lines.map((l) => `<p style="font-size:15px;line-height:1.5;color:#3b4660;margin:0 0 12px">${escape(l).replace(/\n/g, "<br>")}</p>`).join("") +
        `<p style="margin:20px 0 28px"><a href="${escape(url)}" style="display:inline-block;background:#2a6fe8;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px">${escape(w.button)}</a></p>` +
        `<p style="font-size:12px;color:#7a859c;margin:0">${escape(footer).replace("&lt;a&gt;", `<a href="${escape(stop)}" style="color:#7a859c">`).replace("&lt;/a&gt;", "</a>")}</p>` +
        `</div>`,
  };
}
