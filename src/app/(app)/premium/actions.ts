"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getT } from "@/lib/i18n/server";
import { PAYMENT_NOTE_MAX, RECEIPT_BUCKET, RECEIPT_EXTENSIONS } from "@/lib/premium-limits";
import { createClient } from "@/lib/supabase/server";
import { notifyAdminWhatsApp } from "@/lib/whatsapp";

type Result = { ok: true } | { ok: false; error: string };

const receipt = z.object({
  id: z.uuid(),
  planId: z.uuid(),
  ext: z.enum(RECEIPT_EXTENSIONS),
  note: z.string().trim().max(PAYMENT_NOTE_MAX),
});

/** The database's own sentence when one of its rules stopped the action, otherwise the fallback. */
function sentence(t: Awaited<ReturnType<typeof getT>>, error: { code?: string; message?: string }, fallback: string): string {
  if (error.code === "P0001" && error.message) {
    const text = error.message.trim();
    return t(text.charAt(0).toUpperCase() + text.slice(1) + ".");
  }
  // The premium database file has not been run on this site yet.
  if (error.code === "PGRST202" || error.code === "42883" || error.code === "PGRST205" || error.code === "42P01") return t("Premium is not available yet.");
  return fallback;
}

/**
 * Records a receipt the browser has already placed in the member's own folder of the
 * private bucket. The database checks everything again. When it is not recorded, the file
 * is removed. Afterwards the site's operator is told on WhatsApp, if that is set up: a
 * short text with the reference and the plan's name, and nothing else about the member.
 */
export async function submitPayment(input: { id: string; planId: string; ext: string; note: string }): Promise<Result> {
  const t = await getT();
  const failed = t("Your receipt could not be sent. Try again.");
  try {
    const parsed = receipt.safeParse(input);
    if (!parsed.success) return { ok: false, error: failed };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const p = parsed.data;
    const path = `${auth.user.id}/${p.id}/receipt.${p.ext}`;
    const { error } = await supabase.rpc("submit_payment", { p_id: p.id, p_plan: p.planId, p_receipt_path: path, p_note: p.note || null });
    if (error) {
      // Not recorded: the file is not kept. (A file that belongs to a recorded payment cannot be removed this way.)
      await supabase.storage.from(RECEIPT_BUCKET).remove([path]).catch(() => undefined);
      return { ok: false, error: sentence(t, error, failed) };
    }
    const { data: saved } = await supabase.from("premium_payments").select("reference, plan_name").eq("id", p.id).maybeSingle();
    if (saved?.reference && saved.plan_name) {
      const text = `ASCEND: a new payment receipt is waiting for review. Reference ${saved.reference}, plan ${saved.plan_name}. Open Admin → Payments.`;
      // After the answer has gone out: the message never delays or fails the submission.
      try {
        after(() => notifyAdminWhatsApp(text).then(() => undefined));
      } catch {
        void notifyAdminWhatsApp(text);
      }
    }
    revalidatePath("/premium");
    return { ok: true };
  } catch {
    return { ok: false, error: failed };
  }
}

/** Takes back a receipt that is still waiting, and deletes its file. */
export async function cancelPayment(id: string): Promise<Result> {
  const t = await getT();
  const failed = t("Your receipt could not be withdrawn. Try again.");
  try {
    if (!z.uuid().safeParse(id).success) return { ok: false, error: failed };
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return { ok: false, error: t("Your session has expired. Sign in again.") };
    const { data: path, error } = await supabase.rpc("cancel_payment", { p_id: id });
    if (error) return { ok: false, error: sentence(t, error, failed) };
    if (typeof path === "string" && path.startsWith(`${auth.user.id}/`)) await supabase.storage.from(RECEIPT_BUCKET).remove([path]).catch(() => undefined);
    revalidatePath("/premium");
    return { ok: true };
  } catch {
    return { ok: false, error: failed };
  }
}
