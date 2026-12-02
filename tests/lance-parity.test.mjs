// SPDX-License-Identifier: Apache-2.0
// Optional actual upstream LanceDB cross-adapter test. Requires root npm ci and npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStore} from '../../dist/storage-lance/src/index.js';
import {remember} from '../../dist/core/src/memory.js';
import {verify,snapshot} from '../../dist/core/src/graph.js';
import {SQLiteGraphPort,rootRow} from '../src/storage.ts';
import {sqliteDriver} from './sqlite-driver.mjs';
const ordered=rows=>[...rows].sort((a,b)=>a.row_key.localeCompare(b.row_key));
test('actual LanceDB -> SQLite -> new LanceDB, preserving original committed hashes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'osg-cloud-parity-'));const sqlite=sqliteDriver();let source,target;try{
  source=await openStore(join(dir,'source'),true);const one=await remember(source,'parity first','initial value','synthetic',[]);await remember(source,'parity correction','corrected value','synthetic',[],{supersedes:[one.episodeId]});
  const head=await source.head('main');const rows=await source.rows();verify(rows);const reachable=snapshot(rows,head).reachable;const selected=rows.filter(r=>r.row_type==='head'||reachable.has(r.commit_id));
  const cloud=new SQLiteGraphPort(sqlite);cloud.importEmpty(selected);verify(await cloud.rows());assert.equal(await cloud.head('main'),head);assert.deepEqual(ordered(await cloud.rows()),ordered(selected));
  target=await openStore(join(dir,'target'),true);let parent='ROOT';const commits=(await cloud.commitRows()).sort((a,b)=>a.generation-b.generation);for(const c of commits){assert.deepEqual(JSON.parse(c.parents),[parent]);assert.equal(await target.publish([...(await cloud.rowsOfCommits([c.commit_id])),c,{...rootRow(),head:c.commit_id}],parent),true);parent=c.commit_id;}
  assert.equal(await target.head('main'),head);verify(await target.rows());assert.deepEqual(ordered(await target.rows()),ordered(selected));
 }finally{source?.close?.();target?.close?.();sqlite.close();await rm(dir,{recursive:true,force:true});}
});
