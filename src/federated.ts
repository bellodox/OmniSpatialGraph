// SPDX-License-Identifier: Apache-2.0
import { CloudError,fault } from './errors.ts';
import { requireDomain,requireReadyDomain,resolveSelection,type DomainRecord } from './domains.ts';
import { byteLength,MAX_RESULT_BYTES } from './http.ts';
export const FANOUT=4;
export const RECALL_DEADLINE_MS=15_000;
type Item=Record<string,unknown> & {elementId:string;provenance:Record<string,unknown>};
type LocalRecall={graphCommitId:string;items:Item[];omittedCandidates:number;asOf?:unknown};
type Failure={domain:string;status:'error';error:{code:string;message:string}};
type Success={domain:string;status:'ok';graphCommitId:string;items:Item[];omittedCandidates:number;asOf?:unknown};
type Group=Success|Failure;
export type RecallRequest={domains:string[]|'*';query?:string;entity?:string;max_tokens:number;at_commit?:string;at_time_micros?:number};
export function readSelection(input:RecallRequest,catalog:DomainRecord[]){
  const selection=resolveSelection(input.domains);
  if(input.at_commit!==undefined&&(selection==='*'||selection.length!==1))throw new CloudError('INVALID_INPUT','at_commit requires exactly one explicitly selected domain.');
  const byName=new Map(catalog.map(entry=>[requireDomain(entry.name),entry]));
  const names=selection==='*'?[...byName.keys()].sort():selection;
  return {names,byName};
}
export async function withDeadline<T>(ms:number,fn:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  try{return await Promise.race([Promise.resolve().then(()=>fn(controller.signal)),new Promise<never>((_,reject)=>{timer=setTimeout(()=>{reject(new CloudError('DOMAIN_TIMEOUT','Domain request deadline exceeded.',504));controller.abort();},ms);})]);}
  finally{if(timer!==undefined)clearTimeout(timer);}
}
export function checkedRecall(value:unknown,domain:string):LocalRecall{
  if(!value||typeof value!=='object')throw new CloudError('BAD_DOMAIN_RESPONSE','Invalid domain recall response.',502);
  const x=value as {ok?:unknown;domain?:unknown;result?:LocalRecall};const r=x.result;
  if(x.ok!==true||x.domain!==domain||!r||typeof r.graphCommitId!=='string'||! /^(ROOT|c[0-9a-f]{64})$/.test(r.graphCommitId)||!Array.isArray(r.items)||!Number.isSafeInteger(r.omittedCandidates)||r.omittedCandidates<0||r.items.some(i=>!i||typeof i.elementId!=='string'||!i.provenance||typeof i.provenance!=='object'))throw new CloudError('BAD_DOMAIN_RESPONSE','Invalid domain recall response.',502);
  return r;
}
// Global item budget covers serialized returned items, including separators. The
// bounded status/revision manifest is separate metadata; tokens are estimates.
export async function federatedRecall(input:RecallRequest,catalog:DomainRecord[],fetchLocal:(name:string,body:Omit<RecallRequest,'domains'>,signal:AbortSignal)=>Promise<LocalRecall>,deadlineMs=RECALL_DEADLINE_MS){
  const {names,byName}=readSelection(input,catalog);
  const groups:Group[]=names.map(domain=>({domain,status:'error',error:{code:'DOMAIN_TIMEOUT',message:'Domain not queried before deadline.'}}));
  const candidates:Item[][]=names.map(()=>[]);
  const {domains:_,...body}=input;
  // Do not divide the final budget by domain count: any one domain may contain
  // the only relevant item. The global packer applies the shared budget once.
  const localBudget=input.max_tokens;
  // One deadline for the entire fanout; do not launch more work after it expires.
  const deadline=Date.now()+deadlineMs;
  let cursor=0;
  const worker=async()=>{
    while(cursor<names.length){
      const i=cursor++,domain=names[i],entry=byName.get(domain);
      try{requireReadyDomain(domain,entry);}catch(error){groups[i]={domain,status:'error',error:fault(error).error};continue;}
      const remaining=deadline-Date.now();if(remaining<=0)continue;
      try{
        const result=await withDeadline(remaining,signal=>fetchLocal(domain,{...body,max_tokens:localBudget},signal));
        groups[i]={domain,status:'ok',graphCommitId:result.graphCommitId,items:[],omittedCandidates:result.omittedCandidates,...(result.asOf!==undefined?{asOf:result.asOf}:{})};
        candidates[i]=result.items;
      }catch(error){groups[i]={domain,status:'error',error:fault(error).error};}
    }
  };
  await Promise.all(Array.from({length:Math.min(FANOUT,names.length)},worker));
  // Interleave local ranks without comparing domain-relative relevance scores.
  // Preserve domain order, item rank, and independent revision identities.
  let used=2,count=0;
  for(let rank=0;rank<Math.max(0,...candidates.map(x=>x.length));rank++)for(let i=0;i<groups.length;i++){
    const group=groups[i],item=candidates[i][rank];if(group.status!=='ok'||!item)continue;
    const cost=byteLength(JSON.stringify(item))+(count?1:0);
    if(used+cost>input.max_tokens*4){group.omittedCandidates++;continue;}
    group.items.push(item);used+=cost;count++;
  }
  const result={groups,complete:groups.every(g=>g.status==='ok'),exhaustive:false,atomicSnapshot:false,maxTokens:input.max_tokens,estimatedItemTokens:Math.ceil(used/4),itemCount:count,ranking:'round-robin-local-rank',budgetScope:'items-only; status and revision metadata excluded'};
  if(byteLength(JSON.stringify(result))>MAX_RESULT_BYTES)throw new CloudError('RESULT_LIMIT','Federated response exceeds limit.',413);
  return result;
}
