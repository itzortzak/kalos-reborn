import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import vm from 'node:vm';
const read = (p) => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
test('scripts parse', () => {
  for (const p of ['app-launcher.js','search.js','search-worker.js','polytonic-keyboard.js','study-tools.js'])
    new vm.Script(read('assets/js/'+p));
});
test('preserved seed matches existing manifest', () => {
  const manifest = JSON.parse(read('assets/data/runtime-manifest.json'));
  const bytes = readFileSync(new URL('../'+manifest.seedArchive, import.meta.url));
  assert.equal(bytes.length, manifest.seedCompressedBytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.seedSha256);
});
test('worker exact Greek and Beta Code search, including empty filters', async () => {
  let listener, output;
  const entries = [
    {t:'VER',u:'λύω',un:'λυω',ul:'λύω',b:'LU/W',bn:'LUW',bl:'LU/W'},
    {t:'SUS',u:'λόγος',un:'λογος',ul:'λόγος',b:'LO/GOS',bn:'LOGOS',bl:'LO/GOS'}
  ];
  const context = {self:{postMessage:m=>output.push(m),addEventListener:(_,fn)=>listener=fn},
    fetch:async()=>({ok:true,json:async()=>({entries})})};
  vm.runInNewContext(read('assets/js/search-worker.js'),context);
  for (const [queryRaw, selectedTypes, count] of [
    ['λυω',['VER'],1],['λυω',[],0],['λυω',['SUS'],0],['LU/W',['VER'],1],['λόγος',['SUS'],1]
  ]) {
    output=[];
    await listener({data:{type:'search',requestId:1,lexiconUrl:'mock',queryRaw,ignoreMode:'all',locationMode:'exact',selectedTypes}});
    assert.equal(output.find(m=>m.type==='result').matches.length,count);
  }
});
test('loader rejects a failed attempt and permits a retry', async () => {
  const scripts=[];
  const window={};
  const context=vm.createContext({window,document:{
    addEventListener(){},createElement(){return {dataset:{},remove(){this.removed=true;}}},
    head:{appendChild(s){scripts.push(s);}}
  },setTimeout,clearTimeout,console});
  vm.runInContext(read('assets/js/app-launcher.js'),context);
  const first=vm.runInContext('ensureLoader(true)',context);
  scripts[0].onerror();
  await assert.rejects(first);
  assert.equal(scripts[0].removed,true);
  const second=vm.runInContext('ensureLoader(true)',context);
  assert.equal(scripts.length,2);
  window.cheerpjInit=()=>{};
  scripts[1].onload();
  await second;
});
test('seed verifier accepts matching hash and rejects altered bytes', async () => {
  const bytes=new Uint8Array([1,2,3]);
  const manifest={seedCompressedBytes:3,seedSha256:createHash('sha256').update(bytes).digest('hex')};
  const context=vm.createContext({document:{addEventListener(){}},crypto:webcrypto,Uint8Array,bytes,manifest});
  vm.runInContext(read('assets/js/app-launcher.js'),context);
  await vm.runInContext('verifySeed(bytes, manifest)',context);
  bytes[0]=4;
  await assert.rejects(vm.runInContext('verifySeed(bytes, manifest)',context),/SHA-256/);
  manifest.seedCompressedBytes=4;
  await assert.rejects(vm.runInContext('verifySeed(bytes, manifest)',context),/μέγεθος/);
});

