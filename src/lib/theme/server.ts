import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";
import { DEFAULT_THEME, isTheme, THEME_COOKIE, type Theme } from "./config";

/** The theme for this request: the person's choice if they made one, otherwise the default. */
export const getTheme = cache(async (): Promise<Theme> => {
  const chosen = (await cookies()).get(THEME_COOKIE)?.value;
  return isTheme(chosen) ? chosen : DEFAULT_THEME;
});
