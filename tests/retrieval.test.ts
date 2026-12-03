// SPDX-License-Identifier: Apache-2.0
// Real core + SQLite integration regressions; no SDK or deployed service needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { commit,verify,type Proposal } from '../.generated/packages/core/src/graph.js';
import { context,technicalTokens,tokenize } from '../.generated/packages/core/src/retrieval.js';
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

test('F01: twenty-four obsolete lexical matches cannot exhaust distinct current seed slots',async()=>{
 const {db,store}=open();try{
  const entries=[episode('history-0','crowdmarker crowdmarker crowdmarker')];
  for(let i=1;i<24;i++)entries.push(episode(`history-${i}`,'crowdmarker crowdmarker crowdmarker',{supersedes:[id(`history-${i-1}`)]},100+i));
  entries.push(episode('terminal','replacement',{supersedes:[id('history-23')]},200),episode('independent','crowdmarker',{decision:'Independent memory'},201));
  await commit(store,entries,actor);
  const result=await query(store,'crowdmarker');assert.equal(result.lexicalMatches,25);assert.equal(result.distinctLexicalMatches,2);assert.equal(result.lexicalSeedLimitReached,false);assert.deepEqual(new Set(result.items.map(i=>i.elementId)),new Set([id('terminal'),id('independent')]));
 }finally{db.close();}
});
test('F06: symbolic and dimensional technical terms remain distinct',async()=>{
 const {db,store}=open();try{
  const terms=['C++','C#','3D','R','6DOF','UE5','SHA256'];
  await commit(store,terms.map((term,i)=>episode(`term-${i}`,term)),actor);
  for(let i=0;i<terms.length;i++){const result=await query(store,terms[i]);assert.ok(result.items.some(x=>x.elementId===id(`term-${i}`)),terms[i]);if(i<2)assert.ok(!result.items.some(x=>x.elementId===id(`term-${1-i}`)));}
 }finally{db.close();}
});
test('versioned symbolic language tokens preserve bases without leaking plain C or numeric tokens',()=>{
 for(const term of ['C++17','C++20','C#12'])assert.deepEqual(technicalTokens(term),[term.startsWith('C++')?'c++':'c#',term.toLowerCase()]);
 assert.deepEqual(technicalTokens('(C++20), [C#12]; C++17.'),['c++','c++20','c#','c#12','c++','c++17']);
 for(const term of ['xC++20','_C++20','$C#12','λC#12','1C++17','C++20suffix','C#12_name','C++20$','C+++20','C##12']){
  assert.ok(!technicalTokens(term).some(token=>token==='c++'||token==='c#'),term);
 }
 assert.deepEqual(technicalTokens('C C++ C#'),['c','c++','c#']);
 assert.deepEqual(tokenize('C++20 C#12'),['20','12'],'ordinary tokenization remains unchanged');
});
test('candidate language queries find versioned episodes and keep plain C separate',async()=>{
 const {db,store}=open();try{
  const terms=['C++17','C++20','C#12','C'];
  await commit(store,terms.map((term,i)=>episode(`version-${i}`,term)),actor);
  for(const [term,expected] of [['C++',[0,1]],['C++20',[0,1]],['C#',[2]],['C#12',[2]],['C',[3]]] as const){
   const result=await query(store,term);assert.deepEqual(new Set(result.items.map(item=>item.elementId)),new Set(expected.map(i=>id(`version-${i}`))),term);
  }
  const ordinary=await context(store,'C++20',3000,async()=>true,undefined,{now:0});
  assert.ok(!('omittedCandidates' in ordinary));assert.ok(!('lexicalMatches' in ordinary));assert.ok(!('lexicalSeedLimitReached' in ordinary));
 }finally{db.close();}
});
test('F05: exact concept selector resolves sibling shards at selected revision',async()=>{
 const {db,store}=open();try{
  const a='memory:concept:topic',b=a+'~2';
  const concept=(element_id:string):Proposal=>({...episode('concept',''),element_id,kind:'concept',props:{name:'topic',tags:['topic']}});
  const about=(src:string,dst:string):Proposal=>({...episode('edge',''),element_id:`agent:edge:about|${src}|${dst}`,kind:'about',src,dst,predicate:'about',props:null});
  const old=episode('shard-old','unrelated',{entities:[a]},100),latest=episode('shard-new','different',{entities:[b]},200);
  const first=await commit(store,[concept(a),old,about(old.element_id,a)],actor);
  await commit(store,[concept(b),latest,about(latest.element_id,b)],actor);
  for(const entity of [a,b]){const result=await context(store,'',3000,async()=>true,entity,{candidates:candidateLimits(3000),now:0});assert.ok(result.items.some(i=>i.elementId===old.element_id));assert.ok(result.items.some(i=>i.elementId===latest.element_id));}
  const historic=await context(store,'',3000,async()=>true,a,{candidates:candidateLimits(3000),atCommit:first.commitId});assert.ok(!historic.items.some(i=>i.elementId===latest.element_id));
 }finally{db.close();}
});
test('F09: preserve exact microsecond selection even inside one millisecond',async()=>{
 const {db,store}=open();try{
  await commit(store,[episode('before','marker',{},1001),episode('after','marker',{},1002)],actor);
  const a=await query(store,'marker',3000,undefined,1001),b=await query(store,'marker',3000,undefined,1002);
  assert.equal(a.asOf?.time,b.asOf?.time);assert.equal(a.asOf?.timeMicros,1001);assert.equal(b.asOf?.timeMicros,1002);assert.equal(a.items.length,1);assert.equal(b.items.length,2);
 }finally{db.close();}
});
test('F10: inherited object properties are not relationship weights',async()=>{
 const {db,store}=open();try{
  const a=episode('a','alpha'),b=episode('b','beta');
  const edge:Proposal={...episode('edge',''),element_id:`agent:edge:constructor|${a.element_id}|${b.element_id}`,kind:'constructor',predicate:'constructor',src:a.element_id,dst:b.element_id,props:null};
  await commit(store,[a,b,edge],actor);
  const result=await context(store,'',3000,async()=>true,a.element_id,{candidates:candidateLimits(3000)});assert.ok(result.items.some(i=>i.elementId===b.element_id));
 }finally{db.close();}
});

