// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256 } from '@noble/hashes/sha2.js';
import { SQLiteGraphPort,type SqlDriver,MAX_ROWS,MAX_GRAPH_BYTES } from '../packages/storage-cloudflare/src/index.ts';
import { execute,verifySnapshot } from '../src/service.ts';
import { VerifiedStore } from '../src/verified-store.ts';
import { containsSecret } from '../src/secrets.ts';
import { TOPIC_SHARD_EDGES } from '../src/memory.ts';
import { sqliteDriver } from './sqlite-driver.mjs';
const actor='agent:cloud:'+'a'.repeat(32);
const base={expected_head:'ROOT',idempotency_key:'hardening-key-001',task:'hardening task',decision:'A plain technical decision.',outcome:'Recorded.',topics:[] as string[],tags:[] as string[],entities:[] as string[]};
function setup(){const driver=sqliteDriver();const port=new SQLiteGraphPort(driver as unknown as SqlDriver,true);return {driver,port,store:new VerifiedStore(port,verifySnapshot)};}
const call=async(store:SQLiteGraphPort|VerifiedStore,op:Parameters<typeof execute>[1],body:unknown)=>await execute(store,op,body,actor) as any;

// --- Secret detection -------------------------------------------------------------------
const ALPHABET='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const b58=(bytes:Uint8Array)=>{let n=0n;for(const x of bytes)n=n*256n+BigInt(x);let s='';while(n>0n){s=ALPHABET[Number(n%58n)]+s;n/=58n;}for(const x of bytes){if(x)break;s='1'+s;}return s;};
const withChecksum=(body:number[])=>{const u=Uint8Array.from(body);return Uint8Array.from([...u,...sha256(sha256(u)).subarray(0,4)]);};
const key32=Array.from({length:32},(_,i)=>(i*37+11)%256);
const XPRV='xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi';
const XPUB='xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8';
test('credential detection covers wallet, Nostr, seed and token formats, including invisible-character evasion',()=>{
 const secrets=[
  `wallet key ${b58(withChecksum([0x80,...key32]))}`,`${b58(withChecksum([0xb0,...key32,1]))}`,`key${b58(withChecksum([0xcc,...key32,1]))}`,`master ${XPRV}`,
  'privkey e8f32e723decf4051aefac8e2c93c9c5b214313817cdb01a1494b917c8436b35',
  'seed: abandon ability able about above absent absorb abstract absurd abuse access accident',
  'abandon, ability able about\nabove absent absorb abstract absurd abuse access accident',
  'nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5','nsec1vl029mgpspe­dva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5',
  'CF token Xy9aB3dE4fG5hI6jK7lM8nO9pQ0rS1tU2vW3xY4z','the Auth0 client secret is 9hJk2LmN4pQr6StUv8WxYz0AbCdEfGhIjKlMnOpQrStUvWxYz012345',
  'sk-ant-​api03abcdefghijklmnopqrstuvwxyz','password=hunter2'
 ];
 for(const text of secrets)assert.equal(containsSecret(text),true,text.slice(0,40));
});
test('public keys, addresses, hashes, identifiers and ordinary prose are not credentials',()=>{
 const benign=[
  `pay to ${b58(withChecksum([0x00,...key32.slice(0,20)]))}`,`account ${XPUB}`,'content hash e8f32e723decf4051aefac8e2c93c9c5b214313817cdb01a1494b917c8436b35',
  'head is c'+'a'.repeat(64),'see agent:episode:cloud-9503e47d2c84e73112fe4885bb9e7754d6a42404','Use interchangeable local and distributed name-value storage for the ROD database interface.',
  'Raise the token budget to 3000 estimated tokens per recall and keep the secret scanner conservative.','about above absent absorb abstract access accident','code:symbol:src/auth.ts#authenticateWithRemoteJwkSet'
 ];
 for(const text of benign)assert.equal(containsSecret(text),false,text.slice(0,40));
});
test('a Nostr secret key is refused before any write and never reaches the graph',async()=>{
 const {driver,store}=setup();try{
  await assert.rejects(call(store,'remember',{...base,decision:'Relay signer is nsec1vl029mgpspedva04g90vltkh6fvh240zqtv9k0t9af8935ke9laqsnlfe5'}),{code:'SECRET_DETECTED'});
  await assert.rejects(call(store,'remember',{...base,idempotency_key:'hardening-key-002',source_ref:XPRV}),{code:'SECRET_DETECTED'});
  assert.equal(await store.quickHead(),'ROOT');
 }finally{driver.close();}
});

