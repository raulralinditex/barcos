/**
 * Browser smoke: the sea's purse and holds survive its own autosave (review batch B).
 *
 *   node scripts/smoke-sea-purse-holds.mjs [port] [scenario]
 *
 * Scenarios (default `fish`; run each in turn):
 *   fish        a fishing sale credits the purse exactly once;
 *   fail-fish   a rejected game write, then a retry, still carries that credit;
 *   fail-fleet  the fleet sheet write fails after the game write succeeded;
 *   wait-yard   a trade mission waiting for margin does not overwrite cargo the yard bought meanwhile.
 *
 * It needs the dev server (`node scripts/serve.mjs`, port 8765 by default here).
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { buildShip, toRuntimeShip } from '../src/model/shipyard.js';
import { createWorld, serializeWorld, currentShipyard } from '../src/model/world.js';
import { terrainFor } from '../src/model/depth-rule.js';
import { depthAt } from '../src/model/terrain.js';
import { holdOf, tradedHere } from '../src/model/commerce.js';
import { sellFishingMission } from '../src/model/fishing-mission.js';
import { planTrade, buyAtYard, sellAtYard } from '../src/model/trade-mission.js';
import { OWNER } from '../src/model/yards.js';
const port = process.argv[2] || '8765';
const scenario = process.argv[3] || 'fish';
const id = 'capProbe';
const design = buildShip({hullId:'galeon-pequeno', batteries:[], crew:{marino:34,artillero:10,soldado:26}, days:45,cargoKg:0,ballastKg:0,equipmentKg:0,reserveKg:0},120000);
assert.ok(design.feasible, 'fixture hull feasible');
let ship = {...toRuntimeShip(design,{name:'Probe'}), id, commandId:id, yardId:null};
let world = createWorld(4, ship, 0, {v:1,captainId:id,ships:[ship]}, 'batalla-nivel');
world.encounters = [];
let mission, yardId, expected, markets={};
if (scenario === 'fish' || scenario === 'fail-fish' || scenario === 'fail-fleet') {
  yardId = world.shipyards.find(y => tradedHere(y.id,'pescado')).id;
  const hold = holdOf([{commodityId:'pescado',units:3}]);
  ship = {...ship,...hold};
  mission = {kind:'fishing',phase:'toSell',ground:{x:3000,y:3000},sellYardId:yardId,capUnits:8,caughtUnits:3,seconds:0,progress:0,earned:0};
  expected = sellFishingMission({mission,yardId,markets:{},hold}).earned;
} else {
  const plan=planTrade({yards:{owners:{'puerto-casa':OWNER.player,'cala-del-abismo':OWNER.neutral}},markets:{},budget:5000,allowedYards:[]});
  assert.ok(plan);
  if (scenario === 'wait-yard') markets={[plan.buyYardId]:{stock:{[plan.commodityId]:50}},[plan.sellYardId]:{stock:{[plan.commodityId]:120}}};
  const bought=buyAtYard({mission:{allowedYards:[],mode:'free',budget:5000,phase:'toBuy',manifest:[],cargoKg:0,cost:0,earned:0,waitingReason:null,...plan},yardId:plan.buyYardId,markets,capacityKg:ship.capacityKg});
  assert.ok(bought?.units);
  mission = bought.mission;
  yardId = plan.sellYardId;
  const sold=sellAtYard({mission,yardId,markets});
  assert.ok(sold);
  expected=sold.toPurse;
  if (scenario==='wait-yard') assert.equal(sold.sold,false); else assert.ok(expected>0);
  ship={...ship,manifest:mission.manifest,cargoKg:mission.cargoKg};
}
const yard=world.shipyards.find(y=>y.id===yardId);
let point=null;
for(let r=0;r<yard.mooringM && !point;r+=10) for(let a=0;a<Math.PI*2;a+=Math.PI/12){
  const p={x:yard.x+Math.cos(a)*r,y:yard.y+Math.sin(a)*r};
  if(depthAt(terrainFor(world),p.x,p.y)>4 && currentShipyard(p,world)?.id===yardId){point=p;break;}
}
assert.ok(point,`deep water in ${yardId}`);
world.ship={...world.ship,...point,id,currentSpeedKn:0};
const fleet={v:1,captainId:id,ships:[ship]};
const game={gold:5000,markets,world:serializeWorld(world),missions:{[id]:mission}};
console.log(JSON.stringify({scenario,port,yardId,point,expected,initial:mission.phase,hold:ship.manifest}));
const browser=await chromium.launch();
const page=await browser.newPage();
const errors=[]; page.on('pageerror', e=>errors.push(e.message));
try {
 await page.addInitScript(({fleet,game,fail})=>{
   localStorage.setItem('barcos:fleet:v1',JSON.stringify(fleet));
   localStorage.setItem('barcos:game:v1',JSON.stringify(game));
   window.__writes=[];
   const set=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){
     if(k==='barcos:game:v1'){
       const record={value:JSON.parse(v),before:localStorage.getItem(k),failed:false};
       if(fail==='game' && !window.__writes.some(x=>x.failed)) {record.failed=true;window.__writes.push(record);throw new Error('injected game write failure');}
       window.__writes.push(record);
     }
     if(k==='barcos:fleet:v1' && fail==='fleet' && window.__writes.some(x=>!x.failed) && !window.__failedFleet) { window.__failedFleet=true; throw new Error('injected fleet write failure'); }
     return set.call(this,k,v);
   };
 },{fleet,game,fail:scenario==='fail-fish'?'game':scenario==='fail-fleet'?'fleet':null});
 await page.goto(`http://127.0.0.1:${port}/sea.html`,{waitUntil:'networkidle'});
 if(scenario==='wait-yard'){
   await page.waitForTimeout(1000);
   const added={commodityId:'pescado',units:2,kg:holdOf([{commodityId:'pescado',units:2}]).cargoKg};
   await page.evaluate(({id,added})=>{const f=JSON.parse(localStorage.getItem('barcos:fleet:v1'));const s=f.ships.find(s=>s.id===id);s.manifest=[...(s.manifest||[]),added];s.cargoKg+=added.kg;localStorage.setItem('barcos:fleet:v1',JSON.stringify(f));},{id,added});
   console.log('yard write',JSON.stringify(await page.evaluate(()=>JSON.parse(localStorage.getItem('barcos:fleet:v1')).ships[0].manifest)));
 }
 await page.waitForTimeout(scenario==='wait-yard'?4200:7200);
 const result=await page.evaluate(()=>({game:JSON.parse(localStorage.getItem('barcos:game:v1')),fleet:JSON.parse(localStorage.getItem('barcos:fleet:v1')),failedFleet:window.__failedFleet,writes:window.__writes}));
 console.log(JSON.stringify({gold:result.game.gold,phase:result.game.missions[id]?.phase,hold:result.fleet.ships.find(s=>s.id===id)?.manifest,failedFleet:result.failedFleet,writes:result.writes.map(w=>({failed:w.failed,gold:w.value.gold,phase:w.value.missions[id]?.phase,before:JSON.parse(w.before).gold})),errors}));
 assert.deepEqual(errors,[],'no page error');
 if(scenario==='wait-yard'){
   assert.ok(result.fleet.ships.find(s=>s.id===id).manifest.some(x=>x.commodityId==='pescado'&&x.units>=2),'yard purchase persists');
 }else{
   assert.equal(result.game.gold,5000+expected,'one sale credited in saved purse');
   assert.ok(result.writes.length>=2,'two save attempts observed');
   if(scenario==='fail-fleet') assert.equal(result.failedFleet,true,'fleet failure injected after successful game write');
   if(scenario==='fail-fish'){
     assert.equal(result.writes.filter(w=>w.failed).length,1);
     assert.equal(result.writes.find(w=>w.failed).before,JSON.stringify(game));
     assert.equal(result.writes.find(w=>!w.failed).before,JSON.stringify(game));
     assert.ok(result.writes.some(w=>!w.failed&&w.value.gold===5000+expected));
   }
 }
} finally { await browser.close(); }
