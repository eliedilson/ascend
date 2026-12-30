import type { PayMethod } from "@/lib/premium-limits";
import "server-only";

import { cache } from "react";
import { notFound } from "next/navigation";
import { getSession } from "./data";

/** Only platform admins get past this; everyone else sees an ordinary "not found". */
export const requireAdmin = cache(async () => {
  const session = await getSession();
  const { data } = await session.supabase.rpc("is_platform_admin");
  if (data !== true) notFound();
  return session;
});

async function load<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error("The admin data could not be loaded.");
  return data as T;
}

export type Overview = {
  users: number;
  onboarded: number;
  new_7d: number;
  new_30d: number;
  active_7d: number;
  suspended: number;
  admins: number;
  squads: number;
  in_squads: number;
  challenges: Record<string, number>;
  completed_30d: number;
  proofs_30d: number;
  dreams: number;
  duels_active: number;
  reports_open: number;
  reports_stale: number;
  templates_official: number;
  templates_retired: number;
  templates_community: number;
  emails: Record<string, number>;
  ai_7d: Record<string, number>;
  pillars: Record<string, number>;
  levels: Record<string, number>;
  daily: { day: string; signups: number; completed: number }[];
};
export const getOverview = () => load<Overview>("admin_overview");

/** How many books people have added themselves: counts only, never a title. Null before its database file is run. */
export async function getBooksCount(): Promise<{ books: number; people: number; new_7d: number } | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_books_count");
  return error || !data ? null : (data as { books: number; people: number; new_7d: number });
}

export type Analytics = {
  week_start: string;
  active_7d: number;
  active_prev_7d: number;
  active_28d: number;
  /** Onboarded people with a running challenge and nothing done in 14 days. */
  quiet: number;
  weekly: { week: string; active: number; signups: number; verified: number; days_each: number }[];
  /** Newest sign-up week first. kept[k] = people from that week who were active k weeks later. */
  cohorts: { week: string; size: number; kept: number[] }[];
  funnel: { signed_up: number; onboarded: number; started: number; logged: number; verified: number; squad: number };
  hours_to_onboard: number | null;
  hours_to_first_log: number | null;
};
/** Null when this part of the database has not been set up yet. */
export async function getAnalytics(): Promise<Analytics | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_analytics");
  if (error || !data) return null;
  return data as Analytics;
}

type Share = { of: number; n: number };
/** People who started in the last eight weeks; each step counted over those for whom it was already possible. */
export type FirstWeek = { since: string; started: number; day1: number; day2: Share; three_days: Share; week2: Share; notes: { sent: number; followed: number } };
/** Null before the first-week database file is run. */
export async function getFirstWeek(): Promise<FirstWeek | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_first_week");
  if (error || !data) return null;
  return data as FirstWeek;
}

export type FeedbackRow = { id: string; user_id: string; name: string; message: string; page: string | null; locale: string | null; status: "open" | "done"; created_at: string; open_count: number; /** Absent before the answering database file is run. */ reply?: string | null; replied_at?: string | null };
/** Null before the feedback database file is run. */
export async function getFeedback(status: "open" | "done"): Promise<FeedbackRow[] | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_feedback", { p_status: status });
  if (error) return null;
  return (data ?? []) as FeedbackRow[];
}

export const USER_FILTERS = ["all", "reported", "suspended", "admins", "not_onboarded"] as const;
export type UserFilter = (typeof USER_FILTERS)[number];
export type AdminUserRow = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  level: number;
  xp: number;
  frame: number;
  created_at: string;
  onboarded: boolean;
  suspended_at: string | null;
  email: string | null;
  is_admin: boolean;
  squad: string | null;
  open_reports: number;
  last_active: string | null;
};
export const USERS_PAGE = 25;
export const getUsers = (query: string, filter: UserFilter, page: number) =>
  load<{ total: number; rows: AdminUserRow[] }>("admin_users", { p_query: query, p_filter: filter, p_limit: USERS_PAGE, p_offset: (page - 1) * USERS_PAGE });

export type AdminUser = Omit<AdminUserRow, "squad" | "open_reports"> & {
  suspended_reason: string | null;
  is_self: boolean;
  squad: { name: string; role: string; joined_at: string } | null;
  challenges: Record<string, number>;
  badges: number;
  posts: number;
  templates: number;
  reports_filed: number;
  reports_about: { id: string; target_type: string; reason: string; excerpt: string | null; status: string; resolution: string | null; created_at: string }[];
  history: { id: string; action: string; detail: string; created_at: string; admin: string | null }[];
};
export const getUser = (id: string) => load<AdminUser | null>("admin_user", { p_user: id });