// --- Verified cache ---------------------------------------------------------------------
test('warm recalls reuse verified memory; publication and explicit verify re-read durable rows',async()=>{
 const {driver,port,store}=setup();try{
  let reads=0;const original=port.rows.bind(port);port.rows=async()=>{reads++;return original();};
  const first=await call(store,'remember',base);
  await call(store,'recall',{query:'hardening task',max_tokens:3000});
  const second=await call(store,'remember',{...base,expected_head:first.commitId,idempotency_key:'hardening-key-003',task:'second task'});
  const found=await call(store,'recall',{query:'second task',max_tokens:3000});
  assert.ok(found.items.some((i:any)=>i.elementId===second.episodeId));
  assert.equal(reads,3,'cold load and one fresh verification per publication; warm recall does not scan');
  const byKey=(a:any,b:any)=>a.row_key<b.row_key?-1:1;
  assert.deepEqual((await store.rows()).sort(byKey),(await original()).sort(byKey),'cache must equal storage after writes');
  assert.equal((await call(store,'verify',{})).valid,true);assert.equal(reads,4,'verify always re-reads storage');
 }finally{driver.close();}
});
test('explicit verify detects tampering the cache cannot see, and then fails closed',async()=>{
 const {driver,store}=setup();try{
  const first=await call(store,'remember',base);
  const row=(await store.rows()).find(r=>r.element_id===first.episodeId)!;const old=JSON.stringify(row);const bad=old.replace('Recorded.','Replaced.');
  assert.equal(Buffer.byteLength(old),Buffer.byteLength(bad));
  driver.db.prepare('UPDATE graph_rows SET payload=? WHERE row_key=?').run(bad,row.row_key);
  await call(store,'recall',{query:'hardening task',max_tokens:3000});
  await assert.rejects(call(store,'verify',{}),{code:'VERIFY_FAILED'});
  await assert.rejects(call(store,'recall',{query:'hardening task',max_tokens:3000}),{code:'VERIFY_FAILED'});
  await assert.rejects(call(store,'remember',{...base,expected_head:first.commitId,idempotency_key:'hardening-key-004'}),{code:'VERIFY_FAILED'});
 }finally{driver.close();}
});
test('a stale or failed publish leaves the cache identical to storage',async()=>{
 const {driver,port,store}=setup();try{
  const first=await call(store,'remember',base);
  await assert.rejects(call(store,'remember',{...base,idempotency_key:'hardening-key-005'}),{code:'STALE_HEAD'});
  driver.db.exec("CREATE TRIGGER reject_commit BEFORE INSERT ON graph_rows WHEN NEW.row_type = 'commit' BEGIN SELECT RAISE(ABORT,'forced failure'); END");
  await assert.rejects(call(store,'remember',{...base,expected_head:first.commitId,idempotency_key:'hardening-key-006'}));
  driver.db.exec('DROP TRIGGER reject_commit');
  const byKey=(a:any,b:any)=>a.row_key<b.row_key?-1:1;
  assert.deepEqual((await store.rows()).sort(byKey),(await port.rows()).sort(byKey));
  assert.equal(await store.head('main'),first.commitId);
  const next=await call(store,'remember',{...base,expected_head:first.commitId,idempotency_key:'hardening-key-007',task:'after failure'});
  assert.notEqual(next.commitId,first.commitId);
 }finally{driver.close();}
});

// --- Capacity ---------------------------------------------------------------------------
test('a graph holds well over the former ceiling of about 1,400 typical memories',async()=>{
 assert.ok(MAX_ROWS>=20_000&&MAX_GRAPH_BYTES>=12*1024*1024);
 const {driver,store}=setup();try{
  let head='ROOT';
  for(let i=0;i<1500;i++){const r=await call(store,'remember',{...base,expected_head:head,idempotency_key:'capacity-key-'+String(i).padStart(6,'0'),task:'capacity task '+i,decision:'d'.repeat(400)+' '+i,outcome:'ok',topics:[]});head=r.commitId;}
  assert.equal((await call(store,'status',{})).graphCommitId,head);
 }finally{driver.close();}
});

