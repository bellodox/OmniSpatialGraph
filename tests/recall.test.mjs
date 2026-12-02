// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCurrent} from '../src/recall.ts';
const item=(id,next)=>({elementId:id,provenance:next?{supersededBy:next}:{},data:{untrusted:true,value:{decision:id}}});
const result=(items,head='c1')=>({graphCommitId:head,items,estimatedTokens:100,maxTokens:16000});
test('follow transitive successors even when not in original lexical matches',async()=>{
 const a=item('a','b'),b=item('b','c'),c=item('c');
 const r=await resolveCurrent(result([a]),256,async id=>result([id==='b'?b:c]));
 assert.deepEqual(r.items,[c]);assert.equal(r.omittedCandidates,0);
});
test('never return obsolete text when successor missing or outside budget',async()=>{
 const a=item('a','b'),b={...item('b'),data:{text:'x'.repeat(2000)}};
 const r=await resolveCurrent(result([a]),256,async()=>result([b]));
 assert.deepEqual(r.items,[]);assert.equal(r.omittedCandidates,1);
 const missing=await resolveCurrent(result([a]),256,async()=>result([]));assert.deepEqual(missing.items,[]);assert.equal(missing.omittedCandidates,1);
});
test('deduplicate successors and reject cycles or mismatched graph revision',async()=>{
 const a=item('a','b'),b=item('b');
 assert.deepEqual((await resolveCurrent(result([a,b]),256,async()=>{throw Error('unnecessary');})).items,[b]);
 await assert.rejects(resolveCurrent(result([a,item('b','a')]),256,async()=>result([])),{code:'STATE_CONFLICT'});
 await assert.rejects(resolveCurrent(result([a]),256,async()=>result([b],'c2')),{code:'STALE_HEAD'});
});
test('bound successor lookups without leaking unresolved old episodes',async()=>{
 let calls=0;const r=await resolveCurrent(result(Array.from({length:12},(_,i)=>item('a'+i,'b'+i))),3000,async id=>{calls++;return result([item(id)]);});
 assert.equal(calls,8);assert.equal(r.omittedCandidates,4);assert.ok(r.items.every(i=>i.elementId.startsWith('b')));
});
