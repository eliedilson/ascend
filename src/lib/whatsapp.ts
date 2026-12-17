import "server-only";

/**
 * A short WhatsApp message to the person who runs this site, so they know a receipt is
 * waiting. Two ways to send it, chosen by which settings are present:
 *
 *   1. The official WhatsApp Cloud API (Meta): WHATSAPP_TOKEN, WHATSAPP_PHONE_ID,
 *      WHATSAPP_ADMIN_TO, WHATSAPP_TEMPLATE (an approved template with one body variable)
 *      and, optionally, WHATSAPP_TEMPLATE_LANG.
 *   2. CallMeBot (a free service for messages to one's own number): CALLMEBOT_API_KEY and
 *      WHATSAPP_ADMIN_TO.
 *
 * With neither, nothing is sent. The keys stay in the server's settings and are never
 * logged. The text must carry no personal data.
 */
const env = (name: string) => process.env[name]?.trim() || "";
const digits = (value: string) => value.replace(/\D/g, "");

/** Which way messages would go from this server, by the presence of its settings only. */
export function whatsappTransport(): "cloud" | "callmebot" | null {
  const to = digits(env("WHATSAPP_ADMIN_TO"));
  if (to.length < 8) return null;
  if (env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID") && env("WHATSAPP_TEMPLATE")) return "cloud";
  if (env("CALLMEBOT_API_KEY")) return "callmebot";
  return null;
}

/** The same, under the name the admin page uses. */
export const whatsappConfigured = whatsappTransport;

/** Whether a Telegram bot is set up on this server (TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID). */
export function telegramConfigured(): boolean {
  return Boolean(env("TELEGRAM_BOT_TOKEN") && env("TELEGRAM_CHAT_ID"));
}

/** The same notice through a Telegram bot. Never throws and never waits more than three seconds. */
export async function notifyAdminTelegram(text: string): Promise<boolean> {
  if (!telegramConfigured()) return false;
  const message = text.replace(/\s+/g, " ").trim().slice(0, 500);
  try {
    const base = (env("TELEGRAM_API_URL") || "https://api.telegram.org").replace(/\/+$/, "");
    // The address is not logged: it carries the bot's token.
    const response = await fetch(`${base}/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: env("TELEGRAM_CHAT_ID"), text: message, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!response.ok) console.error(`[telegram] the service answered ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error("[telegram] the message was not sent:", error instanceof Error ? error.name : "error");
    return false;
  }
}

/** Tells the operator on every channel that is set up (Telegram, WhatsApp). Never throws. */
export async function notifyAdmin(text: string): Promise<void> {
  await Promise.allSettled([notifyAdminTelegram(text), notifyAdminWhatsApp(text)]);
}

/** Sends the text. Never throws and never waits more than three seconds. True when the service accepted it. */
export async function notifyAdminWhatsApp(text: string): Promise<boolean> {
  const transport = whatsappTransport();
  if (!transport) return false;
  const to = digits(env("WHATSAPP_ADMIN_TO"));
  const message = text.replace(/\s+/g, " ").trim().slice(0, 500);
  try {
    let response: Response;
    if (transport === "cloud") {
      const base = (env("WHATSAPP_API_URL") || "https://graph.facebook.com/v21.0").replace(/\/+$/, "");
      response = await fetch(`${base}/${encodeURIComponent(env("WHATSAPP_PHONE_ID"))}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "template",
          template: {
            name: env("WHATSAPP_TEMPLATE"),
            language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en" },
            components: [{ type: "body", parameters: [{ type: "text", text: message }] }],
          },
        }),
        signal: AbortSignal.timeout(3000),
        cache: "no-store",
      });
    } else {
      const base = (env("CALLMEBOT_URL") || "https://api.callmebot.com").replace(/\/+$/, "");
      const query = new URLSearchParams({ phone: to, text: message, apikey: env("CALLMEBOT_API_KEY") });
      response = await fetch(`${base}/whatsapp.php?${query.toString()}`, { signal: AbortSignal.timeout(3000), cache: "no-store" });
    }
    // The address is not logged: with CallMeBot it carries the key.
    if (!response.ok) console.error(`[whatsapp] the ${transport} service answered ${response.status}`);
    return response.ok;
  } catch (error) {
    console.error(`[whatsapp] the ${transport} message was not sent:`, error instanceof Error ? error.name : "error");
    return false;
  }
}
