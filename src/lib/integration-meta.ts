/** What each connected app is and what it feeds. Safe to import in the browser. */
export const APP_IDS = ["strava", "fitbit", "openlibrary"] as const;
export type AppId = (typeof APP_IDS)[number];

export const APPS: Record<AppId, { name: string; kind: "oauth" | "username"; reads: string; feeds: string; tags: string[]; color: string }> = {
  strava: {
    name: "Strava",
    kind: "oauth",
    reads: "Your activities: name, sport, date, moving time and distance. Nothing else, and ASCEND never posts to Strava.",
    feeds: "Workout challenges",
    tags: ["workout"],
    color: "var(--pillar-body)",
  },
  fitbit: {
    name: "Fitbit",
    kind: "oauth",
    reads: "Your logged exercises (name, date, duration, distance, steps) and your nightly sleep totals. No heart rate, weight or food.",
    feeds: "Workout and sleep challenges",
    tags: ["workout", "sleep"],
    color: "var(--pillar-body)",
  },
  openlibrary: {
    name: "Open Library",
    kind: "username",
    reads: "The titles and authors on your public “Already read” shelf, and the date you added each one.",
    feeds: "Reading challenges",
    tags: ["book"],
    color: "var(--pillar-mind)",
  },
};

export const isAppId = (v: unknown): v is AppId => (APP_IDS as readonly unknown[]).includes(v);
/** Apps that can log progress on a challenge with this "counts toward" category. */
export const appsForTag = (tag: string | null): AppId[] => APP_IDS.filter((id) => tag !== null && APPS[id].tags.includes(tag));
