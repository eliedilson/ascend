export const THEMES = ["light", "dark", "system"] as const;
export type Theme = (typeof THEMES)[number];
/** The look ASCEND has always had, kept for anyone who has not chosen. */
export const DEFAULT_THEME: Theme = "dark";
export const THEME_COOKIE = "ascend_theme";
/** English names; shown through t(). */
export const THEME_NAMES: Record<Theme, string> = { light: "Light", dark: "Dark", system: "System" };
/** The page background of each fixed theme, for the browser's own chrome. Keep in step with --bg in globals.css. */
export const THEME_BACKGROUND = { light: "#ffffff", dark: "#060a13" } as const;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (THEMES as readonly string[]).includes(value);
}
