"use server";

import { cookies } from "next/headers";
import { isTheme, THEME_COOKIE } from "./config";

/** Remembers the theme on this device. The root layout reads it, so the next page arrives already in that theme. */
export async function setTheme(theme: string): Promise<void> {
  if (!isTheme(theme)) return;
  (await cookies()).set(THEME_COOKIE, theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
