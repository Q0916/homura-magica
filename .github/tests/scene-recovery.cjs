// Offline regression suite for the release bundle. Run with Node 20+
// node --experimental-vm-modules .github/tests/scene-recovery.cjs
// Real script/scene loaders, save validation, title callbacks and recovery hooks.
// Stubbed renderer, DOM, network, time and audio. No browser profile or live requests.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require("node:path"),site=path.resolve(__dirname,'../..');
const entry=fs.readFileSync(site+"/index.html",'utf8').match(/src="\.\/(assets\/D1[^"]+\.js)/)[1];
const root='https://q0916.github.io/homura-magica/';
const session=new Map(), imports=[], network={fail:null}, fakes=[];
const db=new Map(),calls=[];
const slot={v:1,scene:'D01S00',paragraph:'D01S00P0003',time:1000,state:{},trail:[],head:'audit'};
const localStorage={getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)};
const sessionStorage={getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const snapshot={};
async function request(url,opts) {
 if(url.startsWith('./assets/fx'))return {ok:true,json:async()=>({})};if(url.endsWith('play-stats-snapshot.json'))return {ok:true,json:async()=>snapshot};
 if(url.startsWith('https://homura-magica.goatcounter.com/count?')){
  const k=new URL(url).searchParams.get('p');calls.push(k);

  return {ok:true,status:200};
 }
 throw new Error('blocked: '+String(url).slice(0,80));
}
async function boot(reload=false,ja=false,query=''){
 const localCalls=[],modules={},nodes=[],raf=[],events={},rootNodes={};
 class El {
  constructor(tag){this.tagName=tag.toUpperCase();this.style={setProperty(){},removeProperty(){},getPropertyValue(){return ''}};this.dataset={};this.children=[];this.childNodes=this.children;this.textContent='';this.classList={add(){},remove(){this.isConnected=false},toggle(){},contains(){return false}};this.listeners={};this.isConnected=true;nodes.push(this)}
  addEventListener(k,fn){(this.listeners[k]||=[]).push(fn)}
  removeEventListener(){} setAttribute(k,v){this[k]=v} getAttribute(k){return this[k]??null} removeAttribute(){} toggleAttribute(){}
  append(...a){this.children.push(...a);for(const x of a)if(typeof x==='object'&&x)x.parentElement=this}
  insertBefore(a){this.append(a)} appendChild(a){this.append(a);return a} remove(){this.isConnected=false} replaceChildren(...a){this.children.length=0;this.append(...a)}
  prepend(...a){this.children.unshift(...a)} querySelector(){return new El('div')}querySelectorAll(){return []}
  getBoundingClientRect(){return {x:0,y:0,width:1280,height:720,left:0,top:0,right:1280,bottom:720}}
  after(){} before(){} focus(){} blur(){} contains(){return false} toDataURL(){return ''} getContext(type){if(type!=="2d")return new Proxy({canvas:this,getExtension:()=>null,getContextAttributes:()=>({}),getShaderPrecisionFormat:()=>({precision:1}),getParameter:k=>k==="VERSION"?"WebGL 2.0":k==="SCISSOR_BOX"||k==="VIEWPORT"?[0,0,1280,720]:16},{get:(t,k)=>t[k]??(/^[A-Z_0-9]+$/.test(k)?k:()=>({}))});return new Proxy({},{get:(t,k)=>t[k]||(()=>({addColorStop(){},width:16}))})}
  click(){for(let f of this.listeners.click||[]) f({stopPropagation(){},preventDefault(){},target:this})}
 }
 const document={addEventListener(k,f){(events[k]??=[]).push(f)},hasFocus(){return true},body:new El('body'),head:new El('head'),documentElement:new El('html'),removeEventListener(){},getElementById:id=>rootNodes[id]??=new El('div'),querySelector(){return new El('div')},querySelectorAll(){return []},getElementsByTagName(){return []},createElement:t=>new El(t),createElementNS:(n,t)=>new El(t),createTextNode:v=>({textContent:v}),createDocumentFragment:()=>new El('fragment'),fonts:{*[Symbol.iterator](){},ready:Promise.resolve(),load:async()=>[]}};
 for(let id of ["stage","ui","veil"]){let e=document.getElementById(id);e.parentNode=document.getElementById("frame");e.parentNode.append(e)}
 const box={Event,dispatchEvent(){},document,navigator:{language:ja?'ja':'ko',userAgent:'Node test',maxTouchPoints:0},localStorage,sessionStorage,location:Object.assign(new URL(root+query),{reload:()=>{box.reloaded=true}}),console,URL,URLSearchParams,TextEncoder,TextDecoder,AbortController,performance:{now:()=>performance.now(),getEntriesByType:()=>[{type:reload?"reload":"navigate"}]},fetch:(url,opts)=>{localCalls.push(url);return request(url,opts)},requestAnimationFrame:f=>raf.push(f),cancelAnimationFrame(){},setTimeout:(fn,n,...args)=>{if(n===5000){let h={fn,cancelled:false};fakes.push(h);return h} const h=setTimeout(fn,[1200,2400].includes(n)?0:n,...args);if(![1200,2400].includes(n))h.unref();return h},clearTimeout(h){if(h?.fn)h.cancelled=true;else clearTimeout(h)},setInterval:()=>0,clearInterval,queueMicrotask,matchMedia:()=>({matches:false,addEventListener(){}}),innerWidth:1280,innerHeight:720,devicePixelRatio:1,getComputedStyle:()=>({transitionProperty:"none",transitionDuration:"0s",transitionDelay:"0s",getPropertyValue(){return '1px'}}),addEventListener(k,f){(events[k]??=[]).push(f)},removeEventListener(){},Image:class extends El{constructor(){super('img')} decode(){return Promise.resolve()}},HTMLElement:El,HTMLCanvasElement:El,MutationObserver:class{observe(){}},ResizeObserver:class {observe(){}},screen:{width:1280,height:720},structuredClone};
 box.history={replaceState(_state,_title,url){box.location.href=new URL(url,root).href}};
 box.window=box;box.self=box;document.defaultView=box;
 const context=vm.createContext(box);
 function get(id){
  if(modules[id])return modules[id];
  const source=fs.readFileSync(site+'/'+id.split("?")[0],'utf8') + (id.includes('CwlG')?'\nexport { aP as recordsPanel, rP as segmentEnd, $ as engine, Mn as telemetry, sceneRecovery as recovery, YN as saves, fP as restore, yP as toTitle, se as index, RN as gauge, Mc as getScene, Fc as getCues, ON as segment, AN as extra, jN as setSegment, vc as segments };':'');
  return modules[id]=new vm.SourceTextModule(source,{identifier:id,context,initializeImportMeta(m){m.url=root+id},importModuleDynamically:async (s,parent)=>{imports.push(s);if(network.fail?.(s))throw new TypeError("simulated network loss");return load(path.join(path.dirname(parent.identifier),s))}});
 }
 async function load(id){
  const mod=get(id);
  if(mod.status==='unlinked')await mod.link((s,parent)=>get(path.join(path.dirname(parent.identifier),s)));
  await mod.evaluate({timeout:3000});return mod;
 }
 const ent=(await load(entry)).namespace;
 const main=(await load(fs.readFileSync(site+'/'+entry,'utf8').match(/\.\/(Cwl[^"]+\.js)/)[0].replace('./','assets/'))).namespace;
 await tick();
 const engine=main.engine;
 engine.err=message=>engine.recordError(message);
 const getButtons=()=>nodes.filter(n=>n.dataset.recovery && n.isConnected).flatMap(n=>n.children.slice(1));
 function click(label){let b=getButtons().find(n=>n.textContent===label);assert.ok(b,label+' unavailable: '+getButtons().map(n=>n.textContent));b.click();}
 const fire=name=>(events[name]||[]).forEach(f=>f({type:name}));
 const config=src=>vm.runInContext(src,context);
 return {localCalls,ent,main,nodes,context,events,engine,click,fire,getButtons,config};
}
const key='homura-magica:scene-recovery-v1';
const saved=()=>JSON.parse(session.get(key)||'null')?.point;
const sleep=n=>new Promise(r=>setTimeout(r,n));
const until=async f=>{for(let i=0;i<100;i++){if(f())return;await sleep(10)}throw Error('timed out '+f)};
const trigger=()=>{for(let h of fakes.splice(0))if(!h.cancelled)h.fn()};
function setup(a){
 const e=a.engine;
 a.ent.a.isOpen=false;
 e.setState(a.config('({choices:[],jumps:[],flags:{tookFirst:true,phone_asked_wrong:{}}})'));a.main.gauge.value=15;
 e.state='cue';
 e.onReset=()=>{};
 e.runBeats=async()=>{};e.stage.present=()=>{};
 e.resetStage=async()=>{};
 e.prepareScene=()=>{};
 e.sweepCast=()=>{};
 const results=[];
 e.run=async (index,token,commit)=>{
   const row=e.script.paragraphs.find(t=>t.id.endsWith("P0003"));
   results.push([e.scene,index,e.getState().flags.tookFirst,a.main.gauge.value]);
   e.state="reveal";e.index=1;e.hooks.onParagraph(row);
   await commit?.();
 };
 return results;
}
const broken=p=>p.includes("D_yIYvfJ");
async function startBroken(a){
 network.fail=broken;
 assert.equal(await a.engine.loadScene('D01S01',a.engine.runToken,true),false);
}
const seedSlots=()=>{
 for(const id of ['quick','auto','1','2']){
   db.set('hc-adv:slot:'+id,JSON.stringify({...slot,time:id==='quick'?6000:2000,gauge:id==='1'?7:5,paragraph:id==='1'?'D01S00P0004':'D01S00P0003'}));
 }
};
const slots=()=>[...db].filter(([k])=>k.startsWith('hc-adv:slot:'));
let count=0;
async function test(name,fn){
 db.clear();session.clear();calls.length=0;imports.length=0;fakes.length=0;network.fail=null;
 seedSlots();
 await fn();
 console.log('PASS',++count,name);
}
// Reuse the isolated game harness from the ending tests without starting this suite.
module.exports={boot,db,session,calls,slot,snapshot,sleep,tick};
if (require.main === module) {
const watchdog=setTimeout(()=>{throw new Error('Unfinished recovery test')},60000);
(async()=>{
 await test('first retry uses a new module URL and shares good direction file',async()=>{
  const a=await boot();setup(a);
  network.fail=p=>p==='./D_yIYvfJ.js';
  assert(await a.engine.loadScene('D01S01',0,true));
  assert.deepEqual(imports,['./D_yIYvfJ.js','./uleWU5JO.js','./D_yIYvfJ.js?scene=retry-1']);
  assert.equal(a.engine.scene,'D01S01');assert.equal(a.getButtons().length,0);
  await a.main.getScene('D01S01');assert.equal(imports.length,3);
 });
 await test('loss -> concurrent wake signals -> one continuation',async()=>{
  const a=await boot(),results=setup(a),before=slots();
  await startBroken(a);
  assert.equal(saved().save.scene,'D01S01');
  assert.equal(saved().save.state.flags.tookFirst,true);
  a.fire('pagehide');assert.deepEqual(slots(),before);
  network.fail=null;a.fire('online');a.fire('pageshow');trigger();a.fire('visibilitychange');
  await until(()=>results.length===1);await sleep(10);
  assert.deepEqual(results,[['D01S01',0,true,15]]);
  assert(!saved());assert.equal(a.getButtons().length,0);
  assert.deepEqual(slots().filter(([k])=>!k.endsWith('auto')),before.filter(([k])=>!k.endsWith('auto')));
 });
 await test('in-game refresh and user-confirmed recovery with original choices and gauge',async()=>{
  const a=await boot();setup(a);
  a.engine.choices=a.config('[{id:"D01S00P0003",pick:1}]');
  a.main.setSegment(a.main.segments.find(x=>x.from==='D01S00')||null);
  await startBroken(a);
  const before=slots(),part=saved().save.seg;
  a.click('새로고침');a.fire('pagehide');assert.equal(a.context.reloaded,true);
  const b=await boot(true);const results=setup(b);b.ent.a.isOpen=true;
  b.engine.flags.tookFirst=false;b.main.gauge.value=0;b.engine.choices=[];
  b.fire('online');trigger();assert.equal(results.length,0);assert.deepEqual(slots(),before);
  network.fail=null;b.click("이어서 복구");
  await until(()=>results.length===1);
  assert.equal(b.engine.choices[0].pick,1);
  assert.equal(b.main.segment?.id,part);
  assert.deepEqual(results,[['D01S01',0,true,15]]);
  assert(!saved());assert.equal(b.getButtons().length,0);
  assert(!calls.includes('start'));
 });
 await test('loading manual slot 1 retries that exact save despite newer quick and auto saves',async()=>{
  const a=await boot();const results=setup(a),before=slots();
  network.fail=p=>p.includes('BOoWhd52');
  await a.main.restore(a.main.saves.read("1"));
  assert.equal(saved().save.paragraph,'D01S00P0004');assert.equal(saved().save.gauge,7);
  assert.equal(a.context.document.getElementById('frame').inert,undefined);
  network.fail=null;
  a.click("다시 시도");await until(()=>results.length===1);
  assert.equal(results[0][1],2);assert.equal(results[0][3],7);
  assert.deepEqual(slots(),before);assert(!saved());
 });
 await test('failed cue uses this paragraph and current gauge, no thumbnail or slot write',async()=>{
  const a=await boot();const results=setup(a),e=a.engine,before=slots();
  await e.loadScene('D01S00',0);e.index=2;e.state='idle';
  a.main.saves.thumb=()=>{throw Error("no thumbnail")};
  e.hooks.onLoadFail('D01S00');
  assert.equal(saved().save.paragraph,'D01S00P0004');
  trigger();await until(()=>results.length===1);assert.equal(results[0][1],2);assert.equal(results[0][3],15);
  assert.deepEqual(slots(),before);
 });
 await test('Japanese prompt, foreground resume only while visible',async()=>{
  const a=await boot(false,true);const results=setup(a);
  network.fail=p=>p.includes('uleWU5JO');await a.engine.loadScene('D01S01',0,true);
  assert.deepEqual(a.getButtons().map(n=>n.textContent),['再試行','再読み込み','タイトルへ']);
  a.context.document.hidden=true;network.fail=null;trigger();a.fire('online');await sleep(10);
  assert.equal(results.length,0);
  a.context.document.hidden=false;a.fire('visibilitychange');await until(()=>results.length===1);
  assert.equal(a.engine.script.scene,'D01S01');
 });
 await test('storage blocked -> retry works without reload',async()=>{
  const a=await boot(),results=setup(a);
  a.context.sessionStorage={setItem(){throw Error('quota')}};
  await startBroken(a);assert.deepEqual(a.getButtons().map(n=>n.textContent),['다시 시도','타이틀로']);
  network.fail=null;a.click('다시 시도');await until(()=>results.length===1);
 });
 await test('user cancels before retry -> no stale action or title quicksave',async()=>{
  const a=await boot();const results=setup(a),before=slots();
  await startBroken(a);a.click('타이틀로');await tick();
  trigger();a.fire('online');await sleep(5);
  assert(!saved());assert.deepEqual(results,[]);assert.deepEqual(slots(),before);
 });
 await test('invalid, expired, unrelated navigation or dismissed recovery never hijacks title',async()=>{
  const a=await boot();setup(a);await startBroken(a);
  const point=saved(),raw=session.get(key);
  for (const bad of ['{',JSON.stringify({point,at:1}),JSON.stringify({point:{...point,save:{...point.save,gauge:4000}},at:Date.now()})]){
   session.set(key,bad);let b=await boot(true);assert.equal(b.getButtons().length,0);assert(!session.has(key));
  }
  session.set(key,raw);const b=await boot();assert(!session.has(key));assert.equal(b.getButtons().length,0);
  session.set(key,raw);const c=await boot(true);c.click('닫기');assert(!session.has(key));assert.equal(c.getButtons().length,0);
 });
 await test('repeat outages stop automatic retries, user can still retry',async()=>{
  const a=await boot();const results=setup(a);await startBroken(a);trigger();
  await until(()=>a.getButtons().length>0);
  a.fire('online');await until(()=>a.getButtons().length>0);
  const n=imports.length;
  a.fire('pageshow');a.fire('visibilitychange');trigger();await sleep(25);
  assert.equal(imports.length,n);assert(!a.context.reloaded);
  network.fail=null;a.click("다시 시도");await until(()=>results.length===1);
 });
 await test('refresh during in-flight scene change preserves original saves',async()=>{
  const a=await boot(),before=slots();setup(a);network.fail=broken;
  const request=a.engine.loadScene('D01S01',0,true);
  a.fire('pagehide');assert.deepEqual(slots(),before);
  assert.equal(saved().save.scene,'D01S01');await request;
 });
 await test('offline blocks forced reload, reconnect works after protection budget',async()=>{
  const a=await boot(),results=setup(a);
  a.context.navigator.onLine=false;await startBroken(a);
  a.click('새로고침');trigger();await sleep(4);assert(!a.context.reloaded);
  assert.equal(imports.filter(broken).length,1);
  a.context.navigator.onLine=true;network.fail=null;a.fire('online');
  await until(()=>results.length===1);
 });
 await test('changed selection invalidates stale recovery and its timer',async()=>{
  const a=await boot(),results=setup(a);
  await startBroken(a);const old=a.getButtons()[0];network.fail=null;
  await a.main.restore(a.main.saves.read('1'));
  a.fire('online');old.click();trigger();await sleep(10);
  assert.deepEqual(results,[['D01S00',2,undefined,7]]);assert(!saved());
 });
 await test('engine advances through a real interrupted scene boundary only once',async()=>{
  const a=await boot(),e=a.engine;setup(a);delete e.run;
  e.warmAhead=()=>{};e.tellSpeaker=()=>{};e.text.show=async()=>{};
  e.readWait=()=>new Promise(()=>{});e.paragraphHooks=[];e.stage.setSpeaker=()=>{};
  e.hooks.onLineOpened=()=>{};
  let ends=0,transitions=0;
  e.hooks.onSceneEnd=()=>ends++;e.hooks.stopAfter=()=>{transitions++;return false};
  await e.loadScene('D01S00',0);
  network.fail=broken;
  await e.run(e.script.paragraphs.length,0);
  assert.equal(saved().save.scene,'D01S01');
  network.fail=null;trigger();a.fire('online');
  await until(()=>e.state==='wait'&&e.scene==='D01S01');
  assert.equal(e.script.paragraphs[e.index].id,'D01S01P0003');
  assert.equal(e.flags.tookFirst,true);
  assert.equal(ends,1);assert.equal(transitions,1);assert(!saved());
 });
 await test('ordinary visibility handling still writes quicksave, never offers recovery',async()=>{
  const a=await boot();setup(a);await a.engine.loadScene('D01S00',0);
  a.engine.index=2;a.engine.state='wait';a.fire('pagehide');
  assert.equal(a.main.saves.read('quick').paragraph,'D01S00P0004');
  assert.equal(a.main.saves.read('quick').gauge,15);
  assert(!saved());assert(!a.getButtons().length);
 });
 await test('entry URL cleanup keeps QA excluded through first line and reload',async()=>{
  for (const query of ['?qa=1','?lang=ko&scene=D01S01','?qa']){
   const a=await boot(false,false,query);
   assert.equal(a.context.location.search,'?qa');
   assert.equal(a.main.telemetry.available,false);
   a.main.telemetry.firstLine({start:true,'ending-normal':true});
   assert.deepEqual(a.localCalls.filter(url=>url.includes('goatcounter.com')||url.includes('play-stats-snapshot')),[]);
  }
  const normal=await boot(false,false,'?lang=ko');
  assert.equal(normal.context.location.search,'');
  assert(normal.main.telemetry.available);
  assert(normal.localCalls.some(url=>url.includes('count?p=visit')));
 });
 assert.equal(count,16);console.log('COMPLETED',count);
})().catch(e=>{console.error(e.stack.split('\n').map(t=>t.slice(0,250)).join('\n'));process.exitCode=1}).finally(()=>clearTimeout(watchdog));
}
