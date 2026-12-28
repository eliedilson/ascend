import { PAY_KINDS, type PayMethod } from "@/lib/premium-limits";
import "server-only";

import { cache } from "react";
import { createClient } from "./supabase/server";
import { PREMIUM_OFF, type PaymentStatus, type PremiumPlan, type PremiumState } from "./premium-limits";

/**
 * Whether subscriptions are on and whether the signed-in person has premium. Asked once
 * for each request. Anything that goes wrong (signed out, the premium database file not
 * run yet, the database unreachable) reads as "subscriptions off": nothing is locked.
 */
export const getPremium = cache(async (): Promise<PremiumState> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("premium_state");
    if (error || !data || typeof data !== "object") return PREMIUM_OFF;
    const s = data as Record<string, unknown>;
    const enabled = s.enabled === true;
    return {
      enabled,
      premium: !enabled || s.premium === true,
      member: s.member === true,
      until: typeof s.until === "string" ? s.until : null,
      reference: typeof s.reference === "string" ? s.reference : null,
      pending: typeof s.pending === "string" ? s.pending : null,
    };
  } catch {
    return PREMIUM_OFF;
  }
});

export type MemberPayment = {
  id: string;
  number: number;
  plan_name: string;
  months: number;
  amount: number;
  currency: string;
  status: PaymentStatus;
  reason: string | null;
  period_start: string | null;
  period_end: string | null;
  created_at: string;
};
export type PremiumOffer = { plans: PremiumPlan[]; instructions: string; whatsapp: string | null; payments: MemberPayment[]; methods: PayMethod[] };

/** What the member's premium page shows: the plans, how to pay, and their own payments. Empty when anything fails. */
export async function getPremiumOffer(): Promise<PremiumOffer> {
  const empty: PremiumOffer = { plans: [], instructions: "", whatsapp: null, payments: [], methods: [] };
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return empty;
    const [plans, config, payments, methods] = await Promise.all([
      supabase.from("premium_plans").select("id, name, months, price, currency").eq("active", true).order("sort").order("months").order("created_at"),
      supabase.from("premium_config").select("instructions, whatsapp").maybeSingle(),
      supabase
        .from("premium_payments")
        .select("id, number, plan_name, months, amount, currency, status, reason, period_start, period_end, created_at")
        .eq("user_id", auth.user.id)
        .order("created_at", { ascending: false })
        .limit(50),
      // Before its database file is run this table does not exist: the list is then empty.
      supabase.from("premium_pay_methods").select("id, kind, label, holder, number, note, active, sort").eq("active", true).order("sort").order("created_at"),
    ]);
    const whatsapp = typeof config.data?.whatsapp === "string" && /^[0-9]{8,15}$/.test(config.data.whatsapp) ? config.data.whatsapp : null;
    return {
      plans: ((plans.data ?? []) as PremiumPlan[]).map((p) => ({ ...p, price: Number(p.price) })),
      instructions: typeof config.data?.instructions === "string" ? config.data.instructions : "",
      whatsapp,
      methods: ((methods.data ?? []) as PayMethod[]).filter((m) => (PAY_KINDS as readonly string[]).includes(m.kind)),
      payments: ((payments.data ?? []) as MemberPayment[]).map((p) => ({ ...p, amount: Number(p.amount), number: Number(p.number) })),
    };
  } catch {
    return empty;
  }
}

export type PaymentConfirmation = {
  id: string;
  number: number;
  plan_name: string;
  months: number;
  amount: number;
  currency: string;
  reference: string;
  period_start: string;
  period_end: string;
  decided_at: string;
  display_name: string | null;
  username: string | null;
  own: boolean;
};
/** One approved payment, for its owner or a platform admin. Null for anyone else. */
export async function getPaymentConfirmation(id: string): Promise<PaymentConfirmation | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("payment_confirmation", { p_id: id });
    if (error || !data || typeof data !== "object") return null;
    const c = data as PaymentConfirmation;
    if (!c.period_start || !c.period_end || !c.decided_at) return null;
    return { ...c, amount: Number(c.amount), number: Number(c.number) };
  } catch {
    return null;
  }
}
