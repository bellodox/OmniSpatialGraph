// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSelection,resolveDomain,requireDomain,forwardDomain } from '../src/domains.ts';
import { SQLiteGraphPort,rootRow } from '../packages/storage-cloudflare/src/index.ts';
import { sqliteDriver } from './sqlite-driver.mjs';
test('domain selection is explicit and canonical; routing field is stripped',()=>{
 assert.deepEqual(resolveDomain({domain:'openspex',query:'test'}),{domain:'openspex',body:{query:'test'}});
 for(const body of [{},{domain:null},{domain:'OpenSpeX'},{domain:' openspex'},{domain:'openspex:spacexpanse'},{domain:['openspex']},{domain:'openspex/spacexpanse'},{domain:'*'}])assert.throws(()=>resolveDomain(body));
 assert.throws(()=>requireDomain(undefined),{code:'INVALID_DOMAIN'});
 for(const input of [null,[],1,'openspex'])assert.throws(()=>resolveDomain(input),{code:'INVALID_INPUT'});
});
test('recall selector supports one, several or all, rejects duplicates and invalid names',()=>{
 assert.deepEqual(resolveSelection(['a']),['a']);assert.deepEqual(resolveSelection(['b','a']),['b','a']);assert.equal(resolveSelection('*'),'*');
 for(const selection of [undefined,[],['a','a'],['*'],['A'],'a',Array.from({length:33},(_,i)=>'d'+i)])assert.throws(()=>resolveSelection(selection),{code:'INVALID_DOMAIN'});
});
test('every route reaches only its named binding and forwards no caller routing headers',async()=>{
 const calls=[];
 const binding={getByName(name){return {async fetch(req){calls.push({name,path:new URL(req.url).pathname,actor:req.headers.get('x-osg-actor'),domainHeader:req.headers.get('x-osg-domain'),body:await req.json()});return new Response('ok');}};}};
 for(const op of ['init','status','recall','history','diff','verify','remember','supersede','export'])await forwardDomain(binding,resolveDomain({domain:'openspex',example:op}),op,'agent:cloud:test');
 await forwardDomain(binding,resolveDomain({domain:'spacexpanse'}),'status','agent:cloud:test');
 assert.equal(calls.length,10);assert.ok(calls.slice(0,9).every(c=>c.name==='openspex'&&c.body.example===c.path.slice(1)&&c.actor==='agent:cloud:test'&&c.domainHeader===null));
 assert.equal(calls.at(-1).name,'spacexpanse');assert.deepEqual(calls.at(-1).body,{});
});
test('named routing selects isolated real SQLite graphs with independent provisioning, HEAD and rows',async()=>{
 const drivers=new Map();const cid='c'+'1'.repeat(64), entity='memory:concept:same-name';
 const blank=Object.fromEntries(Object.keys(rootRow()).map(k=>[k,null]));
 const batch=[{...blank,row_type:'elem',row_key:`${entity}@${cid}`,commit_id:cid,element_id:entity,kind:'concept',op:'assert',status:'hypothesis',props:'{"name":"Test"}',content_hash:'a'.repeat(64)}, {...blank,row_type:'commit',row_key:`commit:${cid}`,commit_id:cid,branch:'main',parents:'["ROOT"]',actor:'agent:test',delta_hash:'b'.repeat(64),generation:1,committed_at:1},{...rootRow(),head:cid}];
 const binding={getByName(name){if(!drivers.has(name))drivers.set(name,sqliteDriver());const driver=drivers.get(name);return {async fetch(req){const op=new URL(req.url).pathname.slice(1);const store=new SQLiteGraphPort(driver,op==='init');if(op==='remember')await store.publish(batch,'ROOT');return Response.json({head:await store.head('main'),rows:await store.rows()});}};}};
 const call=(domain,op)=>forwardDomain(binding,resolveDomain({domain}),op,'agent:cloud:test').then(r=>r.json());
 try{await call('openspex','init');await assert.rejects(call('spacexpanse','status'),{code:'NOT_INITIALIZED'});await call('spacexpanse','init');await call('openspex','remember');assert.equal((await call('openspex','status')).head,cid);assert.deepEqual(await call('spacexpanse','status'),{head:'ROOT',rows:[rootRow()]});await call('spacexpanse','remember');assert.equal((await call('spacexpanse','status')).head,cid);assert.equal(drivers.size,2);}finally{for(const driver of drivers.values())driver.close();}
});
test('registry boundary rejects duplicate, malformed and oversized catalogues before routing',async()=>{
 const {checkedCatalogue}=await import('../src/domains.ts');const good={name:'fixture',description:'test',created_at:0,state:'ready'};
 assert.deepEqual(checkedCatalogue([good]),[good]);assert.deepEqual(checkedCatalogue([]),[]);
 for(const value of [null,[good,good],[{...good,created_at:-1}],[{...good,description:' x '}],[{...good,state:'broken'}],Array.from({length:33},(_,i)=>({...good,name:'domain-'+i}))])assert.throws(()=>checkedCatalogue(value),{code:'REGISTRY_UNAVAILABLE'});
});
