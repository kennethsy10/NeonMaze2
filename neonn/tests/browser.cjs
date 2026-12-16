const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.TEST_URL || 'http://localhost:5180';
const shots = process.env.SHOTS || 'tests/.screens';
fs.mkdirSync(shots,{recursive:true});
const errors=[];
const profile=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('neon-maze-accounts-v1')).find(a=>a.id===(localStorage.getItem('neon-maze-session-v1')||sessionStorage.getItem('neon-maze-session-tab'))).save);
const picture=async(page,name)=>{await page.waitForTimeout(250);await page.screenshot({path:`${shots}/${name}.png`});};
async function register(page,name='Capy_01') {
  await page.getByRole('link',{name:/create new runner id/i}).click();
  await page.fill('#reg-call',name);await page.fill('#reg-email',`${name}@example.net`);
  await page.fill('#reg-pass','TestRunner12');await page.fill('#reg-confirm','TestRunner12');
  await page.getByRole('button',{name:/register runner/i}).click();
  await page.waitForSelector('.menu-stage');
}
async function hookEngine(page) {
  await page.evaluate(async()=>{
    const resource=performance.getEntriesByType('resource').find(e=>e.name.includes('/src/game/engine.ts'));
    if(!resource)throw Error('Run these integration checks against the Vite development server.');
    const {GameEngine}=await import(resource.name);
    if(GameEngine.prototype.__testHook)return;
    const start=GameEngine.prototype.start;
    GameEngine.prototype.start=function(){window.testGame=this;return start.call(this)};
    GameEngine.prototype.__testHook=true;
  });
}
async function clearRound(page) {
  await page.evaluate(()=>{
    const game=window.testGame;game.setPaused(false);game.state='playing';game.invulnT=100;
    if(game.boss) {
      const node=game.tiles.capsuleSpawns[0];game.px=node.x;game.py=node.y;game.updatePlayer(0);
      while(game.boss){game.boss.hitFlash=0;game.damageBoss(1)}
    } else {
      const cells=[];
      for(let y=0;y<21;y++)for(let x=0;x<21;x++)if(game.tiles.tiles[y][x]===2)cells.push({x,y});
      for(const cell of cells){game.px=cell.x*32+16;game.py=cell.y*32+16;game.updatePlayer(0)}
    }
    game.update(2.4);
  });
  await page.getByRole('button',{name:'CHARACTER SHOP',exact:true}).waitFor();
}
async function advance(page,to) {
  await page.getByRole('button',{name:`LEVEL ${String(to).padStart(2,'0')}`,exact:true}).click();
  await page.waitForFunction(n=>window.testGame?.sector===n,to);
}
async function main() {
  const browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1440,height:950}});
  page.on('pageerror',e=>errors.push(e.stack));
  page.setDefaultTimeout(7000);
  try {
    await page.goto(base,{waitUntil:'networkidle'});await page.evaluate(()=>document.fonts.ready);
    await picture(page,'login');
    await register(page);await hookEngine(page);
    assert.equal((await profile(page)).currentLevel,1);
    assert.equal((await profile(page)).heroId,'capymelon');
    assert.equal(await page.getByRole('button',{name:/garage|mount/i}).count(),0);
    await picture(page,'menu-01');
    await page.getByRole('button',{name:'Armory',exact:true}).click();
    assert.equal(await page.getByRole('button',{name:/garage|vehicles/i}).count(),0);
    await page.getByRole('button',{name:'Close'}).click();
    await page.getByRole('button',{name:/Play level 01/i}).click();
    await page.waitForFunction(()=>window.testGame?.state==='playing');
    const firstMaze=await page.evaluate(()=>window.testGame.tiles.signature);
    await picture(page,'maze-01');
    await page.evaluate(()=>{
      const game=window.testGame;game.invulnT=100;
      const cells=[];for(let y=1;y<20;y++)for(let x=1;x<20;x++)if(game.coinGrid[y*21+x])cells.push({x,y});
      for(const c of cells.slice(0,25)){game.px=c.x*32+16;game.py=c.y*32+16;game.updatePlayer(0)}
    });
    await page.waitForTimeout(1800);
    const earned=await page.evaluate(()=>window.testGame.coinsRun);
    const banked=await profile(page);
    assert.ok(earned>0);assert.equal(banked.coins,200+earned);
    await page.getByRole('button',{name:'Pause',exact:true}).click();
    await picture(page,'pause-saved');
    await page.getByRole('button',{name:'SAVE & SIGN OUT'}).click();
    await page.waitForSelector('#login-id');
    await page.fill('#login-id','Capy_01');await page.fill('#login-pass','TestRunner12');
    await page.getByRole('switch',{name:/remember me/i}).click();
    await page.getByRole('button',{name:/jack in/i}).click();await page.waitForSelector('.menu-stage');
    assert.equal((await profile(page)).coins,banked.coins);
    assert.equal((await profile(page)).xp,banked.xp);
    assert.equal((await profile(page)).highScore,banked.highScore);
    assert.ok(await page.evaluate(()=>!localStorage.getItem('neon-maze-session-v1')&&Boolean(sessionStorage.getItem('neon-maze-session-tab'))));
    console.log('PASS: autosave during a run and progress after sign-out with Remember Me off');

    await page.getByRole('button',{name:/Play level 01/i}).click();
    await page.waitForFunction(()=>window.testGame?.state==='playing');
    for(let level=1;level<=9;level++) {
      await clearRound(page);
      assert.equal((await profile(page)).currentLevel,level+1);
      if(level===5)await picture(page,'cleared-05-still-continues');
      await advance(page,level+1);
    }
    const atTen=await page.evaluate(()=>({boss:window.testGame.theme.boss.name,hp:window.testGame.boss.hp,map:window.testGame.tiles.signature}));
    assert.equal(atTen.boss,'GLITCH OVERLORD');assert.notEqual(atTen.map,firstMaze);
    await page.waitForTimeout(1400);
    await page.evaluate(()=>{const g=window.testGame;g.setPaused(false);g.invulnT=100;g.boss.fireT=0;g.updateBoss(.016);g.emitHud()});
    await picture(page,'boss-10');
    await page.evaluate(()=>{
      const g=window.testGame;g.frightT=0;g.novaT=0;
      const hp=g.boss.hp;g.damageBoss(1);if(hp!==g.boss.hp)throw Error('Boss shield did not work');
      for(const c of g.tiles.capsuleSpawns)g.tiles.tiles[Math.floor(c.y/32)][Math.floor(c.x/32)]=1;
      g.boss.capsuleT=0;g.updateBoss(.016);
      if(!g.tiles.capsuleSpawns.every(c=>g.tiles.tiles[Math.floor(c.y/32)][Math.floor(c.x/32)]===3))throw Error('Power nodes failed to recharge');
    });
    await clearRound(page);await picture(page,'boss-10-defeated');await advance(page,11);
    assert.equal((await profile(page)).currentLevel,11);
    await page.waitForTimeout(1500);await page.getByRole('button',{name:'Pause',exact:true}).click();
    await page.getByRole('button',{name:'SAVE & EXIT TO MENU'}).click();await page.waitForSelector('.menu-stage');
    await picture(page,'menu-11');
    await page.reload({waitUntil:'networkidle'});await hookEngine(page);
    await page.getByRole('button',{name:/Continue level 11/i}).waitFor();
    console.log('PASS: levels 1 through 11, no five-level cap, boss shield/recharge/defeat at 10, selected level after reload');

    const aSave=await profile(page);
    await page.getByRole('button',{name:'Log out',exact:true}).click();await page.waitForSelector('#login-id');
    await register(page,'Nova_02');
    assert.equal((await profile(page)).currentLevel,1);assert.equal((await profile(page)).coins,200);
    await page.getByRole('button',{name:'Rankings',exact:true}).click();
    const table=page.getByRole('table');
    assert.equal(await table.locator('tbody tr').count(),2);
    const rows=await table.locator('tbody tr').allInnerTexts();
    assert.ok(rows[0].includes('Capy_01'));assert.ok(rows[0].includes('LV 11'));assert.ok(rows[1].includes('Nova_02'));
    assert.ok(!await page.getByRole('dialog').innerText().then(t=>t.includes('@example.net')));
    await picture(page,'rankings');
    await page.getByRole('button',{name:'Close'}).click();
    await page.getByRole('button',{name:'Log out',exact:true}).click();
    await page.fill('#login-id','Capy_01');await page.fill('#login-pass','TestRunner12');
    await page.getByRole('button',{name:/jack in/i}).click();await page.waitForSelector('.menu-stage');
    const restored=await profile(page);assert.equal(restored.currentLevel,11);assert.equal(restored.coins,aSave.coins);
    await page.getByRole('button',{name:/Continue level 11/i}).waitFor();
    console.log('PASS: rankings across two accounts, correct current levels, no credentials exposed, per-player progress isolated');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1});