import assert from 'node:assert/strict';
import { buildPushPath, upgradePusher, type PushDirection } from '../src/game/pusher';
import { PUSHER, PUSHER_TIERS, WEAPONS, pusherTier } from '../src/game/data';
import { DEFAULT_SAVE, sanitizeSave } from '../src/game/save';
import { TILE, parseMaze, walkable } from '../src/game/maze';

const center = (x: number, y: number) => ({ x: x * TILE + 16, y: y * TILE + 16 });
const vectors: Record<PushDirection, { x: number; y: number }> = {
  up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 },
};
const open = (x: number, y: number) => x >= 1 && x <= 19 && y >= 1 && y <= 19;
const length = (start: { x: number; y: number }, path: { x: number; y: number }[]) => {
  let total = 0, p = start;
  for (const next of path) { total += Math.hypot(next.x - p.x, next.y - p.y); p = next; }
  return total;
};
assert.equal(WEAPONS.length, 1);
assert.equal(PUSHER.name, 'Pusher"r');
assert.equal(pusherTier(undefined).level, 1);
assert.equal(pusherTier(500).level, 5);
assert.equal(pusherTier(-7).level, 1);
for (const dir of Object.keys(vectors) as PushDirection[]) {
  const start = center(10, 10), v = vectors[dir], source = { x: start.x - v.x * TILE, y: start.y - v.y * TILE };
  for (const tier of PUSHER_TIERS) {
    const path = buildPushPath(start, source, tier.pushTiles, dir, open);
    assert.equal(length(start, path), tier.pushTiles * TILE);
    assert.deepEqual({ x: path.at(-1)!.x, y: path.at(-1)!.y }, {
      x: start.x + v.x * tier.pushTiles * TILE, y: start.y + v.y * tier.pushTiles * TILE,
    });
  }
}

const corridor = (x: number, y: number) => y === 6 && x >= 4 && x <= 10;
const wallPath = buildPushPath(center(8, 6), center(6, 6), 6, 'right', corridor);
assert.equal(length(center(8, 6), wallPath), 2 * TILE);
const blocked = buildPushPath(center(8, 6), center(6, 6), 6, 'right', (x, y) => corridor(x, y) && x !== 9);
assert.equal(blocked.length, 0, 'Walls and closed gates must stop recoil');
const corner = buildPushPath(center(8, 6), center(6, 6), 5, 'right', (x, y) => corridor(x, y) || x === 10 && y >= 6 && y <= 10);
assert.equal(length(center(8, 6), corner), 5 * TILE);
assert.equal(corner.at(-1)!.x, center(10, 6).x);
const moving = { x: center(8, 6).x + 11, y: center(8, 6).y };
assert.equal(length(moving, buildPushPath(moving, center(6, 6), 2, 'right', open)), 2 * TILE);
assert.deepEqual(buildPushPath(center(8, 6), center(6, 6), 0, 'right', open), []);

for (let level = 1; level <= 80; level++) {
  const maze = parseMaze(level);
  const stand = (x: number, y: number) => walkable(maze.tiles[y][x]) && !maze.lasers.some(p => p.x === x && p.y === y);
  for (let y = 2; y < 19; y += 2) for (let x = 2; x < 19; x += 2) {
    if (!stand(x, y)) continue;
    for (const dir of Object.keys(vectors) as PushDirection[]) {
      const p = center(x, y), v = vectors[dir], source = { x: p.x - v.x * TILE, y: p.y - v.y * TILE };
      let from = p;
      for (const next of buildPushPath(p, source, 6, dir, stand)) {
        assert.ok(from.x === next.x || from.y === next.y, 'Recoil must remain grid-aligned');
        const steps = Math.ceil(Math.hypot(next.x - from.x, next.y - from.y));
        for (let step = 0; step <= steps; step++) {
          const px = from.x + (next.x - from.x) * step / steps;
          const py = from.y + (next.y - from.y) * step / steps;
          assert.ok(stand(Math.floor(px / TILE), Math.floor(py / TILE)), 'No wall, pen or gate clipping');
        }
        assert.ok(Math.hypot(next.x - source.x, next.y - source.y) >= Math.hypot(from.x - source.x, from.y - source.y));
        from = next;
      }
    }
  }
}

const legacy = sanitizeSave({ ...DEFAULT_SAVE, pusherLevel: undefined, coins: 400, xp: 27, currentLevel: 23, selectedLevel: 21,
  heroId: 'cat', ownedHeroes: ['ninja', 'cat'], weaponId: 'railgun', ownedWeapons: ['katana', 'railgun'] });
assert.equal(legacy.weaponId, 'pusher');
assert.deepEqual(legacy.ownedWeapons, ['pusher']);
assert.equal(legacy.pusherLevel, 3);
assert.equal(legacy.coins, 450, 'Return the 50 credits left after converting old purchases to upgrades');
assert.equal(legacy.xp, 27); assert.equal(legacy.currentLevel, 23); assert.equal(legacy.selectedLevel, 21); assert.equal(legacy.heroId, 'cat');
assert.deepEqual(sanitizeSave(legacy), legacy, 'Weapon conversion must run only once');

let save = { ...DEFAULT_SAVE, coins: 2000 };
for (let level = 2; level <= 5; level++) {
  const next = upgradePusher(save)!;
  assert.equal(next.pusherLevel, level);
  assert.ok(pusherTier(next.pusherLevel).pushTiles > pusherTier(save.pusherLevel).pushTiles);
  assert.equal(next.coins, save.coins - PUSHER_TIERS[level - 1].cost);
  assert.equal(next.currentLevel, save.currentLevel); assert.equal(next.xp, save.xp); assert.equal(next.heroId, save.heroId);
  save = next;
}
assert.equal(save.coins, 50);
assert.equal(upgradePusher(save), null, 'No purchases beyond maximum strength');
assert.equal(upgradePusher({ ...DEFAULT_SAVE, coins: 199 }), null, 'Cannot spend unavailable coins');
console.log('PASS: one Pusher"r, upgrade distances and prices, safe recoil through 80 mazes, no wallet/progression resets and idempotent weapon migration.');