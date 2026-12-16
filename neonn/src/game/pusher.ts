import { PUSHER_TIERS, pusherTier } from './data';
import { COLS, ROWS, TILE, type Cell } from './maze';
import type { SaveData } from './save';

export type PushDirection = 'up' | 'down' | 'left' | 'right';
export interface PushWaypoint extends Cell { dir: PushDirection }
const vectors: Record<PushDirection, Cell> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
const directions = Object.keys(vectors) as PushDirection[];
const distanceSquared = (a: Cell, b: Cell) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function upgradePusher(save: SaveData): SaveData | null {
  const current = pusherTier(save.pusherLevel), next = PUSHER_TIERS.find(tier => tier.level === current.level + 1);
  if (!next || save.coins < next.cost) return null;
  return { ...save, coins: save.coins - next.cost, pusherLevel: next.level };
}

/** Axis-aligned recoil follows clear corridors, may turn away at corners, and never crosses walls. */
export function buildPushPath(
  start: Cell, origin: Cell, pushTiles: number, preferred: PushDirection,
  canStand: (column: number, row: number) => boolean,
): PushWaypoint[] {
  if (!Number.isFinite(pushTiles) || pushTiles <= 0) return [];
  const pass = (x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && canStand(x, y);
  const clear = (a: Cell, b: Cell) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 2));
    for (let i = 0; i <= steps; i++) {
      const x = a.x + (b.x - a.x) * i / steps, y = a.y + (b.y - a.y) * i / steps;
      if (!pass(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
    }
    return true;
  };
  const path: PushWaypoint[] = [], visited = new Set<string>();
  let point = { ...start }, remaining = Math.min(pushTiles, COLS + ROWS) * TILE, facing = preferred;
  while (remaining > .001) {
    const center = { x: Math.floor(point.x / TILE) * TILE + TILE / 2, y: Math.floor(point.y / TILE) * TILE + TILE / 2 };
    const offX = Math.abs(point.x - center.x) > .01, offY = Math.abs(point.y - center.y) > .01;
    if (offX && offY) break;
    const options: PushWaypoint[] = [];
    for (const dir of directions) {
      const d = vectors[dir];
      if (offX && !d.x || offY && !d.y) continue;
      const axis = d.x ? point.x : point.y, sign = d.x || d.y;
      const offset = (axis - TILE / 2) / TILE;
      const nextAxis = (sign > 0 ? Math.floor(offset + .00001) + 1 : Math.ceil(offset - .00001) - 1) * TILE + TILE / 2;
      const next = { x: d.x ? nextAxis : point.x, y: d.y ? nextAxis : point.y, dir };
      const projection = (point.x - origin.x) * d.x + (point.y - origin.y) * d.y;
      if (projection < -.01 || visited.has(`${next.x},${next.y}`) || !clear(point, next)) continue;
      options.push(next);
    }
    options.sort((a, b) => {
      const score = (p: PushWaypoint) => (p.dir === facing ? TILE ** 2 * 100 : 0) + distanceSquared(p, origin);
      return score(b) - score(a);
    });
    const target = options[0];
    if (!target) break;
    const length = Math.hypot(target.x - point.x, target.y - point.y);
    if (length < .001) break;
    const fraction = Math.min(1, remaining / length);
    const next = { x: point.x + (target.x - point.x) * fraction, y: point.y + (target.y - point.y) * fraction, dir: target.dir };
    path.push(next); visited.add(`${next.x},${next.y}`);
    remaining -= length * fraction; point = next; facing = target.dir;
  }
  return path;
}