export type AdminReport = {
  id: string;
  target_type: "post" | "comment" | "message" | "member" | "template" | "community_post" | "community_comment" | "profile";
  reason: string;
  excerpt: string | null;
  status: "open" | "resolved";
  resolution: "removed" | "dismissed" | null;
  created_at: string;
  resolved_at: string | null;
  squad: string;
  reporter: string | null;
  target_user_id: string | null;
  target_user: string | null;
  needs_platform: boolean;
  stale: boolean;
};
export const getReports = (status: "open" | "resolved") => load<AdminReport[]>("admin_reports", { p_status: status });

export type AdminTemplate = {
  id: string;
  title: string;
  description: string;
  pillars: string[];
  difficulty: number;
  cadence: string;
  target_value: number;
  unit: string;
  duration_days: number;
  proof_type: string;
  verification_level: string;
  xp_reward: number;
  min_level: number;
  tag: string | null;
  retired_at: string | null;
  official: boolean;
  author_id: string | null;
  author: string | null;
  squad: string | null;
  uses: number;
  open_reports: number;
};
export const getAdminTemplates = async () => (await load<AdminTemplate[]>("admin_templates")).map((t) => ({ ...t, target_value: Number(t.target_value) }));

export type AdminSquad = { id: string; name: string; created_at: string; members: number; admins: number; posts_7d: number; messages_7d: number; missions: number; open_reports: number };
export const getSquads = () => load<AdminSquad[]>("admin_squads");

export type AdminLogEntry = { id: string; action: string; target_type: string | null; target_id: string | null; detail: string; created_at: string; admin: string | null; target_name: string | null };
export const getAdminLog = (limit = 50) => load<AdminLogEntry[]>("admin_log", { p_limit: limit });

export type AdminIntegrations = { connections: Record<string, number>; needs_reconnect: number; imported_7d: number; logged_7d: number };
export const getAdminIntegrations = () => load<AdminIntegrations>("admin_integrations");

export const ACTION_LABELS: Record<string, string> = {
  onboarding_reminder: "Sent an onboarding reminder",
  email_edited: "Edited an email",
  email_reset: "Reset an email to the built-in text",
  suspend: "Suspended an account",
  unsuspend: "Lifted a suspension",
  grant_admin: "Gave admin access",
  revoke_admin: "Removed admin access",
  report_removed: "Removed reported content",
  report_dismissed: "Dismissed a report",
  template_created: "Created a template",
  template_edited: "Edited a template",
  template_retired: "Retired a template",
  template_restored: "Restored a template",
  template_removed: "Removed a member's template",
  announcement: "Sent an announcement",
  ai_provider: "Changed the AI provider",
  community_hide: "Removed a profile from the community",
  community_unhide: "Restored a profile to the community",
  payment_approved: "Approved a payment",
  payment_rejected: "Rejected a payment receipt",
  payment_voided: "Voided a payment",
  premium_set: "Set premium by hand",
  premium_ended: "Ended premium by hand",
  plan_created: "Created a premium plan",
  pay_method_created: "Added a way to pay",
  pay_method_edited: "Edited a way to pay",
  pay_method_deleted: "Removed a way to pay",
  plan_edited: "Edited a premium plan",
  plan_deactivated: "Deactivated a premium plan",
  premium_on: "Switched subscriptions on",
  premium_off: "Switched subscriptions off",
  premium_settings: "Changed the premium settings",
};

// ───────────────────────────── Premium (manual payments) ─────────────────────────────
export const PAYMENT_STATUSES = ["pending", "approved", "rejected", "voided"] as const;
export type AdminPaymentStatus = (typeof PAYMENT_STATUSES)[number];
export type AdminPayment = {
  id: string;
  number: number;
  user_id: string;
  plan_name: string;
  months: number;
  amount: number;
  currency: string;
  reference: string;
  receipt_path: string;
  note: string | null;
  status: AdminPaymentStatus;
  reason: string | null;
  period_start: string | null;
  period_end: string | null;
  decided_at: string | null;
  created_at: string;
  display_name: string | null;
  username: string | null;
  decided_by_name: string | null;
  /** The member's premium end date, if they have one, and whether it is still ahead. */
  until: string | null;
  premium_now: boolean;
  /** A link to the receipt that works for ten minutes, made with the admin's own session. */
  receipt_url: string | null;
};
/** The payments in one state, each with a short-lived link to its receipt. Null before the premium database file is run. */
export async function getAdminPayments(status: AdminPaymentStatus): Promise<AdminPayment[] | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_payments", { p_status: status });
  if (error || !Array.isArray(data)) return null;
  const rows = data as Omit<AdminPayment, "receipt_url" | "premium_now">[];
  const now = Date.now();
  const urls = new Map<string, string>();
  const paths = rows.map((r) => r.receipt_path).filter(Boolean);
  if (paths.length) {
    try {
      const { data: signed } = await supabase.storage.from("receipts").createSignedUrls(paths, 600);
      for (const s of signed ?? []) if (s.path && s.signedUrl) urls.set(s.path, s.signedUrl);
    } catch {
      // No link: the page says the receipt could not be opened.
    }
  }
  return rows.map((r) => ({ ...r, amount: Number(r.amount), number: Number(r.number), premium_now: !!r.until && new Date(r.until).getTime() > now, receipt_url: urls.get(r.receipt_path) ?? null }));
}

