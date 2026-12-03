// SPDX-License-Identifier: Apache-2.0
import { CloudError,fault } from './errors.ts';
import { requireDomain,requireReadyDomain,resolveSelection,checkedCatalogue,MAX_DOMAINS,type DomainRecord } from './domains.ts';
import { byteLength,MAX_RESULT_BYTES,requireActiveRequest } from './http.ts';
import { MAX_CANDIDATE_BYTES,MAX_CANDIDATE_ITEMS,CORE_SEED_LIMIT } from './recall.ts';
import { MAX_ROWS } from '../packages/storage-cloudflare/src/index.ts';
export const FANOUT=4;
export const RECALL_DEADLINE_MS=15_000;
export function recallDomainLimit(value?:string){
  if(value===undefined||value==='')return MAX_DOMAINS;
  const n=/^\d+$/.test(value)?Number(value):NaN;
  if(!Number.isSafeInteger(n)||n<1||n>MAX_DOMAINS)throw new CloudError('RECALL_CONFIG','OSG_MAX_RECALL_DOMAINS must be an integer from 1 to 32.',503);
  return n;
}
type Item=Record<string,unknown> & {elementId:string;provenance:Record<string,unknown>};
type LocalRecall={graphCommitId:string;items:Item[];omittedCandidates:number;possiblyTruncated:boolean;lexicalMatches:number;distinctLexicalMatches:number;lexicalSeedLimitReached:boolean;asOf?:unknown};
type Failure={domain:string;status:'error';error:{code:string;message:string}};
type Success={domain:string;status:'ok';graphCommitId:string;items:Item[];omittedCandidates:number;possiblyTruncated:boolean;lexicalMatches:number;distinctLexicalMatches:number;lexicalSeedLimitReached:boolean;asOf?:unknown};
type Group=Success|Failure;
export type RecallRequest={domains:string[]|'*';query?:string;entity?:string;max_tokens:number;at_commit?:string;at_time_micros?:number};
export function readSelection(input:RecallRequest,catalog:DomainRecord[]){
  const selection=resolveSelection(input.domains);
  if(input.at_commit!==undefined&&(selection==='*'||selection.length!==1))throw new CloudError('INVALID_INPUT','at_commit requires exactly one explicitly selected domain.');
  const byName=new Map(checkedCatalogue(catalog).map(entry=>[requireDomain(entry.name),entry]));
  const names=selection==='*'?[...byName.keys()].sort():selection;
  return {names,byName};
}
export async function withDeadline<T>(ms:number,fn:(signal:AbortSignal)=>Promise<T>,parent?:AbortSignal):Promise<T>{
  requireActiveRequest(parent);
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  let onAbort:()=>void=()=>{};
  const interrupted=new Promise<never>((_,reject)=>{
    onAbort=()=>{reject(new CloudError('REQUEST_ABORTED','Request was cancelled.',408));controller.abort();};
    timer=setTimeout(()=>{reject(new CloudError('DOMAIN_TIMEOUT','Domain request deadline exceeded.',504));controller.abort();},ms);
    parent?.addEventListener('abort',onAbort,{once:true});
    if(parent?.aborted)onAbort();
  });
  try{return await Promise.race([Promise.resolve().then(()=>{requireActiveRequest(controller.signal);return fn(controller.signal);}),interrupted]);}
  finally{if(timer!==undefined)clearTimeout(timer);parent?.removeEventListener('abort',onAbort);}
}
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const text=(value:unknown):value is string=>typeof value==='string'&&value.length>0;
const nullableText=(value:unknown)=>value===null||typeof value==='string';
const commitId=(value:unknown)=>typeof value==='string'&&/^c[0-9a-f]{64}$/.test(value);
const timestamp=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
const nonnegative=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const untrustedObject=(value:unknown)=>object(value)&&value.untrusted===true&&object(value.value);
function validItem(value:unknown):value is Item{
  if(!object(value)||!text(value.elementId)||!text(value.kind)||!object(value.provenance)||!object(value.reason)||!untrustedObject(value.data))return false;
  const p=value.provenance,r=value.reason;
  if((typeof p.status!=='string'||!['observed','hypothesis','approved','policy'].includes(p.status))||!nullableText(p.actor)||!commitId(p.commitId)||!(p.observedAt===null||timestamp(p.observedAt))||p.supersededBy!==undefined)return false;
  if(p.newerOnSameEntity!==undefined&&(!Array.isArray(p.newerOnSameEntity)||!p.newerOnSameEntity.every(text)))return false;
  if(p.anchors!==undefined&&(typeof p.anchors!=='string'||!['ok','changed','missing'].includes(p.anchors)))return false;
  if(p.git!==undefined&&(!object(p.git)||!nullableText(p.git.branch)||!nullableText(p.git.revision)||typeof p.git.otherBranch!=='boolean'))return false;
  if(!nonnegative(r.hops)||typeof r.score!=='number'||!Number.isFinite(r.score)||r.score<0||(r.via!==undefined&&!text(r.via))||(r.edge!==undefined&&!nullableText(r.edge))||(r.seed!==undefined&&(typeof r.seed!=='string'||!['keyword','meaning','both'].includes(r.seed))))return false;
  const citation=value.citation;
  if(citation!==null&&(!object(citation)||!text(citation.path)||!Number.isSafeInteger(citation.startLine)||!Number.isSafeInteger(citation.endLine)||Number(citation.endLine)<Number(citation.startLine)||!nullableText(citation.sourceHash)||typeof citation.stale!=='boolean'))return false;
  if(value.snippet!==undefined&&(!object(value.snippet)||value.snippet.untrusted!==true||typeof value.snippet.value!=='string'))return false;
  return true;
}
// Internal, request-owned parsed responses only. Retain lengths until the packer consumes them.
const measured = new WeakMap<object,number[]>();
const itemBytes=(item:Item)=>byteLength(JSON.stringify(item));
function validateSelector(result:LocalRecall, request:Pick<RecallRequest,'at_commit'|'at_time_micros'>){
  const fail=()=>new CloudError('BAD_DOMAIN_RESPONSE','Domain recall did not match the requested historical selector.',502);
  const asOf=object(result.asOf)?result.asOf:undefined;
  if(request.at_commit!==undefined){if(!result.graphCommitId.startsWith(request.at_commit)||asOf?.commitId!==result.graphCommitId)throw fail();}
  else if(asOf?.commitId!==undefined)throw fail();
  if(request.at_time_micros!==undefined){if(asOf?.timeMicros!==request.at_time_micros||asOf?.time!==new Date(request.at_time_micros/1000).toISOString())throw fail();}
  else if(asOf?.time!==undefined||asOf?.timeMicros!==undefined)throw fail();
}
export function checkedRecall(value:unknown,domain:string,maxTokens=3000):LocalRecall{
  const fail=()=>new CloudError('BAD_DOMAIN_RESPONSE','Invalid domain recall response.',502);
  if(!object(value)||value.ok!==true||value.domain!==domain||!object(value.result))throw fail();
  const r=value.result;
  if(!(r.graphCommitId==='ROOT'||commitId(r.graphCommitId))||!Array.isArray(r.items)||r.items.length>MAX_CANDIDATE_ITEMS||!nonnegative(r.omittedCandidates)||typeof r.possiblyTruncated!=='boolean'||Number(r.omittedCandidates)>MAX_ROWS||r.items.some(i=>!validItem(i)))throw fail();
  if(!nonnegative(r.lexicalMatches)||Number(r.lexicalMatches)>MAX_ROWS||!nonnegative(r.distinctLexicalMatches)||Number(r.distinctLexicalMatches)>Number(r.lexicalMatches)||r.lexicalSeedLimitReached!==(Number(r.distinctLexicalMatches)>=CORE_SEED_LIMIT)||r.seedLimit!==CORE_SEED_LIMIT||r.possiblyTruncated!==(r.lexicalSeedLimitReached||Number(r.omittedCandidates)>0))throw fail();
  const sizes=r.items.map(itemBytes);
  if(r.graphCommitId==='ROOT'&&r.items.length||new Set(r.items.map(i=>i.elementId)).size!==r.items.length||sizes.reduce((sum,n)=>sum+n,2+Math.max(0,sizes.length-1))>MAX_CANDIDATE_BYTES||sizes.some(n=>n>maxTokens*4-2))throw fail();
  if(r.asOf!==undefined&&(!object(r.asOf)||(r.asOf.commitId!==undefined&&r.asOf.commitId!==r.graphCommitId)||(r.asOf.time!==undefined&&(!timestamp(r.asOf.time)||!Number.isSafeInteger(r.asOf.timeMicros)||r.asOf.time!==new Date(Number(r.asOf.timeMicros)/1000).toISOString()))||(r.asOf.time===undefined&&r.asOf.timeMicros!==undefined)))throw fail();
  measured.set(r,sizes);
  return r as unknown as LocalRecall;
}
// Global item budget covers serialized returned items, including separators. The
// bounded status/revision manifest is separate metadata; tokens are estimates.
export async function federatedRecall(input:RecallRequest,catalog:DomainRecord[],fetchLocal:(name:string,body:Omit<RecallRequest,'domains'>,signal:AbortSignal)=>Promise<LocalRecall>,deadlineMs=RECALL_DEADLINE_MS,parent?:AbortSignal,maxDomains=MAX_DOMAINS){
  requireActiveRequest(parent);
  const {names,byName}=readSelection(input,catalog);
  if(names.length>maxDomains)throw new CloudError('RECALL_DOMAIN_LIMIT','Selected domain count exceeds the configured recall limit; split the query explicitly.',413);
  const groups:Group[]=names.map(domain=>({domain,status:'error',error:{code:'DOMAIN_TIMEOUT',message:'Domain not queried before deadline.'}}));
  const candidates:Item[][]=names.map(()=>[]);
  const costs:number[][]=names.map(()=>[]);
  const {domains:_,...body}=input;
  // Each domain applies only the individual item bound and separate transport cap.
  // The global packer applies the cumulative final budget once.
  const localBudget=input.max_tokens;
  // One deadline for the entire fanout; do not launch more work after it expires.
  const deadline=Date.now()+deadlineMs;
  let cursor=0;
  const worker=async()=>{
    while(cursor<names.length){
      const i=cursor++,domain=names[i],entry=byName.get(domain);
      try{requireReadyDomain(domain,entry);}catch(error){groups[i]={domain,status:'error',error:fault(error).error};continue;}
      const remaining=deadline-Date.now();if(remaining<=0)continue;
      if(parent?.aborted){groups[i]={domain,status:'error',error:{code:'REQUEST_ABORTED',message:'Request was cancelled.'}};continue;}
      try{
        const result=await withDeadline(remaining,signal=>fetchLocal(domain,{...body,max_tokens:localBudget},signal),parent);
        validateSelector(result,body);
        groups[i]={domain,status:'ok',graphCommitId:result.graphCommitId,items:[],omittedCandidates:result.omittedCandidates,possiblyTruncated:result.possiblyTruncated,lexicalMatches:result.lexicalMatches,distinctLexicalMatches:result.distinctLexicalMatches,lexicalSeedLimitReached:result.lexicalSeedLimitReached,...(result.asOf!==undefined?{asOf:result.asOf}:{})};
        candidates[i]=result.items;
        costs[i]=measured.get(result)??result.items.map(itemBytes);measured.delete(result);
      }catch(error){groups[i]={domain,status:'error',error:fault(error).error};}
    }
  };
  await Promise.all(Array.from({length:Math.min(FANOUT,names.length)},worker));
  // Interleave local ranks without comparing domain-relative relevance scores.
  // Preserve domain order, item rank, and independent revision identities.
  let used=2,count=0,episodeBytes=0;
  const budget=input.max_tokens*4, reserve=Math.floor(budget*.45);
  const selected=groups.map(()=>new Set<number>());
  const maxRank=Math.max(0,...candidates.map(x=>x.length));
  const pack=(i:number,rank:number)=>{
    const group=groups[i],item=candidates[i][rank];if(group.status!=='ok'||!item||selected[i].has(rank))return;
    const cost=costs[i][rank]+(count?1:0);
    if(used+cost>budget)return;
    selected[i].add(rank);used+=cost;count++;
    if(item.kind==='episode')episodeBytes+=cost;
  };
  // Reserve capacity for remembered decisions, then fill once with all remaining candidates.
  for(let rank=0;rank<maxRank&&episodeBytes<reserve;rank++)for(let i=0;i<groups.length&&episodeBytes<reserve;i++)if(candidates[i][rank]?.kind==='episode')pack(i,rank);
  for(let rank=0;rank<maxRank;rank++)for(let i=0;i<groups.length;i++)pack(i,rank);
  for(let i=0;i<groups.length;i++){
    const group=groups[i];if(group.status!=='ok')continue;
    group.items=candidates[i].filter((_,rank)=>selected[i].has(rank));
    const omitted=candidates[i].length-group.items.length;
    group.omittedCandidates+=omitted;group.possiblyTruncated ||= omitted>0;
  }
  const result={groups,knownOmissions:groups.reduce((n,g)=>n+(g.status==='ok'?g.omittedCandidates:0),0),possiblyTruncated:groups.some(g=>g.status==='ok'&&g.possiblyTruncated),complete:groups.every(g=>g.status==='ok'),exhaustive:false,seedLimit:CORE_SEED_LIMIT,atomicSnapshot:false,maxTokens:input.max_tokens,estimatedItemTokens:Math.ceil(used/4),itemCount:count,ranking:'episode-reserved-round-robin-local-rank',budgetScope:'items-only; status and revision metadata excluded'};
  if(byteLength(JSON.stringify(result))>MAX_RESULT_BYTES)throw new CloudError('RESULT_LIMIT','Federated response exceeds limit.',413);
  return result;
}
