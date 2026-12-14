import { PILLARS, type Pillar } from "./pillars";

export type Level = {
  level: number;
  title: string;
  xp_required: number;
  min_pillar_score: number;
};

export type PillarScores = Record<Pillar, number>;

export type LevelState = {
  current: Level;
  next: Level | null;
  /** 0–1 progress through the XP needed for the next level. */
  xpProgress: number;
  xpToNext: number;
  /** Pillars below the next level's minimum score (the balance rule). */
  blockingPillars: Pillar[];
  /** True when XP is sufficient but at least one pillar holds the level-up back. */
  blockedByBalance: boolean;
};

export function emptyScores(): PillarScores {
  return { wealth: 0, body: 0, mind: 0, spirit: 0, heart: 0, freedom: 0 };
}

export function levelState(levels: Level[], currentLevel: number, xp: number, scores: PillarScores): LevelState {
  const ordered = [...levels].sort((a, b) => a.level - b.level);
  const current = ordered.find((l) => l.level === currentLevel) ?? ordered[0];
  const next = ordered.find((l) => l.level === current.level + 1) ?? null;

  if (!next) {
    return { current, next: null, xpProgress: 1, xpToNext: 0, blockingPillars: [], blockedByBalance: false };
  }

  const span = Math.max(1, next.xp_required - current.xp_required);
  const xpProgress = Math.min(1, Math.max(0, (xp - current.xp_required) / span));
  const blockingPillars = PILLARS.filter((p) => scores[p] < next.min_pillar_score);

  return {
    current,
    next,
    xpProgress,
    xpToNext: Math.max(0, next.xp_required - xp),
    blockingPillars,
    blockedByBalance: xp >= next.xp_required && blockingPillars.length > 0,
  };
}

export function weakestPillar(scores: PillarScores): Pillar {
  return PILLARS.reduce((lowest, p) => (scores[p] < scores[lowest] ? p : lowest), PILLARS[0]);
}
