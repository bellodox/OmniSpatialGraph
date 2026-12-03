// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {commit,verify,type Proposal} from '../.generated/packages/core/src/graph.js';
import {context} from '../.generated/packages/core/src/retrieval.js';
import {SQLiteGraphPort,type SqlDriver} from '../packages/storage-cloudflare/src/index.ts';
import {sqliteDriver} from './sqlite-driver.mjs';
import {VerifiedStore} from '../src/verified-store.ts';
import {verifySnapshot} from '../src/verify.ts';
import {candidateLimits} from '../src/recall.ts';
const proposal=(name:string,kind='object',props:Record<string,unknown>={name}):Proposal=>({element_id:`phys:object:${name}`,kind,op:'assert',status:'observed',src:null,dst:null,predicate:null,props,extent:null,source_hash:null,valid_from:1,valid_to:null,observed_at:1});
function open(){const driver=sqliteDriver();const port=new SQLiteGraphPort(driver as unknown as SqlDriver,true);return {driver,port,store:new VerifiedStore(port,verifySnapshot)};}
test('cache head views are isolated and remain pinned across later commits',async()=>{
 const {driver,store}=open();try{
  const first=await commit(store,[proposal('one')],'fixture');const old=await store.view(),mutated=await store.view();
  mutated.state.clear();mutated.commits.clear();mutated.head='ROOT';
  const fresh=await store.view();assert.equal(fresh.head,first.commitId);assert.equal(fresh.state.size,1);assert.equal(fresh.commits.size,1);
  await commit(store,[proposal('two')],'fixture');assert.equal(old.head,first.commitId);assert.equal(old.state.size,1);assert.equal(old.commits.size,1);assert.equal((await store.view()).state.size,2);
 }finally{driver.close();}
});
test('caller mutation after durable publish cannot change the cache payload',async()=>{
 const a=open(),b=open();try{
  await commit(a.port,[proposal('one')],'fixture');const batch=await a.port.rows();let entered!:()=>void,release!:()=>void;const published=new Promise<void>(r=>entered=r),resume=new Promise<void>(r=>release=r);
  const publish=b.port.publish.bind(b.port);b.port.publish=async(rows,head)=>{const accepted=await publish(rows,head);entered();await resume;return accepted;};
  const pending=b.store.publish(batch,'ROOT');await published;
  batch.find(r=>r.row_type==='elem')!.props='{"name":"poisoned"}';release();assert.equal(await pending,true);
  assert.deepEqual(await b.store.rows(),await b.port.rows());verify(await b.store.rows());
 }finally{a.driver.close();b.driver.close();}
});
test('status invalidates stale verified cache and rejects missing HEAD',async()=>{
 const {driver,port,store}=open();try{
  await store.ensure();const first=await commit(port,[proposal('external')],'fixture');assert.equal(await store.quickHead(),first.commitId);assert.equal(await store.head('main'),first.commitId);
  driver.exec("DELETE FROM graph_rows WHERE row_type='head'");await assert.rejects(store.quickHead(),{code:'VERIFY_FAILED'});await assert.rejects(store.rows(),{code:'VERIFY_FAILED'});
 }finally{driver.close();}
});
test('seed cap metadata counts lexical matches before the inherited 24-seed limit',async()=>{
 const {driver,port}=open();try{
  await commit(port,Array.from({length:25},(_,i)=>proposal(`fixture-${i}`,'object',{name:'distinctivemarker'})),'fixture');
  const result=await context(port,'distinctivemarker',3000,async()=>true,undefined,{candidates:candidateLimits(3000),now:0});
  assert.equal(result.items.length,24);assert.equal(result.lexicalMatches,25);assert.equal(result.lexicalSeedLimitReached,true);assert.equal(result.omittedCandidates,0);
 }finally{driver.close();}
});
test('generic custom kinds and non-memory tag objects retain canonical graph behavior',async()=>{
 const {driver,port,store}=open();try{
  await commit(store,[proposal('material','custom-kind',{name:'alloymarker',tags:{material:'metal'}}),proposal('quote',"fine'kind",{name:'quotemarker'})],'fixture');
  for(const kind of ['custom-kind',"fine'kind"]){assert.equal((await port.rowsOfKind(kind)).length,1);assert.deepEqual(await store.rowsOfKind(kind),await port.rowsOfKind(kind));}
  const result=await context(store,'alloymarker',3000,async()=>true,undefined,{candidates:candidateLimits(3000),now:0});assert.equal(result.items[0].elementId,'phys:object:material');verify(await store.rows());
 }finally{driver.close();}
});
test('verified snapshot export restores exact committed rows into disposable empty SQLite',async()=>{
 const a=open(),b=open();try{
  const first=await commit(a.store,[proposal('recovery-one')],'fixture');
  const second=await commit(a.store,[proposal('recovery-two')],'fixture');
  const rows=await a.port.rows(),head=await a.port.head('main');assert.equal(head,second.commitId);
  const bad=structuredClone(rows);bad.find(r=>r.row_type==='elem')!.props='{"name":"corrupted"}';
  assert.throws(()=>verifySnapshot({head:head!,rows:bad}));assert.equal(await b.port.head('main'),'ROOT');
  b.port.importEmpty(verifySnapshot({head:head!,rows}));
  assert.deepEqual(await b.port.rows(),rows);assert.equal(await b.port.head('main'),head);verify(await b.port.rows());
  assert.deepEqual(await context(a.port,'recovery-one',3000,async()=>true,undefined,{atCommit:first.commitId,now:0}),await context(b.port,'recovery-one',3000,async()=>true,undefined,{atCommit:first.commitId,now:0}));
  assert.throws(()=>b.port.importEmpty(rows),{code:'NOT_EMPTY'});
 }finally{a.driver.close();b.driver.close();}
});
