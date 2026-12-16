"use server";

import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { allowedPushEndpoint, dispatchPushes, pushConfigured } from "@/lib/push";
import { createClient } from "@/lib/supabase/server";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const subscription = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().min(40).max(200), auth: z.string().min(10).max(100) }),
  label: z.string().max(80).default(""),
});

async function session() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}
const expired = async () => ({ ok: false as const, error: (await getT())("Your session has expired. Sign in again.") });
const message = (error: { code?: string; message: string }, fallback: string) => {
  if (error.code !== "P0001") return fallback;
  const text = error.message.trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".");
};

export async function pushState(endpoint: string | null): Promise<{ thisDevice: boolean; devices: number }> {
  const { supabase, user } = await session();
  if (!user) return { thisDevice: false, devices: 0 };
  const { data } = await supabase.rpc("push_state", { p_endpoint: endpoint });
  const state = (data ?? {}) as { this_device?: boolean; devices?: number };
  return { thisDevice: state.this_device === true, devices: Number(state.devices ?? 0) };
}

export async function subscribePush(input: unknown): Promise<Result> {
  const t = await getT();
  if (!pushConfigured()) return { ok: false, error: t("Push notifications are not set up on this server yet.") };
  const parsed = subscription.safeParse(input);
  if (!parsed.success || !allowedPushEndpoint(parsed.data.endpoint)) return { ok: false, error: t("This browser’s push service is not supported.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("save_push_subscription", { p_endpoint: parsed.data.endpoint, p_p256dh: parsed.data.keys.p256dh, p_auth: parsed.data.keys.auth, p_label: parsed.data.label });
  if (error) return { ok: false, error: t(message(error, "Push could not be turned on. Try again.")) };
  return { ok: true };
}

export async function unsubscribePush(endpoint: string): Promise<Result> {
  if (!z.url().max(1000).safeParse(endpoint).success) return { ok: true };
  const t = await getT();
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("remove_push_subscription", { p_endpoint: endpoint });
  if (error) return { ok: false, error: t("Push could not be turned off. Try again.") };
  return { ok: true };
}

export async function sendTestPush(): Promise<Result> {
  const t = await getT();
  if (!pushConfigured()) return { ok: false, error: t("Push notifications are not set up on this server yet.") };
  const { supabase, user } = await session();
  if (!user) return expired();
  const { error } = await supabase.rpc("queue_test_push");
  if (error) return { ok: false, error: t(message(error, "The test could not be sent. Try again.")) };
  const outcome = await dispatchPushes();
  if (!outcome) return { ok: false, error: t("The test could not be sent. Try again.") };
  return { ok: true };
}
