import { getLevel, levelNumber } from './data';

export const TILE = 32;
export const COLS = 21;
export const ROWS = 21;
export const MAZE_W = COLS * TILE;
export const MAZE_H = ROWS * TILE;
export const PLAYER_SPAWN = { x: 10 * TILE + TILE / 2, y: 19 * TILE + TILE / 2 };
export const T = { WALL: 0, FLOOR: 1, PELLET: 2, CAPSULE: 3, GATE: 4, PEN: 5, TUNNEL: 6 } as const;
export type TileCode = (typeof T)[keyof typeof T];
export interface Cell { x: number; y: number }
export interface ParsedMaze {
  tiles: TileCode[][];
  pelletsTotal: number;
  capsuleSpawns: Cell[];
  lasers: Cell[];
  pads: (Cell & { pair: number })[];
  expressRows: number[];
  signature: string;
}
const DIRS = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];
const key = (p: Cell) => p.y * COLS + p.x;
const inBounds = (x: number, y: number) => x > 0 && y > 0 && x < COLS - 1 && y < ROWS - 1;
const penArea = (x: number, y: number) => x >= 7 && x <= 13 && y >= 9 && y <= 12;
export const walkable = (tile: TileCode) => tile !== T.WALL && tile !== T.PEN && tile !== T.GATE;

