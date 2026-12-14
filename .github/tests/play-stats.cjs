// Run with Node 20+ from this checkout: node .github/tests/play-stats.cjs
// Test only the telemetry code from the public entry point. No network or real browser storage.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');
const read = file => readFileSync(resolve(__dirname, '../..', file), 'utf8');
const entry = read(read('index.html').match(/type="module"[^>]*src="([^"]+)"/)[1]);
const game = read('assets/' + entry.match(/import\(\x60\.\/([^\x60]+\.js)\x60\)/)[1]);
function section(start, end) {
  const a = game.indexOf(start), b = game.indexOf(end, a);
  assert(a >= 0 && b > a);
  return game.slice(a,b);
}
const source = section('function createDisplaySnapshot', 'import{') +
  section('var yn=','var Mn=jn(') + ';jn("test-site",request,0)';
const P = 'played-save-v1', N = 'ending-normal', E = 'saved-v1-' + N;
const all = ['part-two', N, 'ending-true', 'ending-good', 'extra-all'];
const ledger = 'homura-magica:stats-synced', opt = 'homura-magica:goatcounter-opt-out';
const first = 'homura-magica:played-first-line-pending-v1';
const flags = {start:true, [N]:true};
const ok = {ok:true,status:200};
const offline = () => { throw Error('offline'); };
const settle = () => new Promise(r => setImmediate(r));
function profile({ db=new Map(), reply=()=>ok, locks, origin='https://q0916.github.io', search='', blocked=false }={}) {
  const calls=[], before=[], listeners={};
  const window={addEventListener(name,callback){listeners[name]=callback}};
  const localStorage = {
    getItem(key){if(blocked)throw Error('disabled');return db.get(key)??null},
    setItem(key,value){db.set(key,value)}, removeItem(key){db.delete(key)}
  };
  const done = () => JSON.parse(db.get(ledger)||'[]');
  const request = async (url,opts) => {
    const k = new URL(url).searchParams.get('p')||'snapshot';
    calls.push(k);
    before.push(done());
    return reply(k,opts,calls.length);
  };
  const context = {URL,AbortController,setTimeout,clearTimeout,window,navigator:{locks},
    location:{origin,pathname:'/homura-magica/',search},localStorage,request};
  const a=vm.runInNewContext(source,context,{timeout:1000});
  return {a,calls,db,done,before,emit:(name,event={})=>listeners[name]?.(event)};
}
let tests=0;
async function run(name, fn) { await fn(); console.log('PASS',++tests,name); }
const normal = a => a.transition('D07S05','CREDITS_THEN_TITLE');
(async()=>{
  await run('preserve old ledger and count all saved achievements once',async()=>{
    const db=new Map([[ledger,JSON.stringify(['start',N])]]);
    const x=profile({db}), full=Object.fromEntries(all.map(k=>[k,true]));
    x.a.syncSavedPlayer(full);await settle();
    assert.deepEqual(x.calls,[P,...['part-two','ending-true','ending-good',N,'extra-all','endings-all'].map(k=>'saved-v1-'+k)]);
    assert.deepEqual(x.done(),['start',N,...x.calls]);
    assert.deepEqual(x.before[0],['start',N]);
    for(const ack of x.before.slice(1)) assert(ack.includes(P));
    const y=profile({db});y.a.syncSavedPlayer(full);await settle();assert.deepEqual(y.calls,[]);
  });
  await run('all endings waits for three confirmations including a delayed response',async()=>{
    let online=false;
    const allKey='saved-v1-endings-all';
    const x=profile({reply:k=>k===E&&!online?offline():ok});
    x.a.firstLine({});normal(x.a);
    x.a.transition('L70S01','TITLE');x.a.transition('L91S01','TITLE');await settle();
    assert(!x.calls.includes(allKey));assert(!x.done().includes(E));
    online=true;x.emit('online');await settle();
    assert(x.done().includes(allKey));assert(x.calls.lastIndexOf(E)<x.calls.indexOf(allKey));
    normal(x.a);x.a.titleVisible(true);await settle();
    assert.equal(x.calls.filter(k=>k===allKey).length,1);
  });
  await run('failed all-endings delivery recovers on a later boot without replaying any prior receipts',async()=>{
    const allKey='saved-v1-endings-all', done=[P,E,'saved-v1-ending-true','saved-v1-ending-good'];
    const db=new Map([[ledger,JSON.stringify(done)]]);
    const x=profile({db,reply:offline});x.a.recoverFirstLine({});await settle();
    assert.deepEqual(x.calls,[allKey]);assert.deepEqual(x.done(),done);
    const y=profile({db});y.a.recoverFirstLine({});await settle();
    assert.deepEqual(y.calls,[allKey]);assert.deepEqual(y.done(),[...done,allKey]);
    const z=profile({db});z.a.recoverFirstLine({});await settle();assert.deepEqual(z.calls,[]);
  });
  await run('two browser profiles cannot combine their endings, two tabs on one profile deduplicate',async()=>{
    const a=profile(),b=profile(),k='saved-v1-endings-all';
    a.a.firstLine({'ending-true':true,'ending-good':true});b.a.firstLine({[N]:true});await settle();
    assert(!a.calls.includes(k));assert(!b.calls.includes(k));
    const db=new Map([[ledger,JSON.stringify([P,E,'saved-v1-ending-true','saved-v1-ending-good'])]]);
    const x=profile({db}),y=profile({db});
    x.a.recoverFirstLine({});y.a.recoverFirstLine({});await settle();
    assert.deepEqual(x.calls.concat(y.calls),[k]);
  });
  await run('repeat play preserves separate legacy run events',async()=>{
    const x=profile();
    for(let i=0;i<2;i++){x.a.start();x.a.firstLine({});normal(x.a);await settle();}
    for(const k of ['start',N])assert.equal(x.calls.filter(e=>k===e).length,2);
    assert.deepEqual(x.done(),[P,E]);
  });
  await run('import -> reload -> first line -> replay',async()=>{
    const x=profile();x.a.excludeImported(flags);assert.deepEqual(x.done(),[]);
    const y=profile(x);y.a.syncSavedPlayer(flags);await settle();assert.deepEqual(y.calls,[]);
    y.a.firstLine(flags);y.a.syncLiveSavedPlayer(flags);await settle();assert.deepEqual(y.calls,[P]);
    normal(y.a);await settle();assert.deepEqual(y.done(),[P,E]);
    const z=profile(y);z.a.syncSavedPlayer(flags);await settle();assert.deepEqual(z.calls,[]);
  });
  await run('imported extra completion requires local replay',async()=>{
    const full=Object.fromEntries(all.map(k=>[k,true])),x=profile();
    x.a.excludeImported(full);x.a.firstLine(full);await settle();
    for(const k of ['extraSeen:1','extraSeen:3','goodClear']) x.a.replayExtra(k);
    await settle();assert.deepEqual(x.calls,[P]);
    x.a.replayExtra('extraSeen:2');await settle();assert(!x.done().includes('saved-v1-extra-all'));
    x.a.transition('L91S01','TITLE');await settle();assert(x.done().includes('saved-v1-extra-all'));
  });
  await run('failed player blocks all numerator requests, online drains both',async()=>{
    let down=true;
    const x=profile({reply:()=>down?offline():ok});
    x.a.firstLine(flags);await settle();
    assert.deepEqual(x.calls,[P]);assert.deepEqual(x.done(),[]);assert.equal(x.db.get(first),'1');
    down=false;x.emit('online');await settle();
    assert.deepEqual(x.calls,[P,P,E]);assert.deepEqual(x.done(),[P,E]);assert(!x.db.has(first));
  });
  await run('pending ending survives reload even without slot or flags',async()=>{
    const x=profile({reply:k=>k===E?offline():ok});
    x.a.firstLine(flags);await settle();assert.deepEqual(x.done(),[P]);
    const y=profile(x);y.a.recoverFirstLine({});await settle();assert.deepEqual(y.calls,[E]);
    y.emit('online');await settle();assert.deepEqual(y.calls,[E]);
  });
  await run('pre-upgrade first-line pending key recovers',async()=>{
    const x=profile({db:new Map([[first,'1']])});x.a.recoverFirstLine(flags);await settle();
    assert.deepEqual(x.calls,[P,E]);assert(!x.db.has(first));
  });
  await run('429 only retries once per attempt, no false ACK',async()=>{
    const x=profile({reply:()=>({ok:false,status:429})});x.a.firstLine(flags);await settle();
    assert.deepEqual(x.calls,[P,P]);assert.deepEqual(x.done(),[]);
  });
  await run('opaque response does not confirm or unlock milestones',async()=>{
    const x=profile({reply:()=>({ok:false,type:'opaque',status:0})});x.a.firstLine(flags);await settle();
    assert.deepEqual(x.calls,[P]);assert.deepEqual(x.done(),[]);
  });
  await run('opt-out prevents all calls and keeps existing confirmations',async()=>{
    const x=profile({db:new Map([[ledger,JSON.stringify([P])]])});x.a.allow(false);
    x.a.visit('ja');x.a.firstLine(flags);x.a.syncSavedPlayer(flags);x.emit('online');
    assert.equal(await x.a.fetchStartCount(),null);assert.deepEqual(x.calls,[]);assert.deepEqual(x.done(),[P]);
    x.a.allow(true);x.a.syncSavedPlayer(flags);await settle();assert.deepEqual(x.calls,[E]);
    assert(!game.includes('Mn.allow(!0)'));
  });
  await run('withdrawal aborts requests and clears all pending markers',async()=>{
    const signals=[];
    const x=profile({reply:(k,opts)=>new Promise((resolve,reject)=>{
      signals.push(opts.signal);opts.signal.addEventListener('abort',()=>reject(Error('cancel')));
    })});
    x.a.firstLine(flags);await x.a.fetchStartCount();x.a.allow(false);await settle();
    assert.equal(signals.length,2);assert(signals.every(s=>s.aborted));assert.deepEqual([...x.db.keys()],[opt]);
  });
  await run('cross-tab opt-out cancels in-flight player',async()=>{
    const x=profile({reply:(k,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('stop'))))});
    x.a.firstLine(flags);x.db.set(opt,'1');x.emit('storage',{key:opt,newValue:'1'});await settle();
    assert.deepEqual([...x.db.keys()],[opt]);assert.deepEqual(x.calls,[P]);
  });
  for (const native of [true,false]) await run('shared profile simultaneous tabs '+(native?'Web Locks':'lease'),async()=>{
    let tail=Promise.resolve();
    const locks=native?{request:(key,opts,fn)=>tail=tail.then(fn)}:undefined;
    const x=profile({locks}), y=profile({locks,db:x.db});
    x.a.firstLine(flags);y.a.firstLine(flags);await settle();
    assert.deepEqual(x.calls.concat(y.calls).sort(),[P,E].sort());assert.deepEqual(x.done(),[P,E]);
  });
  await run('localhost, QA, scene and blocked storage never transmit',async()=>{
    for(const options of [{origin:'http://localhost'},{search:'?qa=1'},{search:'?lang=ko&scene=x'},{blocked:true}]){
      const x=profile(options);x.a.visit('ko');x.a.firstLine(flags);await x.a.fetchGlobalStats();
      assert.deepEqual(x.calls,[]);
    }
  });
  await run('display uses cached snapshot even if new snapshot fails',async()=>{
    const snap={version:1,checkedAt:new Date().toISOString(),players:200,milestones:Object.fromEntries(all.map(k=>[k,25]))};
    const x=profile({db:new Map([['homura-magica:public-counts-v1',JSON.stringify(snap)]]),reply:offline});
    assert.equal(await x.a.fetchStartCount(),200);assert.equal((await x.a.fetchGlobalStats())[N],12.5);
  });
})().catch(err=>{console.error(err);process.exitCode=1});
