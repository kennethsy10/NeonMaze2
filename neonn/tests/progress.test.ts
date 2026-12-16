import assert from 'node:assert/strict';
import { sanitizeSave, DEFAULT_SAVE, applyRunProgress, type RunProgress } from '../src/game/save';
import { playerRankings } from '../src/game/rankings';
import type { Account } from '../src/game/auth';

const initial = sanitizeSave({ coins: 1000, level: 3, highScore: 9000, heroId: 'robot',
  ownedHeroes: ['ninja','robot'], ownedVehicles: ['hoverbike','warrig'], bestSector: 5, completed: [1,2,3,4,5] });
assert.equal(initial.coins,2500);assert.equal(initial.currentLevel,6);
assert.equal(initial.selectedLevel,6);assert.equal(initial.heroId,'robot');
assert.equal(sanitizeSave(initial).coins,2500,'Legacy equipment refund must happen only once');
assert.ok(initial.ownedHeroes.includes('capymelon'));

const run: RunProgress = { runId:'attempt-a', sector:6, hero:'robot',difficulty:'cyber',status:'playing',victory:false,
  score:5600,coinsCollected:112,pelletsEaten:30,ghostsEaten:2,gemsEaten:1,capsulesEaten:1 };
let state=applyRunProgress(initial,run).save;
assert.equal(state.coins,initial.coins+112);assert.equal(state.runs,1);
const earnedXp=state.xp;
for(let i=0;i<10;i++)state=applyRunProgress(state,run).save;
assert.equal(state.coins,initial.coins+112);assert.equal(state.xp,earnedXp);assert.equal(state.runs,1);
state={...state,coins:state.coins-200};
state=applyRunProgress(state,{...run,coinsCollected:120,score:6000}).save;
assert.equal(state.coins,initial.coins-80,'Autosave must not restore coins spent in the shop');
const clear={...run,coinsCollected:400,score:12000,status:'victory',victory:true} as RunProgress;
const finished=applyRunProgress(state,clear);
assert.equal(finished.save.currentLevel,7);assert.equal(finished.save.selectedLevel,7);
assert.equal(finished.save.coins,initial.coins+200);
assert.equal(finished.result.newHighScore,true);
assert.equal(finished.result.sectorUnlocked,7);
state=applyRunProgress(finished.save,clear).save;
assert.deepEqual(state,finished.save,'Repeated result/checkpoint must be a no-op');
assert.equal(state.scores.length,1);assert.equal(state.highScore,12000);
const level100=applyRunProgress({...state,currentLevel:100,selectedLevel:100},{...clear,runId:'attempt-b',sector:100}).save;
assert.equal(level100.currentLevel,101);assert.equal(level100.selectedLevel,101);
const replay=applyRunProgress(level100,{...clear,runId:'replay',sector:1}).save;
assert.equal(replay.currentLevel,101);
const loss=applyRunProgress(replay,{...run,runId:'loss',sector:101,coinsCollected:51,status:'defeat'}).save;
assert.equal(loss.coins,replay.coins+51);assert.equal(loss.currentLevel,101);

const fake=(id:string,callsign:string,score:number,currentLevel:number)=>({id,callsign,save:{...DEFAULT_SAVE,highScore:score,currentLevel}} as Account);
const rankings=playerRankings([fake('a','Zora',6000,8),fake('b','Mika',9000,3),fake('c','Luna',6000,22)]);
assert.deepEqual(rankings.map(r=>r.id),['b','c','a']);
assert.equal(rankings[1].currentLevel,22);assert.equal(rankings[1].position,2);
assert.equal('email' in rankings[0],false);
console.log('PASS: saved currency/XP/levels, migration, one-time refunds, idempotent checkpoints, levels beyond 100 and player rankings.');