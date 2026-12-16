"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { CommunityComment } from "@/lib/community-data";
import { createClient } from "@/lib/supabase/server";

type Fail = { ok: false; error: string };
export type CommunityResult = { ok: true } | Fail;

const uuid = z.uuid();
const NOT_FOUND: Fail = { ok: false, error: "That was not found." };

/** The database enforces who may do what; its readable messages (P0001) are passed through. */
async function call(fn: string, args: Record<string, unknown>, fallback: string): Promise<CommunityResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { error } = await supabase.rpc(fn, args);
  if (error) {
    if (error.code === "P0001") {
      const text = error.message.trim();
      return { ok: false, error: text.charAt(0).toUpperCase() + text.slice(1) + (text.endsWith(".") ? "" : ".") };
    }
    return { ok: false, error: fallback };
  }
  revalidatePath("/community", "layout");
  return { ok: true };
}

export async function joinCommunity(join: boolean): Promise<CommunityResult> {
  const result = await call("join_community", { p_join: join }, "That could not be saved. Try again.");
  if (result.ok) {
    revalidatePath("/profile");
    revalidatePath("/challenges");
  }
  return result;
}

export async function postUpdate(body: string): Promise<CommunityResult> {
  const text = z.string().trim().min(3, "Write at least 3 characters.").max(500, "Keep it under 500 characters.").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0].message };
  return call("community_post", { p_body: text.data }, "Your update could not be posted. Try again.");
}

export async function deleteUpdate(id: string): Promise<CommunityResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  return call("delete_community_post", { p_post: id }, "The post could not be deleted. Try again.");
}

export async function toggleRespect(id: string): Promise<CommunityResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  return call("toggle_community_respect", { p_post: id }, "That could not be saved. Try again.");
}

/** Comments are loaded when a person opens them, not with the feed. */
export async function loadComments(postId: string): Promise<{ ok: true; comments: CommunityComment[] } | Fail> {
  if (!uuid.safeParse(postId).success) return NOT_FOUND;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Your session has expired. Sign in again." };
  const { data, error } = await supabase.rpc("community_comments_of", { p_post: postId });
  if (error) return { ok: false, error: error.code === "P0001" ? "That post was not found." : "The comments could not be loaded. Try again." };
  return { ok: true, comments: (data ?? []) as CommunityComment[] };
}

export async function addComment(postId: string, body: string): Promise<CommunityResult> {
  if (!uuid.safeParse(postId).success) return NOT_FOUND;
  const text = z.string().trim().min(1, "Write something first.").max(500, "Keep it under 500 characters.").safeParse(body);
  if (!text.success) return { ok: false, error: text.error.issues[0].message };
  return call("community_comment", { p_post: postId, p_body: text.data }, "Your comment could not be posted. Try again.");
}

export async function deleteComment(id: string): Promise<CommunityResult> {
  if (!uuid.safeParse(id).success) return NOT_FOUND;
  return call("delete_community_comment", { p_comment: id }, "The comment could not be deleted. Try again.");
}

export async function setFollow(userId: string, follow: boolean): Promise<CommunityResult> {
  if (!uuid.safeParse(userId).success) return NOT_FOUND;
  return call("set_follow", { p_user: userId, p_follow: follow }, "That could not be saved. Try again.");
}

const reportInput = z.object({
  type: z.enum(["community_post", "community_comment", "profile", "template"]),
  id: z.uuid(),
  reason: z.string().trim().min(5, "Say briefly what is wrong (at least 5 characters).").max(500),
});

/** Reports about public content go to the ASCEND admins. */
export async function reportPublic(input: unknown): Promise<CommunityResult> {
  const parsed = reportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  return call("report_public", { p_type: parsed.data.type, p_id: parsed.data.id, p_reason: parsed.data.reason }, "Your report could not be sent. Try again.");
}

export async function setTemplateScope(templateId: string, scope: "squad" | "public"): Promise<CommunityResult> {
  if (!uuid.safeParse(templateId).success) return NOT_FOUND;
  const result = await call("set_template_scope", { p_template: templateId, p_scope: scope }, "That could not be saved. Try again.");
  if (result.ok) revalidatePath("/challenges", "layout");
  return result;
}
