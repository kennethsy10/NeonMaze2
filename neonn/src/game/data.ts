// ─────────────────────────────────────────────────────────────
// NEON MAZE: Cyber Pac-Protocol — static game data catalog
// ─────────────────────────────────────────────────────────────

export type HeroId = 'ninja' | 'cat' | 'firefox' | 'robot' | 'shadow' | 'bunny' | 'valkyrie' | 'ronin' | 'capymelon';
export type WeaponId = 'pusher';
export type CapeId = 'scarf' | 'flux' | 'shadowcloak' | 'celestial';
export type GadgetId = 'drone' | 'jetpack' | 'revive' | 'boots' | 'attractor';
export type PowerUpId = 'sonic' | 'aegis' | 'magnet' | 'pulse' | 'chrono' | 'aero' | 'nova';
export type GhostKindId = 'stalker' | 'interceptor' | 'flanker' | 'glitch' | 'wraith';

export const MELON_INTERVAL = 20;
export const MELON_COINS = 5;

export interface HeroDef {
  id: HeroId; name: string; title: string; cost: number;
  perkName: string; perkDesc: string;
  palette: { glow: string; trail: string };
  stats: { speed: number; power: number; tech: number };
}

export const HEROES: HeroDef[] = [
  { id: 'ninja', name: 'CYBER NINJA', title: 'Cyber Runner of Neo-Shibuya', cost: 0,
    perkName: 'SHADOW DASH', perkDesc: 'Balanced speed & agility. Dash carries +45% farther with fading afterimages.',
    palette: { glow: '#25dbff', trail: '#00f5d4' },
    stats: { speed: 62, power: 58, tech: 60 } },
  { id: 'cat', name: 'CAT RUNNER', title: 'Nine Lives in the Grid', cost: 300,
    perkName: 'CORNER STYLE', perkDesc: '+12% faster cornering & turn speed. Flow through intersections like current.',
    palette: { glow: '#ff68c3', trail: '#ff7ca6' },
    stats: { speed: 80, power: 42, tech: 55 } },
  { id: 'firefox', name: 'FIRE FOX', title: 'Ignition in the Wire', cost: 600,
    perkName: 'BLAZE SURGE', perkDesc: 'Blazing dash aura — dashing briefly stuns nearby drones.',
    palette: { glow: '#ff9d27', trail: '#f97316' },
    stats: { speed: 68, power: 64, tech: 58 } },
  { id: 'robot', name: 'CYBER ROBOT', title: 'Decommissioned No More', cost: 1000,
    perkName: 'KINETIC SHIELD', perkDesc: 'Starts every round with 1 extra Kinetic Shield hit.',
    palette: { glow: '#79f1ff', trail: '#7dd3fc' },
    stats: { speed: 52, power: 70, tech: 88 } },
  { id: 'shadow', name: 'SHADOW SPIRIT', title: 'Born in the Dead Zones', cost: 1500,
    perkName: 'DARK LUNAR', perkDesc: '+25% longer Overdrive Power Capsule duration.',
    palette: { glow: '#c658ff', trail: '#ac4bff' },
    stats: { speed: 64, power: 52, tech: 74 } },
  { id: 'bunny', name: 'BUNNY BOLT', title: 'Hyperkinetic Street Sprinter', cost: 2000,
    perkName: 'OVERCLOCK PAWS', perkDesc: 'Fastest base movement speed on the market — +18%.',
    palette: { glow: '#ffee45', trail: '#ff556f' },
    stats: { speed: 92, power: 35, tech: 48 } },
  { id: 'valkyrie', name: 'VALKYRIE MECH', title: 'Goddess of the Airspace', cost: 2800,
    perkName: 'COIN MAGNET', perkDesc: 'Built-in magnet vacuum — pulls nearby coins & pellets from 2 tiles away.',
    palette: { glow: '#ffe5a4', trail: '#fde68a' },
    stats: { speed: 60, power: 88, tech: 76 } },
  { id: 'ronin', name: 'RED RONIN', title: 'Last Samurai of Akihabara', cost: 3600,
    perkName: 'CRIMSON EDGE', perkDesc: '+25% bonus coins from every pickup & enemy chomp.',
    palette: { glow: '#ff444e', trail: '#ff2140' },
    stats: { speed: 63, power: 96, tech: 35 } },
  { id: 'capymelon', name: 'CapyMelon', title: 'The Watermelon Capybara', cost: 0,
    perkName: 'MELON MUNCH', perkDesc: `Earn ${MELON_COINS} bonus coins every ${MELON_INTERVAL} data pellets. Difficulty bonuses apply.`,
    palette: { glow: '#92ff68', trail: '#6bff8d' },
    stats: { speed: 58, power: 50, tech: 77 } },
];

