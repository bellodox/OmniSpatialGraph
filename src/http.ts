// SPDX-License-Identifier: Apache-2.0
import { CloudError } from './errors.ts';
export const MAX_INPUT_BYTES=48*1024;
export const MAX_SNAPSHOT_BYTES=8*1024*1024;
export const MAX_RESULT_BYTES=128*1024;
export const byteLength=(s:string)=>new TextEncoder().encode(s).byteLength;
export const scopes=['osg:read','osg:write','osg:admin'] as const;
export type Scope=typeof scopes[number];
export const readOperations=['status','recall','history','diff','verify'] as const;
export const writeOperations=['remember','supersede'] as const;
export const adminOperations=['init','export','import'] as const;
export const graphOperations=[...readOperations,...writeOperations,...adminOperations] as const;
export const operations=[...graphOperations,'domains','create_domain'] as const;
export type GraphOperation=typeof graphOperations[number];
export const isGraphOperation=(s:string):s is GraphOperation=>(graphOperations as readonly string[]).includes(s);
export type Operation=typeof operations[number];
export const isOperation=(s:string):s is Operation=>(operations as readonly string[]).includes(s);
export function scopeFor(op:Operation):Scope {
  if (op==='domains'||(readOperations as readonly string[]).includes(op)) return 'osg:read';
  if ((writeOperations as readonly string[]).includes(op)) return 'osg:write';
  return 'osg:admin';
}
export function parseScopes(value:string|undefined):Set<string> { return new Set((value??'').trim().split(/\s+/).filter(Boolean)); }
export function requireScope(actual:Set<string>,scope:Scope) {
  if(!actual.has(scope)) throw new CloudError('INSUFFICIENT_SCOPE',`Required scope: ${scope}`,403);
}
export function json(data:unknown,status=200,extra:HeadersInit={}):Response {
  const headers=new Headers(extra); headers.set('content-type','application/json; charset=utf-8');
  headers.set('cache-control','no-store'); headers.set('x-content-type-options','nosniff');
  return new Response(JSON.stringify(data),{status,headers});
}
export const BODY_DEADLINE_MS=10_000;
export function requireActiveRequest(signal?:AbortSignal){if(signal?.aborted)throw new CloudError('REQUEST_ABORTED','Request was cancelled.',408);}
export async function boundedBytes(request:Request,limit=MAX_INPUT_BYTES,deadlineMs=BODY_DEADLINE_MS):Promise<Uint8Array> {
  const declared=request.headers.get('content-length');
  if(declared!==null && (!/^\d+$/.test(declared)||Number(declared)>limit)) throw new CloudError('BODY_LIMIT','Request body exceeds limit.',413);
  if(request.headers.get('content-encoding') && request.headers.get('content-encoding')!=='identity') throw new CloudError('ENCODING','Compressed requests are not supported.',415);
  if(request.signal.aborted)throw new CloudError('REQUEST_ABORTED','Request was cancelled.',408);
  if(!request.body) return new Uint8Array();
  const reader=request.body.getReader(), chunks:Uint8Array[]=[]; let size=0;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let abort:()=>void=()=>{};
  const interrupted=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>reject(new CloudError('BODY_TIMEOUT','Request body deadline exceeded.',408)),deadlineMs);
    abort=()=>reject(new CloudError('REQUEST_ABORTED','Request was cancelled.',408));
    request.signal.addEventListener('abort',abort,{once:true});
    if(request.signal.aborted)abort();
  });
  try {
    while(true){
      const {done,value}=await Promise.race([reader.read(),interrupted]);
      if(done)break;
      size+=value.byteLength;
      if(size>limit)throw new CloudError('BODY_LIMIT','Request body exceeds limit.',413);
      chunks.push(value);
    }
  }catch(error){
    // Do not await upstream cancellation: a stalled sender must not hold the caller.
    void reader.cancel().catch(()=>{});
    throw error;
  }finally{
    if(timer!==undefined)clearTimeout(timer);
    request.signal.removeEventListener('abort',abort);
    reader.releaseLock();
  }
  const out=new Uint8Array(size);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.byteLength;}return out;
}
export async function readJson(request:Request,limit=MAX_INPUT_BYTES):Promise<unknown> {
  if(request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()!=='application/json') throw new CloudError('CONTENT_TYPE','Use application/json.',415);
  const bytes=await boundedBytes(request,limit);
  try{return JSON.parse(new TextDecoder("utf-8",{fatal:true,ignoreBOM:false}).decode(bytes));}catch{throw new CloudError('INVALID_JSON','Malformed JSON.');}
}
