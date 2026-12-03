// SPDX-License-Identifier: Apache-2.0
// Local aggregation only; no graph I/O, JWT, MCP or Cloudflare CPU measurement.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.argv[2];
const {federatedRecall,checkedRecall}=await import(root?pathToFileURL(resolve(root,'src/federated.ts')).href:new URL('../src/federated.ts',import.meta.url).href);
const items=Array.from({length:58},(_,i)=>({elementId:`agent:episode:benchmark-${i}`,kind:'episode',provenance:{status:'hypothesis',actor:'fixture',commitId:'c'+'1'.repeat(64),observedAt:null},reason:{hops:0,score:1},citation:null,data:{untrusted:true,value:{task:'fixture',padding:'x'.repeat(1200)}}}));
assert.ok(Buffer.byteLength(JSON.stringify(items))<=96*1024);
console.log(JSON.stringify({node:process.version,target:root??'current',scope:'local parse, validate and aggregate; not Worker CPU'}));
for(const n of [1,4,8,16,32]){
  const names=Array.from({length:n},(_,i)=>'d'+i);
  const catalog=names.map(name=>({name,description:'',created_at:0,state:'ready'}));
  const raw=new Map(names.map(name=>[name,JSON.stringify({ok:true,domain:name,result:{graphCommitId:'c'+'1'.repeat(64),items,omittedCandidates:0,possiblyTruncated:true,lexicalMatches:58,distinctLexicalMatches:58,lexicalSeedLimitReached:true,seedLimit:24}})]));
  const run=()=>federatedRecall({domains:names,query:'fixture',max_tokens:3000},catalog,async name=>checkedRecall(JSON.parse(raw.get(name)),name,3000));
  await run();const samples=[];let result;
  for(let i=0;i<5;i++){const start=process.cpuUsage(),wall=performance.now();result=await run();const c=process.cpuUsage(start);samples.push({cpuMs:(c.user+c.system)/1000,wallMs:performance.now()-wall});}
  assert.equal(result.complete,true);const cpu=samples.map(x=>x.cpuMs).sort((a,b)=>a-b);
  console.log(JSON.stringify({domains:n,transportBytes:[...raw.values()].reduce((s,x)=>s+Buffer.byteLength(x),0),returned:result.itemCount,medianCpuMs:cpu[2],samples}));
}