export const STARTERS = HEROES.filter(hero => hero.cost === 0);
export const heroById = (id: string) => HEROES.find(hero => hero.id === id) ?? HEROES[0];

/* ── Difficulty protocols ───────────────────────────────────── */
export interface DifficultyDef {
  id: 'cadet' | 'cyber' | 'overdrive';
  name: string; tag: string; desc: string;
  ghostMul: number; coinMul: number; scoreMul: number; hearts: number;
  color: string;
}
export const DIFFICULTIES: DifficultyDef[] = [
  { id: 'cadet', name: 'CADET', tag: 'NORMAL', desc: 'Reduced drone hostility · 4 hull hearts', ghostMul: 0.92, coinMul: 1.0, scoreMul: 1.0, hearts: 4, color: '#38bdf8' },
  { id: 'cyber', name: 'CYBER', tag: 'HARD', desc: 'Standard resistance protocol · 3 hull hearts', ghostMul: 1.18, coinMul: 1.5, scoreMul: 1.5, hearts: 3, color: '#fee440' },
  { id: 'overdrive', name: 'OVERDRIVE', tag: 'NIGHTMARE', desc: 'Maximum hostility · 2 hull hearts · double credits', ghostMul: 1.38, coinMul: 2.0, scoreMul: 2.0, hearts: 2, color: '#f72585' },
];

/* The Pusher"r is the only weapon. Upgrades increase recoil distance, not lethality. */
export const PUSHER = {
  id: 'pusher' as const, name: 'Pusher"r', cost: 0,
  desc: 'A non-lethal repulsor. Fire forward to push ghosts away along open corridors.',
  cd: .65, range: 3, speed: 11, recovery: .22,
};
export const WEAPONS = [PUSHER];
export const PUSHER_TIERS = [
  { level: 1, pushTiles: 2, cost: 0 },
  { level: 2, pushTiles: 3, cost: 200 },
  { level: 3, pushTiles: 4, cost: 350 },
  { level: 4, pushTiles: 5, cost: 600 },
  { level: 5, pushTiles: 6, cost: 800 },
] as const;
export function pusherTier(value: unknown) {
  const level = typeof value === 'number' && Number.isSafeInteger(value) ? Math.max(1, Math.min(PUSHER_TIERS.length, value)) : 1;
  return PUSHER_TIERS[level - 1];
}

/* ── Capes / Trails ─────────────────────────────────────────── */
export interface CapeDef { id: CapeId; name: string; desc: string; cost: number; speedMul: number; dashMul: number; spectral: boolean; rainbow: boolean; }
export const CAPES: CapeDef[] = [
  { id: 'scarf', name: 'HOLO-RUNNER SCARF', desc: '+6% move speed. Light-weave ribbon that never stops flowing.', cost: 180, speedMul: 1.06, dashMul: 1, spectral: false, rainbow: false },
  { id: 'flux', name: 'NEON FLUX CAPE', desc: '+30% dash distance. Unstable cape woven from live current.', cost: 260, speedMul: 1.0, dashMul: 1.3, spectral: false, rainbow: false },
  { id: 'shadowcloak', name: 'SHADOW VOID CLOAK', desc: 'After Overdrive ends, drones lose your signal for 1.4s.', cost: 380, speedMul: 1.0, dashMul: 1.0, spectral: true, rainbow: false },
  { id: 'celestial', name: 'CELESTIAL QUANTUM WINGS', desc: '+9% speed, +1 heart capacity while equipped. Prism trail.', cost: 550, speedMul: 1.09, dashMul: 1.1, spectral: false, rainbow: true },
];