// --- Topic shards -----------------------------------------------------------------------
test('a busy topic spreads over shard nodes so every episode stays linked and recallable',async()=>{
 const {driver,store}=setup();try{
  let head='ROOT';const total=TOPIC_SHARD_EDGES*2+20;
  for(let i=0;i<total;i++){const r=await call(store,'remember',{...base,expected_head:head,idempotency_key:'shard-key-'+String(i).padStart(6,'0'),task:(i===0?'zephyrquill ':'')+'shard note '+i,decision:'d'+i,outcome:'o',topics:['busytopic']});head=r.commitId;}
  const rows=await store.rows();
  const nodes=rows.filter(r=>r.row_type==='elem'&&r.kind==='concept').map(r=>r.element_id).sort();
  assert.deepEqual(nodes,['memory:concept:busytopic','memory:concept:busytopic~2','memory:concept:busytopic~3']);
  for(const id of nodes)assert.ok(rows.filter(r=>r.kind==='about'&&r.dst===id).length<=TOPIC_SHARD_EDGES,id);
  const found=await call(store,'recall',{query:'zephyrquill',max_tokens:3000});
  assert.ok(found.items.filter((i:any)=>i.kind==='episode').length>1,'episodes sharing the first shard must still be reached');
  assert.equal((await call(store,'verify',{})).valid,true);
 }finally{driver.close();}
});

// --- Truncation reporting, adapter defaults, error mapping --------------------------------
import { CloudflareStorageError,checkedRow } from '../packages/storage-cloudflare/src/index.ts';
import { fault } from '../src/errors.ts';
import { CORE_SEED_LIMIT } from '../src/recall.ts';
let seq=0;
async function add(store:VerifiedStore,decision:string){
  const status=await call(store,'status',{});
  return call(store,'remember',{...base,expected_head:status.graphCommitId,idempotency_key:'trunc-key-'+String(seq++).padStart(6,'0'),decision});
}
test('recall reports possible truncation when the core seed cap is reached, and not below it',async()=>{
  const {store}=setup();
  for(let i=0;i<CORE_SEED_LIMIT-4;i++)await add(store,`zebrafoo alpha ${i}`);
  const few=await call(store,'recall',{query:'zebrafoo',max_tokens:3000});
  assert.equal(few.possiblyTruncated,false);assert.equal(few.seedLimit,CORE_SEED_LIMIT);
  for(let i=0;i<CORE_SEED_LIMIT+8;i++)await add(store,`zebrafoo beta ${i}`);
  const many=await call(store,'recall',{query:'zebrafoo',max_tokens:3000});
  assert.equal(many.possiblyTruncated,true);
  assert.ok(many.items.length>0);
});
test('a fitting single-entity recall is not flagged as truncated',async()=>{
  const {store}=setup();const r=await add(store,'single entity decision');
  const out=await call(store,'recall',{entity:r.episodeId,max_tokens:3000});
  assert.equal(out.possiblyTruncated,false);
});
test('adapter never initializes implicitly and maps storage errors to HTTP statuses',()=>{
  const driver=sqliteDriver() as unknown as SqlDriver;
  assert.throws(()=>new SQLiteGraphPort(driver),(e:any)=>e instanceof CloudflareStorageError&&e.code==='NOT_INITIALIZED');
  assert.deepEqual(fault(new CloudflareStorageError('NOT_INITIALIZED','x','conflict')).status,409);
  assert.equal(fault(new CloudflareStorageError('CAPACITY','x','limit')).status,413);
  assert.equal(fault(new CloudflareStorageError('STORE_CORRUPT','x','unavailable')).status,503);
  assert.equal(fault(new CloudflareStorageError('INVALID_ROW','x','invalid')).status,400);
  new SQLiteGraphPort(driver,true);new SQLiteGraphPort(driver);
});
test('row validation rejects malformed extents, empty kinds and null props',()=>{
  const row={row_key:'agent:episode:x@c'+'a'.repeat(64),row_type:'elem',element_id:'agent:episode:x',kind:'episode',op:'assert',supersedes:null,status:'hypothesis',src:null,dst:null,predicate:null,valid_from:1,valid_to:null,observed_at:1,extent:null,props:'{}',source_hash:null,content_hash:'h',commit_id:'c'+'a'.repeat(64),branch:null,parents:null,delta_hash:null,actor:null,generation:null,committed_at:null,source_git_revision:null,head:null};
  assert.doesNotThrow(()=>checkedRow(row));
  const ext=(x:object)=>({frame_id:'code:file:a',t:null,q:null,ext_min:[1],ext_max:[2],...x});
  for(const bad of [{...row,kind:''},{...row,props:'null'},{...row,extent:ext({ext_min:[5],ext_max:[2]})},{...row,extent:ext({ext_min:[0],ext_max:[2]})},{...row,extent:ext({ext_max:null})},{...row,extent:ext({frame_id:'BAD'})}])
    assert.throws(()=>checkedRow(bad),{code:'INVALID_ROW'});
});

