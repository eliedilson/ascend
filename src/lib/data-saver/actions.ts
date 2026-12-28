"use server";

import { cookies } from "next/headers";
import { DATA_COOKIE } from "./config";

/** Remembers the choice on this device. The root layout reads it, so the next page already follows it. */
export async function setLowData(low: boolean): Promise<void> {
  (await cookies()).set(DATA_COOKIE, low ? "low" : "full", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
