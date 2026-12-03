// SPDX-License-Identifier: Apache-2.0
// Real core + SQLite integration regressions; no SDK or deployed service needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commit,verify,type Proposal } from '../.generated/packages/core/src/graph.js';
import { context } from '../.generated/packages/core/src/retrieval.js';
import { SQLiteGraphPort,checkedRow,type SqlDriver } from '../packages/storage-cloudflare/src/index.ts';
import { sqliteDriver } from './sqlite-driver.mjs';
import { candidateLimits } from '../src/recall.ts';
import { verifiedReadSnapshot } from '../src/read-snapshot.ts';
import { federatedRecall,checkedRecall } from '../src/federated.ts';
const actor='agent:cloud:'+ 'a'.repeat(32);
const id=(name:string)=>`agent:episode:${name}`;
const episode=(name:string,task:string,props:Record<string,unknown>={},time=100):Proposal=>({element_id:id(name),kind:'episode',status:'hypothesis',op:'assert',src:null,dst:null,predicate:null,extent:null,props:{task,decision:'fixture',outcome:'fixture',...props},source_hash:null,valid_from:time,valid_to:null,observed_at:time});
const open=()=>{const db=sqliteDriver();return {db,store:new SQLiteGraphPort(db as unknown as SqlDriver,true)};};
const query=async(store:SQLiteGraphPort,q:string,maxTokens=3000,atCommit?:string,atTime?:number)=>{
 const pinned=await verifiedReadSnapshot(store,({rows})=>{const checked=rows.map(checkedRow);verify(checked);return checked;});
 const result=await context(pinned,q,maxTokens,async()=>true,undefined,{candidates:candidateLimits(maxTokens),atCommit,atTime,now:0});
 return {...result,omittedCandidates:result.omittedCandidates??0,possiblyTruncated:!!result.lexicalSeedLimitReached||!!result.omittedCandidates,seedLimit:24};
};
test('actual core A01: retain small candidate despite local total larger than final context',async()=>{
 const a=open(),b=open();try{
  await commit(a.store,[episode('a-large','marker marker marker',{padding:'x'.repeat(8200)}),episode('a-small','marker',{padding:'x'.repeat(3000)})],actor);
  await commit(b.store,[episode('b-large','marker',{padding:'x'.repeat(7300)})],actor);
  const ra=await query(a.store,'marker'),rb=await query(b.store,'marker');
  assert.deepEqual(ra.items.map(i=>i.elementId),[id('a-large'),id('a-small')]);
  assert.ok(Buffer.byteLength(JSON.stringify(ra.items))>12000);assert.ok(Buffer.byteLength(JSON.stringify([rb.items[0],ra.items[1]]))<=12000);
  const catalog=['a','b'].map(name=>({name,description:'',created_at:0,state:'ready' as const}));
  const result=await federatedRecall({domains:['b','a'],query:'marker',max_tokens:3000},catalog,async name=>checkedRecall({ok:true,domain:name,result:name==='a'?ra:rb},name));
  assert.deepEqual(result.groups.flatMap(g=>g.status==='ok'?g.items.map(i=>i.elementId):[]),[id('b-large'),id('a-small')]);assert.equal(result.knownOmissions,1);
 }finally{a.db.close();b.db.close();}
});
test('actual core A02: resolve 12 disjoint old matches without successor retrieval calls, preserve temporal views',async()=>{
 const {db,store}=open();try{
  const before=await commit(store,Array.from({length:12},(_,i)=>episode(`old-${i}`,'obsoletekeyword',{},100)),actor);
  await commit(store,Array.from({length:12},(_,i)=>episode(`new-${i}`,'replacement',{supersedes:[id(`old-${i}`)]},200)),actor);
  const rawRows=store.rows.bind(store);let reads=0;store.rows=async()=>{reads++;return rawRows();};
  const current=await query(store,'obsoletekeyword');assert.equal(reads,1);assert.equal(current.items.length,12);assert.ok(current.items.every(i=>i.elementId.startsWith(id('new-'))&&!i.provenance.supersededBy));assert.equal(current.omittedCandidates,0);
  const historical=await query(store,'obsoletekeyword',3000,before.commitId);assert.equal(historical.items.length,12);assert.ok(historical.items.every(i=>i.elementId.startsWith(id('old-'))));
  const validTime=await query(store,'obsoletekeyword',3000,undefined,150);assert.equal(validTime.items.length,12);assert.ok(validTime.items.every(i=>i.elementId.startsWith(id('old-'))));
  // Ordinary context is unchanged and still returns its normal provenance for obsolete episodes.
  const normal=await context(store,'obsoletekeyword',3000,async()=>true,undefined,{now:0});assert.ok(normal.items.some(i=>i.elementId===id('old-0')&&i.provenance.supersededBy===id('new-0')));
 }finally{db.close();}
});
test('actual core resolves long transitive chains and deduplicates common terminal',async()=>{
 const {db,store}=open();try{
  const entries=[episode('chain-0','chainmarker'),episode('other','chainmarker')];
  for(let i=1;i<=12;i++)entries.push(episode(`chain-${i}`,'unrelated',{supersedes:[id(`chain-${i-1}`),...(i===12?[id('other')]:[])]},100+i));
  await commit(store,entries,actor);
  const result=await query(store,'chainmarker');assert.deepEqual(result.items.map(i=>i.elementId),[id('chain-12')]);assert.equal(result.omittedCandidates,0);assert.ok(result.items[0].reason.hops>=1);
 }finally{db.close();}
});
test('actual core rejects cycles and ambiguous supersession instead of reporting current knowledge',async()=>{
 for(const entries of [[episode('a','marker',{supersedes:[id('b')]}),episode('b','marker',{supersedes:[id('a')]})],[episode('a','marker'),episode('b','next',{supersedes:[id('a')]}),episode('c','other',{supersedes:[id('a')]})]]){
  const {db,store}=open();try{await commit(store,entries,actor);await assert.rejects(query(store,'marker'),{code:'STATE_CONFLICT'});}finally{db.close();}
 }
});
test('actual core enforces independent intermediate and individual UTF-8 bounds and reports omissions',async()=>{
 const {db,store}=open();try{
  await commit(store,Array.from({length:24},(_,i)=>episode(`e-${i}`,'fixturemarker',{padding:'é'.repeat(4500)})),actor);
  const result=await query(store,'fixturemarker');assert.ok(result.items.length>1);assert.ok(result.items.length<24);assert.equal(result.items.length+result.omittedCandidates,24);
  assert.ok(Buffer.byteLength(JSON.stringify(result.items))<=candidateLimits(3000).maxBytes);assert.ok(result.items.every(i=>Buffer.byteLength(JSON.stringify(i))<=candidateLimits(3000).maxItemBytes));
  const tiny=await query(store,'fixturemarker',256);assert.equal(tiny.items.length,0);assert.equal(tiny.omittedCandidates,24);
 }finally{db.close();}
});
