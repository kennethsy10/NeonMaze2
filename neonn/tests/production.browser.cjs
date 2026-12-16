const { chromium }=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');fs.mkdirSync('tests/.screens',{recursive:true});
(async()=>{
  const b=await chromium.launch();const errors=[];
  const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`)});};
  const base=process.env.TEST_URL||'http://localhost:4187';
  try{
    const context=await b.newContext({viewport:{width:1366,height:900}});
    const page=await context.newPage();watch(page);
    await page.goto(`${base}/login`,{waitUntil:'networkidle'});
    await page.getByRole('link',{name:/create new runner id/i}).click();
    await page.fill('#reg-call','Prod_Runner');await page.fill('#reg-email','prod@example.net');
    await page.fill('#reg-pass','SamplePass123');await page.fill('#reg-confirm','SamplePass123');
    await page.getByRole('button',{name:/register runner/i}).click();await page.waitForSelector('.menu-stage');
    await page.getByRole('button',{name:/Play level 01/i}).click();await page.waitForTimeout(2300);
    await page.keyboard.press('ArrowRight');await page.waitForTimeout(900);
    const hud={score:parseInt((await page.locator('.neon-cyan').first().innerText()).replace(/,/g,'')),coins:Number((await page.getByTitle('Round coins').innerText()).replace(/,/g,''))};
    await page.reload({waitUntil:'networkidle'});await page.waitForSelector('.menu-stage');
    const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('neon-maze-accounts-v1'))[0]);
    assert.ok(stored.save.highScore>=hud.score);assert.ok(stored.save.coins>=200+hud.coins);
    assert.ok(stored.save.scores.length>0);assert.equal(stored.save.coins,200+stored.save.receipts[0].coins);
    await page.getByRole('button',{name:'Log out',exact:true}).click();await page.waitForSelector('#login-id');
    const storage=await context.storageState();await context.close();
    const returning=await b.newContext({storageState:storage,viewport:{width:1366,height:900}});
    const again=await returning.newPage();watch(again);await again.goto(base,{waitUntil:'networkidle'});
    await again.fill('#login-id','Prod_Runner');await again.fill('#login-pass','wrong-password');
    await again.getByRole('button',{name:/jack in/i}).click();await again.getByRole('alert').waitFor();
    await again.fill('#login-pass','SamplePass123');await again.getByRole('button',{name:/jack in/i}).click();
    await again.waitForSelector('.menu-stage');
    const restored=await again.evaluate(()=>JSON.parse(localStorage.getItem('neon-maze-accounts-v1'))[0].save);
    assert.equal(restored.coins,stored.save.coins);assert.equal(restored.highScore,stored.save.highScore);
    assert.deepEqual(restored.ownedHeroes,stored.save.ownedHeroes);
    console.log('PASS: production reload during play, page-hide banking, wrong-password rejection and saved progress in a new browser context');
    await returning.close();

    // A separate fixture checks a later milestone in the compiled production bundle.
    const record=storage.origins[0].localStorage.find(v=>v.name==='neon-maze-accounts-v1');
    const accounts=JSON.parse(record.value);
    accounts[0].save={...accounts[0].save,currentLevel:30,selectedLevel:30,completed:Array.from({length:29},(_,i)=>i+1)};
    record.value=JSON.stringify(accounts);
    storage.origins[0].localStorage.push({name:'neon-maze-session-v1',value:accounts[0].id});
    const milestone=await b.newContext({storageState:storage,viewport:{width:1440,height:950}});
    const boss=await milestone.newPage();watch(boss);await boss.goto(base,{waitUntil:'networkidle'});
    await boss.getByRole('button',{name:/Continue level 30/i}).click();await boss.getByRole('progressbar',{name:'Boss health'}).waitFor();
    assert.ok((await boss.locator('.boss-meter').innerText()).includes('VOID REAPER'));
    await boss.waitForTimeout(3200);await boss.screenshot({path:'tests/.screens/production-boss-30.png'});
    await milestone.close();assert.deepEqual(errors,[]);
    console.log('PASS: compiled level 30 loads its recurring boss with no missing assets or runtime errors');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});