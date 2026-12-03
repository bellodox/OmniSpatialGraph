#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Small REST client: tokens via environment only; no automatic mutations.
import {readFile} from 'node:fs/promises';
import {stdin} from 'node:process';
import {pathToFileURL} from 'node:url';
export function configuration(){
 const url=new URL(process.env.OSG_CLOUD_URL??'');
 if((url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('OSG_CLOUD_URL must be an HTTPS origin (HTTP loopback allowed for local tests).');
 const token=process.env.OSG_CLOUD_TOKEN;if(!token)throw Error('Set OSG_CLOUD_TOKEN in the environment.');return {url,token};
}
const allowed=new Set(['domains','create_domain','status','recall','history','diff','verify','remember','supersede','export']);
export async function call(op,body={}){
 if(!allowed.has(op))throw Error('Unknown operation.');const {url,token}=configuration();
 if(body===null||typeof body!=='object'||Array.isArray(body))throw Error('Arguments must be an object.');
 const catalogue=op==='domains'||op==='create_domain';
 const domain=body.domain??process.env.OSG_CLOUD_DOMAIN;
 if(op==='recall'){
   if(body.domain!==undefined)throw Error('Recall requires domains, not domain.');
   body={...body,domains:body.domains??(domain?[domain]:undefined)};
 }else if(!catalogue){
   if(typeof domain!=='string'||!(/^[a-z0-9][a-z0-9._-]{0,63}$/).test(domain))throw Error('Specify a domain in JSON or OSG_CLOUD_DOMAIN.');
   body={...body,domain};
 }

 const r=await fetch(new URL(`/api/v1/${op}`,url),{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(60000)});
 const result=await r.json();if(op==='recall'&&result.result?.groups&&result.ok===false)return result.result;if(!r.ok||result.ok!==true)throw Error(`${r.status} ${result?.error?.code??'FAIL'}: ${result?.error?.message??'Operation failed.'}`);if(!catalogue&&op!=='recall'&&result.domain!==domain)throw Error('Response domain mismatch.');return op==='export'?{...result.result,domain:result.domain}:result.result;
}
async function main(){
 const [op,file]=process.argv.slice(2);if(!op||op==='--help'){console.log('Usage: node client/osg-cloud.mjs <operation> [args.json | -]\nSet OSG_CLOUD_URL and OSG_CLOUD_TOKEN. Use domains/create_domain for catalogue operations. Set OSG_CLOUD_DOMAIN or include domain in JSON for graph operations; recall accepts domains (array or *). Writes require explicit JSON.');return;}
 let body={};if(file==='-'){const chunks=[];for await(const c of stdin)chunks.push(c);body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}else if(file){body=JSON.parse(await readFile(file,'utf8'));}
 const result=await call(op,body);console.log(JSON.stringify(result,null,2));if(op==='recall'&&result.complete!==true)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
