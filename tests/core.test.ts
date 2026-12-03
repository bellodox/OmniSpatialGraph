// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { SQLiteGraphPort,type SqlDriver } from '../packages/storage-cloudflare/src/index.ts';
import { execute,verifySnapshot } from '../src/service.ts';
import { commit,verify,snapshot } from '../.generated/packages/core/src/graph.js';
import { remember as upstreamRemember, history } from '../.generated/packages/core/src/memory.js';
import { context } from '../.generated/packages/core/src/retrieval.js';
import { sqliteDriver } from './sqlite-driver.mjs';
const actor='agent:cloud:'+ 'a'.repeat(32);
const other='agent:cloud:'+ 'b'.repeat(32);
const base={expected_head:'ROOT',idempotency_key:'test-unique-001',task:'ROD database interface',decision:'Use interchangeable local and distributed name-value storage.',outcome:'Proposed interface documented.',topics:['rod-db'],tags:['storage'],entities:[]};
function setup(){const driver=sqliteDriver();return {driver,store:new SQLiteGraphPort(driver as unknown as SqlDriver,true)};}
// Deliberate dynamic cast for the REST envelope; tests assert exact fields.
const call=async(store:SQLiteGraphPort,op:Parameters<typeof execute>[1],body:unknown,who=actor)=>await execute(store,op,body,who) as any;
test('upstream memory engine operates unchanged on SQLite GraphPort',async()=>{
 const {driver,store}=setup();try{const result=await upstreamRemember(store,'test interoperability','use existing OSG core','verified',[],{tags:['interop']});const r=await context(store,'interoperability',2000,async()=>true);assert.ok(r.items.some(i=>i.elementId===result.episodeId&&i.data.untrusted));assert.equal((await history(store,result.episodeId)).versions.length,1);assert.equal(verify(await store.rows()).commits,1);}finally{driver.close();}
});
test('authenticated episode, topic edge, idempotent retry, lexical recall, supersession, history and diff',async()=>{
 const {driver,store}=setup();try{
 const first=await call(store,'remember',base);assert.equal(first.status,'hypothesis');assert.equal(first.untrusted,true);
 const repeat=await call(store,'remember',base);assert.equal(repeat.episodeId,first.episodeId);assert.equal(repeat.commitId,first.commitId);assert.equal(repeat.idempotent,true);
 await assert.rejects(call(store,'remember',{...base,decision:'different'}),{code:'IDEMPOTENCY_CONFLICT'});
 const found=await call(store,'recall',{query:'ROD database interface',max_tokens:3000});assert.equal(found.graphCommitId,first.commitId);const item=found.items.find((i:any)=>i.elementId===first.episodeId);assert.equal(item.provenance.actor,actor);assert.equal(item.provenance.status,'hypothesis');assert.equal(item.data.untrusted,true);assert.ok(found.items.some((i:any)=>i.elementId==='memory:concept:rod-db'));
 await assert.rejects(call(store,'remember',{...base,idempotency_key:'test-unique-002'},other),{code:'STALE_HEAD'});
 const correction={...base,expected_head:first.commitId,idempotency_key:'test-unique-003',decision:'Use identical methods and JSON for both storage environments.',supersedes:[first.episodeId]};
 const second=await call(store,'supersede',correction,other);assert.notEqual(first.commitId,second.commitId);
 const latest=await call(store,'recall',{query:'ROD database interface',max_tokens:3000});assert.ok(latest.items.some((i:any)=>i.elementId===second.episodeId));assert.ok(!latest.items.some((i:any)=>i.elementId===first.episodeId));
 const old=await call(store,'recall',{query:'ROD database interface',at_commit:first.commitId,max_tokens:3000});assert.equal(old.items.some((i:any)=>i.elementId===second.episodeId),false);assert.equal(old.items.find((i:any)=>i.elementId===first.episodeId).provenance.supersededBy,undefined);
 const hist=await call(store,'history',{entity:first.episodeId});assert.equal(hist.versions[0].props.untrusted,true);const delta=await call(store,'diff',{from:first.commitId,to:second.commitId});assert.ok(delta.added.ids.includes(second.episodeId));
 assert.equal((await call(store,'verify',{})).valid,true);assert.equal((await call(store,'remember',base)).idempotent,true);
 await assert.rejects(call(store,'supersede',{...correction,expected_head:second.commitId,idempotency_key:'test-unique-004'},other),{code:'ALREADY_SUPERSEDED'});
 }finally{driver.close();}
});
test('unresolved links, malformed input, credentials and policy injection fail before writes',async()=>{
 const {driver,store}=setup();try{await assert.rejects(call(store,'remember',{...base,entities:['memory:concept:absent']}),{code:'UNRESOLVED_ENTITY'});await assert.rejects(call(store,'remember',{...base,decision:'password=supersecret'}),{code:'SECRET_DETECTED'});await assert.rejects(call(store,'remember',{...base,status:'approved'}),{code:'INVALID_INPUT'});await assert.rejects(call(store,'recall',{query:'x',entity:'memory:concept:x'}),{code:'INVALID_INPUT'});assert.equal(await store.head('main'),'ROOT');}finally{driver.close();}
});
test('verified export; import disabled; tampered and orphan rows rejected',async()=>{
 const a=setup(),b=setup();try{const first=await call(a.store,'remember',base);const exported=await call(a.store,'export',{});assert.equal(exported.head,first.commitId);await assert.rejects(call(b.store,'import',{confirm:'IMPORT INTO EMPTY GRAPH',snapshot:exported}),{code:'IMPORT_DISABLED'});
 assert.equal(await b.store.head('main'),'ROOT');assert.equal((await b.store.rows()).length,1);
 const tampered=structuredClone(exported);tampered.rows.find((r:any)=>r.row_type==='elem').props='{"tampered":true}';assert.throws(()=>verifySnapshot(tampered));
 const orphan=structuredClone(exported);const orig=orphan.rows.find((r:any)=>r.row_type==='elem');const cid='c'+'f'.repeat(64);orphan.rows.push({...orig,commit_id:cid,row_key:`${orig.element_id}@${cid}`});assert.throws(()=>verifySnapshot(orphan),{code:'UNREACHABLE_ROWS'});
 }finally{a.driver.close();b.driver.close();}
});
test('imported code citations are stale: cloud never reads a local source path',async()=>{
 const {driver,store}=setup();try{await commit(store,[{element_id:'code:file:app.ts',kind:'file',op:'assert',status:'observed',src:null,dst:null,predicate:null,extent:{frame_id:'code:file:app.ts',t:null,q:null,ext_min:[1],ext_max:[3]},props:{name:'app.ts',path:'app.ts'},source_hash:'a'.repeat(64),valid_from:1,valid_to:null,observed_at:1}],'provider:test');
 const result=await call(store,'recall',{entity:'code:file:app.ts',max_tokens:3000});assert.equal(result.items[0].citation.stale,true);assert.equal(result.items[0].snippet,undefined);assert.equal(snapshot(await store.rows(),await store.head('main')??'ROOT').state.size,1);
 }finally{driver.close();}
});

