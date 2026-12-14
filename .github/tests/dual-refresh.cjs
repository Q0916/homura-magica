// node .github/tests/dual-refresh.cjs (Node 20+). No network, real time or user storage.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.resolve(__dirname,'../..',f),'utf8');
const entry = read(read('index.html').match(/type="module"[^>]*src="([^"]+)"/)[1]);
const game = read('assets/' + entry.match(/import\(\x60\.\/([^\x60]+\.js)\x60\)/)[1]);
function section(start,end) {
  const i=game.indexOf(start), j=game.indexOf(end,i);
  assert(i>=0 && j>i);
  return game.slice(i,j);
}
const source = section('function createDisplaySnapshot','import{') +
  section('var yn=','var Mn=jn(') + ';jn("homura-magica",request,0)';
const seed = JSON.parse(source.match(/const seed = (.*);/)[1]);
const cache='homura-magica:public-counts-v1', opt='homura-magica:goatcounter-opt-out';
const keys = ['part-two','ending-normal','ending-true','ending-good','extra-all','endings-all'];
const routes = ['played-save-v1', ...keys.map(k=>'saved-v1-'+k)];
const minute = 60000, start = Date.parse(seed.checkedAt)+120*minute;
const iso = n => new Date(n).toISOString(), tick = () => new Promise(r=>setImmediate(r));
const fresh = (age=0,players=12) => ({...seed,checkedAt:iso(start-age*minute),players});
const response = (data,status=200,age=0) => ({ok:status===200,status,headers:{get:()=>String(age)},json:async()=>data});
const raw = [12,2,1,0,0,1,0];
const counter = (i,values=raw) => response({count:String(values[i])},values[i]===0?404:200);
const down = () => {throw Error('offline')};
function setup({github=()=>response(seed),goat=counter,db=new Map(),search='',hidden=false}={}) {
  const handlers={},calls=[],timers=new Map(),writes=[],events=[];
  let now=start,id=0;
  class Clock extends Date {
    constructor(...a){super(...(a.length?a:[now]))}
    static now(){return now}
  }
  const listen=(name,fn)=>(handlers[name]??=[]).push(fn);
  const fire=(name,e={})=>(handlers[name]||[]).forEach(fn=>fn(e));
  const document={hidden,addEventListener:listen};
  const localStorage={getItem:k=>db.get(k)??null,removeItem:k=>db.delete(k),
    setItem:(k,v)=>{writes.push(k); db.set(k,v)}};
  const request = async (url,options) => {
    const u = new URL(url), i = routes.findIndex(k=>u.pathname==='/counter/'+k+'.json');
    calls.push({u,options,i});
    return i<0 ? github(options) : goat(i);
  };
  const api = vm.runInNewContext(source,{AbortController,Date:Clock,navigator:{},document,
    location:{origin:'https://q0916.github.io',pathname:'/homura-magica/',search},
    localStorage,request,window:{addEventListener:listen},clearTimeout:k=>timers.delete(k),
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,when:now+ms});return id}});
  api.onSnapshot(()=>events.push(api.snapshotTime()));
  api.onPreferenceChange(on=>{if(on)api.fetchStartCount()});
  api.titleVisible(true);
  async function advance(ms){
    const stop=now+ms;
    await tick();
    for (;;) {
      const due=[...timers].filter(([,t])=>t.when<=stop).sort((a,b)=>a[1].when-b[1].when)[0];
      if (!due) break;
      timers.delete(due[0]);now=due[1].when;due[1].fn();await tick();
    }
    now=stop;await tick();
  }
  return {api,calls,db,writes,events,fire,advance,document,timers,
    get cache(){return JSON.parse(db.get(cache)||'null')}};
}
let count=0;
async function test(name,fn){await fn();console.log('PASS',++count,name)}
(async()=>{
  await test('unknown intersection in old snapshots stays hidden until a verified result',async()=>{
    const x=setup({github:()=>response(fresh())});await tick();
    assert.equal((await x.api.fetchGlobalStats())['endings-all'],undefined);
    const y=setup({goat:i=>counter(i,[20,9,5,4,3,1,2])});await tick();
    assert.equal((await y.api.fetchGlobalStats())['endings-all'],10);
    const bad=setup({goat:i=>counter(i,[20,9,1,4,3,1,2])});await tick();
    assert.equal(bad.cache,null);
  });
  await test('fresh primary, one request per five visible minutes',async()=>{
    const x=setup({github:()=>response(fresh(54))});
    await tick();assert.equal(await x.api.fetchStartCount(),12);
    await x.advance(5*minute-1);assert.equal(x.calls.length,1);
    await x.advance(1);assert.equal(x.calls.length,2);
    assert.equal(x.writes.length,1);assert.equal(x.events.length,1);
  });
  await test('at exactly one hour, seven read-only GETs with no identifiers or events',async()=>{
    const x=setup({github:()=>response(fresh(60))});
    await tick();
    assert.deepEqual(x.calls.map(c=>c.i),[-1,0,1,2,3,4,5,6]);
    for(const {u,options:o,i} of x.calls){
      assert.equal(o.method??'GET','GET');assert.equal(o.credentials,'omit');
      assert.equal(o.referrerPolicy,'no-referrer');assert.equal(o.mode,'cors');
      assert.equal(o.cache,'no-store');assert(!o.body);
      if(i<0)assert.equal(u.href,'https://raw.githubusercontent.com/Q0916/homura-magica/play-stats-data/play-stats-snapshot.json');
      else{
        assert.equal(u.origin,'https://homura-magica.goatcounter.com');
        assert.deepEqual([...u.searchParams.keys()],['start','end']);
        assert(u.searchParams.get('start')<'2026-12-14');
        assert.equal(u.searchParams.get('end'),iso(start+86400000).slice(0,10));
      }
    }
    assert.equal(x.cache.checkedAt,iso(start));assert.equal(x.cache.players,12);
    assert.deepEqual(x.cache.minimumsApplied,['ending-true','ending-good']);
    assert.equal(x.cache.rawMilestones['ending-true'],0);
    const rates=await x.api.fetchGlobalStats();
    assert.equal(rates['ending-true'],8.3);assert.equal(rates['part-two'],16.7);
    assert(x.writes.every(k=>k===cache));
  });
  await test('unchanged totals still have a verified time, no new batch on reload',async()=>{
    const x=setup({goat:i=>counter(i,[11,...raw.slice(1)])});await tick();
    assert.equal(x.cache.players,11);assert.equal(x.cache.checkedAt,iso(start));
    const reload=setup({db:x.db,github:down});await tick();
    await reload.advance(55*minute);assert.equal(reload.calls.length,12);
    assert.equal(reload.api.snapshotTime(),iso(start));
    await reload.advance(5*minute);assert.equal(reload.calls.length,20);
    assert.equal(reload.cache.players,12);
  });
  await test('public file down and old local copy, independent normal route and lower bounds',async()=>{
    const x=setup({github:down,goat:i=>counter(i,['1,201',2,7,0,0,4,0])});
    await tick();assert.equal(x.cache.players,1201);
    assert.deepEqual(Object.values(x.cache.milestones),[4,7,4,4,4,0]);
  });
  await test('reject partial, stale, malformed and impossible public results as a unit',async()=>{
    for (const bad of [down,()=>response({count:'12x'}),()=>response({count:1},404),
      ()=>response({count:0},429),()=>response({count:0},200,301),()=>response({count:13}),
      ()=>response({count:0}),()=>response({count:-1}),()=>response({count:1.1})]){
      const x=setup({goat:i=>i===1?bad():counter(i)});
      await tick();assert.equal(x.api.snapshotTime(),seed.checkedAt);assert.equal(x.cache,null);
      assert.equal(await x.api.fetchStartCount(),11);
    }
  });
  await test('raw decline hidden behind route correction and lower denominator are both rejected',async()=>{
    const prev={...fresh(90,15),rawMilestones:{...seed.rawMilestones,'ending-true':1}};
    for(const values of [[14,2,1,1,0,1,0],[16,2,1,0,0,1,0]]) {
      const x=setup({db:new Map([[cache,JSON.stringify(prev)]]),github:()=>response(fresh(0,18)),goat:i=>counter(i,values)});
      await tick();assert.equal(x.api.snapshotTime(),prev.checkedAt);assert.equal(x.cache.players,15);
      assert.equal(x.calls.length,8);
    }
  });
  await test('a valid newer public file resumes authority without reducing the local total',async()=>{
    let snap=seed;const x=setup({github:()=>response(snap)});await tick();
    snap={...fresh(0,11),checkedAt:iso(start+minute)};
    await x.advance(5*minute);assert.equal(x.cache.players,12);
    snap={...x.cache,players:14,checkedAt:iso(start+6*minute)};
    await x.advance(5*minute);assert.equal(x.cache.players,14);
    assert.equal(x.calls.length,10);
  });
  await test('blocked primary times out, then counters recover independently',async()=>{
    const x=setup({github:({signal})=>new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error())))});
    assert.equal(await x.api.fetchStartCount(),11);
    await x.advance(10000);assert.equal(x.cache.players,12);assert(x.calls[0].options.signal.aborted);
  });
  await test('leaving title aborts everything and ignored late replies cannot change state',async()=>{
    let release;
    const x=setup({goat:i=>i===0?new Promise(r=>release=r):counter(i)});await tick();
    x.api.titleVisible(false);assert(x.calls.slice(1).every(c=>c.options.signal.aborted));
    release(counter(0));await tick();assert.equal(x.cache,null);
    await x.advance(90*minute);await x.api.fetchGlobalStats();assert.equal(x.calls.length,8);
    x.api.titleVisible(true);await tick();assert.equal(x.calls.length,16);
    release(counter(0));await tick();assert.equal(x.cache.players,12);
  });
  await test('background, page cache and return to foreground',async()=>{
    const x=setup({hidden:true});assert.equal(x.calls.length,0);
    x.document.hidden=false;x.fire('visibilitychange');await tick();
    x.document.hidden=true;x.fire('visibilitychange');assert.equal(x.timers.size,0);
    await x.advance(10*minute);assert.equal(x.calls.length,8);
    x.document.hidden=false;x.fire('visibilitychange');await tick();assert.equal(x.calls.length,9);
    x.fire('pagehide');await x.advance(10*minute);assert.equal(x.calls.length,9);
    x.fire('pageshow');await tick();assert.equal(x.calls.length,10);
  });
  await test('a newer result from another tab wins over a slower request',async()=>{
    let release;
    const x=setup({goat:i=>i===0?new Promise(r=>release=r):counter(i)});await tick();
    const other=fresh(0,17);x.db.set(cache,JSON.stringify(other));
    release(counter(0));await tick();
    assert.equal(await x.api.fetchStartCount(),17);assert.equal(x.cache.players,17);
    assert.equal(x.writes.length,0);
  });
  await test('late results after the secondary timeout are ignored, later poll recovers',async()=>{
    let release,blocked=true;
    const x=setup({goat:i=>i===0&&blocked?new Promise(r=>release=r):counter(i)});
    await x.advance(10000);assert(x.calls.slice(1).every(c=>c.options.signal.aborted));
    blocked=false;release(counter(0));await tick();assert.equal(x.cache,null);
    await x.advance(5*minute);assert.equal(x.cache.players,12);
  });
  await test('opt-out, QA and scene URLs make zero requests even on wake',async()=>{
    for(const settings of [{db:new Map([[opt,'1']])},{search:'?qa'},{search:'?scene=X'}]){
      const x=setup(settings);x.fire('pageshow');await x.advance(2*60*minute);
      assert.equal(x.calls.length,0);assert.equal(await x.api.fetchStartCount(),null);
    }
  });
  await test('local and cross-tab withdrawal cancel reads and disable further polling',async()=>{
    for(const external of [true,false]){
      const x=setup({goat:()=>new Promise(()=>{})});await tick();
      if(external){x.db.set(opt,'1');x.fire('storage',{key:opt,newValue:'1'})}
      else x.api.allow(false);
      assert(x.calls.slice(1).every(c=>c.options.signal.aborted));
      await x.advance(2*60*minute);assert.equal(x.calls.length,8);assert.equal(x.cache,null);
      x.api.allow(true);await tick();assert.equal(x.calls.length,16);
    }
  });
})().catch(err=>{console.error(err);process.exitCode=1});