// --- Maintained head view ------------------------------------------------------------------
import { snapshot } from '../.generated/packages/core/src/graph.js';
import { headView } from '../.generated/packages/core/src/state.js';
test('the incrementally maintained head view equals a full rebuild after writes and supersessions',async()=>{
  const {port,store}=setup();
  const ids:string[]=[];
  for(let i=0;i<120;i++){
    const status=await call(store,'status',{});
    const supersede=i%7===6&&ids.length?[ids.shift()!]:undefined;
    const r=await call(store,supersede?'supersede':'remember',{...base,expected_head:status.graphCommitId,idempotency_key:'view-key-'+String(i).padStart(6,'0'),decision:`view check ${i}`,topics:['t'+(i%3)],...(supersede?{supersedes:supersede}:{})});
    ids.push(r.episodeId);
  }
  const maintained=await store.view();
  const rebuilt=await headView(port);
  assert.equal(maintained.head,rebuilt.head);
  assert.deepEqual([...maintained.state.keys()].sort(),[...rebuilt.state.keys()].sort());
  for(const [id,row] of rebuilt.state)assert.deepEqual({...maintained.state.get(id)},{...row});
  assert.deepEqual([...maintained.commits.keys()].sort(),[...rebuilt.commits.keys()].sort());
  assert.equal(snapshot(await port.rows(),rebuilt.head).state.size,maintained.state.size);
  // A cold instance over the same storage agrees too.
  const cold=new VerifiedStore(port,verifySnapshot);assert.equal((await cold.view()).state.size,maintained.state.size);
});

test('F05: explicit concept links use the same shard allocation as topics',async()=>{
 const {driver,store}=setup();try{
  let head='ROOT';const root='memory:concept:explicit-topic';
  for(let i=0;i<TOPIC_SHARD_EDGES;i++){
   const result=await call(store,'remember',{...base,expected_head:head,idempotency_key:'explicit-link-'+String(i).padStart(6,'0'),topics:i===0?['explicit-topic']:[],entities:i===0?[]:[root]});head=result.commitId;
  }
  const next=await call(store,'remember',{...base,expected_head:head,idempotency_key:'explicit-link-overflow',topics:['explicit-topic'],entities:[root]});
  const edges=(await store.rows()).filter(r=>r.kind==='about');assert.equal(edges.filter(r=>r.dst===root).length,TOPIC_SHARD_EDGES);assert.equal(edges.filter(r=>r.src===next.episodeId).length,1);assert.equal(edges.find(r=>r.src===next.episodeId)?.dst,root+'~2');
 }finally{driver.close();}
});
test('F07: cloud history distinguishes asserted rows from superseded decisions at each revision',async()=>{
 const {driver,store}=setup();try{
  const first=await call(store,'remember',base);const second=await call(store,'supersede',{...base,expected_head:first.commitId,idempotency_key:'history-lifecycle-0002',supersedes:[first.episodeId]});
  const old=await call(store,'history',{entity:first.episodeId,at_commit:first.commitId});assert.equal(old.current,true);assert.equal(old.lifecycleStatus,'current');
  const current=await call(store,'history',{entity:first.episodeId});assert.equal(current.current,true);assert.equal(current.lifecycleStatus,'superseded');assert.equal(current.supersededBy,second.episodeId);
 }finally{driver.close();}
});
