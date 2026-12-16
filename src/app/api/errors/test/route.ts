import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Lets an admin prove that error monitoring works on this deployment: it fails on
 * purpose, the same way a real bug would, so the failure travels the real path.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_platform_admin");
  if (isAdmin !== true) return new NextResponse(null, { status: 404 });
  throw new Error("Test error sent by an admin from the Errors page");
}
