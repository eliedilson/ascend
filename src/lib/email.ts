import "server-only";

import type { Locale } from "@/lib/i18n/config";
import { translateNotification } from "@/lib/i18n/notifications";
import { tFor } from "@/lib/i18n/server";

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** Sends one notification email through Resend, in the recipient's language. Returns false when the provider refuses it. */
export async function sendNotificationEmail(
  to: string,
  raw: { title: string; body: string; link: string | null },
  origin: string,
  locale: Locale = "en",
): Promise<boolean> {
  const t = tFor(locale);
  const said = translateNotification(t, raw.title, raw.body);
  const n = { title: said.title, body: said.body ?? "", link: raw.link };
  const footer = t("You can turn these emails off in your <a>notification settings</a>.");
  const url = n.link ? `${origin}${n.link}` : origin;
  const settings = `${origin}/profile#notifications`;
  const response = await fetch(`${(process.env.RESEND_BASE_URL || "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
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
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  return !!response?.ok;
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
