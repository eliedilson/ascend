/**
 * Profile frames. Reaching a level unlocks that level's frame; a person can wear any frame
 * up to their level. The database enforces this (profiles.frame ≤ profiles.level).
 */
export type Frame = { level: number; name: string; /** CSS for the ring around the avatar. */ ring: string; double?: boolean };

/** One quiet ladder: greys, then the app's blue, then white, then gold. No frame mixes hues. */
export const FRAMES: Frame[] = [
  { level: 1, name: "Plain", ring: "var(--border-strong)" },
  { level: 2, name: "Slate", ring: "#64748b" },
  { level: 3, name: "Steel", ring: "#94a3b8" },
  { level: 4, name: "Silver", ring: "#cbd5e1" },
  { level: 5, name: "Azure", ring: "var(--primary)" },
  { level: 6, name: "Cobalt", ring: "var(--primary)", double: true },
  { level: 7, name: "Ice", ring: "#f1f5f9" },
  { level: 8, name: "Gold", ring: "#d4a94a" },
  { level: 9, name: "Legacy", ring: "#f1f5f9", double: true },
  { level: 10, name: "Ascended", ring: "#d4a94a", double: true },
];

export function frameOf(level: number | null | undefined): Frame {
  return FRAMES.find((f) => f.level === level) ?? FRAMES[0];
}