export type AdminPlan = { id: string; name: string; months: number; price: number; currency: string; active: boolean; sort: number };
export type PremiumSettings = { enabled: boolean; instructions: string | null; whatsapp: string | null; updated_at: string | null; plans: AdminPlan[] };
/** Null before the premium database file is run. */
export async function getPremiumSettings(): Promise<PremiumSettings | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_premium_settings");
  if (error || !data) return null;
  const s = data as PremiumSettings;
  return { ...s, plans: (s.plans ?? []).map((p) => ({ ...p, price: Number(p.price) })) };
}

/** Every way to pay, in use or not. Empty before its database file is run. */
export async function getPayMethods(): Promise<{ ready: boolean; methods: PayMethod[] }> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.from("premium_pay_methods").select("id, kind, label, holder, number, note, active, sort").order("sort").order("created_at");
  return { ready: !error, methods: (data ?? []) as PayMethod[] };
}

/** Counts for the overview. Null before the premium database file is run. */
export async function getPremiumOverview(): Promise<{ pending: number; members: number; ending_14d: number } | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_premium_overview");
  return error || !data ? null : (data as { pending: number; members: number; ending_14d: number });
}

export function shortDate(iso: string | null): string {
  if (!iso) return "never";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export type CommunityState = { visibility: "private" | "squad" | "public"; hidden_at: string | null; hidden_reason: string | null; posts: number; followers: number };
export const getCommunityState = (userId: string) => load<CommunityState | null>("admin_community_state", { p_user: userId });

export type LaunchCheck = {
  migrations: { file: string; label: string; ok: boolean }[];
  seed: { levels: number; badges: number; templates: number };
  buckets: { id: string; ok: boolean }[];
  request_check: boolean;
  tables_without_rls: string[];
  visitor_table_access: string[];
  admins: number;
  people: number;
  job: { last: { ran_at: string; ok: boolean; trigger: "schedule" | "admin"; summary: Record<string, unknown> } | null; last_scheduled: string | null; runs_7d: number; failed_7d: number };
  email: { pending: number; sent_7d: number; failed_7d: number };
  push: { devices: number; pending: number; sent_7d: number };
  /** These two are absent until the comments-and-monitoring migration has run. */
  errors?: { open: number; new_24h: number };
  backup?: { last: { ran_at: string; ok: boolean; summary: Record<string, unknown> } | null; last_ok: string | null };
};

export type ErrorEvent = {
  id: string;
  source: "server" | "client";
  message: string;
  stack: string;
  path: string | null;
  digest: string | null;
  user_agent: string | null;
  count: number;
  first_seen: string;
  last_seen: string;
  resolved_at: string | null;
  last_user: string | null;
};
/** `null` when the monitoring migration has not been run on this database yet. */
export async function getAdminErrors(status: "open" | "resolved"): Promise<ErrorEvent[] | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_errors", { p_status: status });
  return error ? null : ((data ?? []) as ErrorEvent[]);
}
/** `null` when the launch migration has not been run on this database yet. */
export async function getLaunchCheck(): Promise<LaunchCheck | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("admin_launch_check");
  return error ? null : (data as LaunchCheck);
}

/** Onboarding reminder emails. Null until the database file for them has been run. */
async function loadOrNull<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc(fn, args);
  return error ? null : (data as T | null);
}
export type ReminderOverview = { waiting: number; can_send: number; reminded: number; finished_after: number; stopped: number; last_sent_at: string | null };
export type ReminderState = { onboarded: boolean; sent_count: number; last_sent_at: string | null; stopped: boolean; can_send: boolean };
export const getReminderOverview = () => loadOrNull<ReminderOverview>("admin_onboarding_reminders", {});
export const getReminderState = (userId: string) => loadOrNull<ReminderState>("admin_onboarding_reminders", { p_user: userId });

/** The wording admins saved for emails. Null until the database file for it has been run. */
export type SavedWording = { key: string; locale: string; subject: string; greeting: string; body: string; button: string; updated_at: string };
export const getEmailTemplates = () => loadOrNull<SavedWording[]>("admin_email_templates", {});