function seededRandom(seed: number) {
  let n = seed >>> 0;
  return () => {
    n += 0x6d2b79f5;
    let t = Math.imul(n ^ n >>> 15, n | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function reachable(tiles: TileCode[][], blocked = new Set<number>(), start: Cell = { x: 10, y: 19 }) {
  const seen = new Set<number>();
  const queue = [start];
  seen.add(key(start));
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head];
    for (const d of DIRS) {
      const x = p.x + d.x, y = p.y + d.y, k = y * COLS + x;
      if (x < 0 || x >= COLS || y < 0 || y >= ROWS || seen.has(k) || blocked.has(k)) continue;
      if (!walkable(tiles[y][x])) continue;
      seen.add(k); queue.push({ x, y });
    }
  }
  return seen;
}

/** Stable per-level seeds give each level new pathways, but let players learn a retry. */
export function parseMaze(value = 1): ParsedMaze {
  const level = levelNumber(value), settings = getLevel(level);
  const random = seededRandom(Math.imul(level, 2654435761) ^ Math.floor(level / 0x100000000) ^ 0x504143);
  const shuffle = <V,>(items: V[]) => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  };
  const tiles: TileCode[][] = Array.from({ length: ROWS }, () => Array<TileCode>(COLS).fill(T.WALL));
  const carve = (x: number, y: number) => { tiles[y][x] = T.FLOOR; };
  const stack: Cell[] = [{ x: 1, y: 1 }];
  carve(1, 1);
  while (stack.length) {
    const p = stack[stack.length - 1];
    const options = shuffle(DIRS.filter(d => {
      const x = p.x + d.x * 2, y = p.y + d.y * 2;
      return inBounds(x, y) && tiles[y][x] === T.WALL;
    }));
    if (!options.length) { stack.pop(); continue; }
    const d = options[0];
    carve(p.x + d.x, p.y + d.y);
    const next = { x: p.x + d.x * 2, y: p.y + d.y * 2 };
    carve(next.x, next.y); stack.push(next);
  }

  // A protected pen and its surrounding loop stay connected to the changing circuit.
  for (let x = 6; x <= 14; x++) { carve(x, 8); carve(x, 13); }
  for (let y = 8; y <= 13; y++) { carve(6, y); carve(14, y); }
  for (let y = 9; y <= 12; y++) for (let x = 7; x <= 13; x++) {
    tiles[y][x] = y === 12 || x === 7 || x === 13 || y === 9 ? T.WALL : T.PEN;
  }
  for (let x = 9; x <= 11; x++) tiles[9][x] = T.GATE;
  for (let x = 0; x <= 6; x++) { carve(x, 10); carve(COLS - 1 - x, 10); }
  tiles[10][0] = tiles[10][COLS - 1] = T.TUNNEL;
  for (let x = 8; x <= 12; x++) carve(x, 19);

  const expressRows = settings.mod === 'express' ? [3, 17] : [];
  for (const y of expressRows) for (let x = 1; x < COLS - 1; x++) carve(x, y);
  if (settings.boss) {
    // Wide, explorable courtyard around the spawn core for ten-level boss milestones.
    for (let y = 5; y <= 15; y++) for (let x = 5; x <= 15; x++) {
      if (!penArea(x, y)) carve(x, y);
    }
  }

  // Reconnect any components severed by the pen without opening its protected walls.
  let seen = reachable(tiles);
  for (;;) {
    let island: Cell | undefined;
    for (let y = 1; y < ROWS - 1 && !island; y++) for (let x = 1; x < COLS - 1; x++) {
      if (walkable(tiles[y][x]) && !seen.has(y * COLS + x)) { island = { x, y }; break; }
    }
    if (!island) break;
    const queue = [island], parents = new Map<number, Cell | null>([[key(island), null]]);
    let join: Cell | undefined;
    for (let h = 0; h < queue.length && !join; h++) {
      for (const d of shuffle([...DIRS])) {
        const next = { x: queue[h].x + d.x, y: queue[h].y + d.y }, k = key(next);
        if (!inBounds(next.x, next.y) || penArea(next.x, next.y) || parents.has(k)) continue;
        parents.set(k, queue[h]); queue.push(next);
        if (seen.has(k)) { join = next; break; }
      }
    }
    for (let cell: Cell | null = join ?? null; cell; cell = parents.get(key(cell)) ?? null) carve(cell.x, cell.y);
    seen = reachable(tiles);
  }

  // Braid dead ends into loops so hunters can be outmaneuvered rather than trapping the player.
  for (const p of shuffle(Array.from({ length: 19 * 19 }, (_, i) => ({ x: i % 19 + 1, y: Math.floor(i / 19) + 1 })))) {
    if (penArea(p.x, p.y) || !walkable(tiles[p.y][p.x])) continue;
    const open = DIRS.filter(d => walkable(tiles[p.y + d.y][p.x + d.x]));
    if (open.length !== 1 && random() > .085) continue;
    const d = shuffle([...DIRS]).find(d => {
      const x = p.x + d.x, y = p.y + d.y;
      return inBounds(p.x + 2 * d.x, p.y + 2 * d.y) && !penArea(x, y)
        && tiles[y][x] === T.WALL && walkable(tiles[p.y + d.y * 2][p.x + d.x * 2]);
    });
    if (d) carve(p.x + d.x, p.y + d.y);
  }

  const corners = settings.boss ? [{ x: 5, y: 5 }, { x: 15, y: 5 }, { x: 5, y: 15 }, { x: 15, y: 15 }]
    : [{ x: 1, y: 1 }, { x: 19, y: 1 }, { x: 1, y: 19 }, { x: 19, y: 19 }];
  for (const p of corners) tiles[p.y][p.x] = T.CAPSULE;
  const pads: ParsedMaze['pads'] = [];
  if (settings.mod === 'teleport') {
    const anchors = [{ x: 3, y: 3 }, { x: 17, y: 17 }, { x: 17, y: 3 }, { x: 3, y: 17 }];
    for (let i = 0; i < anchors.length; i++) {
      const p = anchors[i];
      pads.push({ ...p, pair: Math.floor(i / 2) });
      carve(p.x, p.y); // Odd lattice cells are already reachable.
    }
  }
  const lasers: Cell[] = [];
  if (settings.mod === 'lasers') {
    seen = reachable(tiles);
    for (const p of shuffle(Array.from(seen, k => ({ x: k % COLS, y: Math.floor(k / COLS) })))) {
      if (p.x < 2 || p.x > 18 || p.y < 3 || p.y > 17 || penArea(p.x, p.y) || p.y === 10) continue;
      const sides = DIRS.filter(d => walkable(tiles[p.y + d.y][p.x + d.x]));
      if (sides.length !== 2 || sides[0].x + sides[1].x !== 0 || sides[0].y + sides[1].y !== 0) continue;
      if (lasers.some(a => Math.abs(a.x - p.x) + Math.abs(a.y - p.y) < 4)) continue;
      const blocked = new Set([...lasers, p].map(key));
      if (reachable(tiles, blocked).size !== seen.size - blocked.size) continue;
      lasers.push(p);
      if (lasers.length === 3) break;
    }
  }
  let pelletsTotal = 0;
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    if (tiles[y][x] === T.FLOOR) { tiles[y][x] = T.PELLET; pelletsTotal++; }
  }
  return {
    tiles, pelletsTotal, lasers, pads, expressRows,
    capsuleSpawns: corners.map(p => ({ x: p.x * TILE + TILE / 2, y: p.y * TILE + TILE / 2 })),
    signature: tiles.map(row => row.map(t => t === T.WALL ? '#' : t === T.PEN || t === T.GATE ? 'G' : '.').join('')).join('\n'),
  };
}
