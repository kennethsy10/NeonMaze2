import {
  HEROES, STARTERS, CAPES, GADGETS, POWERUPS, PUSHER_TIERS, pusherTier, levelNumber, xpForLevel,
  type CapeId, type GadgetId, type HeroId, type PowerUpId, type WeaponId,
} from './data';

export type DifficultyId = 'cadet' | 'cyber' | 'overdrive';
export type RunStatus = 'playing' | 'victory' | 'defeat' | 'interrupted';
export interface RunProgress {
  runId: string;
  sector: number;
  hero: HeroId;
  difficulty: DifficultyId;
  status: RunStatus;
  victory: boolean;
  score: number;
  coinsCollected: number;
  pelletsEaten: number;
  ghostsEaten: number;
  gemsEaten: number;
  capsulesEaten: number;
}
export interface ScoreEntry {
  runId: string; score: number; sector: number; date: string; hero: HeroId;
  difficulty: DifficultyId; status: RunStatus;
}
interface RunReceipt {
  id: string; coins: number; xp: number; rankAtStart: number; highScoreAtStart: number;
  unlocked: number | null; counted: boolean; finalized: boolean;
}
export interface SaveData {
  version: 2;
  coins: number;
  xp: number;
  level: number;             // Runner XP rank, separate from the campaign level.
  highScore: number;
  currentLevel: number;      // Highest unlocked campaign level, never capped at five.
  selectedLevel: number;     // Resume this level after logging in again.
  completed: number[];
  runs: number;
  muted: boolean;
  difficulty: DifficultyId;
  heroId: HeroId;
  weaponId: WeaponId;
  pusherLevel: number;
  capeId: CapeId | null;
  gadgetId: GadgetId | null;
  ownedHeroes: HeroId[];
  ownedWeapons: WeaponId[];
  ownedCapes: CapeId[];
  ownedGadgets: GadgetId[];
  powerups: Record<PowerUpId, number>;
  scores: ScoreEntry[];
  receipts: RunReceipt[];
  savedAt: number;
}

export const DEFAULT_SAVE: SaveData = {
  version: 2, coins: 200, xp: 0, level: 1, highScore: 0, currentLevel: 1, selectedLevel: 1,
  completed: [], runs: 0, muted: false, difficulty: 'cyber', heroId: 'ninja',
  weaponId: 'pusher', pusherLevel: 1, capeId: null, gadgetId: null,
  ownedHeroes: STARTERS.map(hero => hero.id), ownedWeapons: ['pusher'], ownedCapes: [], ownedGadgets: [],
  powerups: { sonic: 1, aegis: 0, magnet: 0, pulse: 0, chrono: 0, aero: 0, nova: 1 },
  scores: [], receipts: [], savedAt: 0,
};
const integer = (v: unknown, fallback = 0) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;
export const difficultyId = (v: unknown): DifficultyId => v === 'cadet' || v === 'overdrive' ? v : 'cyber';
const owned = <V extends string>(value: unknown, catalog: { id: V; cost: number }[]): V[] =>
  catalog.filter(item => item.cost === 0 || Array.isArray(value) && value.includes(item.id)).map(item => item.id);

