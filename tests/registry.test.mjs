// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DomainRegistry} from '../src/registry.ts';
import {SQLiteGraphPort} from '../packages/storage-cloudflare/src/index.ts';
import {sqliteDriver} from './sqlite-driver.mjs';
import {scopeFor,requireScope} from '../src/http.ts';
import {CloudError} from '../src/errors.ts';
test('empty discovery is pure; reserve, create and retry are persistent and idempotent',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'osg-registry-')),file=join(dir,'registry.sqlite');let db=sqliteDriver(file);
 const graph=sqliteDriver();try{
  let registry=new DomainRegistry(db);assert.deepEqual(registry.list(),[]);assert.equal(db.exec("SELECT name FROM sqlite_master WHERE type='table'").length,0);
  let attempts=0;const init=async()=>{attempts++;new SQLiteGraphPort(graph,true);};
  await assert.rejects(registry.create('research','Technical research',async()=>{await init();throw Error('lost acknowledgement');}));
  assert.equal(registry.list()[0].state,'initializing');assert.equal(await new SQLiteGraphPort(graph,false).head('main'),'ROOT');
  db.close();db=sqliteDriver(file);registry=new DomainRegistry(db);
  const ready=await registry.create('research','Technical research',init,async()=>{});assert.equal(ready.state,'ready');assert.equal(attempts,2);
  assert.deepEqual(await registry.create('research','Technical research',init,async()=>{}),ready);assert.equal(attempts,2);
  await assert.rejects(registry.create('research','Different',init,async()=>{}),{code:'DOMAIN_CONFLICT'});
  assert.deepEqual(registry.list(),[ready]);
 }finally{db.close();graph.close();rmSync(dir,{recursive:true,force:true});}
});
test('concurrent identical creation and conflict do not overwrite reservation',async()=>{
 const db=sqliteDriver();try{const registry=new DomainRegistry(db);let release;const barrier=new Promise(r=>release=r);
  const first=registry.create('a','desc',()=>barrier,async()=>{});const second=registry.create('a','desc',async()=>{},async()=>{});
  await assert.rejects(registry.create('a','other',async()=>{},async()=>{}),{code:'DOMAIN_CONFLICT'});release();assert.deepEqual(await first,await second);assert.equal(registry.list().length,1);
 }finally{db.close();}
});
test('registry capacity includes pending records and retries remain permitted',async()=>{
 const db=sqliteDriver();try{const registry=new DomainRegistry(db);for(let i=0;i<32;i++)registry.reserve('d'+i,'');assert.equal(registry.list().length,32);
 await assert.rejects(registry.create('overflow','',async()=>{},async()=>{}),{code:'DOMAIN_LIMIT'});assert.equal((await registry.create('d0','',async()=>{},async()=>{})).state,'ready');
 for(const name of ['*','A','a/b',''])assert.throws(()=>registry.reserve(name,''));assert.throws(()=>registry.reserve('d0','\n'));
 }finally{db.close();}
});
test('catalogue read and domain creation have independent scopes',()=>{
 assert.equal(scopeFor('domains'),'osg:read');assert.equal(scopeFor('create_domain'),'osg:admin');
 assert.throws(()=>requireScope(new Set(['osg:read','osg:write']),scopeFor('create_domain')),{code:'INSUFFICIENT_SCOPE'});
 assert.throws(()=>requireScope(new Set(['osg:admin']),scopeFor('domains')),{code:'INSUFFICIENT_SCOPE'});
});

test('regression F02: ordinary direct and federated operations reject pending and unknown domains before binding lookup',async()=>{
 const {forwardReadyDomain}=await import('../src/domains.ts');
 const {federatedRecall}=await import('../src/federated.ts');
 const db=sqliteDriver(),graph=sqliteDriver();try{
  const registry=new DomainRegistry(db);const init=async()=>{new SQLiteGraphPort(graph,true);};
  await assert.rejects(registry.create('research','test',async()=>{await init();throw Error('ack lost');}));
  // Graph physically exists but its catalogue readiness is not confirmed.
  assert.equal(await new SQLiteGraphPort(graph,false).head('main'),'ROOT');
  let dispatches=0;
  const binding={getByName(name){dispatches++;assert.equal(name,'research');return {async fetch(){return Response.json({head:await new SQLiteGraphPort(graph,false).head('main')});}};}};
  const call=(domain,op)=>forwardReadyDomain(binding,{domain,body:{}},op,'agent:cloud:test',registry.list());
  for(const op of ['status','history','diff','verify','remember','supersede','export']){
   assert.throws(()=>call('research',op),{code:'DOMAIN_INITIALIZING',httpStatus:409});
   assert.throws(()=>call('missing',op),{code:'UNKNOWN_DOMAIN',httpStatus:404});
  }
  const pending=await federatedRecall({domains:['research','missing'],query:'test',max_tokens:256},registry.list(),async()=>{assert.fail('must not dispatch');});
  assert.deepEqual(pending.groups.map(g=>g.error.code),['DOMAIN_INITIALIZING','UNKNOWN_DOMAIN']);assert.equal(dispatches,0);
  await registry.create('research','test',init,async()=>{});
  assert.equal((await (await call('research','status')).json()).head,'ROOT');assert.equal(dispatches,1);
  const ready=await federatedRecall({domains:['research'],query:'test',max_tokens:256},registry.list(),async()=>({graphCommitId:'ROOT',items:[],omittedCandidates:0,possiblyTruncated:false,lexicalMatches:0,distinctLexicalMatches:0,lexicalSeedLimitReached:false,seedLimit:24}));
  assert.equal(ready.complete,true);
 }finally{db.close();graph.close();}
});

test('a ready domain is rechecked read-only on identical retry and never reinitialized',async()=>{
 const db=sqliteDriver();try{const registry=new DomainRegistry(db);let inits=0,checks=0;
  await registry.create('research','',async()=>{inits++;},async()=>{checks++;});assert.deepEqual([inits,checks],[1,0]);
  await registry.create('research','',async()=>{inits++;},async()=>{checks++;});assert.deepEqual([inits,checks],[1,1]);
  await assert.rejects(registry.create('research','',async()=>{inits++;},async()=>{throw new CloudError('DOMAIN_GRAPH_UNAVAILABLE','x',503);}),{code:'DOMAIN_GRAPH_UNAVAILABLE'});assert.equal(inits,1);
 }finally{db.close();}
});