/* ── Companion gadgets ──────────────────────────────────────── */
export interface GadgetDef { id: GadgetId; name: string; desc: string; cost: number; }
export const GADGETS: GadgetDef[] = [
  { id: 'drone', name: 'TACTICAL COMBAT DRONE', desc: 'Orbits you and auto-fires stun bolts at nearby drones every 3s.', cost: 300 },
  { id: 'jetpack', name: 'QUANTUM JETPACK', desc: 'Micro-thrusters make you immune to glitch hazard tiles.', cost: 250 },
  { id: 'revive', name: 'NANO-MED REVIVE CORE', desc: 'Once per run: cheat death, restore 1 heart + emerald heal burst.', cost: 450 },
  { id: 'boots', name: 'HYPER SPRINT BOOTS', desc: '+18% move speed and cyan afterimage trails while sprinting.', cost: 200 },
  { id: 'attractor', name: 'GRAVITON ATTRACTOR CORE', desc: 'Vacuums every data pellet, coin & gem within a 2.6-tile radius.', cost: 380 },
];

/* ── Upgradeable power-ups (Tech Lab) ───────────────────────── */
export interface PowerUpDef { id: PowerUpId; name: string; desc: (lvl: number) => string; baseCost: number; color: string; }
export const POWERUPS: PowerUpDef[] = [
  { id: 'sonic', name: 'SONIC TURBO', desc: (l) => `Overclock: +45% speed for ${(3 + l * 1.5).toFixed(1)}s.`, baseCost: 120, color: '#00f5d4' },
  { id: 'aegis', name: 'PLASMA AEGIS', desc: (l) => `Deploy a ${l >= 3 ? '2-hit' : '1-hit'} shield for ${6 + l * 2}s.`, baseCost: 140, color: '#38bdf8' },
  { id: 'magnet', name: 'FLUX MAGNET', desc: (l) => `Vacuum radius ${(2 + l).toFixed(1)} tiles for ${6 + l * 2}s.`, baseCost: 130, color: '#f472b6' },
  { id: 'pulse', name: 'PULSE CANNON', desc: (l) => `Next Pusher"r attack repels ghosts in a ${2 + l}-tile radius with extra push distance.`, baseCost: 160, color: '#fee440' },
  { id: 'chrono', name: 'CHRONO WARP', desc: (l) => `Drones slowed 50% for ${3.5 + l * 1.5}s.`, baseCost: 180, color: '#a78bfa' },
  { id: 'aero', name: 'AERO THRUSTER', desc: (l) => `Dash instantly recharged + speed boost for ${3 + l}s.`, baseCost: 110, color: '#7dd3fc' },
  { id: 'nova', name: 'QUANTUM NOVA', desc: (l) => `Invulnerable + 2× score for ${4 + l * 1.5}s. Chomp anything.`, baseCost: 220, color: '#f72585' },
];
export const powerUpCost = (def: PowerUpDef, targetLevel: number) =>
  Math.round(def.baseCost * (1 + (targetLevel - 1) * 0.8));

/* Five atmospheres, not a five-level limit. Every level gets its own maze seed. */
export type SectorMod = 'express' | 'lasers' | 'teleport' | null;
export interface BossDef {
  name: string; color: string; pattern: 'aimed' | 'fan' | 'radial';
  title: string; hp: number; tier: number;
}
export interface SectorDef {
  id: number; name: string; sub: string; tagline: string;
  wall: string; wallHi: string; crack: string; fogA: string; fogB: string; accent: string;
  ghostSpeed: number;        // absolute tiles/sec before difficulty multiplier
  ghostKinds: GhostKindId[];
  overdrive: number;         // capsule duration in seconds
  mod: SectorMod;
  reward: number;            // base clear bonus (coins × difficulty multiplier)
  boss: BossDef | null;
  rewardMul: number;
}

