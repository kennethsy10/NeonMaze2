import assert from 'node:assert/strict';
import { parseMaze, reachable, T, walkable, COLS, ROWS } from '../src/game/maze';
import { getLevel } from '../src/game/data';
const layouts = new Set<string>();
for (let level = 1; level <= 1000; level++) {
  const maze = parseMaze(level), seen = reachable(maze.tiles);
  assert.equal(maze.tiles.length, ROWS);
  assert.equal(maze.capsuleSpawns.length, 4);
  let pellets = 0, capsules = 0;
  for (let y=0;y<ROWS;y++) for (let x=0;x<COLS;x++) {
    const t=maze.tiles[y][x];
    if (walkable(t)) assert.ok(seen.has(y*COLS+x), `unreachable ${level} at ${x},${y}`);
    if(t===T.PELLET)pellets++;
    if(t===T.CAPSULE)capsules++;
    if(y===0||y===ROWS-1||((x===0||x===COLS-1)&&y!==10))assert.equal(t,T.WALL);
  }
  assert.equal(pellets,maze.pelletsTotal);assert.equal(capsules,4);
  assert.ok(pellets>140);assert.ok(pellets<350);
  assert.equal(maze.signature,parseMaze(level).signature);
  assert.ok(!layouts.has(maze.signature),`repeated layout ${level}`);layouts.add(maze.signature);
  assert.equal(Boolean(getLevel(level).boss),level%10===0);
  assert.equal(reachable(maze.tiles,new Set(maze.lasers.map(p=>p.y*COLS+p.x))).size,seen.size-maze.lasers.length);
}
for(const level of [1001,9999,65536,1000000])assert.ok(parseMaze(level).pelletsTotal>100);
console.log('PASS: 1,000 unique, deterministic, fully reachable mazes; gates cannot isolate pellets; bosses every 10 levels.');
