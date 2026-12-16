// ─────────────────────────────────────────────────────────────
// NEON MAZE: Cyber Pac-Protocol — canvas game engine
// ─────────────────────────────────────────────────────────────
import { sound } from './audio';
import { drawRunner, pose, type Facing as DirName } from './sprite';
import { buildPushPath, type PushWaypoint } from './pusher';
import {
  TILE, COLS, ROWS, MAZE_W, MAZE_H, T, parseMaze, PLAYER_SPAWN,
  type Cell,
} from './maze';
import {
  getLevel, levelNumber, heroById, PUSHER, pusherTier, CAPES, GADGETS, POWERUPS, DIFFICULTIES,
  MELON_COINS, MELON_INTERVAL,
  type PowerUpId, type GhostKindId,
} from './data';
import type { SaveData, RunProgress, RunStatus } from './save';

export interface HudSnapshot {
  score: number; coins: number; hearts: number; maxHearts: number; shield: number;
  pelletsLeft: number; pelletsTotal: number;
  overdrive: number; overdriveMax: number; scoreMul: number;
  dashReady: number; attackCd: number;
  combo: number;
  powerups: { id: string; name: string; remaining: number; total: number; color: string }[];
  boss: { hp: number; maxHp: number; name: string; color: string } | null;
  time: number;
}
export type RunEndPayload = RunProgress;
export interface EngineOptions {
  canvas: HTMLCanvasElement;
  save: SaveData;
  sector: number;
  onHud: (h: HudSnapshot) => void;
  onEnd: (r: RunEndPayload) => void;
  onProgress: (r: RunProgress) => void;
}

const DIRV: Record<DirName, { x: number; y: number }> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
const OPP: Record<DirName, DirName> = { up: 'down', down: 'up', left: 'right', right: 'left' };
const keyToDir: Record<string, DirName> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
const TAU = Math.PI * 2;

// Bake the glow once instead of applying hundreds of blurs during every runner stride.
function collectibleSprite(coin: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 72;
  const g = canvas.getContext('2d')!;
  g.setTransform(2, 0, 0, 2, 36, 36);
  const color = coin ? '#fee440' : '#00f5d4';
  g.shadowBlur = coin ? 18 : 15;
  g.shadowColor = color;
  g.fillStyle = color;
  g.beginPath(); g.arc(0, 0, coin ? 7 : 3.4, 0, TAU); g.fill();
  if (coin) {
    g.shadowBlur = 0;
    const gold = g.createRadialGradient(-2, -2, .5, 0, 0, 7);
    gold.addColorStop(0, '#fffcd0'); gold.addColorStop(.6, '#ffdf3b'); gold.addColorStop(1, '#e58913');
    g.fillStyle = gold; g.fill();
    g.strokeStyle = '#be6b0d'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(0, 0, 4.4, 0, TAU); g.stroke();
    g.fillStyle = '#fffad1'; g.fillRect(-1, -3, 2, 6);
  }
  return canvas;
}

interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; maxLife: number;
  size: number; color: string; kind: 'spark' | 'shard' | 'ring' | 'ember' | 'glitchbit';
  rot: number; vrot: number;
}
interface Floater { x: number; y: number; text: string; color: string; life: number; maxLife: number; size: number; }
interface Projectile { x: number; y: number; vx: number; vy: number; dmg: number; stun: number; friendly: boolean; color: string; r: number; life: number; }
interface Gem { x: number; y: number; t: number; }
interface Pickup { x: number; y: number; id: PowerUpId; t: number; maxT: number; }
interface Hazard { x: number; y: number; t: number; maxT: number; tickCd: number; }
type GhostState = 'pen' | 'exit' | 'chase' | 'eyes';
interface Ghost {
  id: number; kind: GhostKindId; x: number; y: number; dir: DirName; nextDir: DirName;
  state: GhostState; color: string; penSlot: number; exitT: number; stunT: number;
  scatter: { x: number; y: number }; wobble: number;
  pushPath: PushWaypoint[]; pushGraceT: number;
}
interface Boss {
  x: number; y: number; hp: number; maxHp: number; fireT: number; hazardT: number;
  hitFlash: number; contactCd: number; dir: DirName; capsuleT: number;
}

export class GameEngine {
  private opts: EngineOptions;
  private ctx: CanvasRenderingContext2D;
  private dpr: number;
  private raf = 0;
  private last = 0;
  private destroyed = false;
  paused = false;

  private sector: number;
  private theme = getLevel(1);
  private difficulty = DIFFICULTIES[1];
  private coinGrid = new Int8Array(COLS * ROWS);
  private tiles = parseMaze();
  private wallLayer: HTMLCanvasElement | null = null;
  private pelletSprite = collectibleSprite(false);
  private coinSprite = collectibleSprite(true);

  // run state
  private state: 'ready' | 'playing' | 'dying' | 'clear' | 'ended' = 'ready';
  private stateT = 0;
  private time = 0;
  private score = 0;
  private coinsRun = 0;
  private combo = 0;
  private scoreMul = 1;

  // player
  private px = PLAYER_SPAWN.x; private py = PLAYER_SPAWN.y;
  private pDir: DirName = 'left'; private pNext: DirName = 'left';
  private hearts = 3; private maxHearts = 3; private shield = 0;
  private invulnT = 0; private stride = 0; private moving = false;
  private dashT = 0; private dashCd = 0; private attackCd = 0;
  private cornerBoostT = 0;
  private trail: { x: number; y: number; dir: DirName; frame: number; dash: boolean }[] = [];

  // timers / buffs
  private frightT = 0; private frightMax = 6; private turboT = 0; private turboTotal = 1;
  private chronoT = 0; private chronoTotal = 1; private magnetT = 0; private magnetTotal = 1; private magnetRadius = 3;
  private novaT = 0; private novaTotal = 1; private aeroT = 0; private aeroTotal = 1; private pulseArmed = false;
  private aegisT = 0;
  private reviveUsed = false;

  // ghosts / boss
  private ghosts: Ghost[] = [];
  private boss: Boss | null = null;
  private orbs: Projectile[] = [];
  private bolts: Projectile[] = [];
  private hazards: Hazard[] = [];
  private gem: Gem | null = null;
  private pickup: Pickup | null = null;
  private gemT = 6; private pickupT = 11;

  // fx
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private shake = 0;
  private flashA = 0; private flashColor = '#ff0054';
  private pusherFx: { x: number; y: number; dx: number; dy: number; t: number; range: number; radial: boolean } | null = null;
  private laserT = 0;
  private droneAngle = 0; private droneAutoT = 0;
  private attractT = 0;
  private teleCdMap = 0;
  private denyFloaterCd = 0;

