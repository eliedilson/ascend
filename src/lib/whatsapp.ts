import "server-only";

// A short notice to the operator's own WhatsApp when something needs a person (a payment
// receipt waiting to be checked). Two ways to send it, chosen by which settings are present:
// Meta's WhatsApp Cloud API (a pre-approved template with one text parameter), or CallMeBot.
// With neither set, nothing is sent. Sending never throws and never holds a request for long.

const TIMEOUT_MS = 3000;

const env = (name: string) => (process.env[name] ?? "").trim();
const adminTo = () => env("WHATSAPP_ADMIN_TO").replace(/\D/g, "");
const base = (name: string, fallback: string) => (env(name) || fallback).replace(/\/+$/, "");

/** Which transport is set up, judged only by which settings are present. */
export function whatsappConfigured(): "cloud" | "callmebot" | null {
  if (!adminTo()) return null;
  if (env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_ID") && env("WHATSAPP_TEMPLATE")) return "cloud";
  if (env("CALLMEBOT_API_KEY")) return "callmebot";
  return null;
}

/** Sends one notice to the operator. Never throws; a failure is logged without the key or the address that carries it. */
export async function notifyAdminWhatsApp(text: string): Promise<void> {
  const via = whatsappConfigured();
  if (!via) return;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // A template's text parameter may not contain new lines, tabs or runs of spaces.
    const line = String(text ?? "").replace(/\s+/g, " ").trim();
    if (!line) return;
    let response: Response;
    if (via === "cloud") {
      response = await fetch(`${base("WHATSAPP_API_URL", "https://graph.facebook.com/v21.0")}/${encodeURIComponent(env("WHATSAPP_PHONE_ID"))}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env("WHATSAPP_TOKEN")}` },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: adminTo(),
          type: "template",
          template: {
            name: env("WHATSAPP_TEMPLATE"),
            language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en" },
            components: [{ type: "body", parameters: [{ type: "text", text: line }] }],
          },
        }),
        signal: controller.signal,
      });
    } else {
      const query = `phone=${adminTo()}&text=${encodeURIComponent(line)}&apikey=${encodeURIComponent(env("CALLMEBOT_API_KEY"))}`;
      response = await fetch(`${base("CALLMEBOT_URL", "https://api.callmebot.com")}/whatsapp.php?${query}`, { signal: controller.signal });
    }
    if (!response.ok) console.error(`WhatsApp notice (${via}) was refused: HTTP ${response.status}`);
  } catch (error) {
    // Only the kind of failure: an error's message can repeat the address, and the address can carry the key.
    const kind = controller.signal.aborted ? "timed out" : error instanceof Error ? error.name : "failed";
    console.error(`WhatsApp notice (${via}) was not sent: ${kind}`);
  } finally {
    clearTimeout(timer);
  }
}
