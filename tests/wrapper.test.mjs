import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import vm from 'node:vm';
const read = (p) => readFileSync(new URL('../'+p, import.meta.url), 'utf8');
test('scripts parse', () => {
  for (const p of ['app-launcher.js','search.js','search-worker.js'])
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
