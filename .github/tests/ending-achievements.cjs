// node --experimental-vm-modules .github/tests/ending-achievements.cjs
// The release modules run with an isolated DOM, in-memory saves and a fake fetch.
const assert=require('node:assert/strict');
const {boot,db,session,calls,slot,snapshot,sleep,tick}=require('./scene-recovery.cjs');
const player='played-save-v1', prefix='saved-v1-', ledger='homura-magica:stats-synced';
const [part,normal,truth,good,extras,all]=['part-two','ending-normal','ending-true','ending-good','extra-all','endings-all'].map(k=>prefix+k);
const last=['D07S05P0075','L70S01P0013','L91S01P0059'];
const key='hc-adv:slot:1', saved=JSON.stringify(slot), pending='homura-magica:progress-v1:pending:';
const receipt=k=>JSON.parse(db.get(ledger)||'[]').includes(k);
const sent=()=>calls.filter(k=>k===player||k.startsWith(prefix));
const wait=async k=>{for(let i=0;i<300;i++){if(receipt(k))return;await sleep(20)}throw Error('Missing '+k+': '+calls)};
let count=0;
const test=async(name,fn)=>{
  db.clear();session.clear();calls.length=0;
  const games=[];
  const open=async(ja=false)=>{
    const a=await boot(false,ja);
    a.main.segmentEnd.ask=()=>new Promise(()=>{});
    games.push(a);
    return a;
  };
  try{await fn(open);console.log('PASS',++count,name)}
  finally{for(const a of games)a.main.telemetry.allow(false)}
};
function finish(a,id,replay=false){
  a.main.setSegment(replay?a.main.segments.find(x=>x.id==='U04'):null);
  a.engine.hooks.onSceneEnd(id);
  a.engine.hooks.stopAfter(id,id==='D07S05'?'CREDITS_THEN_TITLE':'TITLE');
}
function prior(keys=[]){db.set(key,saved);db.set(ledger,JSON.stringify(keys))}
(async()=>{
 await test('historical final lines survive an early slot, reload and duplicate sync',async open=>{
   prior();db.set('hc-adv:read',JSON.stringify(last));
   const a=await open();await wait(all);
   assert.deepEqual(sent(),[player,part,truth,good,normal,all]);
   assert.equal(db.get(key),saved);assert.equal(db.get('hc-adv:read'),JSON.stringify(last));
   assert(!a.ent.s()['ending-normal']); // analytics never grants in-game progression
   await open();await sleep(900);
   assert.deepEqual(sent(),[player,part,truth,good,normal,all]);
 });
 await test('only legacy read history, no remaining slot, one ending',async open=>{
   db.set('hc.read',JSON.stringify([last[0]]));await open();await wait(normal);
   assert.deepEqual(sent(),[player,normal]);assert(!db.has(key));
 });
 await test('entering final scenes, an unfinished normal branch and a full gallery do not prove completion',async open=>{
   db.set(key,JSON.stringify({...slot,scene:'D07S05',paragraph:'D07S05P0008',state:{flags:{tookFirst:false}}}));
   db.set('hc-adv:global',JSON.stringify({'sceneSeen:L70S01':true,'sceneSeen:L91S01':true,
     'extraSeen:1':true,'extraSeen:2':true,'extraSeen:3':true}));
   db.set('hc-adv:read',JSON.stringify(['D07S05P0072','L70S01P0010','L91S01P0058']));
   const a=await open();await wait(part);
   assert(a.ent.at.every(x=>a.ent.u(x,true)));assert(a.ent.s()['ending-normal']);
   for(const k of [truth,normal,good,all,extras])assert(!db.has(pending+k));
   assert.deepEqual(sent(),[player,part]);
 });
 await test('III, II, then I in a replay counts once without a fresh save or a new run',async open=>{
   prior([player,part]);const a=await open();
   finish(a,'L70S01');finish(a,'L91S01');finish(a,'D07S05',true);
   assert(db.has(pending+normal));assert(!db.has(pending+all));
   await wait(all);finish(a,'D07S05',true);a.main.telemetry.titleVisible(true);
   await sleep(500);
   assert.deepEqual(sent(),[truth,good,normal,all]);assert(!calls.includes('ending-normal'));
   assert.equal(db.get(key),saved);assert(a.ent.s()['ending-normal']);
 });
 await test('I first does not imply III or II, and the extra event follows II',async open=>{
   prior([player,part]);
   db.set('hc-adv:global',JSON.stringify({'extraSeen:1':true,'extraSeen:2':true,'extraSeen:3':true}));
   const a=await open();finish(a,'D07S05');await wait(normal);
   assert.deepEqual(sent(),[normal]);assert(!db.has(pending+all));
   finish(a,'L70S01');finish(a,'L91S01');await wait(all);await wait(extras);
   assert(calls.indexOf(good)<calls.indexOf(extras));assert(calls.indexOf('ending-good')<calls.indexOf('extra-all'));
   assert.deepEqual(sent(),[normal,truth,good,extras,all]);
 });
 await test('prior receipts add just the intersection, never new individual events',async open=>{
   prior([player,part,normal,truth,good]);await open();await wait(all);
   assert.deepEqual(sent(),[all]);assert(!receipt(extras));
 });
 for(const onlyRead of [true,false])await test('import is excluded across reload, local replay still counts (read only: '+onlyRead+')',async open=>{
   const a=await open();
   const data={read:JSON.stringify(last)};
   if(!onlyRead)Object.assign(data,{'slot:1':saved,global:JSON.stringify({trueClear:true,normalClear:true,goodClear:true})});
   assert.equal(a.ent.Z(JSON.stringify({app:'hoicheon-adv',data})),Object.keys(data).length);
   const b=await open();assert(!db.has('homura-magica:played-first-line-pending-v1'));
   b.ent.a.isOpen=false;b.engine.hooks.onLineOpened({kind:'narration',raw:'text'});await wait(player);
   assert.deepEqual(sent(),[player]);
   for(const k of [part,truth,normal,good,all])assert(!db.has(pending+k));
   finish(b,'D07S05',true);await wait(normal);
   assert.deepEqual(sent(),[player,normal]);assert(!db.has(pending+all));
 });
 await test('opt-out suppresses historical, live and replay metrics',async open=>{
   prior();db.set('hc-adv:read',JSON.stringify(last));db.set('homura-magica:goatcounter-opt-out','1');
   const a=await open();finish(a,'D07S05',true);finish(a,'L70S01');finish(a,'L91S01');
   await tick();assert.deepEqual(calls,[]);assert.equal(a.ent.a.starts.textContent,'');
   assert(!a.localCalls.some(u=>u.includes('goatcounter')||u.includes('play-stats-snapshot')));
 });
 for(const ja of [false,true])await test('localized public and personal rates remain separate: '+(ja?'ja':'ko'),async open=>{
   const raw={'part-two':8,'ending-normal':4,'ending-true':6,'ending-good':3,'extra-all':1,'endings-all':2};
   Object.assign(snapshot,{version:1,players:20,checkedAt:new Date().toISOString(),milestones:raw,rawMilestones:raw});
   const a=await open(!ja);
   a.ent.a.languageButtons.find(b=>b.lang===(ja?'ja':'ko')).click();await tick();
   assert.equal(a.ent.a.starts.textContent,ja?'累計プレイヤー数 約20人':'누적 플레이어 약 20명');
   a.main.titleActions.records();await tick();
   const panel=a.main.recordsPanel;
   assert.equal(panel.countEl.textContent,'0 / 3');
   assert.equal(panel.overallEl.textContent,ja?'全エンディング達成率 10%':'모든 엔딩 달성률 10%');
   for(const [k,v] of [['ending-normal',20],['ending-true',30],['ending-good',15]]){
     panel.select(k);const rate=panel.detailEl.children.at(-1);
     assert.equal(rate.textContent,ja?'全プレイヤーの'+v+'%が達成':'전체 플레이어 중 '+v+'% 달성');
     assert(rate.children.at(-1).textContent.includes(ja?'ブラウザ単位':'브라우저 단위'));
   }
   a.main.telemetry.allow(false);assert.equal(panel.overallEl.textContent,'');
   assert(!panel.detailEl.children.some(el=>el.className?.includes('rc-rate')));
 });
})().catch(e=>{console.error(e.stack.split('\n').map(t=>t.slice(0,250)).join('\n'));process.exitCode=1});
