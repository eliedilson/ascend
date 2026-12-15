/**
 * Profile frames. Reaching a level unlocks that level's frame; a person can wear any frame
 * up to their level. The database enforces this (profiles.frame ≤ profiles.level).
 */
export type Frame = { level: number; name: string; /** CSS for the ring around the avatar. */ ring: string; double?: boolean };

export const FRAMES: Frame[] = [
  { level: 1, name: "Plain", ring: "var(--border-strong)" },
  { level: 2, name: "Ember", ring: "#c2410c" },
  { level: 3, name: "Steel", ring: "#94a3b8" },
  { level: 4, name: "Verdant", ring: "#22c55e" },
  { level: 5, name: "Azure", ring: "#3b82f6" },
  { level: 6, name: "Violet", ring: "#a855f7" },
  { level: 7, name: "Aurora", ring: "conic-gradient(from 140deg, #22d3ee, #a855f7, #22d3ee)" },
  { level: 8, name: "Gold", ring: "conic-gradient(from 30deg, #f59e0b, #fde68a, #b45309, #f59e0b)" },
  { level: 9, name: "Legacy", ring: "conic-gradient(from 0deg, #f8fafc, #94a3b8, #f8fafc, #64748b, #f8fafc)", double: true },
  { level: 10, name: "Ascended", ring: "conic-gradient(from 0deg, #f59e0b, #ef4444, #a855f7, #3b82f6, #22c55e, #f59e0b)", double: true },
];

export function frameOf(level: number | null | undefined): Frame {
  return FRAMES.find((f) => f.level === level) ?? FRAMES[0];
}
