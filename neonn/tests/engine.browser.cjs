const { chromium }=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch();
  try {
    const page=await b.newPage({viewport:{width:1280,height:800}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.TEST_URL||'http://localhost:5180',{waitUntil:'networkidle'});
    const tests=await page.evaluate(async()=>{
      const {GameEngine}=await import('/src/game/engine.ts');
      const {sanitizeSave,DEFAULT_SAVE}=await import('/src/game/save.ts');
      const {runnerSheet}=await import('/src/game/sprite.ts');await runnerSheet.decode();
      const canvas=document.createElement('canvas');
      const records=[];
      for(const level of [1,2,3,4,5,6,9,10,11,20,21,30,40,100,101,1000]) {
        let end=null;const checkpoints=[];
        const game=new GameEngine({canvas,save:sanitizeSave(DEFAULT_SAVE),sector:level,onHud:()=>{},onProgress:r=>checkpoints.push(r),onEnd:r=>end=r});
        game.state='playing';game.invulnT=1000;
        const start={x:game.px,y:game.py};
        for(let i=0;i<900;i++){
          // Follow actual BFS pathways toward data pellets; simulate fixed 60Hz game ticks.
          if(game.pelletsEaten<40){
            let target=null,d=Infinity;
            for(let y=1;y<20;y++)for(let x=1;x<20;x++)if(game.tiles.tiles[y][x]===2){
              const n=Math.hypot(x*32+16-game.px,y*32+16-game.py);
              if(n<d){d=n;target={x,y}}
            }
            if(target)game.setDirection(game.pathDirection({x:game.px,y:game.py,dir:game.pDir},target));
          }
          game.update(1/60);
          if(game.state!=='playing')break;
        }
        const moved=Math.hypot(game.px-start.x,game.py-start.y)>10;
        const chasing=game.ghosts.filter(g=>g.state==='chase').length;
        game.render();game.flushProgress();
        const s=game.progress();
        const info={level,moved,chasing,pellets:s.pelletsEaten,maze:game.tiles.signature,boss:game.theme.boss?.name??null,pattern:null,shots:0,hp:0,clear:false};
        if(game.boss) {
          game.orbs=[];game.boss.fireT=0;game.boss.hp=game.boss.maxHp;game.updateBoss(.01);
          info.pattern=game.theme.boss.pattern;info.shots=game.orbs.length;info.hp=game.boss.hp;
          const hp=game.boss.hp;game.frightT=game.novaT=0;game.damageBoss(1);
          if(hp!==game.boss.hp)throw Error(`boss shield failed at ${level}`);
          const c=game.tiles.capsuleSpawns[0];game.px=c.x;game.py=c.y;game.updatePlayer(0);
          while(game.boss){game.boss.hitFlash=0;game.damageBoss(1)}
          game.update(2.5);info.clear=end?.victory===true&&end.status==='victory';
        }
        game.destroy();records.push(info);
      }
      return records;
    });
    for(const record of tests){
      assert.ok(record.moved,`Runner did not move on level ${record.level}`);
      assert.ok(record.chasing>0,`Hunters never escaped their pen on level ${record.level}`);
      assert.ok(record.pellets>=5,`Pellets not collectable at ${record.level}`);
      assert.equal(Boolean(record.boss),record.level%10===0);
      if(record.boss)assert.equal(record.clear,true);
    }
    const ten=tests.find(t=>t.level===10),twenty=tests.find(t=>t.level===20),thirty=tests.find(t=>t.level===30);
    assert.equal(ten.shots,1);assert.equal(twenty.shots,3);assert.equal(thirty.shots,6);
    assert.ok(ten.hp<twenty.hp&&twenty.hp<thirty.hp);
    assert.equal(new Set(tests.map(t=>t.maze)).size,tests.length);
    console.table(tests.map(({maze,...rest})=>rest));
    assert.deepEqual(errors,[]);
    console.log('PASS: actual movement, hunter pathfinding, playable levels through 1,000; three distinct boss patterns, scaling and defeat.');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});