test('advanced search preserves spellings, distinguishes accents, and paginates', async () => {
  let listener, output=[];
  const entries = [
    {t:'SUS',u:'λόγος',b:'LO/GOS'},
    {t:'SUS',u:'λόγοι',b:'LO/GOI'},
    {t:'SUS',u:'Λόγος',b:'*LO/GOS'},
    {t:'SUS',u:'λογός',b:'LOGO/S'},
    {t:'VER',u:'λέγω',b:'LE/GW'}
  ];
  const context={self:{postMessage:m=>output.push(m),addEventListener:(_,fn)=>listener=fn},fetch:async()=>({ok:true,json:async()=>({entries})})};
  vm.runInNewContext(read('assets/js/search-worker.js'),context);
  async function search(overrides) {
    output=[];
    await listener({data:{type:'search',requestId:1,lexiconUrl:'mock',queryRaw:'ΛΟΓΟΣ',ignoreMode:'all',locationMode:'exact',selectedTypes:['SUS'],...overrides}});
    return output.find(m=>m.type==='result'||m.type==='suggestions');
  }
  assert.equal((await search({})).total,3);
  assert.equal((await search({caseSensitive:true})).total,0);
  assert.equal((await search({queryRaw:'λο\u0301γος',ignoreMode:'nothing'})).total,2);
  assert.equal((await search({queryRaw:'λόγος',ignoreMode:'nothing',caseSensitive:true})).total,1);
  assert.equal((await search({queryRaw:'λογοσ'})).total,3);
  assert.equal((await search({queryRaw:'go/s',locationMode:'end',ignoreMode:'nothing'})).total,1);
  const page=await search({queryRaw:'λογ',locationMode:'beginning',maxResults:2,offset:2});
  assert.equal(page.total,4);
  assert.equal(page.matches.length,2);
  assert.equal(page.matches[0].u,'Λόγος');
  const suggestions=await search({type:'suggest',queryRaw:'λογ',locationMode:'beginning'});
  assert.equal(suggestions.matches.length,4);
  assert.equal(suggestions.matches[0].label,'λόγος');
});
test('real lexicon schema and lemma searches', async () => {
  const payload=JSON.parse(read('data/lexicon-index.json'));
  assert.ok(Array.isArray(payload.entries));
  assert.ok(payload.entries.length>20000);
  assert.ok(payload.entries.every(e=>typeof e.t==='string' && typeof e.b==='string'));
  let listener, output=[];
  const context={self:{postMessage:m=>output.push(m),addEventListener:(_,fn)=>listener=fn},fetch:async()=>({ok:true,json:async()=>payload})};
  vm.runInNewContext(read('assets/js/search-worker.js'),context);
  await listener({data:{type:'search',requestId:1,lexiconUrl:'real',queryRaw:'λυω',ignoreMode:'all',locationMode:'exact',selectedTypes:['VER']}});
  const result=output.find(m=>m.type==='result');
  assert.ok(result && result.total>0);
});

test('polytonic keyboard edits selected and preceding letters safely', () => {
  const context={module:{exports:{}}};
  vm.runInNewContext(read('assets/js/polytonic-keyboard.js'),context);
  const {markEdit,deleteEdit}=context.module.exports;
  function apply(value,start,end,id){
    const e=markEdit(value,start,end,id);
    return e?value.slice(0,e.start)+e.text+value.slice(e.end):null;
  }
  assert.equal(apply('α',1,1,'smooth'),'ἀ');
  assert.equal(apply('ἀ',1,1,'acute'),'ἄ');
  assert.equal(apply('ἄ',1,1,'subscript'),'ᾄ');
  assert.equal(apply('ᾄ',1,1,'rough'),'ᾅ');
  assert.equal(apply('ᾅ',1,1,'acute'),'ᾁ');
  assert.equal(apply('ᾅ',1,1,'clear'),'α');
  assert.equal(apply('λογος',1,2,'acute'),'λόγος');
  assert.equal(apply('α\u0313',1,1,'acute'),'ἄ');
  assert.equal(apply('ε',1,1,'macron'),null);
  assert.equal(apply('β',1,1,'acute'),null);
  assert.equal(apply('αβ',0,2,'acute'),null);
  assert.equal(apply('ι',1,1,'diaeresis'),'ϊ');
  assert.equal(apply('ϊ',1,1,'acute'),'ΐ');
  assert.equal(apply('α',1,1,'macron'),'ᾱ');
  assert.equal(apply('ᾱ',1,1,'breve'),'ᾰ');
  assert.equal(apply('Α',1,1,'rough'),'Ἁ');
  const removed=deleteEdit('α\u0313β',2,2);
  assert.equal(removed.start,0);
  assert.equal(removed.end,2);
  assert.equal(removed.text,'');
});

test('worker caches are bounded, share pagination, and preserve result order', async () => {
  const entries = Array.from({length:300},(_,i)=>({u:'λόγος'+i,b:'LOGOS'+i,t:'SUS',m:{en:['entry '+i]},un:'unused'}));
  let listener, output=[],fetches=0;
  const context=vm.createContext({self:{postMessage:m=>output.push(m),addEventListener:(_,fn)=>listener=fn},fetch:async()=>{fetches++;return {ok:true,json:async()=>({entries})};}});
  vm.runInContext(read('assets/js/search-worker.js'),context);
  async function run(overrides={}){
    output=[];
    await listener({data:{type:'search',requestId:1,lexiconUrl:'mock',queryRaw:'λογος',ignoreMode:'all',locationMode:'beginning',selectedTypes:['SUS'],...overrides}});
    return output.find(m=>m.type==='result'||m.type==='suggestions');
  }
  const first=await run();
  assert.equal(first.total,300);
  assert.equal(first.matches.length,120);
  assert.equal(first.matches[0].u,'λόγος0');
  assert.equal(first.matches[0].un,undefined);
  assert.equal(first.matches[0].m.en[0],'entry 0');
  const second=await run({offset:120});
  assert.equal(second.matches[0].u,'λόγος120');
  assert.equal(vm.runInContext('LEXICON_STATE.dataset.results.size',context),1);
  assert.equal(fetches,1);
  for(let i=0;i<35;i++){
    await run({queryRaw:'λογος'+i});
    await run({type:'suggest',queryRaw:'λογος'+i});
  }
  for(const ignoreMode of ['all','nothing','longshort']) await run({ignoreMode});
  assert.equal(vm.runInContext('LEXICON_STATE.dataset.fields.size',context),2);
  assert.equal(vm.runInContext('LEXICON_STATE.dataset.results.size',context),6);
  assert.equal(vm.runInContext('LEXICON_STATE.dataset.suggestions.size',context),24);
  assert.equal((await run()).total,300);
  assert.equal(fetches,1);
  await run({lexiconUrl:'other'});
  assert.equal(fetches,2);
  assert.equal(vm.runInContext('LEXICON_STATE.dataset.results.size',context),1);
});

