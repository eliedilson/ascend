import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { DATA_COOKIE, isDataChoice, type DataSaver } from "./config";

/**
 * Whether this device should be sent as little as possible. The person's own choice wins;
 * without one, a phone that says "Save-Data: on" (its data saver is on) is believed.
 */
export const getDataSaver = cache(async (): Promise<DataSaver> => {
  const chosen = (await cookies()).get(DATA_COOKIE)?.value;
  if (isDataChoice(chosen)) return { low: chosen === "low", auto: false };
  const asked = ((await headers()).get("save-data") ?? "").toLowerCase() === "on";
  return { low: asked, auto: asked };
});
