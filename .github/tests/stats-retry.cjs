// node .github/tests/stats-retry.cjs — published telemetry with virtual time, storage and network.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const read = f => fs.readFileSync(path.resolve(__dirname, '../..', f), 'utf8');
const entry = read(read('index.html').match(/type="module"[^>]*src="([^"]+)"/)[1]);
const game = read('assets/' + entry.match(/import\(\x60\.\/([^\x60]+\.js)\x60\)/)[1]);
function section(start,end) {
  const i = game.indexOf(start), j = game.indexOf(end,i);
  assert(i >= 0 && j > i);
  return game.slice(i,j);
}
const code = section('function createDisplaySnapshot','import{') +
  section('var yn=','var Mn=jn(') + ';jn("homura-magica",request)';
const ledger = 'homura-magica:stats-synced', opt = 'homura-magica:goatcounter-opt-out';
const player = 'played-save-v1', first = 'homura-magica:played-first-line-pending-v1';
const good = 'saved-v1-ending-good', all = 'saved-v1-endings-all';
const pending = 'homura-magica:progress-v1:pending:' + good;
const tick = () => new Promise(resolve => setImmediate(resolve));

function tab(replies = [], {db = new Map([[ledger, JSON.stringify([player])]]), locks, search=''} = {}) {
  const events = {}, timers = new Map(), calls = [], reads = [], signals = [];
  const epoch = Date.parse('2026-12-15T00:00:00Z');
  let ms = 0, id = 0;
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [epoch+ms])); }
    static now() { return epoch+ms; }
  }
  const listen = (name,fn) => (events[name] ??= []).push(fn);
  const fire = (name,event={}) => (events[name] || []).forEach(fn => fn(event));
  const document = {hidden:false,addEventListener:listen};
  const navigator = {locks,onLine:true};
  const storage = {
    getItem:key => db.get(key) ?? null, removeItem:key => db.delete(key),
    setItem(key,value) { db.set(key,value); }
  };
  const request = async (url,options) => {
    const u = new URL(url);
    if (u.pathname !== '/count') { reads.push(ms); return {ok:false,status:503}; }
    calls.push({key:u.searchParams.get('p'),at:ms,priority:options.priority});
    signals.push(options.signal);
    const status = replies.shift() ?? 200;
    if (status === 'reject') throw Error('offline');
    if (status === 'hang') return new Promise((_,reject) => {
      options.signal.addEventListener('abort', () => reject(Error('aborted')));
    });
    return {status,ok:status>=200 && status<300};
  };
  const api = vm.runInNewContext(code, {
    Date:Clock, AbortController, request, document, navigator, localStorage:storage,
    location:new URL('https://q0916.github.io/homura-magica/'+search),
    window:{addEventListener:listen}, clearTimeout:key => timers.delete(key),
    setTimeout(fn,delay) { timers.set(++id,{fn,at:ms+delay}); return id; }
  });
  api.titleVisible(false);
  async function advance(duration) {
    const target = ms+duration;
    await tick();
    for (let n=0; ;n++) {
      assert(n < 500,'timer loop');
      const due = [...timers].filter(([,task]) => task.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      ms = due[1].at;
      due[1].fn();
      await tick();
    }
    ms = target;
    await tick();
  }
  return {api,db,storage,timers,calls,reads,signals,navigator,advance,fire,
    hide(value) { document.hidden=value; fire('visibilitychange'); },
    ending() { api.transition('L91S01','TITLE',true); },
    done:() => JSON.parse(db.get(ledger) ?? '[]'),
    keys:() => calls.map(c=>c.key), times:() => calls.map(c=>c.at)};
}