test('worker coalesces initial download, cancels outdated requests, and retries failures', async () => {
  let listener, output=[],fetches=0,resolveFetch;
  const context={self:{postMessage:m=>output.push(m),addEventListener:(_,fn)=>listener=fn},fetch:()=>{fetches++;return new Promise(resolve=>{resolveFetch=resolve;});}};
  vm.runInNewContext(read('assets/js/search-worker.js'),context);
  const payload={type:'search',lexiconUrl:'mock',queryRaw:'λυω',ignoreMode:'all',locationMode:'exact',selectedTypes:['VER']};
  const old=listener({data:{...payload,requestId:1}});
  const newer=listener({data:{...payload,requestId:2}});
  assert.equal(fetches,1);
  resolveFetch({ok:true,json:async()=>({entries:[{u:'λύω',b:'LU/W',t:'VER'}]})});
  await Promise.all([old,newer]);
  assert.deepEqual(output.filter(m=>m.type==='result').map(m=>m.requestId),[2]);
  output=[];
  const cancelled=listener({data:{...payload,lexiconUrl:'other',requestId:3}});
  await listener({data:{type:'cancel',kind:'search'}});
  resolveFetch({ok:false,status:503});
  await cancelled;
  assert.equal(output.filter(m=>m.type==='error').length,0);
  const retry=listener({data:{...payload,lexiconUrl:'other',requestId:4}});
  resolveFetch({ok:true,json:async()=>({entries:[{u:'λύω',b:'LU/W',t:'VER'}]})});
  await retry;
  assert.equal(output.find(m=>m.type==='result').total,1);
  assert.equal(fetches,3);
});

test('study workspace bounds local references, opts in to history and tolerates blocked storage', () => {
  const context={module:{exports:{}}};
  vm.runInNewContext(read('assets/js/study-tools.js'),context);
  const api=context.module.exports;
  const state=api.sanitize(null);
  api.addHistory(state,'λόγος');
  assert.equal(state.history.length,0);
  state.historyEnabled=true;
  for(let i=0;i<30;i++)api.addHistory(state,'word'+i);
  assert.equal(state.history.length,20);
  api.addHistory(state,'word15');
  assert.equal(state.history[0],'word15');
  assert.equal(state.history.filter(s=>s==='word15').length,1);
  const entry={u:'λόγος',b:'LO/GOS',t:'SUS',m:{en:['word'],fr:['mot']}};
  assert.equal(api.toggleFavorite(state,entry),true);
  assert.equal(state.favorites[0].m,undefined);
  assert.equal(api.toggleFavorite(state,entry),false);
  for(let i=0;i<110;i++)api.toggleFavorite(state,{u:'word'+i,b:'X'+i,t:'SUS'});
  assert.equal(state.favorites.length,100);
  assert.equal(api.entryText(entry,'fr').includes('FR: mot'),true);
  assert.equal(api.entryText(entry,'fr').includes('EN:'),false);
  assert.equal(api.save(null,state),false);
  assert.equal(api.load(null).historyEnabled,false);
  let serialized;
  const storage={setItem:(_,v)=>serialized=v,getItem:()=>serialized};
  assert.equal(api.save(storage,state),true);
  assert.equal(api.load(storage).favorites.length,100);
  state.historyEnabled=false;
  api.save(storage,state);
  assert.equal(api.load(storage).history.length,0);
});

test('documentation and credits are present and linked', () => {
  const page=read('index.html');
  for(const name of ['Mariana Esplugas','Gonzalo Díaz','guide.html','Built with']) assert.ok(page.includes(name));
  for(const p of ['guide.html','CITATION.cff','CHANGELOG.md','docs/PROVENANCE.md']) assert.ok(read(p).length>100);
  assert.ok(read('docs/PROVENANCE.md').includes('103'));
  assert.ok(read('app.html').includes('Built with'));
});
