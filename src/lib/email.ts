import "server-only";

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY && !!process.env.EMAIL_FROM;
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** Sends one notification email through Resend. Returns false when the provider refuses it. */
export async function sendNotificationEmail(to: string, n: { title: string; body: string; link: string | null }, origin: string): Promise<boolean> {
  const url = n.link ? `${origin}${n.link}` : origin;
  const settings = `${origin}/profile#notifications`;
  const response = await fetch(`${(process.env.RESEND_BASE_URL || "https://api.resend.com").replace(/\/$/, "")}/emails`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject: n.title,
      text: `${n.title}\n\n${n.body ? `${n.body}\n\n` : ""}Open ASCEND: ${url}\n\nYou can turn these emails off in your settings: ${settings}`,
      html:
        `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0b1220">` +
        `<p style="font-size:12px;letter-spacing:.18em;color:#2f7bff;margin:0 0 16px">ASCEND</p>` +
        `<h1 style="font-size:20px;margin:0 0 8px">${escape(n.title)}</h1>` +
        (n.body ? `<p style="font-size:15px;line-height:1.5;color:#3b4660;margin:0 0 20px">${escape(n.body)}</p>` : "") +
        `<p style="margin:0 0 28px"><a href="${escape(url)}" style="display:inline-block;background:#2f7bff;color:#fff;text-decoration:none;padding:10px 18px;border-radius:10px;font-size:14px">Open ASCEND</a></p>` +
        `<p style="font-size:12px;color:#7a859c;margin:0">You can turn these emails off in your <a href="${escape(settings)}" style="color:#7a859c">notification settings</a>.</p>` +
        `</div>`,
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  return !!response?.ok;
}
