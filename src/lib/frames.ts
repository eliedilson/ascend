/**
 * Profile frames. Reaching a level unlocks that level's frame; a person can wear any frame
 * up to their level. The database enforces this (profiles.frame ≤ profiles.level).
 */
export type Frame = { level: number; name: string; /** CSS for the ring around the avatar. */ ring: string; double?: boolean };

/** One quiet ladder: greys, then the app's blue, then white, then gold. No frame mixes hues. The colours live in globals.css, once per theme. */
export const FRAMES: Frame[] = [
  { level: 1, name: "Plain", ring: "var(--border-strong)" },
  { level: 2, name: "Slate", ring: "var(--frame-slate)" },
  { level: 3, name: "Steel", ring: "var(--frame-steel)" },
  { level: 4, name: "Silver", ring: "var(--frame-silver)" },
  { level: 5, name: "Azure", ring: "var(--primary)" },
  { level: 6, name: "Cobalt", ring: "var(--primary)", double: true },
  { level: 7, name: "Ice", ring: "var(--frame-ice)" },
  { level: 8, name: "Gold", ring: "var(--frame-gold)" },
  { level: 9, name: "Legacy", ring: "var(--frame-ice)", double: true },
  { level: 10, name: "Ascended", ring: "var(--frame-gold)", double: true },
];

export function frameOf(level: number | null | undefined): Frame {
  return FRAMES.find((f) => f.level === level) ?? FRAMES[0];
}
