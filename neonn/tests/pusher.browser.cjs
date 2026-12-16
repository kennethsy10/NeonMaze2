const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
fs.mkdirSync('tests/.screens', { recursive: true });
const base = process.env.TEST_URL || 'http://localhost:5180';

async function engineChecks(page) {
  const results = await page.evaluate(async () => {
    const { GameEngine } = await import('/src/game/engine.ts');
    const { DEFAULT_SAVE, sanitizeSave } = await import('/src/game/save.ts');
    const { PUSHER, pusherTier } = await import('/src/game/data.ts');
    const { runnerSheet } = await import('/src/game/sprite.ts');
    await runnerSheet.decode();
    const center = (x, y) => ({ x: x * 32 + 16, y: y * 32 + 16 });
    const records = [];
    const check = (value, message) => { if (!value) throw Error(message); };
    const setup = (level = 1, facing = 'right', near = false) => {
      const game = new GameEngine({ canvas: document.createElement('canvas'),
        save: sanitizeSave({ ...DEFAULT_SAVE, pusherLevel: level }), sector: 10,
        onHud: () => {}, onProgress: () => {}, onEnd: () => {},
      });
      game.state = 'playing'; game.boss = null;
      for (const g of game.ghosts) { g.state = 'pen'; g.exitT = 1000; }
      const positions = {
        right: [center(6, 6), center(8, 6)], left: [center(14, 6), center(12, 6)],
        up: [center(6, 15), center(6, 13)], down: [center(6, 5), center(6, 7)],
      };
      const [origin, location] = positions[facing];
      game.px = origin.x; game.py = origin.y; game.pDir = facing;
      const g = game.ghosts[0]; Object.assign(g, location, { state: 'chase', dir: 'left' });
      if (near) { g.x = origin.x + 9; g.y = origin.y; }
      return { game, g, origin };
    };
    const settle = (game, ghosts) => {
      let ticks = 0;
      while (ghosts.some(g => g.pushPath.length || g.pushGraceT > 0) && ticks++ < 200) {
        game.updateGhosts(1 / 60); game.checkGhostCollisions();
      }
      check(ticks < 200, 'A recoil animation did not finish');
      for (const g of ghosts) check(g.state === 'chase', 'Pusher turned a ghost into a defeated core');
      check(game.ghostsEaten === 0 && game.score === 0 && game.coinsRun === 0, 'Pusher awarded a kill, chomp score or coins');
    };
    for (const facing of ['up', 'down', 'left', 'right']) for (let level = 1; level <= 5; level++) {
      const { game, g } = setup(level, facing);
      const start = { x: g.x, y: g.y };
      game.attack(); check(g.pushPath.length > 0, 'Attack did not start recoil');
      check(g.stunT === 0, 'Pusher made a normal ghost stunned/edible');
      settle(game, [g]);
      const actual = Math.hypot(g.x - start.x, g.y - start.y) / 32;
      check(Math.abs(actual - pusherTier(level).pushTiles) < .001, `Wrong recoil strength at level ${level}`);
      records.push({ facing, level, tiles: actual, defeated: game.ghostsEaten }); game.destroy();
    }
    {
      const { game, g } = setup(5, 'right', true);
      game.frightT = 6; game.attack(); game.checkGhostCollisions();
      check(game.ghostsEaten === 0, 'A close Pusher hit chomped a frightened ghost');
      settle(game, [g]);
      game.px = g.x; game.py = g.y; game.checkGhostCollisions();
      check(game.ghostsEaten === 1 && g.state === 'eyes', 'Normal Overdrive chomping must remain available after recoil');
      game.destroy();
    }
    {
      const { game, g } = setup();
      game.tiles.tiles = Array.from({ length: 21 }, () => Array(21).fill(0));
      for (let x = 4; x <= 10; x++) game.tiles.tiles[6][x] = 1;
      game.tiles.tiles[6][7] = 0; game.attack();
      check(g.pushPath.length === 0 && g.pushGraceT === 0, 'Attack passed through a wall');
      game.tiles.tiles[6][7] = 1; game.attackCd = 0; game.attack();
      settle(game, [g]); check(g.x === center(10, 6).x, 'Recoil passed the back wall');
      game.destroy();
    }
    {
      const { game, g } = setup();
      game.theme.mod = 'lasers'; game.tiles.lasers = [{ x: 7, y: 6 }]; game.laserT = 4;
      game.attack(); check(g.pushPath.length === 0, 'Attack passed a closed laser gate');
      game.destroy();
    }
    {
      const { game, g } = setup();
      game.theme.mod = 'lasers'; game.tiles.lasers = [{ x: 9, y: 6 }]; game.laserT = 0;
      game.attack(); game.advanceGhostPush(g, .02); game.laserT = 4; game.advanceGhostPush(g, 1);
      check(g.x < 9 * 32, 'Recoil crossed a laser gate that closed during the push');
      game.destroy();
    }
    {
      const { game, g } = setup(1, 'right', true);
      game.paused = true; game.attack(); check(!g.pushPath.length, 'Attack fired while paused');
      game.paused = false; game.attack();
      const first = JSON.stringify(g.pushPath); game.attack();
      check(JSON.stringify(g.pushPath) === first, 'Attack cooldown was bypassed');
      game.destroy();
    }
    {
      const { game } = setup();
      for (const [i, p] of [center(7, 6), center(5, 6), center(6, 7)].entries()) {
        Object.assign(game.ghosts[i], p, { state: 'chase' });
      }
      game.opts.save.powerups.pulse = 1; game.pulseArmed = true; game.attack();
      check(game.pusherFx.radial && !game.pulseArmed, 'Pulse Cannon did not amplify Pusher');
      check(game.ghosts.slice(0, 3).every(g => g.pushPath.length && g.stunT === 0), 'Charged Pusher must repel, not stun-kill');
      settle(game, game.ghosts.slice(0, 3)); game.destroy();
    }
    {
      const { game } = setup();
      const protectedGhost = game.ghosts[0]; protectedGhost.state = 'eyes';
      const pen = game.ghosts[1]; Object.assign(pen, center(7, 6)); pen.state = 'pen';
      game.attack();
      check(!protectedGhost.pushPath.length && protectedGhost.state === 'eyes', 'Returning cores must not be attacked');
      check(!pen.pushPath.length && pen.state === 'pen', 'Spawn-core protection changed');
      game.destroy();
    }
    {
      const game = new GameEngine({ canvas: document.createElement('canvas'),
        save: sanitizeSave(DEFAULT_SAVE), sector: 10, onHud: () => {}, onProgress: () => {}, onEnd: () => {} });
      game.state = 'playing'; Object.assign(game, { px: center(8, 6).x, py: center(8, 6).y, pDir: 'right' });
      const hp = game.boss.hp; game.attack(); check(game.boss.hp === hp, 'Boss shielding changed');
      game.attackCd = 0; game.frightT = 5; game.attack();
      check(game.boss.hp === hp - 1, 'The exposed boss core is no longer defeatable using attacks');
      game.destroy();
    }
    return records;
  });
  assert.equal(results.length, 20);
  console.table(results);
  console.log('PASS: every upgrade in all four directions, zero weapon kills/rewards, walls, gates, cooldowns, Overdrive and boss compatibility');
}

