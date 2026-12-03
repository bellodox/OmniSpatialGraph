// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {federatedRecall,checkedRecall,readSelection,FANOUT,withDeadline} from '../src/federated.ts';
import {CloudError} from '../src/errors.ts';
const catalog=['alpha','beta','gamma','delta','epsilon','zeta'].map(name=>({name,description:'',created_at:0,state:'ready'}));
const req={domains:'*',query:'test',max_tokens:1024};
const item=(id,text='x')=>({elementId:id,kind:'episode',provenance:{status:'hypothesis',actor:'agent:test',commitId:'c'+'a'.repeat(64),observedAt:null},reason:{hops:0,score:1},citation:null,data:{untrusted:true,value:{text}}});
const local=(name,items=[item('same-id')])=>({graphCommitId:'c'+(name==='alpha'?'a':'b').repeat(64),items,omittedCandidates:0,possiblyTruncated:false,lexicalMatches:0,distinctLexicalMatches:0,lexicalSeedLimitReached:false,seedLimit:24});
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
 // Under load a worker may only start after the deadline; it must then launch nothing.
 assert.ok(called>=1&&called<=FANOUT);assert.equal(aborted,called);assert.equal(r.complete,false);assert.ok(r.groups.every(g=>g.status==='error'&&g.error.code==='DOMAIN_TIMEOUT'));
});
test('historical commit only accepted for one named domain; valid-time passed unchanged',async()=>{
 for(const domains of ['*',['alpha','beta']])assert.throws(()=>readSelection({...req,domains,at_commit:'ROOT'},catalog),{code:'INVALID_INPUT'});
 await federatedRecall({...req,domains:['alpha'],at_commit:'ROOT',at_time_micros:123},catalog,async(name,args)=>{assert.equal(args.at_commit,'ROOT');assert.equal(args.at_time_micros,123);return {...local(name,[]),graphCommitId:'ROOT',asOf:{commitId:'ROOT',time:new Date(123/1000).toISOString(),timeMicros:123}};});
});
test('local response mismatch and malformed revision rejected; empty registry is explicit',async()=>{
 for(const x of [null,{ok:true,domain:'beta',result:local('alpha')},{ok:true,domain:'alpha',result:{...local('alpha'),graphCommitId:'bad'}}])assert.throws(()=>checkedRecall(x,'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
 assert.deepEqual(checkedRecall({ok:true,domain:'alpha',result:local('alpha')},'alpha'),local('alpha'));
 const r=await federatedRecall(req,[],async()=>{assert.fail('no dispatch');});assert.deepEqual(r.groups,[]);assert.equal(r.complete,true);assert.equal(r.itemCount,0);
});

test('regression F01: full candidate budget preserves sole matching memory across eight domains',async()=>{
 const cat=Array.from({length:8},(_,i)=>({name:`d${i}`,description:'',created_at:1,state:'ready'}));
 // Same size class as the independent audit: too large for the old 800-token local budget.
 const memory=item('agent:episode:fixture','x'.repeat(3500));
 assert.ok(Buffer.byteLength(JSON.stringify(memory))>3200);
 const calls=[];
 const fetchLocal=async(name,args)=>{calls.push(args.max_tokens);return checkedRecall({ok:true,domain:name,result:local(name,name==='d0'?[memory]:[])},name,args.max_tokens);};
 for(const domains of [['d0'],['d0','d1','d2','d3','d4','d5','d6','d7'],'*']){
  const r=await federatedRecall({domains,query:'fixture',max_tokens:3000},cat,fetchLocal);
  assert.equal(r.complete,true);assert.equal(r.itemCount,1);assert.deepEqual(r.groups[0].items,[memory]);assert.equal(r.groups[0].omittedCandidates,0);
 }
 assert.equal(calls.length,17);assert.ok(calls.every(budget=>budget===3000));
});
test('regression F01: local and final packing agree at exact UTF-8 budget boundary',async()=>{
 const budget=256;
 const memory=item('edge','é'.repeat(100));
 const remaining=budget*4-Buffer.byteLength(JSON.stringify([memory]));
 memory.data.value.text+='x'.repeat(remaining);
 assert.equal(Buffer.byteLength(JSON.stringify([memory])),budget*4);
 const packed=checkedRecall({ok:true,domain:'alpha',result:local('alpha',[memory])},'alpha',budget);
 assert.deepEqual(packed.items,[memory]);
 const r=await federatedRecall({domains:['alpha'],query:'fixture',max_tokens:budget},catalog,async()=>packed);
 assert.equal(r.itemCount,1);assert.equal(r.estimatedItemTokens,budget);
});
test('regression A11: strict boundary rejects malformed provenance, reason, data, duplicates and oversized items',()=>{
 const good=item('fixture');const envelope=items=>({ok:true,domain:'alpha',result:local('alpha',items)});
 for(const bad of [{...good,provenance:[]},{...good,provenance:{...good.provenance,commitId:'ROOT'}},{...good,data:{value:{}}},{...good,data:{untrusted:true,value:[]}},{...good,reason:{hops:-1,score:1}},{...good,provenance:{...good.provenance,supersededBy:'old'}},{...good,citation:{path:'x'}},{...good,snippet:{untrusted:false,value:'unsafe'}},item('too-big','x'.repeat(12000))])assert.throws(()=>checkedRecall(envelope([bad]),'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
 assert.throws(()=>checkedRecall(envelope([good,good]),'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
 assert.deepEqual(checkedRecall(envelope([good]),'alpha').items,[good]);
});
test('regression A10: outer abort prevents further fanout and propagates to active reads',async()=>{
 const controller=new AbortController();let called=0,aborted=0;
 const promise=federatedRecall(req,catalog,async(_name,_body,signal)=>{called++;signal.addEventListener('abort',()=>aborted++);return new Promise(()=>{});},1000,controller.signal);
 await new Promise(r=>setTimeout(r,5));controller.abort();const result=await promise;
 assert.equal(called,FANOUT);assert.equal(aborted,FANOUT);assert.ok(result.groups.every(g=>g.status==='error'&&g.error.code==='REQUEST_ABORTED'));
 await assert.rejects(withDeadline(1000,async()=>{assert.fail('cancelled callback dispatched');},controller.signal),{code:'REQUEST_ABORTED'});
});
test('recall that may have hit the core seed cap is reported as possiblyTruncated',async()=>{
 const r=await federatedRecall({domains:['alpha','beta'],query:'fixture',max_tokens:3000},catalog,async name=>({...local(name),possiblyTruncated:name==='alpha',lexicalMatches:name==='alpha'?25:0,distinctLexicalMatches:name==='alpha'?25:0,lexicalSeedLimitReached:name==='alpha'}));
 assert.equal(r.possiblyTruncated,true);assert.equal(r.groups.find(g=>g.domain==='alpha').possiblyTruncated,true);assert.equal(r.groups.find(g=>g.domain==='beta').possiblyTruncated,false);assert.equal(r.complete,true);
 assert.throws(()=>checkedRecall({ok:true,domain:'alpha',result:{...local('alpha'),possiblyTruncated:undefined}},'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
});

test('regression A01: intermediate response can exceed global budget; smaller candidate survives final packing',async()=>{
 const large=item('a-large','x'.repeat(8400)),small=item('a-small','x'.repeat(3200)),b=item('b-large','x'.repeat(7300));
 assert.ok(Buffer.byteLength(JSON.stringify([large,small]))>12000);assert.ok(Buffer.byteLength(JSON.stringify([b,small]))<=12000);
 const result=await federatedRecall({domains:['beta','alpha'],query:'fixture',max_tokens:3000},catalog,async name=>checkedRecall({ok:true,domain:name,result:local(name,name==='beta'?[b]:[large,small])},name,3000));
 assert.deepEqual(result.groups.flatMap(g=>g.items.map(i=>i.elementId)),['b-large','a-small']);assert.equal(result.knownOmissions,1);assert.equal(result.complete,true);
});

test('regression: truncation metadata survives aggregation, including 20,000-row graph bounds',async()=>{
 const localResult={...local('alpha',[]),omittedCandidates:11000,possiblyTruncated:true,lexicalMatches:25,distinctLexicalMatches:25,lexicalSeedLimitReached:true};
 const value=checkedRecall({ok:true,domain:'alpha',result:localResult},'alpha');
 const result=await federatedRecall({domains:['alpha'],query:'fixture',max_tokens:3000},catalog,async()=>value);
 assert.equal(result.knownOmissions,11000);assert.equal(result.groups[0].lexicalMatches,25);assert.equal(result.groups[0].lexicalSeedLimitReached,true);assert.equal(result.seedLimit,24);assert.equal(result.possiblyTruncated,true);
 for(const invalid of [{...localResult,lexicalMatches:0},{...localResult,seedLimit:23},{...localResult,omittedCandidates:20001}])assert.throws(()=>checkedRecall({ok:true,domain:'alpha',result:invalid},'alpha'),{code:'BAD_DOMAIN_RESPONSE'});
});

test('F02: globally reserve memory capacity before packing concepts',async()=>{
 const concept={...item('concept'),kind:'concept'},decision=item('decision','x'.repeat(650));
 assert.ok(Buffer.byteLength(JSON.stringify([decision]))<=1024);assert.ok(Buffer.byteLength(JSON.stringify([concept,decision]))>1024);
 const r=await federatedRecall({domains:['alpha'],query:'fixture',max_tokens:256},catalog,async()=>checkedRecall({ok:true,domain:'alpha',result:local('alpha',[concept,decision])},'alpha',256));
 assert.deepEqual(r.groups[0].items,[decision]);assert.equal(r.knownOmissions,1);
});
test('F08: reject mismatched historical revision or time even with valid internal item schema',async()=>{
 const h=local('alpha');const request={domains:['alpha'],query:'fixture',max_tokens:3000};
 for(const [selector,reply] of [[{at_commit:'c'+'b'.repeat(64)},h],[{at_commit:h.graphCommitId},{...h,asOf:{commitId:'c'+'b'.repeat(64)}}],[{at_time_micros:1001},{...h,asOf:{time:'1970-01-01T00:00:00.001Z',timeMicros:1002}}]]){
  const result=await federatedRecall({...request,...selector},catalog,async()=>checkedRecall({ok:true,domain:'alpha',result:reply},'alpha'));
  assert.equal(result.complete,false);assert.equal(result.groups[0].error.code,'BAD_DOMAIN_RESPONSE');
 }
 const valid=await federatedRecall({...request,at_commit:h.graphCommitId.slice(0,12),at_time_micros:1001},catalog,async()=>checkedRecall({ok:true,domain:'alpha',result:{...h,asOf:{commitId:h.graphCommitId,time:'1970-01-01T00:00:00.001Z',timeMicros:1001}}},'alpha'));
 assert.equal(valid.complete,true);
});

test('F03: configured domain admission limit refuses an oversized wildcard before any graph request',async()=>{
 const {recallDomainLimit}=await import('../src/federated.ts');assert.equal(recallDomainLimit(),32);assert.equal(recallDomainLimit('2'),2);
 for(const value of ['0','33','4.5','unlimited'])assert.throws(()=>recallDomainLimit(value),{code:'RECALL_CONFIG'});
 await assert.rejects(federatedRecall(req,catalog,async()=>assert.fail('dispatch must not run'),1000,undefined,2),{code:'RECALL_DOMAIN_LIMIT'});
 const r=await federatedRecall({...req,domains:['alpha','beta']},catalog,async name=>local(name),1000,undefined,2);assert.equal(r.complete,true);
});