test('F05: explicit concept links and named topics deduplicate and allocate a nonfull shard',async()=>{
 const {topicLinks,TOPIC_SHARD_EDGES}=await import('../src/topic-links.ts');
 const {snapshot}=await import('../.generated/packages/core/src/graph.js');
 const {db,store}=open();try{
  const root='memory:concept:topic';const concept:Proposal={...episode('concept',''),element_id:root,kind:'concept',props:{name:'topic',tags:['topic']}};
  const episodes=Array.from({length:TOPIC_SHARD_EDGES},(_,i)=>episode(`linked-${i}`,'fixture',{entities:[root]}));
  const about=episodes.map(e=>({...episode('edge',''),element_id:`agent:edge:about|${e.element_id}|${root}`,kind:'about',src:e.element_id,dst:root,predicate:'about',props:null}));
  const result=await commit(store,[concept,...episodes,...about],actor);const state=snapshot(await store.rows(),result.commitId).state;
  assert.deepEqual(topicLinks(state,[root],['topic']),{links:[root+'~2'],created:[{id:root+'~2',topic:'topic'}]});
  assert.deepEqual(topicLinks(state,[root],[]),{links:[root+'~2'],created:[{id:root+'~2',topic:'topic'}]});
 }finally{db.close();}
});
test('F07: cloud episode history reports lifecycle at the selected revision without redefining current',async()=>{
 const {cloudHistory}=await import('../src/history.ts');const {db,store}=open();try{
  const first=await commit(store,[episode('old','original')],actor);await commit(store,[episode('new','corrected',{supersedes:[id('old')]},200)],actor);
  const old=await cloudHistory(store,id('old'),first.commitId),current=await cloudHistory(store,id('old'));
  assert.equal(old.current,true);assert.equal((old as any).lifecycleStatus,'current');assert.equal(current.current,true);assert.equal((current as any).lifecycleStatus,'superseded');assert.equal((current as any).supersededBy,id('new'));
 }finally{db.close();}
});