  // stats
  private pelletsEaten = 0; private ghostsEaten = 0; private gemsEaten = 0; private capsulesEaten = 0;
  private pelletsLeft = 0;
  private hudT = 0;
  private ended = false;
  private checkpointT = 0;
  private lastProgress = '';
  private runId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  constructor(opts: EngineOptions) {
    this.opts = opts;
    this.sector = levelNumber(opts.sector);
    this.theme = getLevel(this.sector);
    this.tiles = parseMaze(this.sector);
    this.ctx = opts.canvas.getContext('2d')!;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    opts.canvas.width = MAZE_W * this.dpr;
    opts.canvas.height = MAZE_H * this.dpr;
    this.ctx.scale(this.dpr, this.dpr);

    this.pelletsLeft = this.tiles.pelletsTotal;

    // ── difficulty protocol ──
    const diff = DIFFICULTIES.find(d => d.id === opts.save.difficulty) ?? DIFFICULTIES[1];
    this.difficulty = diff;

    // ── loadout ──
    const s = opts.save;
    const hero = heroById(s.heroId);
    const cape = CAPES.find(c => c.id === s.capeId);
    this.maxHearts = diff.hearts + (cape?.id === 'celestial' ? 1 : 0);
    this.hearts = this.maxHearts;
    if (hero.id === 'robot') this.shield = 1;

    // ── cyber coins seeded across the maze (every round) ──
    const pelletTiles: { x: number; y: number }[] = [];
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (this.tiles.tiles[y][x] === T.PELLET) pelletTiles.push({ x, y });
    }
    for (let i = pelletTiles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pelletTiles[i], pelletTiles[j]] = [pelletTiles[j], pelletTiles[i]];
    }
    const coinSlots = Math.min(64, pelletTiles.length);
    for (let i = 0; i < coinSlots; i++) {
      const r = Math.random();
      const v = r < 0.42 ? 1 : r < 0.72 ? 2 : r < 0.9 ? 3 : 5;
      this.coinGrid[pelletTiles[i].y * COLS + pelletTiles[i].x] = v;
    }

    // ── ghosts — roster escalates per level ──
    const KIND_STYLE: Record<GhostKindId, { color: string; scatter: { x: number; y: number } }> = {
      stalker: { color: '#ff0054', scatter: { x: 1, y: 1 } },
      interceptor: { color: '#f72585', scatter: { x: 19, y: 1 } },
      flanker: { color: '#00f5d4', scatter: { x: 1, y: 19 } },
      glitch: { color: '#fee440', scatter: { x: 19, y: 19 } },
      wraith: { color: '#ff7b00', scatter: { x: 19, y: 1 } },
    };
    this.ghosts = this.theme.ghostKinds.map((kind, i) => ({
      id: i, kind,
      x: (8.55 + i * 0.85) * TILE + TILE / 2,
      y: 10.4 * TILE + (i >= 3 ? TILE * 0.9 : 0),
      dir: 'up', nextDir: 'up', state: 'pen',
      color: KIND_STYLE[kind].color, penSlot: i,
      exitT: 1.1 + i * 1.2, stunT: 0,
      scatter: KIND_STYLE[kind].scatter, wobble: Math.random() * TAU,
      pushPath: [], pushGraceT: 0,
    }));

    if (this.theme.boss) {
      const hp = this.theme.boss.hp;
      this.boss = { x: 10 * TILE + TILE / 2, y: 6 * TILE + TILE / 2, hp, maxHp: hp, fireT: 2.2, hazardT: 4.5, hitFlash: 0, contactCd: 0, dir: 'right', capsuleT: 13 };
    }

    this.buildWallLayer();
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
  }

  /* ════════ public API ════════ */
  start() { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); }
  destroy() {
    this.flushProgress('interrupted');
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown);
    sound.stopBgm();
  }
  setPaused(p: boolean) { this.paused = p; if (p) this.flushProgress(); }
  setDirection(d: DirName) { this.pNext = d; }
  dash() { this.tryDash(); }
  attack() { this.tryAttack(); }
  /* ════════ input ════════ */
  private onKeyDown = (e: KeyboardEvent) => {
    if (this.paused || this.ended) return;
    const dir = keyToDir[e.code];
    if (dir) { e.preventDefault(); this.pNext = dir; return; }
    if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { e.preventDefault(); this.tryDash(); }
    else if (e.code === 'KeyF' || e.code === 'KeyJ') { e.preventDefault(); this.tryAttack(); }
  };

  /* ════════ helpers ════════ */
  private heroId() { return this.opts.save.heroId; }
  private heroDef() { return heroById(this.heroId()); }
  private capeDef() { return CAPES.find(c => c.id === this.opts.save.capeId) ?? null; }
  private gadgetDef() { return GADGETS.find(g => g.id === this.opts.save.gadgetId) ?? null; }
  private powerLvl(id: PowerUpId) { return this.opts.save.powerups[id] ?? 0; }
  private playerDamageMul() { return this.heroId() === 'ronin' ? 2 : 1; }
  private dashCooldownMax() { return 2.6; }
  private overdriveDuration() { return this.theme.overdrive * (this.heroId() === 'shadow' ? 1.25 : 1); }
  private overdriveActive() { return this.frightT > 0 || this.novaT > 0; }
  private coinMul() { return this.difficulty.coinMul * this.theme.rewardMul * (this.heroId() === 'ronin' ? 1.25 : 1); }
  private scoreMulEff() { return this.scoreMul * this.difficulty.scoreMul * this.theme.rewardMul; }

  private tileAtPx(x: number, y: number) {
    return { cx: clamp(Math.floor(x / TILE), 0, COLS - 1), cy: clamp(Math.floor(y / TILE), 0, ROWS - 1) };
  }
  private laserClosed() {
    // 5.6s cycle: open 2.6 → warn 0.8 → closed 2.2
    const t = this.laserT % 5.6;
    return t > 3.4 && t <= 5.6;
  }
  private laserWarn() {
    const t = this.laserT % 5.6;
    return t > 2.6 && t <= 3.4;
  }
  private isLaserCell(cx: number, cy: number) {
    return this.theme.mod === 'lasers' && this.tiles.lasers.some(g => g.x === cx && g.y === cy);
  }
  private canWalk(cx: number, cy: number, forGhost: boolean, phaseWalls: boolean): boolean {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return cy === 10 && cx >= -1 && cx <= COLS;
    const t = this.tiles.tiles[cy][cx];
    if (t === T.WALL) return phaseWalls;
    if (t === T.GATE || t === T.PEN) return forGhost;
    if (this.isLaserCell(cx, cy) && this.laserClosed()) return false;
    return true;
  }

  /* ════════ movement core ════════ */
  private moveEntity(e: { x: number; y: number; dir: DirName }, buffered: DirName, speedPx: number, dt: number, forGhost: boolean, phaseWalls: boolean, reverse: boolean, decide?: () => DirName): boolean {
    if (reverse && OPP[e.dir] === buffered) e.dir = buffered;
    let travel = speedPx * dt, moved = false;
    while (travel > 0.00001) {
      const cx = Math.round((e.x - TILE / 2) / TILE), cy = Math.round((e.y - TILE / 2) / TILE);
      const centerX = cx * TILE + TILE / 2, centerY = cy * TILE + TILE / 2;
      if (Math.abs(e.x - centerX) < .001 && Math.abs(e.y - centerY) < .001) {
        e.x = centerX; e.y = centerY;
        const next = decide ? decide() : buffered;
        const d = DIRV[next];
        if (this.canWalk(cx + d.x, cy + d.y, forGhost, phaseWalls)) e.dir = next;
        const facing = DIRV[e.dir];
        if (!this.canWalk(cx + facing.x, cy + facing.y, forGhost, phaseWalls)) break;
      }
      const d = DIRV[e.dir];
      const axis = d.x ? e.x : e.y, sign = d.x || d.y;
      const offset = (axis - TILE / 2) / TILE;
      const nextCenter = (sign > 0 ? Math.floor(offset + .00001) + 1 : Math.ceil(offset - .00001) - 1) * TILE + TILE / 2;
      const step = Math.min(travel, Math.abs(nextCenter - axis));
      if (step < .000001) break;
      e.x += d.x * step; e.y += d.y * step; travel -= step; moved = true;
      if (e.x <= -TILE / 2 + .001) e.x += MAZE_W;
      if (e.x >= MAZE_W + TILE / 2 - .001) e.x -= MAZE_W;
    }
    return moved;
  }

  private pathDirection(entity: { x: number; y: number; dir: DirName }, target: Cell, eyes = false, noReverse = false): DirName {
    const source = this.tileAtPx(entity.x, entity.y);
    const pass = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS
      && this.canWalk(x, y, eyes, false);
    let goal: Cell = { x: source.cx, y: source.cy }, best = Infinity;
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
      const score = (target.x - x) ** 2 + (target.y - y) ** 2;
      if (score < best && pass(x, y)) { goal = { x, y }; best = score; }
    }
    const distances = new Int16Array(COLS * ROWS).fill(-1);
    const queue = [goal]; distances[goal.y * COLS + goal.x] = 0;
    for (let i = 0; i < queue.length; i++) for (const d of Object.values(DIRV)) {
      let x = queue[i].x + d.x, y = queue[i].y + d.y;
      if (y === 10) x = (x + COLS) % COLS;
      if (!pass(x, y) || distances[y * COLS + x] !== -1) continue;
      distances[y * COLS + x] = distances[queue[i].y * COLS + queue[i].x] + 1;
      queue.push({ x, y });
    }
    const candidates = (Object.keys(DIRV) as DirName[]).filter(name => {
      const d = DIRV[name];
      return this.canWalk(source.cx + d.x, source.cy + d.y, eyes, false)
        && (eyes || pass((source.cx + d.x + COLS) % COLS, source.cy + d.y));
    });
    const nonReverse = candidates.filter(name => name !== OPP[entity.dir]);
    const choices = noReverse && nonReverse.length ? nonReverse : candidates;
    return choices.sort((a,b) => {
      const measure = (dir: DirName) => {
        const d = DIRV[dir], x = (source.cx + d.x + COLS) % COLS, y = source.cy + d.y;
        const n = distances[y * COLS + x];
        return n >= 0 ? n : 10000;
      };
      return measure(a) - measure(b);
    })[0] ?? entity.dir;
  }

  /* ════════ fx spawners ════════ */
  private spawnBurst(x: number, y: number, color: string, count: number, speed: number, kind: Particle['kind'] = 'spark') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU;
      const sp = speed * (0.35 + Math.random() * 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0, maxLife: 0.5 + Math.random() * 0.55,
        size: kind === 'shard' ? 3 + Math.random() * 6 : 1.5 + Math.random() * 2.6,
        color, kind, rot: Math.random() * TAU, vrot: (Math.random() - 0.5) * 12,
      });
    }
  }
  private spawnRing(x: number, y: number, color: string, width = 3) {
    this.particles.push({ x, y, vx: 0, vy: 0, life: 0, maxLife: 0.55, size: width, color, kind: 'ring', rot: 0, vrot: 0 });
  }
  private spawnShockwave(x: number, y: number, color: string) {
    this.spawnRing(x, y, color, 5);
    this.spawnBurst(x, y, color, 26, 260, 'spark');
    this.spawnBurst(x, y, '#ffffff', 10, 380, 'spark');
    this.spawnBurst(x, y, color, 14, 200, 'shard');
    this.shake = Math.max(this.shake, 9);
  }
  private addFloater(x: number, y: number, text: string, color: string, size = 16) {
    this.floaters.push({ x, y, text, color, life: 0, maxLife: 1.35, size });
  }
  private flash(color: string, alpha: number) { this.flashColor = color; this.flashA = Math.max(this.flashA, alpha); }

  /* ════════ combat actions ════════ */
  private tryDash() {
    if (this.paused || this.dashCd > 0 || this.state !== 'playing') return;
    const hero = this.heroDef();
    const cape = this.capeDef();
    this.dashT = 0.23 * (hero.id === 'ninja' ? 1.45 : 1) * (cape?.dashMul ?? 1);
    this.dashCd = this.dashCooldownMax();
    sound.dash();
    this.shake = Math.max(this.shake, 4);
    const p = this.heroDef().palette;
    this.spawnBurst(this.px, this.py, p.glow, 16, 300, 'spark');
    // Fire Fox — blazing dash aura: stuns nearby drones + incinerates orbs & hazards
    if (hero.id === 'firefox') {
      this.stunGhostsInRadius(1.9, 1.6);
      this.spawnRing(this.px, this.py, '#fb923c', 3.5);
      this.spawnBurst(this.px, this.py, '#fb923c', 14, 320, 'ember');
      this.orbs = this.orbs.filter(o => {
        if (dist(o.x, o.y, this.px, this.py) < 2.6 * TILE) { this.spawnBurst(o.x, o.y, '#fb923c', 8, 200, 'ember'); return false; }
        return true;
      });
      this.hazards = this.hazards.filter(h => {
        if (dist(h.x, h.y, this.px, this.py) < 2.6 * TILE) { this.spawnBurst(h.x, h.y, '#fb923c', 10, 220, 'ember'); return false; }
        return true;
      });
    }
  }
  private stunGhostsInRadius(radiusTiles: number, stun: number) {
    for (const g of this.ghosts) {
      if (dist(g.x, g.y, this.px, this.py) < radiusTiles * TILE && g.state !== 'eyes') g.stunT = Math.max(g.stunT, stun);
    }
  }
  private pusherLineClear(x: number, y: number) {
    const steps = Math.max(1, Math.ceil(dist(x, y, this.px, this.py) / 3));
    for (let i = 1; i <= steps; i++) {
      const cx = Math.floor((this.px + (x - this.px) * i / steps) / TILE);
      const cy = Math.floor((this.py + (y - this.py) * i / steps) / TILE);
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS || !this.canWalk(cx, cy, false, false)) return false;
    }
    return true;
  }

  private pushGhost(ghost: Ghost, tiles: number) {
    if (ghost.state !== 'chase') return false;
    const dx = ghost.x - this.px, dy = ghost.y - this.py;
    const direction: DirName = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right')
      : Math.abs(dy) > .01 ? (dy < 0 ? 'up' : 'down') : this.pDir;
    ghost.pushPath = buildPushPath(ghost, { x: this.px, y: this.py }, tiles, direction,
      (x, y) => this.canWalk(x, y, false, false));
    // Recoil is not a stun: it must never make a normal ghost edible or award chomp rewards.
    ghost.pushGraceT = PUSHER.recovery;
    this.spawnBurst(ghost.x, ghost.y, '#9cfff1', 7, 150, 'spark');
    return true;
  }

  private advanceGhostPush(ghost: Ghost, dt: number) {
    let travel = PUSHER.speed * TILE * dt;
    while (travel > .001 && ghost.pushPath.length) {
      const next = ghost.pushPath[0];
      const dx = next.x - ghost.x, dy = next.y - ghost.y, length = Math.hypot(dx, dy);
      if (length < .001) { ghost.pushPath.shift(); continue; }
      const step = Math.min(travel, length, TILE / 4);
      const x = ghost.x + dx / length * step, y = ghost.y + dy / length * step;
      if (!this.canWalk(Math.floor(x / TILE), Math.floor(y / TILE), false, false)) {
        ghost.pushPath = []; break;
      }
      ghost.x = x; ghost.y = y; ghost.dir = OPP[next.dir];
      travel -= step;
      if (step >= length - .001) { ghost.x = next.x; ghost.y = next.y; ghost.pushPath.shift(); }
    }
  }

  private tryAttack() {
    if (this.paused || this.attackCd > 0 || this.state !== 'playing') return;
    const strength = pusherTier(this.opts.save.pusherLevel);
    const charged = this.pulseArmed, pulseLevel = this.powerLvl('pulse');
    const range = charged ? 2 + pulseLevel : PUSHER.range;
    const pushTiles = strength.pushTiles + (charged ? 1 + pulseLevel * .25 : 0);
    const dir = DIRV[this.pDir];
    this.attackCd = PUSHER.cd;
    this.pulseArmed = false;
    const affected = (x: number, y: number, radius = 0) => {
      const dx = x - this.px, dy = y - this.py, length = Math.hypot(dx, dy);
      return length <= range * TILE + radius && (charged || length < 1 || (dx * dir.x + dy * dir.y) / length >= .5)
        && this.pusherLineClear(x, y);
    };
    let hits = 0;
    for (const ghost of this.ghosts) {
      if (affected(ghost.x, ghost.y, TILE * .25) && this.pushGhost(ghost, pushTiles)) hits++;
    }
    // Preserve the existing boss encounter: pressure still damages an exposed boss core, not ghosts.
    if (this.boss && affected(this.boss.x, this.boss.y, TILE * .7)) this.damageBoss(this.playerDamageMul());
    this.orbs = this.orbs.filter(orb => {
      if (!affected(orb.x, orb.y)) return true;
      this.spawnBurst(orb.x, orb.y, '#a9f7ff', 5, 150, 'spark'); return false;
    });
    let visualRange = range * TILE;
    if (!charged) for (let d = 8; d <= visualRange; d += 8) {
      if (!this.pusherLineClear(this.px + dir.x * d, this.py + dir.y * d)) { visualRange = Math.max(8, d - 8); break; }
    }
    this.pusherFx = { x: this.px, y: this.py, dx: dir.x, dy: dir.y, t: .28, range: visualRange, radial: charged };
    this.spawnBurst(this.px + dir.x * 9, this.py + dir.y * 9, '#38bdf8', charged ? 18 : 5, 120, 'spark');
    this.shake = Math.max(this.shake, charged ? 7 : hits ? 3 : 1);
    sound.laser();
  }
  private damageBoss(dmg: number) {
    if (!this.boss) return;
    if (!this.overdriveActive()) {
      if (this.denyFloaterCd <= 0) {
        this.addFloater(this.boss.x, this.boss.y - 44, 'IMMUNE — NEED OVERDRIVE', '#f72585', 13);
        this.denyFloaterCd = 1.6;
      }
      return;
    }
    if (this.boss.hitFlash > 0) return;
    this.boss.hp = Math.max(0, this.boss.hp - dmg);
    this.boss.hitFlash = 0.35;
    sound.explosion(false);
    this.spawnBurst(this.boss.x, this.boss.y, '#e879f9', 18, 300, 'shard');
    this.shake = Math.max(this.shake, 8);
    if (this.boss.hp <= 0) this.defeatBoss();
  }
  private defeatBoss() {
    if (!this.boss) return;
    const bx = this.boss.x, by = this.boss.y, bossName = this.theme.boss!.name;
    this.boss = null;
    sound.explosion(true); sound.levelClear();
    this.flash('#f0abfc', 0.5);
    this.shake = 22;
    this.spawnShockwave(bx, by, '#e879f9');
    this.spawnShockwave(bx, by, '#00f5d4');
    this.spawnBurst(bx, by, '#f72585', 40, 420, 'shard');
    this.spawnBurst(bx, by, '#fee440', 30, 340, 'spark');
    this.addFloater(bx, by, `${bossName} DEFEATED`, this.theme.accent, 18);
    this.score += Math.round((1800 + this.sector * 40) * this.scoreMulEff());
    this.grantClearBonus();
    // clear remaining ghosts for the finale
    for (const g of this.ghosts) if (g.state !== 'eyes') g.state = 'eyes';
    this.state = 'clear';
    this.stateT = 0;
  }

  /* ════════ update loop ════════ */
  private loop = (now: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    let dt = (now - this.last) / 1000;
    this.last = now;
    dt = clamp(dt, 0, 0.033);
    if (this.paused || this.ended) return;
    this.update(dt);
    this.render();
    this.checkpointT += dt;
    if (this.checkpointT >= 1.5) { this.checkpointT = 0; this.flushProgress(); }
    this.hudT += dt;
    if (this.hudT > 0.11) { this.hudT = 0; this.emitHud(); }
  };

  private playerSpeed(): number {
    let sp = 4.35 * (this.heroId() === 'bunny' ? 1.18 : 1);
    if (this.heroId() === 'cat' && this.cornerBoostT > 0) sp *= 1.12;
    const cape = this.capeDef();
    if (cape) sp *= cape.speedMul;
    if (this.gadgetDef()?.id === 'boots') sp *= 1.18;
    if (this.aeroT > 0) sp *= 1.25;
    if (this.turboT > 0) sp *= 1.45;
    // sector 2 express lanes
    if (this.theme.mod === 'express') {
      const row = Math.floor(this.py / TILE);
      if (this.tiles.expressRows.includes(row)) sp *= 1.32;
    }
    if (this.dashT > 0) sp *= 2.65;
    return sp;
  }

  private update(dt: number) {
    this.time += dt;
    this.stateT += dt;
    // timers
    this.invulnT = Math.max(0, this.invulnT - dt);
    this.attackCd = Math.max(0, this.attackCd - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    this.cornerBoostT = Math.max(0, this.cornerBoostT - dt);
    this.teleCdMap = Math.max(0, this.teleCdMap - dt);
    this.denyFloaterCd = Math.max(0, this.denyFloaterCd - dt);
    this.frightT = Math.max(0, this.frightT - dt);
    this.turboT = Math.max(0, this.turboT - dt);
    this.chronoT = Math.max(0, this.chronoT - dt);
    this.magnetT = Math.max(0, this.magnetT - dt);
    this.novaT = Math.max(0, this.novaT - dt);
    this.aeroT = Math.max(0, this.aeroT - dt);
    this.aegisT = Math.max(0, this.aegisT - dt);
    this.scoreMul = this.novaT > 0 ? 2 : 1;
    this.laserT += dt;
    this.droneAngle += dt * 2.4;
    this.shake = Math.max(0, this.shake - dt * 26);
    this.flashA = Math.max(0, this.flashA - dt * 1.6);
    if (this.pusherFx) { this.pusherFx.t -= dt; if (this.pusherFx.t <= 0) this.pusherFx = null; }

    // BGM intensity follows overdrive
    sound.setIntensity(this.overdriveActive() ? 'overdrive' : 'normal');

    // ready countdown
    if (this.state === 'ready') {
      if (this.stateT > 1.15) { this.state = 'playing'; this.addFloater(this.px, this.py - 40, 'JACK IN!', '#00f5d4', 22); }
      this.updateFx(dt);
      return;
    }
    if (this.state === 'dying') {
      this.updateFx(dt);
      if (this.stateT > 1.5 && !this.ended) this.finishRun(false);
      return;
    }
    if (this.state === 'clear') {
      this.updateFx(dt);
      if (Math.random() < dt * 14) {
        const a = Math.random() * TAU;
        this.spawnBurst(this.px + Math.cos(a) * 60, this.py + Math.sin(a) * 60, ['#00f5d4', '#f72585', '#fee440', '#38bdf8'][Math.floor(Math.random() * 4)], 6, 260, 'shard');
      }
      if (this.stateT > 2.2 && !this.ended) this.finishRun(true);
      return;
    }
    if (this.state === 'ended') { this.updateFx(dt); return; }

    // ── dash ──
    this.dashT = Math.max(0, this.dashT - dt);

    // ── player movement ──
    this.updatePlayer(dt);

    if (this.state !== 'playing') { this.updateFx(dt); return; }
    // ── ghosts ──
    this.updateGhosts(dt);

    // ── boss & orbs & hazards ──
    if (this.boss) this.updateBoss(dt);
    this.updateProjectiles(dt);

    // ── gem & pickup spawns ──
    this.updateSpawns(dt);

    // ── pellet magnet (attractor gadget / flux magnet) ──
    this.attractT -= dt;
    if (this.attractT <= 0) {
      this.attractT = 0.09;
      const radius = this.magnetT > 0 ? this.magnetRadius * TILE : (this.gadgetDef()?.id === 'attractor' ? 2.6 * TILE : (this.heroId() === 'valkyrie' ? 2.0 * TILE : 0));
      if (radius > 0) this.vacuumPellets(radius);
    }

    // ── collisions ──
    this.checkGhostCollisions();
    this.checkPickupCollisions();

    // ── drone companion ──
    if (this.gadgetDef()?.id === 'drone') {
      this.droneAutoT -= dt;
      if (this.droneAutoT <= 0) {
        const target = this.nearestGhost(6.5 * TILE);
        if (target) {
          this.droneAutoT = 3.0;
          const dx = target.x - this.dronePos().x, dy = target.y - this.dronePos().y;
          const d = Math.hypot(dx, dy) || 1;
          this.bolts.push({ x: this.dronePos().x, y: this.dronePos().y, vx: (dx / d) * 11 * TILE, vy: (dy / d) * 11 * TILE, dmg: 1, stun: 1.6, friendly: true, color: '#7dd3fc', r: 3.5, life: 1.2 });
          sound.laser();
        } else this.droneAutoT = 0.8;
      }
    }

    this.updateFx(dt);
  }

  private updatePlayer(dt: number) {
    const sp = this.playerSpeed() * TILE;
    // proxy object because moveEntity is generic
    const proxy = { x: this.px, y: this.py, dir: this.pDir };
    const before = this.pDir;
    this.moving = this.moveEntity(proxy, this.pNext, sp, dt, false, false, true);
    if (proxy.dir !== before) {
      this.cornerBoostT = 0.35; // cat runner boost window
    }
    this.pDir = proxy.dir;
    this.px = proxy.x; this.py = proxy.y;

    // Advance feet with travel, not elapsed time at a wall. Preserve the facing of each dash echo.
    if (this.moving) this.stride = (this.stride + dt * Math.min(20, sp / TILE * 2.4)) % 4;
    const last = this.trail[0];
    if (last && dist(last.x, last.y, this.px, this.py) > TILE * 2) this.trail.length = 0;
    this.trail.unshift({ x: this.px, y: this.py, dir: this.pDir, frame: this.playerFrame(), dash: this.moving && this.dashT > 0 });
    if (this.trail.length > 22) this.trail.pop();

    // eat pellets / capsules
    const { cx, cy } = this.tileAtPx(this.px, this.py);
    const centerDist = dist(this.px, this.py, cx * TILE + TILE / 2, cy * TILE + TILE / 2);
    if (centerDist < TILE * 0.42) {
      const t = this.tiles.tiles[cy][cx];
      if (t === T.PELLET) {
        this.collectPellet(cx, cy);
        sound.chomp();
        this.spawnBurst(cx * TILE + 16, cy * TILE + 16, '#00f5d4', 3, 90, 'ember');
      } else if (t === T.CAPSULE) {
        this.tiles.tiles[cy][cx] = T.FLOOR;
        this.capsulesEaten++;
        this.score += 50 * this.scoreMulEff();
        this.activateOverdrive();
      }
      // cyber coin co-located on this tile
      const coinVal = this.coinGrid[cy * COLS + cx];
      if (coinVal > 0) {
        this.coinGrid[cy * COLS + cx] = 0;
        const gain = Math.max(1, Math.round(coinVal * this.coinMul()));
        this.coinsRun += gain;
        this.score += coinVal * 20 * this.scoreMulEff();
        sound.coin(coinVal);
        this.spawnBurst(cx * TILE + 16, cy * TILE + 16, '#fee440', 5, 140, 'ember');
        if (coinVal >= 3) this.addFloater(cx * TILE + 16, cy * TILE, `+${gain} COINS`, '#fee440', 12);
      }
    }
    // teleport pads (sector 4)
    if (this.theme.mod === 'teleport' && this.teleCdMap <= 0) {
      for (const pad of this.tiles.pads) {
        const px = pad.x * TILE + TILE / 2, py = pad.y * TILE + TILE / 2;
        if (dist(this.px, this.py, px, py) < TILE * 0.4) {
          const dest = this.tiles.pads.find(p => p.pair === pad.pair && !(p.x === pad.x && p.y === pad.y))!;
          this.spawnBurst(this.px, this.py, '#a5b4fc', 18, 240, 'spark');
          this.px = dest.x * TILE + TILE / 2; this.py = dest.y * TILE + TILE / 2;
          this.teleCdMap = 1.6;
          sound.teleport();
          this.spawnRing(this.px, this.py, '#c084fc', 4);
          this.addFloater(this.px, this.py - 26, 'WARP', '#c084fc', 14);
          break;
        }
      }
    }
    // laser gate hit check (damage? no — just blocks)
    // gem pickup
    if (this.gem && dist(this.px, this.py, this.gem.x, this.gem.y) < TILE * 0.5) this.collectGem();
  }

  private collectPellet(cx: number, cy: number) {
    this.tiles.tiles[cy][cx] = T.FLOOR;
    this.pelletsLeft--;
    this.pelletsEaten++;
    this.score += 10 * this.scoreMulEff();
    if (this.heroId() === 'capymelon' && this.pelletsEaten % MELON_INTERVAL === 0) {
      const bonus = Math.round(MELON_COINS * this.coinMul());
      this.coinsRun += bonus;
      this.addFloater(clamp(this.px, 90, MAZE_W - 90), Math.max(65, this.py - 28), `MELON +${bonus}`, '#92ff68', 14);
      this.spawnBurst(this.px, this.py, '#92ff68', 8, 135, 'spark');
      this.spawnBurst(this.px, this.py, '#ff445a', 5, 80, 'shard');
      sound.gem();
    }
    if (this.pelletsLeft === 0 && this.state === 'playing') {
      if (this.boss) this.rebootCapsules();
      else this.onPelletsCleared();
    }
  }

  private collectGem() {
    if (!this.gem) return;
    const gv = 10 + Math.floor(Math.random() * 16); // 10–25 bonus coins
    const gain = Math.max(1, Math.round(gv * this.coinMul()));
    this.gemsEaten++;
    this.score += 250 * this.scoreMulEff();
    this.coinsRun += gain;
    sound.gem();
    this.addFloater(this.gem.x, this.gem.y - 10, `+${gain} COINS · GEM`, '#38bdf8', 14);
    this.spawnBurst(this.gem.x, this.gem.y, '#38bdf8', 20, 280, 'shard');
    this.gem = null;
  }
  private grantClearBonus() {
    const bonus = Math.max(1, Math.round(this.theme.reward * this.coinMul()));
    this.coinsRun += bonus;
    this.addFloater(this.px, this.py - 62, `+${bonus} LEVEL BONUS`, '#fee440', 16);
  }

  private activateOverdrive() {
    this.frightMax = this.overdriveDuration();
    this.frightT = this.frightMax;
    this.combo = 0;
    sound.capsule();
    this.flash('#00f5d4', 0.32);
    this.shake = Math.max(this.shake, 7);
    this.addFloater(this.px, this.py - 34, 'OVERDRIVE ENGAGED', '#00f5d4', 17);
    for (const g of this.ghosts) if (g.state !== 'eyes') g.wobble = Math.random() * TAU;
    this.spawnRing(this.px, this.py, '#00f5d4', 5);
  }
  private onPelletsCleared() {
    if (this.state === 'clear' || this.ended) return;
    this.score += Math.round((900 + this.sector * 100) * this.scoreMulEff());
    this.grantClearBonus();
    sound.levelClear();
    this.addFloater(this.px, this.py - 40, 'LEVEL PURGED', '#fee440', 21);
    this.state = 'clear';
    this.stateT = 0;
    this.flash('#fee440', 0.4);
  }
  private rebootCapsules() {
    // boss sector — re-materialise power nodes so Overdrive stays reachable
    for (const c of this.tiles.capsuleSpawns) this.tiles.tiles[Math.floor(c.y / TILE)][Math.floor(c.x / TILE)] = T.CAPSULE;
    this.addFloater(this.px, this.py - 66, 'POWER NODES REBOOT', '#00f5d4', 14);
  }
  private vacuumPellets(radius: number) {
    const c = this.tileAtPx(this.px, this.py);
    const r = Math.ceil(radius / TILE);
    for (let y = Math.max(0, c.cy - r); y <= Math.min(ROWS - 1, c.cy + r); y++) {
      for (let x = Math.max(0, c.cx - r); x <= Math.min(COLS - 1, c.cx + r); x++) {
        const t = this.tiles.tiles[y][x];
        const coinVal = this.coinGrid[y * COLS + x];
        if (t !== T.PELLET && t !== T.CAPSULE && coinVal === 0) continue;
        const px = x * TILE + 16, py = y * TILE + 16;
        if (dist(px, py, this.px, this.py) > radius) continue;
        if (t === T.PELLET) {
          this.collectPellet(x, y);
        } else if (t === T.CAPSULE) {
          this.tiles.tiles[y][x] = T.FLOOR;
          this.capsulesEaten++;
          this.activateOverdrive();
        }
        if (coinVal > 0) {
          this.coinGrid[y * COLS + x] = 0;
          this.coinsRun += Math.max(1, Math.round(coinVal * this.coinMul()));
          this.score += coinVal * 20 * this.scoreMulEff();
        }
      }
    }
    if (this.gem && dist(this.gem.x, this.gem.y, this.px, this.py) < radius) this.collectGem();
  }

  private ghostSpeed(): number {
    let sp = this.theme.ghostSpeed * this.difficulty.ghostMul;
    if (this.chronoT > 0) sp *= 0.5;
    return sp;
  }
  private updateGhosts(dt: number) {
    const frightened = this.frightT > 0;
    for (const g of this.ghosts) {
      g.wobble += dt * 6;
      if (g.pushPath.length) { this.advanceGhostPush(g, dt); continue; }
      if (g.pushGraceT > 0) { g.pushGraceT = Math.max(0, g.pushGraceT - dt); continue; }
      if (g.stunT > 0) { g.stunT -= dt; continue; }

      if (g.state === 'pen') {
        // idle bounce in the pen
        g.exitT -= dt;
        g.y += Math.sin(this.time * 2.4 + g.penSlot * 1.7) * 6 * dt;
        if (g.exitT <= 0) g.state = 'exit';
        continue;
      }
      if (g.state === 'exit' || (g.state === 'eyes' && this.isInPen(g))) {
        this.moveGhostTowardGate(g, dt, g.state === 'eyes');
        continue;
      }
      const speedMul = g.state === 'eyes' ? 2.05 : frightened ? 0.62 : (Math.floor(this.py / TILE) === 10 ? 0.55 : 1);
      const speed = this.ghostSpeed() * speedMul * TILE;
      this.moveEntity(g, g.dir, speed, dt, true, false, true, () => this.ghostChooseDir(g, frightened));
    }
  }
  private isInPen(g: Ghost) {
    return g.y > 9.4 * TILE && g.y < 12 * TILE && g.x > 7 * TILE && g.x < 14 * TILE;
  }
  private moveGhostTowardGate(g: Ghost, dt: number, isEyes: boolean) {
    // stage 1: horizontal alignment with gate column; stage 2: pass through gate
    const gateX = 10 * TILE + TILE / 2;
    const speed = (isEyes ? 7.4 : 3.4) * TILE * dt;
    if (Math.abs(g.x - gateX) > 6) {
      g.x += Math.sign(gateX - g.x) * speed;
      g.dir = gateX > g.x ? 'right' : 'left';
    } else {
      g.x += (gateX - g.x) * 0.25;
      const targetY = isEyes ? 10.6 * TILE : 8 * TILE + TILE / 2;
      g.y += Math.sign(targetY - g.y) * speed;
      g.dir = targetY > g.y ? 'down' : 'up';
      if (Math.abs(g.y - targetY) < 8) {
        if (isEyes) { g.y = 10.5 * TILE; g.state = 'pen'; g.exitT = 1; g.stunT = 0; }
        else { g.x = gateX; g.y = targetY; g.state = 'chase'; g.dir = Math.random() < 0.5 ? 'left' : 'right'; }
      }
    }
  }
  private ghostChooseDir(g: Ghost, frightened: boolean): DirName {
    // target selection
    const pt = this.tileAtPx(this.px, this.py);
    const { cx: pcx, cy: pcy } = pt;
    const { cx: gcx, cy: gcy } = this.tileAtPx(g.x, g.y);
    let target: { x: number; y: number };
    if (frightened) {
      target = { x: Math.random() * COLS, y: Math.random() * ROWS };
    } else if (g.state === 'eyes') {
      target = { x: 10, y: 9 };
    } else {
      switch (g.kind) {
        case 'stalker': target = { x: pcx, y: pcy }; break;
        case 'interceptor': {
          const dv = DIRV[this.pDir];
          target = { x: pcx + dv.x * 4, y: pcy + dv.y * 4 };
          break;
        }
        case 'wraith': {
          // relentless two-tile read on the player's vector
          const dv = DIRV[this.pDir];
          target = { x: pcx + dv.x * 2, y: pcy + dv.y * 2 };
          break;
        }
        case 'flanker': {
          const stalker = this.ghosts.find(o => o.kind === 'stalker');
          const sx = stalker ? Math.floor(stalker.x / TILE) : pcx;
          const sy = stalker ? Math.floor(stalker.y / TILE) : pcy;
          target = { x: pcx + (pcx - sx), y: pcy + (pcy - sy) };
          break;
        }
        case 'glitch': {
          const d = dist(g.x, g.y, this.px, this.py) / TILE;
          target = d > 8 ? { x: pcx, y: pcy } : g.scatter;
          break;
        }
      }
    }
    if (frightened) {
      const available = (Object.keys(DIRV) as DirName[]).filter(name => {
        const d = DIRV[name];
        return name !== OPP[g.dir] && this.canWalk(gcx + d.x, gcy + d.y, false, false);
      });
      return available[Math.floor(Math.random() * available.length)] ?? OPP[g.dir];
    }
    return this.pathDirection(g, target, g.state === 'eyes', g.state !== 'eyes');
  }

  private nearestGhost(maxDist: number): Ghost | null {
    let best: Ghost | null = null, bd = maxDist;
    for (const g of this.ghosts) {
      if (g.state === 'eyes') continue;
      const d = dist(g.x, g.y, this.px, this.py);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }
  private dronePos() {
    return { x: this.px + Math.cos(this.droneAngle) * TILE * 0.95, y: this.py + Math.sin(this.droneAngle) * TILE * 0.95 };
  }

  private updateBoss(dt: number) {
    const b = this.boss!, spec = this.theme.boss!;
    b.hitFlash = Math.max(0, b.hitFlash - dt);
    b.contactCd = Math.max(0, b.contactCd - dt);
    b.fireT -= dt; b.hazardT -= dt; b.capsuleT -= dt;
    const enraged = b.hp <= b.maxHp / 2;
    const speed = (enraged ? 1.8 : 1.3) * TILE;
    const target = this.tileAtPx(this.px, this.py);
    this.moveEntity(b, b.dir, speed, dt, false, false, true,
      () => this.pathDirection(b, { x: target.cx, y: target.cy }));
    if (b.fireT <= 0) {
      b.fireT = Math.max(1.25, (enraged ? 2.0 : 2.9) - Math.min(.6, spec.tier * .06));
      const aim = Math.atan2(this.py - b.y, this.px - b.x);
      const angles = spec.pattern === 'radial' ? Array.from({ length: enraged ? 8 : 6 }, (_, i) => aim + i * TAU / (enraged ? 8 : 6))
        : spec.pattern === 'fan' || enraged ? [aim - .32, aim, aim + .32] : [aim];
      for (const angle of angles) {
        const velocity = (3.25 + Math.min(.8, spec.tier * .1)) * TILE;
        this.orbs.push({ x: b.x, y: b.y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
          dmg: 1, stun: 0, friendly: false, color: spec.color, r: 7, life: 5 });
      }
      sound.laser(); this.spawnBurst(b.x, b.y, spec.color, 8, 160, 'ember');
    }
    if (b.hazardT <= 0) {
      b.hazardT = Math.max(3.5, 6 - spec.tier * .1);
      for (let i = 0; i < Math.min(5, 2 + spec.tier); i++) {
        const angle = Math.random() * TAU, r = (1.5 + Math.random() * 2) * TILE;
        const x = clamp(Math.floor((this.px + Math.cos(angle) * r) / TILE), 1, COLS - 2);
        const y = clamp(Math.floor((this.py + Math.sin(angle) * r) / TILE), 1, ROWS - 2);
        if (this.tiles.tiles[y][x] !== T.PELLET && this.tiles.tiles[y][x] !== T.FLOOR) continue;
        if (this.hazards.length < 9) this.hazards.push({ x: x * TILE + 16, y: y * TILE + 16, t: 0, maxT: 7, tickCd: 0 });
      }
      sound.bossRoar();
    }
    // Power nodes replenish throughout boss fights, even if all pellets were already eaten.
    if (b.capsuleT <= 0) { b.capsuleT = 13; this.rebootCapsules(); }
    if (dist(b.x, b.y, this.px, this.py) < TILE * .82) {
      if (this.overdriveActive() && b.contactCd <= 0) {
        b.contactCd = .65; this.damageBoss(this.playerDamageMul());
      } else if (!this.overdriveActive()) this.damagePlayer(1, b.x, b.y);
    }
    for (const h of this.hazards) { h.t += dt; h.tickCd = Math.max(0, h.tickCd - dt); }
    this.hazards = this.hazards.filter(h => h.t < h.maxT);
    const immune = this.gadgetDef()?.id === 'jetpack' || this.capeDef()?.id === 'celestial' || this.overdriveActive();
    if (!immune && this.invulnT <= 0 && this.dashT <= 0) for (const h of this.hazards) {
      if (h.t > .8 && h.tickCd <= 0 && dist(h.x, h.y, this.px, this.py) < TILE * .45) {
        h.tickCd = 1.4; this.damagePlayer(1, h.x, h.y); break;
      }
    }
  }
  private knockbackPlayer(fromX: number, fromY: number) {
    // A hit must never teleport the runner inside a thin wall.
    const dx = this.px - fromX, dy = this.py - fromY;
    this.spawnBurst(this.px, this.py, '#ff0054', 5, Math.hypot(dx, dy) + 80, 'spark');
  }

  private updateProjectiles(dt: number) {
    // player bolts
    this.bolts = this.bolts.filter(p => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      const { cx, cy } = this.tileAtPx(p.x, p.y);
      if (this.tiles.tiles[cy][cx] === T.WALL) { this.spawnBurst(p.x, p.y, p.color, 5, 140, 'spark'); return false; }
      if (p.life <= 0) return false;
      let consumed = false;
      for (const g of this.ghosts) {
        if (g.state === 'eyes') continue;
        if (dist(g.x, g.y, p.x, p.y) < TILE * 0.42) {
          g.stunT = Math.max(g.stunT, p.stun);
          this.spawnBurst(p.x, p.y, p.color, 7, 190, 'spark');
          consumed = true;
          break;
        }
      }
      if (!consumed && this.boss && dist(this.boss.x, this.boss.y, p.x, p.y) < TILE * 1.05) {
        this.damageBoss(p.dmg * this.playerDamageMul());
        consumed = true;
      }
      if (!consumed) {
        // bolts vaporize hostile orbs
        for (let i = 0; i < this.orbs.length; i++) {
          if (dist(this.orbs[i].x, this.orbs[i].y, p.x, p.y) < TILE * 0.4) {
            this.spawnBurst(p.x, p.y, '#ff7ad9', 6, 170, 'spark');
            this.orbs.splice(i, 1);
            consumed = true;
            break;
          }
        }
      }
      return !consumed;
    });
    // hostile orbs
    this.orbs = this.orbs.filter(p => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      const { cx, cy } = this.tileAtPx(p.x, p.y);
      if (this.tiles.tiles[cy][cx] === T.WALL) { this.spawnBurst(p.x, p.y, '#f72585', 4, 120, 'ember'); return false; }
      if (p.life <= 0) return false;
      if (this.dashT <= 0 && this.invulnT <= 0 && dist(p.x, p.y, this.px, this.py) < TILE * 0.42) {
        this.damagePlayer(1, p.x, p.y);
        this.spawnBurst(p.x, p.y, '#f72585', 8, 200, 'spark');
        return false;
      }
      return true;
    });
  }

  private updateSpawns(dt: number) {
    // quantum gem
    this.gemT -= dt;
    if (this.gem) { this.gem.t += dt; if (this.gem.t > 9) this.gem = null; }
    if (!this.gem && this.gemT <= 0) {
      this.gemT = 13;
      const c = { x: 10, y: 16 };
      for (let tries = 0; tries < 24; tries++) {
        const ang = Math.random() * TAU, rr = Math.random() * 4.2 * TILE;
        const cx = clamp(Math.floor((c.x * TILE + Math.cos(ang) * rr) / TILE), 1, COLS - 2);
        const cy = clamp(Math.floor((c.y * TILE + Math.sin(ang) * rr) / TILE), 1, ROWS - 2);
        const t = this.tiles.tiles[cy][cx];
        if (t === T.PELLET || t === T.FLOOR) { this.gem = { x: cx * TILE + 16, y: cy * TILE + 16, t: 0 }; sound.powerupSpawn(); break; }
      }
    }
    // power-up pickup
    this.pickupT -= dt;
    if (this.pickup) {
      this.pickup.t += dt;
      if (this.pickup.t > this.pickup.maxT) this.pickup = null;
    }
    if (!this.pickup && this.pickupT <= 0) {
      this.pickupT = 15 + Math.random() * 6;
      const owned = (Object.keys(this.opts.save.powerups) as PowerUpId[]).filter(id => (this.opts.save.powerups[id] ?? 0) > 0);
      if (owned.length) {
        for (let tries = 0; tries < 24; tries++) {
          const cx = 1 + Math.floor(Math.random() * (COLS - 2));
          const cy = 1 + Math.floor(Math.random() * (ROWS - 2));
          const t = this.tiles.tiles[cy][cx];
          if (t === T.PELLET || t === T.FLOOR) {
            this.pickup = { x: cx * TILE + 16, y: cy * TILE + 16, id: owned[Math.floor(Math.random() * owned.length)], t: 0, maxT: 11 };
            sound.powerupSpawn();
            break;
          }
        }
      }
    }
  }
  private applyPickup(id: PowerUpId) {
    const lvl = Math.max(1, this.powerLvl(id));
    const def = POWERUPS.find(p => p.id === id)!;
    switch (id) {
      case 'sonic': this.turboTotal = 3 + lvl * 1.5; this.turboT = this.turboTotal; break;
      case 'aegis': this.shield = Math.min(3, this.shield + (lvl >= 3 ? 2 : 1)); this.aegisT = 6 + lvl * 2; break;
      case 'magnet': this.magnetTotal = 6 + lvl * 2; this.magnetT = this.magnetTotal; this.magnetRadius = 2 + lvl; break;
      case 'pulse': this.pulseArmed = true; break;
      case 'chrono': this.chronoTotal = 3.5 + lvl * 1.5; this.chronoT = this.chronoTotal; break;
      case 'aero': this.dashCd = 0; this.aeroTotal = 3 + lvl; this.aeroT = this.aeroTotal; break;
      case 'nova': this.novaTotal = 4 + lvl * 1.5; this.novaT = this.novaTotal; break;
    }
    this.addFloater(this.px, this.py - 28, def.name, def.color, 14);
    sound.capsule();
    this.spawnRing(this.px, this.py, def.color, 4);
  }
  private checkPickupCollisions() {
    if (this.pickup && dist(this.px, this.py, this.pickup.x, this.pickup.y) < TILE * 0.5) {
      this.applyPickup(this.pickup.id);
      this.pickup = null;
    }
  }
  private checkGhostCollisions() {
    const vulnerable = this.overdriveActive();
    for (const g of this.ghosts) {
      if (g.pushPath.length || g.pushGraceT > 0) continue;
      const d = dist(g.x, g.y, this.px, this.py);
      if (d > TILE * 0.62) continue;
      const edible = g.state !== 'eyes' && (vulnerable || g.stunT > 0);
      if (edible) {
        this.ghostsEaten++;
        this.combo = Math.min(this.combo + 1, 4);
        const pts = Math.round([200, 400, 800, 1600][this.combo - 1] * this.scoreMulEff());
        this.score += pts;
        this.coinsRun += Math.max(1, Math.round(25 * this.combo * this.coinMul()));
        g.state = 'eyes';
        g.stunT = 0;
        sound.ghostEat();
        this.shake = Math.max(this.shake, 8);
        this.flash('#00f5d4', 0.25);
        this.addFloater(g.x, g.y - 16, `+${pts}`, '#00f5d4', 17);
        if (this.combo > 1) this.addFloater(g.x, g.y - 38, `COMBO ×${this.combo}`, '#fee440', 13);
        this.spawnShockwave(g.x, g.y, g.color);
        continue;
      }
      if (g.state === 'eyes') continue;
      if (this.dashT > 0 || this.invulnT > 0) continue; // dash & respawn are intangible
      this.damagePlayer(1, g.x, g.y);
    }
  }
  private damagePlayer(amount: number, fromX: number, fromY: number) {
    if (this.state !== 'playing' || this.invulnT > 0 || this.dashT > 0) return;
    if (this.shield > 0) {
      this.shield -= 1;
      sound.shieldBreak();
      this.flash('#38bdf8', 0.3);
      this.spawnRing(this.px, this.py, '#38bdf8', 4);
      this.addFloater(this.px, this.py - 26, 'SHIELD DOWN', '#38bdf8', 14);
      this.invulnT = 1.1;
      return;
    }
    this.hearts -= amount;
    sound.hit();
    this.shake = Math.max(this.shake, 15);
    this.flash('#ff0054', 0.42);
    this.spawnShockwave(this.px, this.py, '#ff0054');
    this.knockbackPlayer(fromX, fromY);
    if (this.hearts <= 0) {
      // nano-med revive core
      if (this.gadgetDef()?.id === 'revive' && !this.reviveUsed) {
        this.reviveUsed = true;
        this.hearts = 1;
        this.invulnT = 2.6;
        sound.levelClear();
        this.flash('#34d399', 0.5);
        this.addFloater(this.px, this.py - 40, 'NANO-MED REVIVE', '#34d399', 19);
        this.spawnShockwave(this.px, this.py, '#34d399');
        return;
      }
      this.state = 'dying';
      this.stateT = 0;
      sound.explosion(true);
      this.spawnShockwave(this.px, this.py, '#ff0054');
    } else {
      this.addFloater(this.px, this.py - 30, 'HULL BREACH', '#ff0054', 15);
      this.invulnT = 2.0;
      this.resetPositions();
    }
  }
  private resetPositions() {
    this.px = PLAYER_SPAWN.x; this.py = PLAYER_SPAWN.y;
    this.trail.length = 0;
    this.stride = 0;
    this.moving = false;
    this.pDir = 'left'; this.pNext = 'left';
    this.frightT = 0;
    this.ghosts = this.ghosts.map((g, i) => ({
      ...g, state: 'pen' as GhostState, x: (9 + (i % 3)) * TILE + TILE / 2, y: 10.4 * TILE + (i >= 3 ? TILE * 0.9 : 0),
      exitT: 0.8 + i * 0.9, stunT: 0, dir: 'up' as DirName, pushPath: [], pushGraceT: 0,
    }));
  }

  private updateFx(dt: number) {
    this.particles = this.particles.filter(p => {
      p.life += dt;
      if (p.life >= p.maxLife) return false;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= (1 - 2.1 * dt); p.vy *= (1 - 2.1 * dt);
      if (p.kind === 'shard') p.vy += 240 * dt;
      p.rot += p.vrot * dt;
      return true;
    });
    this.floaters = this.floaters.filter(f => { f.life += dt; f.y -= 34 * dt; return f.life < f.maxLife; });
  }

  private progress(status: RunStatus = 'playing'): RunProgress {
    const victory = this.state === 'clear';
    return {
      runId: this.runId, sector: this.sector, hero: this.heroId(), difficulty: this.opts.save.difficulty,
      status: victory ? 'victory' : this.hearts <= 0 ? 'defeat' : status, victory,
      score: Math.floor(this.score), coinsCollected: this.coinsRun,
      pelletsEaten: this.pelletsEaten, ghostsEaten: this.ghostsEaten,
      gemsEaten: this.gemsEaten, capsulesEaten: this.capsulesEaten,
    };
  }
  flushProgress(status: RunStatus = 'playing') {
    if (this.ended || !this.opts.onProgress || (!this.pelletsEaten && !this.coinsRun && this.state !== 'clear')) return;
    const snapshot = this.progress(status), signature = JSON.stringify(snapshot);
    if (signature !== this.lastProgress) { this.lastProgress = signature; this.opts.onProgress(snapshot); }
  }
  private finishRun(victory: boolean) {
    if (this.ended) return;
    const snapshot = { ...this.progress(victory ? 'victory' : 'defeat'), victory };
    this.ended = true; this.state = 'ended';
    this.emitHud(); sound.stopBgm();
    if (!victory) sound.gameOver();
    this.opts.onEnd(snapshot);
  }
  private emitHud() {
    const active: HudSnapshot['powerups'] = [];
    if (this.turboT > 0) active.push({ id: 'sonic', name: 'SONIC TURBO', remaining: this.turboT, total: this.turboTotal, color: '#00f5d4' });
    if (this.magnetT > 0) active.push({ id: 'magnet', name: 'FLUX MAGNET', remaining: this.magnetT, total: this.magnetTotal, color: '#f472b6' });
    if (this.chronoT > 0) active.push({ id: 'chrono', name: 'CHRONO WARP', remaining: this.chronoT, total: this.chronoTotal, color: '#a78bfa' });
    if (this.novaT > 0) active.push({ id: 'nova', name: 'QUANTUM NOVA', remaining: this.novaT, total: this.novaTotal, color: '#f72585' });
    if (this.aeroT > 0) active.push({ id: 'aero', name: 'AERO THRUSTER', remaining: this.aeroT, total: this.aeroTotal, color: '#7dd3fc' });
    if (this.frightT > 0) active.push({ id: 'overdrive', name: 'OVERDRIVE', remaining: this.frightT, total: this.frightMax, color: '#00f5d4' });
    if (this.pulseArmed) active.push({ id: 'pulse', name: 'PULSE READY', remaining: 1, total: 1, color: '#fee440' });
    this.opts.onHud({
      score: Math.floor(this.score), coins: this.coinsRun,
      hearts: this.hearts, maxHearts: this.maxHearts, shield: this.shield,
      pelletsLeft: this.pelletsLeft, pelletsTotal: this.tiles.pelletsTotal,
      overdrive: this.frightT, overdriveMax: this.frightMax, scoreMul: this.scoreMul,
      dashReady: 1 - clamp(this.dashCd / this.dashCooldownMax(), 0, 1),
      attackCd: this.attackCd,
      combo: this.combo,
      powerups: active,
      boss: this.boss ? { hp: this.boss.hp, maxHp: this.boss.maxHp, name: this.theme.boss!.name, color: this.theme.boss!.color } : null,
      time: this.time,
    });
  }

  /* ════════════ RENDER ════════════ */
  private buildWallLayer() {
    const c = document.createElement('canvas');
    c.width = MAZE_W; c.height = MAZE_H;
    const g = c.getContext('2d')!;
    const { fogA, fogB, wall, wallHi, crack } = this.theme;
    // floor backdrop
    const grad = g.createRadialGradient(MAZE_W / 2, MAZE_H / 2, 40, MAZE_W / 2, MAZE_H / 2, MAZE_W * 0.75);
    grad.addColorStop(0, fogA); grad.addColorStop(1, fogB);
    g.fillStyle = grad; g.fillRect(0, 0, MAZE_W, MAZE_H);
    // micro grid
    g.strokeStyle = 'rgba(56,189,248,0.05)'; g.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) { g.beginPath(); g.moveTo(x * TILE + 0.5, 0); g.lineTo(x * TILE + 0.5, MAZE_H); g.stroke(); }
    for (let y = 0; y <= ROWS; y++) { g.beginPath(); g.moveTo(0, y * TILE + 0.5); g.lineTo(MAZE_W, y * TILE + 0.5); g.stroke(); }
    // pen interior
    g.fillStyle = 'rgba(14,16,36,0.9)';
    g.fillRect(7 * TILE, 10 * TILE, 7 * TILE, 2 * TILE);
    g.fillRect(7 * TILE, 11 * TILE, 7 * TILE, TILE);
    // walls — neon conduits
    const hash = (x: number, y: number) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >> 13)) * 1274126177; return ((h ^ (h >> 16)) >>> 0) / 4294967295; };
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (this.tiles.tiles[y][x] !== T.WALL) continue;
      const px = x * TILE, py = y * TILE;
      const wg = g.createLinearGradient(px, py, px, py + TILE);
      wg.addColorStop(0, wall); wg.addColorStop(0.5, '#05060f'); wg.addColorStop(1, wall);
      g.fillStyle = wg;
      g.beginPath();
      g.roundRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5, 7);
      g.fill();
      // neon edge
      g.shadowColor = wallHi; g.shadowBlur = 12;
      g.strokeStyle = wallHi; g.lineWidth = 2; g.globalAlpha = 0.9;
      g.beginPath(); g.roundRect(px + 3.5, py + 3.5, TILE - 7, TILE - 7, 6); g.stroke();
      g.shadowBlur = 0; g.globalAlpha = 1;
      // circuit trace detail
      const h = hash(x, y);
      g.strokeStyle = crack; g.globalAlpha = 0.5; g.lineWidth = 1.1;
      const mx = px + TILE / 2, my = py + TILE / 2;
      g.beginPath();
      if (h < 0.33) { g.moveTo(px + 6, my); g.lineTo(mx, my); g.lineTo(mx, py + 6); }
      else if (h < 0.66) { g.moveTo(px + TILE - 6, my); g.lineTo(mx, my); g.lineTo(mx, py + TILE - 6); }
      else { g.moveTo(px + 6, my); g.lineTo(px + TILE - 6, my); }
      g.stroke();
      g.fillStyle = crack;
      g.beginPath(); g.arc(mx, my, 1.6, 0, TAU); g.fill();
      g.globalAlpha = 1;
    }
    this.wallLayer = c;
  }

  private render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, MAZE_W, MAZE_H);
    ctx.save();
    if (this.shake > 0.2) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);

    // ── static wall layer ──
    if (this.wallLayer) ctx.drawImage(this.wallLayer, 0, 0);

    // warp tunnel mouth glow
    for (const side of [0, MAZE_W]) {
      const gg = ctx.createRadialGradient(side, 10.5 * TILE, 2, side, 10.5 * TILE, TILE * 1.6);
      gg.addColorStop(0, 'rgba(247,37,133,0.55)'); gg.addColorStop(1, 'transparent');
      ctx.fillStyle = gg; ctx.fillRect(side === 0 ? 0 : MAZE_W - TILE * 2, 9 * TILE, TILE * 2, 3 * TILE);
    }

    // expres lanes chevrons
    if (this.theme.mod === 'express') {
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 6);
      ctx.strokeStyle = '#fb923c'; ctx.lineWidth = 3; ctx.shadowColor = '#fb923c'; ctx.shadowBlur = 10;
      for (const row of this.tiles.expressRows) {
        const y = row * TILE + TILE / 2;
        for (let x = 40; x < MAZE_W - 20; x += 68) {
          const off = (this.time * 140) % 68;
          ctx.beginPath(); ctx.moveTo(x + off, y - 6); ctx.lineTo(x + off + 10, y); ctx.lineTo(x + off, y + 6); ctx.stroke();
        }
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    }

    // teleport pads
    if (this.theme.mod === 'teleport') {
      for (const pad of this.tiles.pads) {
        const x = pad.x * TILE + 16, y = pad.y * TILE + 16;
        ctx.strokeStyle = '#a5b4fc'; ctx.shadowColor = '#818cf8'; ctx.shadowBlur = 14; ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(x, y, 9 + Math.sin(this.time * 4) * 2, 0, TAU); ctx.stroke();
        ctx.save(); ctx.translate(x, y); ctx.rotate(this.time * 2.1);
        ctx.beginPath(); ctx.ellipse(0, 0, 12, 4.5, 0, 0, TAU); ctx.stroke();
        ctx.restore(); ctx.shadowBlur = 0;
      }
    }

    // laser gates
    if (this.theme.mod === 'lasers') this.renderLaserGates(ctx);

    // ghost-pen gate (glass)
    ctx.fillStyle = 'rgba(56,189,248,0.28)';
    ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 8;
    ctx.fillRect(8.9 * TILE, 9 * TILE + 10, TILE * 2.2, 5);
    ctx.shadowBlur = 0;

    // ── collectibles ──
    this.renderCollectibles(ctx);

    // ── hazards ──
    for (const h of this.hazards) {
      const a = 0.55 + 0.4 * Math.sin(this.time * 9 + h.x);
      ctx.save(); ctx.translate(h.x, h.y); ctx.globalAlpha = a;
      ctx.strokeStyle = '#e879f9'; ctx.shadowColor = '#c026d3'; ctx.shadowBlur = 12; ctx.lineWidth = 2;
      const s = 11 + Math.sin(this.time * 12 + h.y) * 2;
      ctx.strokeRect(-s / 2, -s / 2, s, s);
      ctx.beginPath(); ctx.moveTo(-s / 2, 0); ctx.lineTo(s / 2, 0); ctx.moveTo(0, -s / 2); ctx.lineTo(0, s / 2); ctx.stroke();
      ctx.restore();
    }

    // ── gem ──
    if (this.gem) {
      const g = 1 + Math.sin(this.time * 5) * 0.15;
      ctx.save(); ctx.translate(this.gem.x, this.gem.y); ctx.rotate(this.time * 1.8); ctx.scale(g, g);
      ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 18;
      const grad = ctx.createLinearGradient(-8, -8, 8, 8);
      grad.addColorStop(0, '#e0f2fe'); grad.addColorStop(0.5, '#38bdf8'); grad.addColorStop(1, '#0369a1');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(8, 0); ctx.lineTo(0, 11); ctx.lineTo(-8, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.shadowBlur = 0;
    }
    // pickup
    if (this.pickup) this.renderPickup(ctx, this.pickup);

    // ── boss ──
    if (this.boss) this.renderBoss(ctx, this.boss);

    // ── projectiles ──
    for (const p of this.bolts) {
      ctx.shadowColor = p.color; ctx.shadowBlur = 10; ctx.fillStyle = '#f0f9ff';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, p.r + 2.5, p.r - 1, Math.atan2(p.vy, p.vx), 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
    }
    for (const p of this.orbs) {
      ctx.shadowColor = p.color; ctx.shadowBlur = 14;
      const og = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r + 2);
      og.addColorStop(0, '#fff1f7'); og.addColorStop(0.4, p.color); og.addColorStop(1, `${p.color}00`);
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 2, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
    }

    // ── ghosts ──
    for (const g of this.ghosts) this.renderGhost(ctx, g);

    // ── drone companion ──
    if (this.gadgetDef()?.id === 'drone') {
      const dp = this.dronePos();
      ctx.fillStyle = '#94a3b8'; ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(dp.x, dp.y, 5.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#38bdf8'; ctx.beginPath(); ctx.arc(dp.x, dp.y, 2.4, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(56,189,248,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(this.px, this.py, TILE * 0.95, this.droneAngle - 0.7, this.droneAngle + 0.2); ctx.stroke();
    }

    // ── player ──
    this.renderPlayer(ctx);

    // Only the Pusher"r's short kinetic wave is new; the rest of the playfield is unchanged.
    if (this.pusherFx) {
      const wave = this.pusherFx, age = 1 - wave.t / .28;
      ctx.save();
      ctx.translate(wave.x, wave.y); ctx.rotate(Math.atan2(wave.dy, wave.dx));
      ctx.shadowColor = '#00f5d4'; ctx.shadowBlur = 14; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const progress = age - i * .13;
        if (progress < 0) continue;
        ctx.globalAlpha = (1 - age) * (1 - i * .2);
        ctx.strokeStyle = i === 0 ? '#e4ffff' : '#00f5d4'; ctx.lineWidth = i === 0 ? 3 : 2;
        ctx.beginPath();
        if (wave.radial) ctx.arc(0, 0, Math.max(4, wave.range * progress), 0, TAU);
        else ctx.ellipse(wave.range * progress, 0, 7 + progress * 7, 10 + progress * 27, 0, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // ── particles ──
    this.renderParticles(ctx);

    // ── floaters ──
    for (const f of this.floaters) {
      const a = 1 - f.life / f.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `700 ${f.size}px "Orbitron Variable", sans-serif`;
      ctx.textAlign = 'center';
      ctx.shadowColor = f.color; ctx.shadowBlur = 14;
      ctx.fillStyle = f.color;
      const margin = ctx.measureText(f.text).width / 2 + 6;
      ctx.fillText(f.text, clamp(f.x, margin, MAZE_W - margin), Math.max(f.size + 4, f.y));
      ctx.restore();
    }

    // ── ready banner ──
    if (this.state === 'ready') {
      const pulse = 0.7 + 0.3 * Math.sin(this.time * 9);
      ctx.save();
      ctx.textAlign = 'center'; ctx.globalAlpha = pulse;
      ctx.font = '900 34px "Orbitron Variable", sans-serif';
      ctx.fillStyle = this.theme.accent; ctx.shadowColor = this.theme.accent; ctx.shadowBlur = 26;
      ctx.fillText(this.theme.sub, MAZE_W / 2, MAZE_H / 2 - 26);
      ctx.font = '800 21px "Orbitron Variable", sans-serif';
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 12;
      ctx.fillText('JACK IN', MAZE_W / 2, MAZE_H / 2 + 12);
      ctx.restore();
    }

    ctx.restore();

    // ── impact flash ──
    if (this.flashA > 0.01) {
      const fg = ctx.createRadialGradient(MAZE_W / 2, MAZE_H / 2, MAZE_W * 0.22, MAZE_W / 2, MAZE_H / 2, MAZE_W * 0.72);
      fg.addColorStop(0, 'rgba(0,0,0,0)');
      fg.addColorStop(1, this.flashColor);
      ctx.save(); ctx.globalAlpha = this.flashA; ctx.fillStyle = fg; ctx.fillRect(0, 0, MAZE_W, MAZE_H); ctx.restore();
    }
  }

  private renderLaserGates(ctx: CanvasRenderingContext2D) {
    const closed = this.laserClosed(), warn = this.laserWarn();
    for (const gpos of this.tiles.lasers) {
      const x = gpos.x * TILE, y = gpos.y * TILE;
      if (closed) {
        // solid beam
        ctx.save();
        const grad = ctx.createLinearGradient(x, y, x + TILE, y);
        grad.addColorStop(0, 'rgba(255,0,84,0.05)'); grad.addColorStop(0.5, '#ff0054'); grad.addColorStop(1, 'rgba(255,0,84,0.05)');
        ctx.fillStyle = grad; ctx.shadowColor = '#ff0054'; ctx.shadowBlur = 16;
        ctx.fillRect(x + 1, y + 12, TILE - 2, 8);
        ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 2, y + 14.5, TILE - 4, 3);
        ctx.restore();
      } else if (warn) {
        const blink = Math.sin(this.time * 22) > 0;
        ctx.save(); ctx.globalAlpha = blink ? 0.9 : 0.25;
        ctx.fillStyle = '#ff0054'; ctx.shadowColor = '#ff0054'; ctx.shadowBlur = 14;
        ctx.fillRect(x + 1, y + 13, TILE - 2, 6);
        ctx.restore();
      } else {
        // faint emitter nodes when open
        ctx.save(); ctx.globalAlpha = 0.6;
        ctx.fillStyle = '#450a0a'; ctx.fillRect(x + 10, y + 10, 5, 12); ctx.fillRect(x + TILE - 15, y + 10, 5, 12);
        ctx.restore();
      }
    }
  }

  private renderCollectibles(ctx: CanvasRenderingContext2D) {
    const t = this.time;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const tt = this.tiles.tiles[y][x];
      const px = x * TILE + 16, py = y * TILE + 16;
      const coinVal = this.coinGrid[y * COLS + x];
      if (coinVal > 0) {
        const spin = Math.abs(Math.cos(t * 3.4 + (x * 7 + y * 13) * 0.61));
        const halfWidth = 9 + spin * 9;
        ctx.drawImage(this.coinSprite, px - halfWidth, py - 18, halfWidth * 2, 36);
        if (coinVal === 5) { ctx.fillStyle = '#fff'; ctx.fillRect(px - 1, py - 1, 2, 2); }
      } else if (tt === T.PELLET) {
        const r = 18 + Math.sin(t * 3.1 + x * 1.3 + y * 2.1) * 3;
        ctx.drawImage(this.pelletSprite, px - r, py - r, r * 2, r * 2);
      } else if (tt === T.CAPSULE) {
        const pulse = 1 + Math.sin(t * 4.4) * 0.16;
        const grad = ctx.createRadialGradient(px, py, 2, px, py, 12 * pulse);
        grad.addColorStop(0, '#fffbe0'); grad.addColorStop(0.35, '#fee440'); grad.addColorStop(1, 'rgba(254,228,64,0)');
        ctx.fillStyle = grad; ctx.shadowColor = '#fee440'; ctx.shadowBlur = 20;
        ctx.beginPath(); ctx.arc(px, py, 12 * pulse, 0, TAU); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(254,228,64,0.9)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(px, py, 15 * pulse, 0, TAU); ctx.stroke();
      }
    }
  }

  private renderPickup(ctx: CanvasRenderingContext2D, p: Pickup) {
    const def = POWERUPS.find(d => d.id === p.id)!;
    const blink = p.maxT - p.t < 2.5 ? (Math.sin(this.time * 14) > 0 ? 1 : 0.35) : 1;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.globalAlpha = blink;
    ctx.shadowColor = def.color; ctx.shadowBlur = 16;
    ctx.strokeStyle = def.color; ctx.fillStyle = 'rgba(9,10,21,0.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill(); ctx.stroke();
    // inner glyph — bolt
    ctx.fillStyle = def.color;
    ctx.beginPath(); ctx.moveTo(1.5, -6.5); ctx.lineTo(-3.5, 1.5); ctx.lineTo(0, 1.5); ctx.lineTo(-1.5, 6.5); ctx.lineTo(3.5, -1.5); ctx.lineTo(0, -1.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  private renderGhost(ctx: CanvasRenderingContext2D, g: Ghost) {
    const fright = this.frightT > 0;
    const flicker = fright && this.frightT < 2 && Math.sin(this.time * 16) > 0;
    const eaten = g.state === 'eyes';
    ctx.save();
    ctx.translate(g.x, g.y);

    if (eaten) {
      // floating eyes only
      this.drawEyes(ctx, g.dir, 1.15);
      ctx.restore();
      return;
    }
    const bodyColor = fright ? (flicker ? '#f8fafc' : '#00c2ff') : g.stunT > 0 ? '#8a6d1d' : g.color;
    const bob = Math.sin(g.wobble) * 1.6;
    ctx.translate(0, bob);

    if (g.pushPath.length || g.pushGraceT > 0) {
      ctx.strokeStyle = '#c8fff8'; ctx.lineWidth = 1.5; ctx.shadowColor = '#00f5d4'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(0, 0, TILE * .47, this.time * 12, this.time * 12 + Math.PI * 1.5); ctx.stroke();
    }
    // glow aura
    ctx.shadowColor = bodyColor; ctx.shadowBlur = fright ? 22 : 15;
    ctx.fillStyle = bodyColor;
    // dome + skirt
    const w = TILE * 0.36, h = TILE * 0.34;
    ctx.beginPath();
    ctx.moveTo(-w, h * 0.55);
    ctx.lineTo(-w, -h * 0.1);
    ctx.arc(0, -h * 0.1, w, Math.PI, 0);
    ctx.lineTo(w, h * 0.55);
    // wavy skirt
    const waves = 4, seg = (2 * w) / waves;
    for (let i = 0; i < waves; i++) {
      const sx = w - seg * i;
      const up = Math.sin(this.time * 12 + g.id * 2 + i * Math.PI) > 0;
      ctx.lineTo(sx - seg * 0.5, up ? h * 0.18 : h * 0.55);
      ctx.lineTo(sx - seg, h * 0.55);
    }
    ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    // inner shading
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath(); ctx.ellipse(0, h * 0.32, w * 0.82, h * 0.3, 0, 0, Math.PI); ctx.fill();

    if (fright) {
      // scared face
      ctx.fillStyle = '#dbeafe';
      ctx.beginPath(); ctx.arc(-5.5, -2, 2.6, 0, TAU); ctx.arc(5.5, -2, 2.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#dbeafe'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = -3; i <= 3; i++) {
        const x = i * 2.6; const y = 6 + ((i % 2 === 0) ? -1.6 : 1.6);
        if (i === -3) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    } else if (g.stunT > 0) {
      // dizzy spiral eyes
      ctx.strokeStyle = '#fef9c3'; ctx.lineWidth = 1.6;
      for (const ex of [-5.5, 5.5]) {
        ctx.beginPath();
        for (let a = 0; a < TAU * 1.6; a += 0.35) {
          const r = 0.4 + a * 0.75;
          const x = ex + Math.cos(a + this.time * 6) * r, y = -3 + Math.sin(a + this.time * 6) * r;
          if (a === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    } else {
      this.drawEyes(ctx, g.dir, 1);
    }
    ctx.restore();
  }
  private drawEyes(ctx: CanvasRenderingContext2D, dir: DirName, scale: number) {
    const dv = DIRV[dir];
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath(); ctx.ellipse(side * 5.5 * scale, -4 * scale, 3.6 * scale, 4.6 * scale, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#1d4ed8';
      ctx.beginPath(); ctx.arc(side * 5.5 * scale + dv.x * 2, -4 * scale + dv.y * 2, 2 * scale, 0, TAU); ctx.fill();
    }
  }

  private renderBoss(ctx: CanvasRenderingContext2D, b: Boss) {
    const vuln = this.overdriveActive();
    const t = this.time;
    const spec = this.theme.boss!;
    const R = TILE * .83;
    ctx.save();
    ctx.translate(b.x, b.y);
    // aura
    const aura = ctx.createRadialGradient(0, 0, R * 0.3, 0, 0, R * 1.8);
    aura.addColorStop(0, vuln ? 'rgba(0,245,212,0.34)' : `${spec.color}66`);
    aura.addColorStop(1, 'transparent');
    ctx.fillStyle = aura; ctx.fillRect(-R * 2, -R * 2, R * 4, R * 4);
    // rotating broken ring segments
    for (let i = 0; i < 3; i++) {
      const a0 = t * 1.5 + (i * TAU) / 3;
      ctx.strokeStyle = vuln ? '#00f5d4' : spec.color;
      ctx.shadowColor = vuln ? '#00f5d4' : spec.color; ctx.shadowBlur = 16;
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(0, 0, R + Math.sin(t * 3 + i) * 3, a0, a0 + TAU / 4.2); ctx.stroke();
    }
    ctx.shadowBlur = 0;
    // body — jagged mass
    const glitch = Math.sin(t * 13) > 0.86 ? (Math.random() - 0.5) * 8 : 0;
    ctx.translate(glitch, 0);
    ctx.fillStyle = b.hitFlash > 0 ? '#ffffff' : '#3b0764';
    ctx.strokeStyle = vuln ? '#00f5d4' : spec.color; ctx.lineWidth = 3; ctx.shadowColor = spec.color; ctx.shadowBlur = 22;
    ctx.beginPath();
    const spikes = spec.pattern === 'fan' ? 6 : spec.pattern === 'radial' ? 8 : 11;
    for (let i = 0; i <= spikes * 2; i++) {
      const a = (i / (spikes * 2)) * TAU;
      const rr = i % 2 === 0 ? R : R * 0.74 + Math.sin(t * 7 + i * 2.4) * 3;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    // horns / crown
    ctx.fillStyle = '#1e0a2e';
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * R * 0.42, -R * 0.66); ctx.lineTo(s * R * 0.78, -R * 1.34); ctx.lineTo(s * R * 0.14, -R * 0.88); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
    // eyes
    ctx.fillStyle = vuln ? '#00f5d4' : spec.color; ctx.shadowColor = ctx.fillStyle as string; ctx.shadowBlur = 12;
    const eyeY = -R * 0.18;
    ctx.beginPath(); ctx.moveTo(-R * 0.42, eyeY); ctx.lineTo(-R * 0.14, eyeY - 6); ctx.lineTo(-R * 0.14, eyeY + 6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(R * 0.42, eyeY); ctx.lineTo(R * 0.14, eyeY - 6); ctx.lineTo(R * 0.14, eyeY + 6); ctx.closePath(); ctx.fill();
    // core gem — the weak point
    const corePulse = 1 + Math.sin(t * (vuln ? 9 : 3.4)) * 0.18;
    const cg = ctx.createRadialGradient(0, R * 0.34, 1, 0, R * 0.34, 15 * corePulse);
    if (vuln) { cg.addColorStop(0, '#ffffff'); cg.addColorStop(0.4, '#00f5d4'); cg.addColorStop(1, 'rgba(0,245,212,0)'); }
    else { cg.addColorStop(0, '#f5d0fe'); cg.addColorStop(0.4, spec.color); cg.addColorStop(1, `${spec.color}00`); }
    ctx.fillStyle = cg; ctx.shadowBlur = 20; ctx.shadowColor = vuln ? '#00f5d4' : spec.color;
    ctx.beginPath(); ctx.arc(0, R * 0.34, 13 * corePulse, 0, TAU); ctx.fill();
    ctx.restore();
    // hp segments
    const segs = Math.min(15, b.maxHp), gap = 3, w = 140 / segs - gap, total = segs * (w + gap);
    ctx.save();
    ctx.translate(b.x - total / 2, b.y - TILE * 1.55);
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i / segs < b.hp / b.maxHp ? (vuln ? '#00f5d4' : spec.color) : 'rgba(255,255,255,0.09)';
      ctx.shadowColor = spec.color; ctx.shadowBlur = i / segs < b.hp / b.maxHp ? 6 : 0;
      ctx.fillRect(i * (w + gap), 0, w, 5);
    }
    ctx.restore();
  }

  private playerFrame() {
    if (this.state !== 'playing') return 0;
    return pose(this.pDir, this.moving ? this.stride : null, this.time % 3.6 < 0.13);
  }

  private renderPlayer(ctx: CanvasRenderingContext2D) {
    const ctxHero = this.heroDef().palette;
    const overdrive = this.overdriveActive();
    const blink = this.invulnT > 0 && Math.sin(this.time * 18) > 0;
    const t = this.time;
    // ── scarf / cape ribbon ──
    if (this.trail.length > 2) {
      const cape = this.capeDef();
      const ribbon = cape ? (cape.rainbow ? `hsl(${(t * 190) % 360} 100% 68%)` : ctxHero.trail) : ctxHero.trail;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < this.trail.length - 1; i++) {
        const p0 = this.trail[i], p1 = this.trail[i + 1];
        const a = (1 - i / this.trail.length) * 0.55;
        ctx.strokeStyle = ribbon;
        ctx.globalAlpha = a;
        ctx.lineWidth = 7.5 * (1 - i / this.trail.length) + 1.5;
        ctx.shadowColor = ribbon; ctx.shadowBlur = 8;
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y + 4); ctx.lineTo(p1.x, p1.y + 4); ctx.stroke();
      }
      ctx.restore();
    }

    const size = TILE;
    for (let i = this.trail.length - 1; i > 1; i -= 3) {
      const point = this.trail[i];
      if (!point.dash) continue;
      ctx.save();
      ctx.globalAlpha = 0.42 * (1 - i / this.trail.length);
      drawRunner(ctx, this.heroId(), point.x, point.y, size, point.dir, point.frame);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(this.px, this.py);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(0, 12, 13, 5, 0, 0, TAU); ctx.fill();

    // aura when overdrive
    if (overdrive) {
      ctx.shadowColor = '#00f5d4'; ctx.shadowBlur = 30;
      ctx.strokeStyle = 'rgba(0,245,212,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 17 + Math.sin(t * 10) * 2.4, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
    }

    ctx.save();
    ctx.globalAlpha = blink ? 0.38 : 1;
    ctx.shadowColor = overdrive ? '#00f5d4' : ctxHero.glow;
    ctx.shadowBlur = overdrive || this.dashT > 0 ? 16 : 7;
    const float = !this.moving ? Math.sin(t * 3.5) : 0;
    drawRunner(ctx, this.heroId(), 0, float, size, this.state === 'playing' ? this.pDir : 'down', this.playerFrame());
    ctx.restore();

    // ── shield ring ──
    if (this.shield > 0) {
      ctx.strokeStyle = '#38bdf8'; ctx.globalAlpha = 0.75 + 0.25 * Math.sin(t * 6); ctx.lineWidth = 2.2;
      ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(0, 0, 18.5, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  private renderParticles(ctx: CanvasRenderingContext2D) {
    for (const p of this.particles) {
      const lifeK = 1 - p.life / p.maxLife;
      ctx.save();
      switch (p.kind) {
        case 'spark':
          ctx.globalAlpha = lifeK;
          ctx.strokeStyle = p.color; ctx.lineWidth = p.size; ctx.lineCap = 'round';
          ctx.shadowColor = p.color; ctx.shadowBlur = 8;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045); ctx.stroke();
          break;
        case 'ember':
          ctx.globalAlpha = lifeK * 0.9;
          ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * lifeK + 0.4, 0, TAU); ctx.fill();
          break;
        case 'shard':
          ctx.globalAlpha = lifeK;
          ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.moveTo(0, -p.size); ctx.lineTo(p.size * 0.8, p.size * 0.7); ctx.lineTo(-p.size * 0.8, p.size * 0.7); ctx.closePath(); ctx.fill();
          break;
        case 'ring':
          ctx.globalAlpha = lifeK * 0.9;
          ctx.strokeStyle = p.color; ctx.lineWidth = p.size * lifeK + 1; ctx.shadowColor = p.color; ctx.shadowBlur = 18;
          ctx.beginPath(); ctx.arc(p.x, p.y, (1 - lifeK) * TILE * 3 + 8, 0, TAU); ctx.stroke();
          break;
        case 'glitchbit':
          ctx.globalAlpha = lifeK;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - p.size, p.y - 1, p.size * 2, 2);
          break;
      }
      ctx.restore();
    }
  }
}
