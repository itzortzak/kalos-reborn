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