let tests=0;
async function test(name,fn) { await fn(); console.log('PASS',++tests,name); }
(async()=>{
  await test('a player idle on the title recovers without an input or another visit', async()=>{
    const x=tab([503,204]); x.ending(); x.api.titleVisible(true);
    await x.advance(29999);
    assert.deepEqual(x.keys(),[good]); assert.equal(x.db.get(pending),'1');
    assert.deepEqual(x.done(),[player]);
    await x.advance(1);
    assert.deepEqual(x.times(),[0,30000]); assert.equal(x.calls[1].priority,'low');
    assert.deepEqual(x.done(),[player,good]); assert(!x.db.has(pending));
    await x.advance(720000);
    assert(x.reads.length>1); assert.equal(x.calls.length,2);
  });
  await test('in-game backoff is per failure and capped at 30 minutes without periodic work on success', async()=>{
    const x=tab(['reject',500,0,'reject',503,502,200]); x.ending();
    await x.advance(9000000);
    assert.deepEqual(x.times(),[0,30000,90000,270000,870000,2670000,4470000]);
    assert(x.calls.slice(1).every(c=>c.priority==='low' && c.key===good));
    assert.equal(x.timers.size,0); assert.equal(x.reads.length,0);
  });
  await test('10 second timeout starts the 30 second delay at failure', async()=>{
    const x=tab(['hang']); x.ending(); await x.advance(39999);
    assert(x.signals[0].aborted); assert.deepEqual(x.keys(),[good]);
    await x.advance(1); assert.deepEqual(x.times(),[0,40000]); assert(!x.db.has(pending));
  });
  await test('a 429 keeps one early retry, then uses the same capped schedule', async()=>{
    const x=tab([429,429,429,200]); x.ending(); await x.advance(120000);
    assert.deepEqual(x.times(),[0,1200,31200,91200]);
  });
  await test('successful delivery and non-durable failures never start periodic writes', async()=>{
    const x=tab([200,503,503,'reject']); x.ending(); x.api.visit('ko'); x.api.start();
    await x.advance(7200000);
    assert.deepEqual(x.keys(),[good,'visit','lang-ko','start']); assert.equal(x.timers.size,0);
  });
  await test('player precedes achievements and the intersection waits for all ending receipts', async()=>{
    const x=tab([503,200,200,500,200],{db:new Map()});
    x.api.firstLine({'ending-true':true,'ending-good':true,'ending-normal':true,'extra-all':true});
    await x.advance(29999);
    assert.deepEqual(x.keys(),[player]); assert.equal(x.db.get(first),'1');
    await x.advance(30001);
    assert.deepEqual(x.keys(),[player,player,'saved-v1-ending-true',good,'saved-v1-ending-normal']);
    assert(!x.done().includes(all)); assert(!x.db.has(first));
    await x.advance(5000);
    assert.deepEqual(x.keys().slice(5),[good,'saved-v1-extra-all',all]);
    assert(x.done().includes(all)); assert.equal(x.timers.size,0);
  });
  await test('overlapping failures share one wake-up and keep the normal request spacing', async()=>{
    const x=tab([500,503]); x.api.firstLine({'ending-true':true,'ending-good':true});
    await x.advance(2000); assert.equal(x.timers.size,1);
    for (let i=0;i<5;i++) { x.ending(); x.api.syncSavedPlayer({'ending-true':true}); }
    await x.advance(50000);
    assert.deepEqual(x.times(),[0,400,30000,30400]); assert.equal(x.timers.size,0);
  });
  await test('offline pauses timers and reconnect bypasses the wait only once', async()=>{
    const x=tab(['reject']); x.ending(); await x.advance(5000);
    x.navigator.onLine=false; x.fire('offline'); assert.equal(x.timers.size,0);
    await x.advance(2000); x.navigator.onLine=true; x.fire('online'); x.fire('online');
    await x.advance(60000);
    assert.deepEqual(x.times(),[0,7000]); assert.equal(x.timers.size,0);
  });
  await test('hidden and frozen pages pause, then resume only the overdue delivery', async()=>{
    const x=tab([500,503]); x.ending(); await x.advance(3000); x.hide(true);
    await x.advance(120000); assert.deepEqual(x.times(),[0]); assert.equal(x.timers.size,0);
    x.hide(false); await x.advance(0); x.fire('pagehide');
    await x.advance(300000); assert.deepEqual(x.times(),[0,123000]);
    x.fire('pageshow',{persisted:true}); await x.advance(0);
    assert.deepEqual(x.times(),[0,123000,423000]); assert.equal(x.timers.size,0);
  });
  await test('a hidden reconnect is deferred until visible, with no catch-up burst', async()=>{
    const x=tab(['reject']); x.ending(); await x.advance(1000); x.hide(true);
    x.fire('online'); await x.advance(7200000); assert.deepEqual(x.keys(),[good]);
    x.hide(false); await x.advance(60000); assert.deepEqual(x.times(),[0,7201000]);
  });
  await test('closing keeps the pending marker and the next launch recovers without a slot', async()=>{
    const x=tab([500]); x.ending(); await x.advance(1000); x.fire('pagehide');
    await x.advance(60000); assert.equal(x.db.get(pending),'1'); assert.equal(x.timers.size,0);
    const y=tab([],{db:x.db}); y.api.recoverFirstLine({}); await y.advance(0);
    assert.deepEqual(y.keys(),[good]); assert.deepEqual(y.done(),[player,good]);
    x.fire('pageshow',{persisted:true}); await x.advance(60000); assert.deepEqual(x.keys(),[good]);
  });
  await test('local opt-out cancels a timer and forgets pending work, preserving earlier receipts', async()=>{
    const x=tab([500]); x.ending(); await x.advance(1000); x.api.allow(false);
    x.fire('online'); await x.advance(1800000);
    assert.equal(x.timers.size,0); assert.deepEqual(x.keys(),[good]); assert(!x.db.has(pending));
    assert.deepEqual(x.done(),[player]); assert.equal(x.db.get(opt),'1');
  });
  await test('cross-tab opt-out also aborts a running retry', async()=>{
    const x=tab([500,'hang']); x.ending(); await x.advance(31000);
    x.db.set(opt,'1'); x.fire('storage',{key:opt,newValue:'1'}); await x.advance(1800000);
    assert(x.signals[1].aborted); assert.equal(x.timers.size,0); assert(!x.db.has(pending));
    assert.deepEqual(x.times(),[0,30000]); assert.deepEqual(x.done(),[player]);
  });
  for (const native of [true,false]) await test('two tabs retry together, one recovery receipt via '+(native?'Web Locks':'lease'), async()=>{
    let tail=Promise.resolve();
    const locks=native?{request:(_name,_opts,fn)=>tail=tail.then(fn)}:undefined;
    const x=tab([500],{locks}); x.ending(); await x.advance(0);
    const y=tab([500],{db:x.db,locks}); y.api.recoverFirstLine({}); await y.advance(0);
    await Promise.all([x.advance(30000),y.advance(30000)]);
    await Promise.all([x.advance(300000),y.advance(300000)]);
    assert.equal([...x.calls,...y.calls].filter(c=>c.priority==='low').length,1);
    assert.deepEqual(x.done(),[player,good]); assert.equal(x.timers.size+y.timers.size,0);
  });
  await test('a received 2xx with a failed local write retries storage only', async()=>{
    const x=tab(), set=x.storage.setItem;
    x.storage.setItem=(k,v)=>{ if (k===ledger) throw Error('quota'); set(k,v); };
    x.ending(); await x.advance(40000);
    assert.deepEqual(x.done(),[player]); assert.equal(x.db.get(pending),'1');
    x.storage.setItem=set; await x.advance(60000);
    assert.deepEqual(x.done(),[player,good]); assert.deepEqual(x.keys(),[good]); assert.equal(x.timers.size,0);
  });
  await test('invalid ledger never loops or bypasses the confirmation check', async()=>{
    const x=tab([500]); x.ending(); await x.advance(1000); x.db.set(ledger,'{');
    await x.advance(30001); assert.deepEqual(x.keys(),[good]); assert.equal(x.timers.size,1);
    x.db.set(ledger,JSON.stringify([player])); await x.advance(60000);
    assert.deepEqual(x.times(),[0,90000]); assert.equal(x.timers.size,0);
  });
  await test('QA and scene previews leave markers untouched even after reconnect', async()=>{
    for (const search of ['?qa=1','?scene=x']) {
      const x=tab([],{search}); x.db.set(pending,'1'); x.api.recoverFirstLine({});
      x.ending(); x.fire('online'); await x.advance(3600000);
      assert.equal(x.timers.size,0); assert.deepEqual(x.keys(),[]); assert.equal(x.db.get(pending),'1');
    }
  });
})().catch(error=>{console.error(error); process.exitCode=1;});
