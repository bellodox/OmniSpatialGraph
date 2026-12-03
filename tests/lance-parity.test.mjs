// SPDX-License-Identifier: Apache-2.0
// Actual upstream LanceDB cross-adapter tests. Run npm run test:legacy to build the retained storage boundary first.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {sourceRoot} from '../scripts/source-layout.mjs';
const root=sourceRoot(new URL('../scripts/source-layout.mjs',import.meta.url));
const {openStore}=await import(pathToFileURL(join(root,'dist/storage-lance/src/index.js')).href);
const {remember}=await import(pathToFileURL(join(root,'dist/core/src/memory.js')).href);
const {verify,snapshot,commit}=await import(pathToFileURL(join(root,'dist/core/src/graph.js')).href);
import {SQLiteGraphPort,rootRow} from '../packages/storage-cloudflare/src/index.ts';
import {sqliteDriver} from './sqlite-driver.mjs';
const ordered=rows=>[...rows].sort((a,b)=>a.row_key.localeCompare(b.row_key));
test('actual LanceDB -> SQLite -> new LanceDB, preserving original committed hashes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'osg-cloud-parity-'));const sqlite=sqliteDriver();let source,target;try{
  source=await openStore(join(dir,'source'),true);const one=await remember(source,'parity first','initial value','synthetic',[]);await remember(source,'parity correction','corrected value','synthetic',[],{supersedes:[one.episodeId]});
  const head=await source.head('main');const rows=await source.rows();verify(rows);const reachable=snapshot(rows,head).reachable;const selected=rows.filter(r=>r.row_type==='head'||reachable.has(r.commit_id));
  const cloud=new SQLiteGraphPort(sqlite,true);cloud.importEmpty(selected);verify(await cloud.rows());assert.equal(await cloud.head('main'),head);assert.deepEqual(ordered(await cloud.rows()),ordered(selected));
  target=await openStore(join(dir,'target'),true);let parent='ROOT';const commits=(await cloud.commitRows()).sort((a,b)=>a.generation-b.generation);for(const c of commits){assert.deepEqual(JSON.parse(c.parents),[parent]);assert.equal(await target.publish([...(await cloud.rowsOfCommits([c.commit_id])),c,{...rootRow(),head:c.commit_id}],parent),true);parent=c.commit_id;}
  assert.equal(await target.head('main'),head);verify(await target.rows());assert.deepEqual(ordered(await target.rows()),ordered(selected));
 }finally{source?.close?.();target?.close?.();sqlite.close();await rm(dir,{recursive:true,force:true});}
});
test('offline exporter resolves the actual checkout boundary and refuses overwrite',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'osg-export-'));let store;
 try{
  await mkdir(join(dir,'.osg'),{recursive:true});
  await writeFile(join(dir,'.osg/config.json'),JSON.stringify({schemaVersion:1,format:2,workspaceId:'synthetic-export-proof'}));
  store=await openStore(join(dir,'.osg/store'),true);
  await remember(store,'offline export fixture','use explicit source boundary','synthetic',[]);
  const head=await store.head('main');
  const output=join(dir,'snapshot.json');
  const run=()=>spawnSync(process.execPath,[join(root,'scripts/export-lance.mjs'),'--workspace',dir,'--out',output],{encoding:'utf8'});
  const exported=run();assert.equal(exported.status,0,exported.stderr);
  const bytes=await readFile(output);const value=JSON.parse(bytes);
  assert.equal(value.head,head);verify(value.rows);
  assert.notEqual(run().status,0);assert.deepEqual(await readFile(output),bytes);
  assert.equal(await store.head('main'),head);
 }finally{store?.close?.();await rm(dir,{recursive:true,force:true});}
});

test('actual adapters agree for custom and quoted fine kinds',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'osg-kind-parity-'));const sqlite=sqliteDriver();let local;
 try{
  local=await openStore(join(dir,'source'),true);const cloud=new SQLiteGraphPort(sqlite,true);
  const proposals=['custom-kind',"fine'kind"].map((kind,i)=>({element_id:`phys:object:fixture-${i}`,kind,op:'assert',status:'observed',src:null,dst:null,predicate:null,extent:null,props:{name:'fixture',tags:{material:'metal'}},source_hash:null,valid_from:1,valid_to:null,observed_at:1}));
  const result=await commit(local,proposals,'fixture');const rows=await local.rows();verify(rows);cloud.importEmpty(rows);verify(await cloud.rows());assert.equal(await cloud.head('main'),result.commitId);
  for(const kind of ['custom-kind',"fine'kind",'missing-kind'])assert.deepEqual(ordered(await local.rowsOfKind(kind)),ordered(await cloud.rowsOfKind(kind)));
 }finally{local?.close?.();sqlite.close();await rm(dir,{recursive:true,force:true});}
});
