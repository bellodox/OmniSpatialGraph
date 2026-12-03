// SPDX-License-Identifier: Apache-2.0
import { CloudError } from './errors.ts';
import { requireActiveRequest } from './http.ts';
export const DOMAIN_PATTERN=/^[a-z0-9][a-z0-9._-]{0,63}$/;
export const MAX_DOMAINS=32;
export const REGISTRY_NAME='registry'; // separate Durable Object class/namespace
export type DomainSelection=string[]|'*';
export type DomainRecord={name:string;description:string;created_at:number;state:'initializing'|'ready'};
export function checkedCatalogue(value:unknown):DomainRecord[]{
  const fail=()=>new CloudError('REGISTRY_UNAVAILABLE','Invalid domain catalogue; stop and investigate.',503);
  if(!Array.isArray(value)||value.length>MAX_DOMAINS)throw fail();
  const names=new Set<string>();
  for(const entry of value){
    if(!entry||typeof entry!=='object'||Array.isArray(entry)||typeof entry.name!=='string'||!DOMAIN_PATTERN.test(entry.name)||names.has(entry.name)||typeof entry.description!=='string'||entry.description.length>240||entry.description!==entry.description.trim()||/[\u0000-\u001f\u007f]/.test(entry.description)||!Number.isSafeInteger(entry.created_at)||entry.created_at<0||!['initializing','ready'].includes(entry.state))throw fail();
    names.add(entry.name);
  }
  return value;
}
export interface NamedBinding {getByName(name:string):{fetch(request:Request):Promise<Response>}}
export function requireDomain(value:unknown):string{
  if(typeof value!=='string'||!DOMAIN_PATTERN.test(value))throw new CloudError('INVALID_DOMAIN','An explicit canonical domain name is required.',400);
  return value;
}
export function resolveDomain(input:unknown){
  if(input===null||typeof input!=='object'||Array.isArray(input))throw new CloudError('INVALID_INPUT','Arguments must be an object.');
  const {domain,...body}=input as Record<string,unknown>;
  return {domain:requireDomain(domain),body};
}
export function resolveSelection(value:unknown):DomainSelection{
  if(value==='*')return value;
  if(!Array.isArray(value)||!value.length||value.length>MAX_DOMAINS)throw new CloudError('INVALID_DOMAIN','Supply a nonempty array of at most 32 distinct domain names, or "*".');
  const names=value.map(requireDomain);
  if(new Set(names).size!==names.length)throw new CloudError('INVALID_DOMAIN','Duplicate domain names are not allowed.');
  return names;
}
export async function forwardDomain(binding:NamedBinding,route:ReturnType<typeof resolveDomain>,operation:string,actor:string,signal?:AbortSignal):Promise<Response>{
  requireActiveRequest(signal);
  return binding.getByName(route.domain).fetch(new Request(`https://osg.internal/${operation}`,{
    method:'POST',headers:{'content-type':'application/json','x-osg-actor':actor},body:JSON.stringify(route.body),signal
  }));
}
export function forwardRegistry(binding:NamedBinding,operation:'domains'|'create_domain',body:unknown,actor:string,signal?:AbortSignal){
  requireActiveRequest(signal);
  return binding.getByName(REGISTRY_NAME).fetch(new Request(`https://osg.internal/${operation}`,{
    method:'POST',headers:{'content-type':'application/json','x-osg-actor':actor},body:JSON.stringify(body),signal
  }));
}

// One readiness rule for direct and federated operations. Only private provisioning
// may call forwardDomain without this check; ready records never regress in this MVP.
export function requireReadyDomain(name:string,entry:DomainRecord|undefined):void{
  requireDomain(name);
  if(!entry||entry.name!==name)throw new CloudError('UNKNOWN_DOMAIN','Domain is not registered.',404);
  if(entry.state!=='ready')throw new CloudError('DOMAIN_INITIALIZING','Retry the original domain creation before querying.',409);
}
export function forwardReadyDomain(binding:NamedBinding,route:ReturnType<typeof resolveDomain>,operation:string,actor:string,catalog:DomainRecord[],signal?:AbortSignal):Promise<Response>{
  requireReadyDomain(route.domain,catalog.find(entry=>entry.name===route.domain));
  return forwardDomain(binding,route,operation,actor,signal);
}