// A syntactically valid, fake commit may be written by a trusted low-level test
// driver. The public memory service must fail closed instead of extending it.
test('corrupt graph rejects memory writes before HEAD changes',async()=>{
 const {driver,store}=setup();try{
 const first=await call(store,'remember',base);
 const row=(await store.rows()).find(r=>r.element_id===first.episodeId)!;
 const old=JSON.stringify(row);
 const corrupt=old.replace('Proposed interface documented.','Replaced interface documented.');
 assert.notEqual(old,corrupt);assert.equal(Buffer.byteLength(old),Buffer.byteLength(corrupt));
 driver.db.prepare('UPDATE graph_rows SET payload=? WHERE row_key=?').run(corrupt,row.row_key);
 await assert.rejects(call(store,'recall',{query:'ROD database interface',max_tokens:3000}),{code:'VERIFY_FAILED'});
 await assert.rejects(call(store,'remember',{...base,expected_head:first.commitId,idempotency_key:'corrupt-check-001'}),{code:'VERIFY_FAILED'});
 assert.equal(await store.head('main'),first.commitId);
 }finally{driver.close();}
});
test('old-only lexical match follows a successor with unrelated wording',async()=>{
 const {driver,store}=setup();try{
 const first=await call(store,'remember',{...base,task:'archaicmarker',decision:'obsolete',outcome:'old',topics:[],tags:[]});
 const second=await call(store,'supersede',{...base,expected_head:first.commitId,idempotency_key:'test-unique-009',task:'newtopic',decision:'replacement',outcome:'new',topics:[],tags:[],supersedes:[first.episodeId]});
 const originalRows=store.rows.bind(store);let scans=0;
 store.rows=async()=>{scans++;return originalRows();};
 const current=await call(store,'recall',{query:'archaicmarker',max_tokens:3000});
 assert.equal(scans,1,'initial recall and successor resolution must share a single verified SQL snapshot');
 assert.ok(current.items.some((i:any)=>i.elementId===second.episodeId));assert.ok(!current.items.some((i:any)=>i.elementId===first.episodeId));
 scans=0;const past=await call(store,'recall',{query:'archaicmarker',at_commit:first.commitId,max_tokens:3000});assert.ok(past.items.some((i:any)=>i.elementId===first.episodeId));assert.equal(scans,1);
 }finally{driver.close();}
});