/** Upgrade old accounts in place, including refunding removed vehicle purchases exactly once. */
export function sanitizeSave(raw: unknown): SaveData {
  const p = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const completed = [...new Set((Array.isArray(p.completed) ? p.completed : []).filter((v): v is number => Number.isSafeInteger(v) && v > 0))].sort((a,b) => a-b);
  const currentLevel = Math.max(1, integer(p.currentLevel), integer(p.bestSector), (completed[completed.length - 1] ?? 0) + 1);
  const refundCosts: Record<string, number> = { hoverbike: 400, interceptor: 650, skystriker: 900, warrig: 1100 };
  const refund = p.version === 2 ? 0 : [...new Set(Array.isArray(p.ownedVehicles) ? p.ownedVehicles : [])]
    .reduce<number>((total, id) => total + (typeof id === 'string' ? refundCosts[id] ?? 0 : 0), 0);
  const heroes = owned(p.ownedHeroes, HEROES);
  // Convert the old weapon investment into Pusher"r upgrades; return any unspent credit once.
  const oldWeaponCosts: Record<string, number> = { blaster: 200, dual: 350, railgun: 600, scythe: 800 };
  let weaponCredit = typeof p.pusherLevel === 'number' ? 0 : [...new Set(Array.isArray(p.ownedWeapons) ? p.ownedWeapons : [])]
    .reduce<number>((sum, id) => sum + (typeof id === 'string' ? oldWeaponCosts[id] ?? 0 : 0), 0);
  let pusherLevel = pusherTier(p.pusherLevel).level;
  if (typeof p.pusherLevel !== 'number') {
    for (const tier of PUSHER_TIERS.slice(1)) {
      if (weaponCredit < tier.cost) break;
      weaponCredit -= tier.cost; pusherLevel = tier.level;
    }
  }
  const capes = owned(p.ownedCapes, CAPES);
  const gadgets = owned(p.ownedGadgets, GADGETS);
  const scores: ScoreEntry[] = (Array.isArray(p.scores) ? p.scores : []).filter(s => s && typeof s === 'object').map((s, index) => ({
    runId: typeof s.runId === 'string' ? s.runId : `legacy-${index}`,
    score: integer(s.score), sector: levelNumber(s.sector),
    date: typeof s.date === 'string' && Number.isFinite(Date.parse(s.date)) ? s.date : new Date(0).toISOString(),
    hero: HEROES.find(h => h.id === s.hero)?.id ?? 'ninja', difficulty: difficultyId(s.difficulty),
    status: ['playing','victory','defeat','interrupted'].includes(s.status) ? s.status : 'defeat',
  })).sort((a,b) => b.score-a.score).slice(0,20);
  return {
    ...DEFAULT_SAVE, version: 2,
    coins: integer(p.coins, 200) + refund + weaponCredit, xp: integer(p.xp), level: Math.max(1, integer(p.level, 1)),
    highScore: Math.max(integer(p.highScore), ...scores.map(s => s.score)),
    currentLevel, selectedLevel: Math.min(currentLevel, Math.max(1, integer(p.selectedLevel, currentLevel))),
    completed, runs: integer(p.runs), muted: p.muted === true, difficulty: difficultyId(p.difficulty),
    heroId: heroes.includes(p.heroId as HeroId) ? p.heroId as HeroId : 'ninja',
    weaponId: 'pusher', pusherLevel,
    capeId: capes.includes(p.capeId as CapeId) ? p.capeId as CapeId : null,
    gadgetId: gadgets.includes(p.gadgetId as GadgetId) ? p.gadgetId as GadgetId : null,
    ownedHeroes: heroes, ownedWeapons: ['pusher'], ownedCapes: capes, ownedGadgets: gadgets,
    powerups: Object.fromEntries(POWERUPS.map(def => [def.id, Math.min(3, integer((p.powerups as Record<string, unknown> | undefined)?.[def.id], DEFAULT_SAVE.powerups[def.id]))])) as Record<PowerUpId, number>,
    scores,
    receipts: (Array.isArray(p.receipts) ? p.receipts : []).filter(r => r && typeof r.id === 'string'
      && Number.isFinite(r.coins) && Number.isFinite(r.xp) && Number.isFinite(r.rankAtStart) && Number.isFinite(r.highScoreAtStart)).slice(-40),
    savedAt: integer(p.savedAt),
  };
}

export interface RunResult extends RunProgress {
  xpGained: number; levelUps: number; newLevel: number; newHighScore: boolean; sectorUnlocked: number | null;
}
const xpEarned = (r: RunProgress) => r.pelletsEaten * 2 + r.gemsEaten * 30 + r.ghostsEaten * 40
  + r.capsulesEaten * 15 + (r.victory ? 150 : 0) + Math.floor(r.score / 600);

/** Checkpoints are cumulative. Receipts make repeated pause/unload/result writes idempotent. */
export function applyRunProgress(save: SaveData, r: RunProgress): { save: SaveData; result: RunResult } {
  const prior = save.receipts.find(entry => entry.id === r.runId);
  const receipt: RunReceipt = { ...(prior ?? {
    id: r.runId, coins: 0, xp: 0, rankAtStart: save.level, highScoreAtStart: save.highScore,
    unlocked: null, counted: false, finalized: false,
  }) };
  const totalXp = Math.max(receipt.xp, xpEarned(r));
  const coins = Math.max(receipt.coins, r.coinsCollected);
  let xp = save.xp + (prior?.finalized ? 0 : totalXp - receipt.xp), rank = save.level;
  while (xp >= xpForLevel(rank)) { xp -= xpForLevel(rank); rank++; }
  const meaningful = r.score > 0 || r.coinsCollected > 0 || r.status !== 'playing';
  let currentLevel = save.currentLevel;
  if (r.victory && !receipt.finalized && r.sector >= currentLevel) {
    currentLevel = r.sector + 1; receipt.unlocked = currentLevel;
  }
  const entry: ScoreEntry = {
    runId: r.runId, score: r.score, sector: r.sector, hero: r.hero, difficulty: r.difficulty,
    date: new Date().toISOString(), status: r.status,
  };
  const next: SaveData = receipt.finalized ? save : {
    ...save, coins: save.coins + coins - receipt.coins, xp, level: rank,
    highScore: Math.max(save.highScore, r.score), currentLevel,
    selectedLevel: currentLevel > save.currentLevel ? currentLevel : save.selectedLevel,
    completed: r.victory && !save.completed.includes(r.sector) ? [...save.completed, r.sector].sort((a,b) => a-b) : save.completed,
    runs: save.runs + (meaningful && !receipt.counted ? 1 : 0),
    scores: meaningful ? [...save.scores.filter(s => s.runId !== r.runId), entry].sort((a,b) => b.score - a.score).slice(0,20) : save.scores,
    savedAt: Date.now(),
  };
  receipt.coins = coins; receipt.xp = totalXp; receipt.counted ||= meaningful; receipt.finalized ||= r.status !== 'playing';
  const updated = prior?.finalized ? next : { ...next, receipts: [...save.receipts.filter(e => e.id !== r.runId), receipt].slice(-40) };
  return {
    save: updated,
    result: { ...r, xpGained: totalXp, levelUps: rank - receipt.rankAtStart, newLevel: rank,
      newHighScore: r.score > receipt.highScoreAtStart, sectorUnlocked: receipt.unlocked },
  };
}
