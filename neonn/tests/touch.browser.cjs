const { chromium }=require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');fs.mkdirSync('tests/.screens',{recursive:true});
(async()=>{
  const browser=await chromium.launch();
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(process.env.TEST_URL||'http://localhost:5180',{waitUntil:'networkidle'});
    await page.getByRole('link',{name:/create new runner/i}).tap();
    await page.fill('#reg-call','BunnyRunner_123');await page.fill('#reg-email','bunny@example.net');
    await page.fill('#reg-pass','SampleRunner12');await page.fill('#reg-confirm','SampleRunner12');
    await page.getByRole('button',{name:/register runner/i}).tap();await page.waitForSelector('.menu-stage');
    // Fixture for testing navigation and milestone encounters well beyond the first campaign page.
    await page.evaluate(()=>{
      const all=JSON.parse(localStorage.getItem('neon-maze-accounts-v1'));
      all[0].save={...all[0].save,currentLevel:31,selectedLevel:20,coins:5000,highScore:245600,
        completed:Array.from({length:30},(_,i)=>i+1)};
      const second={...all[0],id:'other-runner',callsign:'ShadowGrid_56789',email:'do-not-display@example.net',save:{...all[0].save,currentLevel:19,selectedLevel:19,highScore:280000,completed:Array.from({length:18},(_,i)=>i+1)}};
      localStorage.setItem('neon-maze-accounts-v1',JSON.stringify([...all,second]));
      window.dispatchEvent(new StorageEvent('storage',{key:'neon-maze-accounts-v1'}));
    });
    await page.reload({waitUntil:'networkidle'});
    assert.ok(await page.getByRole('button',{name:/Play level 20/i}).isVisible());
    assert.equal(await page.getByRole('button',{name:/garage/i}).count(),0);
    await page.screenshot({path:'tests/.screens/mobile-menu.png'});
    await page.getByRole('button',{name:'Rankings',exact:true}).tap();
    const table=page.getByRole('table');
    assert.equal(await table.locator('tbody tr').count(),2);
    assert.ok((await table.locator('tbody tr').nth(0).innerText()).includes('LV 19'));
    await page.screenshot({path:'tests/.screens/mobile-rankings.png'});
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),390);
    await page.getByRole('button',{name:'Close'}).tap();
    await page.getByRole('button',{name:'Latest: 31'}).tap();
    await page.getByRole('button',{name:/Continue level 31/i}).waitFor();
    await page.getByLabel('Jump to unlocked level').fill('20');
    await page.getByRole('button',{name:'Go',exact:true}).tap();
    await page.getByRole('button',{name:/Play level 20/i}).tap();
    await page.waitForTimeout(2200);
    await page.getByRole('button',{name:'Right',exact:true}).tap();
    await page.getByRole('button',{name:'Dash',exact:true}).tap();
    await page.waitForTimeout(300);await page.getByRole('button',{name:'Pause',exact:true}).tap();
    await page.screenshot({path:'tests/.screens/mobile-pause.png'});
    await page.evaluate(()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('storage blocked in test')};});
    await page.getByRole('button',{name:'SAVE & SIGN OUT'}).tap();
    assert.equal(await page.locator('#login-id').count(),0,'Do not sign out when the browser rejects the progress save');
    await page.getByRole('alert').filter({hasText:/autosave unavailable/i}).waitFor();
    await page.evaluate(()=>{Storage.prototype.setItem=window.originalSetItem});
    await page.getByRole('button',{name:'SAVE & SIGN OUT'}).tap();await page.waitForSelector('#login-id');
    await page.reload({waitUntil:'networkidle'});
    await page.fill('#login-id','BunnyRunner_123');await page.fill('#login-pass','SampleRunner12');
    await page.getByRole('button',{name:/jack in/i}).tap();await page.waitForSelector('.menu-stage');
    await page.getByRole('button',{name:/Play level 20/i}).waitFor();
    assert.ok((await page.locator('.runner-profile').innerText()).includes('LV 31'));
    assert.deepEqual(errors,[]);
    console.log('PASS: touch navigation beyond level 30, boss level 20, mobile rankings, saved sign-out and blocked-storage safeguards.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});