async function upgradeChecks(browser, mobile) {
  const page = await browser.newPage({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 950 }, isMobile: mobile, hasTouch: mobile });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /create new runner id/i }).click();
  await page.fill('#reg-call', 'PusherRunner'); await page.fill('#reg-email', 'pusher@example.net');
  await page.fill('#reg-pass', 'SamplePass12'); await page.fill('#reg-confirm', 'SamplePass12');
  await page.getByRole('button', { name: /register runner/i }).click(); await page.waitForSelector('.menu-stage');
  await page.getByRole('button', { name: 'Armory', exact: true }).click();
  assert.equal(await page.locator('[data-pusher-level]').getAttribute('data-pusher-level'), '1');
  assert.ok(!(await page.getByRole('dialog').innerText()).match(/katana|blaster|railgun|scythe|photon pistols/i));
  await page.getByRole('button', { name: /Upgrade Pusher/i }).click();
  assert.equal(await page.locator('[data-pusher-level]').getAttribute('data-pusher-level'), '2');
  assert.equal(await page.getByRole('button', { name: /Upgrade Pusher/i }).isDisabled(), true);
  await page.waitForTimeout(300); await page.screenshot({ path: `tests/.screens/pusher-${mobile ? 'mobile' : 'desktop'}.png` });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await page.fill('#login-id', 'PusherRunner'); await page.fill('#login-pass', 'SamplePass12');
  await page.getByRole('button', { name: /jack in/i }).click(); await page.waitForSelector('.menu-stage');
  await page.reload({ waitUntil: 'networkidle' });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('neon-maze-accounts-v1'))[0].save);
  assert.equal(saved.pusherLevel, 2); assert.equal(saved.coins, 0); assert.equal(saved.currentLevel, 1); assert.equal(saved.heroId, 'capymelon');
  await page.evaluate(async () => {
    const resource = performance.getEntriesByType('resource').find(e => e.name.includes('/src/game/engine.ts'));
    const { GameEngine } = await import(resource.name), start = GameEngine.prototype.start;
    GameEngine.prototype.start = function () { window.weaponGame = this; return start.call(this); };
  });
  await page.getByRole('button', { name: /Play level 01/i }).click();
  await page.waitForFunction(() => window.weaponGame?.state === 'playing');
  const prepare = () => page.evaluate(() => {
    const g = window.weaponGame; g.playerSpeed = () => 0; g.ghostSpeed = () => 0;
    g.px = 336; g.py = 624; g.pDir = g.pNext = 'right';
    g.ghosts[0].state = 'chase'; g.ghosts[0].x = 368; g.ghosts[0].y = 624; g.ghosts[0].pushPath = [];
    g.ghosts[0].pushGraceT = 0; g.ghosts[0].stunT = 0; g.attackCd = 0; g.frightT = 0; g.novaT = 0;
    for (const enemy of g.ghosts.slice(1)) { enemy.state = 'pen'; enemy.exitT = 1000; }
    if (!g.testCounted) {
      const push = g.pushGhost; g.pushGhost = function (...args) { window.pusherHits = (window.pusherHits || 0) + 1; return push.apply(this, args); }; g.testCounted = true;
    }
  });
  await prepare();
  if (mobile) await page.getByRole('button', { name: 'Attack', exact: true }).tap();
  else await page.keyboard.press('f');
  await page.waitForFunction(() => window.pusherHits >= 1);
  if (mobile) await page.waitForTimeout(700);
  await prepare();
  if (!mobile) await page.keyboard.press('j'); else await page.getByRole('button', { name: 'Attack', exact: true }).tap();
  await page.waitForFunction(() => window.pusherHits >= 2);
  if (!mobile) {
    await prepare(); await page.locator('.maze-canvas').click({ position: { x: 110, y: 110 } });
    await page.waitForFunction(() => window.pusherHits >= 3);
  }
  const final = await page.evaluate(() => ({ level: window.weaponGame.opts.save.pusherLevel, kills: window.weaponGame.ghostsEaten, state: window.weaponGame.ghosts[0].state }));
  assert.equal(final.level, 2); assert.equal(final.kills, 0); assert.equal(final.state, 'chase'); assert.deepEqual(errors, []);
  console.log(`PASS: ${mobile ? 'touch' : 'desktop'} upgrade, insufficient funds, sign-out/reload persistence and physical attack controls`);
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    const enginePage = await browser.newPage(); await enginePage.goto(base, { waitUntil: 'networkidle' });
    await engineChecks(enginePage); await enginePage.close();
    await upgradeChecks(browser, false); await upgradeChecks(browser, true);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });