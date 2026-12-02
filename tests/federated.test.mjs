// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {federatedRecall,checkedRecall,readSelection,FANOUT} from '../src/federated.ts';
import {CloudError} from '../src/errors.ts';
const catalog=['alpha','beta','gamma','delta','epsilon','zeta'].map(name=>({name,description:'',created_at:0,state:'ready'}));
const req={domains:'*',query:'test',max_tokens:256};
const item=(id,text='x')=>({elementId:id,provenance:{status:'hypothesis'},data:{untrusted:true,value:{text}}});
const local=(name,items=[item('same-id')])=>({graphCommitId:'c'+(name==='alpha'?'a':'b').repeat(64),items,omittedCandidates:0});
test('all, selected and single query preserve domain/revision provenance, even duplicate IDs',async()=>{
 for(const domains of ['*',['beta','alpha'],['alpha']]){
  const called=[];const r=await federatedRecall({...req,domains},catalog,async(name,args)=>{called.push(name);assert.equal(args.query,'test');assert.equal(args.domains,undefined);return local(name);});
  assert.equal(r.complete,true);assert.equal(r.atomicSnapshot,false);assert.equal(r.exhaustive,false);
  assert.deepEqual(r.groups.map(g=>g.domain),domains==='*'?catalog.map(d=>d.name).sort():domains);assert.equal(called.length,r.groups.length);
  assert.ok(r.groups.every(g=>g.items[0].elementId==='same-id'));assert.equal(r.groups.find(g=>g.domain==='alpha').graphCommitId,local('alpha').graphCommitId);
 }
});
test('bounded concurrency, global UTF-8 item budget and stable round-robin local rank',async()=>{
 let active=0,peak=0;const r=await federatedRecall(req,catalog,async name=>{active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,5));active--;return local(name,[item('1','é'.repeat(90)),item('2','x'.repeat(200))]);});
 assert.equal(peak,FANOUT);assert.ok(r.estimatedItemTokens<=req.max_tokens);assert.ok(Buffer.byteLength(JSON.stringify(r.groups.flatMap(g=>g.items)))<=req.max_tokens*4);assert.ok(r.groups.reduce((n,g)=>n+g.omittedCandidates,0)>0);assert.equal(r.groups[0].items[0].elementId,'1');
});
test('unknown, pending, failed and successful domains are explicit; no unknown or pending dispatch',async()=>{
 const called=[];const r=await federatedRecall({...req,domains:['alpha','missing','pending','beta']},[...catalog,{name:'pending',description:'',created_at:0,state:'initializing'}],async name=>{called.push(name);if(name==='beta')throw new CloudError('BUSY','busy',429);return local(name);});
 assert.deepEqual(called,['alpha','beta']);assert.equal(r.complete,false);assert.deepEqual(r.groups.map(g=>g.status==='ok'?'ok':g.error.code),['ok','UNKNOWN_DOMAIN','DOMAIN_INITIALIZING','BUSY']);
});
test('deadline aborts in-flight reads and prevents further graph calls',async()=>{
 let called=0,aborted=0;const r=await federatedRecall(req,catalog,async(_name,_body,signal)=>{called++;signal.addEventListener('abort',()=>aborted++);return new Promise(()=>{});},30);
 assert.equal(called,FANOUT);assert.equal(aborted,FANOUT);assert.equal(r.complete,false);assert.ok(r.groups.every(g=>g.status==='error'&&g.error.code==='DOMAIN_TIMEOUT'));
});
test('historical commit only accepted for one named domain; valid-time passed unchanged',async()=>{
 for(const domains of ['*',['alpha','beta']])assert.throws(()=>readSelection({...req,domains,at_commit:'ROOT'},catalog),{code:'INVALID_INPUT'});
 await federatedRecall({...req,domains:['alpha'],at_commit:'ROOT',at_time_micros:123},catalog,async(name,args)=>{assert.equal(args.at_commit,'ROOT');assert.equal(args.at_time_micros,123);return {...local(name),graphCommitId:'ROOT'};});
});
test('local response mismatch and malformed revision rejected; empty registry is explicit',async()=>{
 for(const x of [null,{ok:true,domain:'beta',result:local('alpha')},{ok:true,domain:'alpha',result:{...local('alpha'),graphCommitId:'bad'}}])assert.throws(()=>checkedRecall(x,'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
 assert.deepEqual(checkedRecall({ok:true,domain:'alpha',result:local('alpha')},'alpha'),local('alpha'));
 const r=await federatedRecall(req,[],async()=>{assert.fail('no dispatch');});assert.deepEqual(r.groups,[]);assert.equal(r.complete,true);assert.equal(r.itemCount,0);
});

test('regression F01: full candidate budget preserves sole matching memory across eight domains',async()=>{
 const {resolveCurrent}=await import('../src/recall.ts');
 const cat=Array.from({length:8},(_,i)=>({name:`d${i}`,description:'',created_at:1,state:'ready'}));
 // Same size class as the independent audit: too large for the old 800-token local budget.
 const memory=item('agent:episode:fixture','x'.repeat(3500));
 assert.ok(Buffer.byteLength(JSON.stringify(memory))>3200);
 const raw=items=>({graphCommitId:'ROOT',items,estimatedTokens:0,maxTokens:16000});
 const calls=[];
 const fetchLocal=async(name,args)=>{calls.push(args.max_tokens);return resolveCurrent(raw(name==='d0'?[memory]:[]),args.max_tokens,async()=>raw([]));};
 for(const domains of [['d0'],['d0','d1','d2','d3','d4','d5','d6','d7'],'*']){
  const r=await federatedRecall({domains,query:'fixture',max_tokens:3000},cat,fetchLocal);
  assert.equal(r.complete,true);assert.equal(r.itemCount,1);assert.deepEqual(r.groups[0].items,[memory]);assert.equal(r.groups[0].omittedCandidates,0);
 }
 assert.equal(calls.length,17);assert.ok(calls.every(budget=>budget===3000));
});
test('regression F01: local and final packing agree at exact UTF-8 budget boundary',async()=>{
 const {resolveCurrent}=await import('../src/recall.ts');
 const budget=256;
 const memory=item('edge','é'.repeat(100));
 const remaining=budget*4-Buffer.byteLength(JSON.stringify([memory]));
 memory.data.value.text+='x'.repeat(remaining);
 assert.equal(Buffer.byteLength(JSON.stringify([memory])),budget*4);
 const raw={graphCommitId:'ROOT',items:[memory],estimatedTokens:0,maxTokens:16000};
 const packed=await resolveCurrent(raw,budget,async()=>{assert.fail('no successor');});
 assert.equal(packed.estimatedTokens,budget);assert.deepEqual(packed.items,[memory]);
 const r=await federatedRecall({domains:['alpha'],query:'fixture',max_tokens:budget},catalog,async()=>packed);
 assert.equal(r.itemCount,1);assert.equal(r.estimatedItemTokens,budget);
});
