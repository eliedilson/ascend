import "server-only";

import { cache } from "react";
import { getSession } from "./data";

/**
 * Squad invites inside the app. Everything is read through database functions; until the
 * database file 20270113000001_team_invites.sql has been run they do not exist, and each
 * loader answers null so the pages simply leave the feature out.
 */

/** The reason is the member's own words: 10 to 200 characters. */
export const INVITE_REASON_MIN = 10;
export const INVITE_REASON_MAX = 200;
export const SQUAD_MAX_MEMBERS = 15;

/** Codes PostgREST and Postgres answer with when a function or table is not there yet. */
export const INVITES_NOT_READY = ["PGRST202", "PGRST205", "42883", "42P01", "42703"];

export type ReceivedInvite = {
  id: string;
  squad_name: string;
  inviter_name: string;
  inviter_avatar: string | null;
  inviter_frame: number;
  inviter_level: number;
  reason: string;
  created_at: string;
  /** The person answered "Not now": still open, shown more quietly. */
  later: boolean;
};

/** "closed" is all a sender learns of an invite that was declined or ran out. */
export type SentInvite = { id: string; name: string; username: string; avatar_url: string | null; frame: number; created_at: string; state: "open" | "joined" | "closed" };
/** For a squad admin: open invites other members sent. */
export type TeamInvite = { id: string; inviter_name: string; name: string; created_at: string };

export type InviteOverview = {
  /** Null when the caller is not in a squad. */
  squad: { id: string; name: string; policy: "members" | "admins"; is_admin: boolean; can_invite: boolean; open: number; max_open: number; members: number } | null;
  received: ReceivedInvite[];
  sent: SentInvite[];
  team: TeamInvite[];
};

export type InviteCandidate = {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  frame: number;
  level: number;
  following: boolean;
  follows_me: boolean;
  in_squad: boolean;
  invited: boolean;
};

export type PreviewMember = { name: string; avatar_url: string | null; frame: number; level: number };
export type InviteDetail =
  | { state: "closed" }
  | {
      state: "open";
      id: string;
      reason: string;
      created_at: string;
      later: boolean;
      /** is_public: the inviter has a public profile that can be opened. */
      inviter: { id: string; name: string; username: string; avatar_url: string | null; frame: number; level: number; is_public: boolean };
      /** The name of the squad the caller is in now, if any: they can be in one at a time. */
      my_squad: string | null;
      squad: {
        name: string;
        description: string;
        member_count: number;
        max_members: number;
        full: boolean;
        members: PreviewMember[];
        check_ins_week: number;
        verified_week: number;
        /** Running challenges members marked "My squad" or "Public". A count, never titles. */
        shared_active: number;
        missions_active: number;
        /** Up to three titles of running squad missions; money-pillar missions are counted only. */
        missions: string[];
      };
    };

export type InviteSettings = { from: "anyone" | "following" | "no_one"; muted: { id: string; name: string; username: string }[] };
export type SquadWelcome = { invite_id: string; squad_name: string; inviter_name: string; challenges: { id: string; title: string }[] };

async function load<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    if (!INVITES_NOT_READY.includes(error.code ?? "")) console.error(`[invites] ${fn}:`, error.message);
    return null;
  }
  return data as T;
}

/** The caller's invites (received, sent, and for an admin the squad's). Null: not available on this site yet. */
export const getInviteOverview = cache(() => load<InviteOverview>("my_squad_invites"));

/** People the caller could invite: with no text, those they follow and who follow them. */
export const getInviteCandidates = (query = "") => load<InviteCandidate[]>("squad_invite_candidates", { p_query: query });

/** One invite sent to the caller, with the squad's summary. Null: not theirs, or not found. "not_ready": not available on this site yet. */
export async function getInviteDetail(id: string): Promise<InviteDetail | "not_ready" | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { supabase } = await getSession();
  const { data, error } = await supabase.rpc("squad_invite_detail", { p_invite: id });
  if (error) {
    if (INVITES_NOT_READY.includes(error.code ?? "")) return "not_ready";
    console.error("[invites] squad_invite_detail:", error.message);
    return null;
  }
  return (data ?? null) as InviteDetail | null;
}

export const getInviteSettings = () => load<InviteSettings>("my_invite_settings");

/** Set for someone who just joined through an invite and has not seen the welcome. */
export const getSquadWelcome = () => load<SquadWelcome>("squad_welcome");