const BIOMES = [
  { name: 'NEON METROPOLIS', wall: '#0e2a4a', wallHi: '#00f5d4', crack: '#38bdf8', fogA: '#0a1030', fogB: '#090a15', accent: '#00f5d4', mod: null },
  { name: 'DATA HIGHWAY', wall: '#3a1c06', wallHi: '#fb923c', crack: '#fee440', fogA: '#241003', fogB: '#090a15', accent: '#fb923c', mod: 'express' },
  { name: 'MAGMA REACTOR', wall: '#3d0d0d', wallHi: '#ef4444', crack: '#fb923c', fogA: '#260606', fogB: '#090a15', accent: '#ff6b35', mod: 'lasers' },
  { name: 'ORBITAL SPIRE', wall: '#1e1440', wallHi: '#818cf8', crack: '#c084fc', fogA: '#120a33', fogB: '#090a15', accent: '#a5b4fc', mod: 'teleport' },
  { name: 'QUANTUM VOID', wall: '#2a0a33', wallHi: '#c026d3', crack: '#f0abfc', fogA: '#1c0526', fogB: '#090a15', accent: '#e879f9', mod: null },
] as const;

const BOSSES = [
  { name: 'GLITCH OVERLORD', color: '#e879f9', pattern: 'aimed', title: 'Homing orbs / corrupted tiles' },
  { name: 'REACTOR HYDRA', color: '#ff9349', pattern: 'fan', title: 'Triple plasma volleys / thermal traps' },
  { name: 'VOID REAPER', color: '#9a9cff', pattern: 'radial', title: 'Radial bursts / quantum traps' },
] as const;

export const levelNumber = (value: number) => Number.isSafeInteger(value) && value > 0 ? value : 1;
export const formatLevel = (value: number) => String(value).padStart(2, '0');
export const isBossLevel = (value: number) => levelNumber(value) % 10 === 0;
export const nextBossLevel = (value: number) => Math.ceil(levelNumber(value) / 10) * 10;

export function getLevel(value: number): SectorDef {
  const id = levelNumber(value);
  const biome = BIOMES[(id - 1) % BIOMES.length];
  const tier = Math.floor(id / 10);
  const boss: BossDef | null = isBossLevel(id)
    ? { ...BOSSES[(tier - 1) % BOSSES.length], tier, hp: Math.min(30, 6 + tier * 2) }
    : null;
  const ghostKinds: GhostKindId[] = ['stalker', 'interceptor', 'flanker'];
  if (id >= 3) ghostKinds.push('glitch');
  if (id >= 7) ghostKinds.push('wraith');
  if (id >= 25 && !boss) ghostKinds.push('stalker');
  const mod = boss ? null : biome.mod;
  const effects = mod === 'lasers' ? 'Cycling laser shortcuts' : mod === 'teleport' ? 'Linked warp pads' : mod === 'express' ? 'Express corridors' : 'New circuit pathways';
  return {
    ...biome, id, sub: `LEVEL ${formatLevel(id)}`, mod,
    accent: boss?.color ?? biome.accent,
    ghostSpeed: 3.05 + 2.1 * (1 - Math.exp(-(id - 1) / 35)),
    ghostKinds,
    overdrive: Math.max(4.5, 8 - Math.log2(id) * .62),
    reward: 140 + id * 22 + (boss ? 400 + tier * 80 : 0),
    rewardMul: 1 + Math.log2(id) * .08,
    tagline: boss ? `${boss.name} / ${boss.title}` : `${effects} / ${ghostKinds.length} hunters`,
    boss,
  };
}

/* ── XP curve ───────────────────────────────────────────────── */
export const xpForLevel = (level: number) => 80 + level * 130;
export const xpForNext = (level: number, xp: number) => xpForLevel(level) - xp;

export const fmt = (n: number) => n.toLocaleString('en-US');
