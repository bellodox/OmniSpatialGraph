// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SQLiteGraphPort, rootRow, checkedRow, MAX_ROWS } from '../packages/storage-cloudflare/src/index.ts';
import { sqliteDriver } from './sqlite-driver.mjs';
const cid=(n)=>'c'+n.toString(16).padStart(64,'0');
const blank=Object.fromEntries(Object.keys(rootRow()).map(k=>[k,null]));
function batch(parent,id,entity='memory:concept:test'){
  const element={...blank,row_type:'elem',row_key:`${entity}@${id}`,commit_id:id,element_id:entity,kind:'concept',op:'assert',status:'hypothesis',props:JSON.stringify({name:'Test',text:'Grüße',safe:9007199254740991}),extent:{frame_id:'frame:global:test',t:[1,2,3],q:null,ext_min:null,ext_max:null},content_hash:'a'.repeat(64),observed_at:1770000000000000,valid_from:1770000000000000};
  const commit={...blank,row_type:'commit',row_key:`commit:${id}`,commit_id:id,branch:'main',parents:JSON.stringify([parent]),actor:'agent:test',delta_hash:'b'.repeat(64),generation:parent==='ROOT'?1:2,committed_at:1770000000000001};
  return [element,commit,{...rootRow(),head:id}];
}
function setup(){const driver=sqliteDriver();return {driver,store:new SQLiteGraphPort(driver,true)};}
test('new ROOT; repeated construction is safe; reads do not modify rows',async()=>{
  const {driver,store}=setup();try{assert.equal(await store.head('main'),'ROOT');assert.equal(await store.head('other'),null);assert.deepEqual(await store.rows(),[rootRow()]);const before=store.stats();const reopened=new SQLiteGraphPort(driver,true);assert.deepEqual(await reopened.rows(),[rootRow()]);assert.deepEqual(reopened.stats(),before);}finally{driver.close();}
});
test('publish preserves complete rows, indexed lookups, extent, nulls and safe integers',async()=>{
 const {driver,store}=setup();try{const values=batch('ROOT',cid(1));assert.equal(await store.publish(values,'ROOT'),true);assert.equal(await store.head('main'),cid(1));assert.deepEqual(await store.commitRow(cid(1)),checkedRow(values[1]));assert.deepEqual(await store.commitRows(),[checkedRow(values[1])]);assert.deepEqual(await store.rowsOfCommits([cid(1),cid(1)]),[checkedRow(values[0])]);assert.deepEqual(await store.rowsOfKind('concept'),[checkedRow(values[0])]);assert.deepEqual(await store.rowsOfElement(values[0].element_id),[checkedRow(values[0])]);assert.equal((await store.rows()).length,3);assert.equal(store.stats().n,3);}finally{driver.close();}
});
test('stale head returns false without inserting orphan rows or changing metadata',async()=>{
 const {driver,store}=setup();try{await store.publish(batch('ROOT',cid(1)),'ROOT');const rows=await store.rows(),meta=store.stats();assert.equal(await store.publish(batch('ROOT',cid(2)),'ROOT'),false);assert.deepEqual(await store.rows(),rows);assert.deepEqual(store.stats(),meta);assert.equal(await store.commitRow(cid(2)),null);}finally{driver.close();}
});
test('constraint failure after element insert rolls entire transaction back',async()=>{
 const {driver,store}=setup();try{await store.publish(batch('ROOT',cid(1)),'ROOT');const rows=await store.rows(),meta=store.stats();driver.db.exec("CREATE TRIGGER reject_commit BEFORE INSERT ON graph_rows WHEN NEW.row_type = 'commit' BEGIN SELECT RAISE(ABORT,'forced failure'); END");await assert.rejects(store.publish(batch(cid(1),cid(2)),cid(1)));assert.deepEqual(await store.rows(),rows);assert.deepEqual(store.stats(),meta);assert.equal(await store.head('main'),cid(1));}finally{driver.close();}
});
test('concurrent stale proposals accept one winner',async()=>{
 const {driver,store}=setup();try{const results=await Promise.all([store.publish(batch('ROOT',cid(1)),'ROOT'),store.publish(batch('ROOT',cid(2)),'ROOT')]);assert.equal(results.filter(Boolean).length,1);assert.equal((await store.rows()).length,3);}finally{driver.close();}
});
test('duplicate immutable keys, malformed batches, unknown format fail closed',async()=>{
 const {driver,store}=setup();try{const v=batch('ROOT',cid(1));await assert.rejects(store.publish([...v,v[0]],'ROOT'));await assert.rejects(store.publish([v[0],v[1],{...v[2],head:cid(2)}],'ROOT'));assert.equal(await store.head('main'),'ROOT');driver.db.exec('UPDATE graph_meta SET format=999 WHERE id=1');assert.throws(()=>new SQLiteGraphPort(driver,true));}finally{driver.close();}
});
test('persisted SQLite file survives close and reopen; import only on empty target',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'osg-cloud-'));let first,second,other;try{const file=join(dir,'a.db');first=sqliteDriver(file);let store=new SQLiteGraphPort(first,true);await store.publish(batch('ROOT',cid(1)),'ROOT');const rows=await store.rows();first.close();first=null;second=sqliteDriver(file);store=new SQLiteGraphPort(second,false);assert.deepEqual(await store.rows(),rows);assert.throws(()=>store.importEmpty(rows),{code:'NOT_EMPTY'});other=sqliteDriver();const target=new SQLiteGraphPort(other,true);target.importEmpty(rows);assert.deepEqual(await target.rows(),rows);assert.throws(()=>target.importEmpty(rows),{code:'NOT_EMPTY'});}finally{first?.close();second?.close();other?.close();rmSync(dir,{recursive:true,force:true});}
});
test('SQL injection-like input stays data; malformed stored index rejected',async()=>{
 const {driver,store}=setup();try{const e="memory:concept:quote' OR 1=1 --";await store.publish(batch('ROOT',cid(1),e),'ROOT');assert.equal((await store.rowsOfElement(e)).length,1);assert.deepEqual(await store.rowsOfElement("' OR 1=1 --"),[]);driver.db.exec("UPDATE graph_rows SET kind='other' WHERE row_type='elem'");await assert.rejects(store.rows(),{code:'STORE_CORRUPT'});}finally{driver.close();}
});
test('bounds reject malformed shapes, unsafe numbers and oversized batches',async()=>{
 const {driver,store}=setup();try{const v=batch('ROOT',cid(1));assert.throws(()=>checkedRow({...v[0],observed_at:Number.MAX_SAFE_INTEGER+1}));assert.throws(()=>checkedRow({...v[0],extra:true}));assert.throws(()=>checkedRow({...v[0],props:JSON.stringify({x:'x'.repeat(50000)})}),{code:'ROW_LIMIT'});await assert.rejects(store.publish(Array(MAX_ROWS+1).fill(v[0]),'ROOT'));assert.deepEqual(await store.rows(),[rootRow()]);}finally{driver.close();}
});
test('commit lookups chunk below SQLite bound-parameter limit',async()=>{
 const {driver,store}=setup();try{await store.publish(batch('ROOT',cid(1)),'ROOT');const ids=Array.from({length:220},(_,i)=>cid(i+1));assert.equal((await store.rowsOfCommits(ids)).length,1);}finally{driver.close();}
});

test('read-only open never initializes an unprovisioned database',()=>{
 const driver=sqliteDriver();try{assert.throws(()=>new SQLiteGraphPort(driver,false),{code:'NOT_INITIALIZED'});assert.equal(driver.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().length,0);new SQLiteGraphPort(driver,true);new SQLiteGraphPort(driver,false);}finally{driver.close();}
});

test('reject malformed valid-time interval, one-sided edge, invalid identity and tags',()=>{
 const [row]=batch('ROOT',cid(1));
 for(const malformed of [{...row,valid_from:2,valid_to:1},{...row,dst:'memory:concept:other'},{...row,element_id:'memory:concept:a|b',row_key:`memory:concept:a|b@${cid(1)}`},{...row,props:'{"tags":7}'}])assert.throws(()=>checkedRow(malformed),{code:'INVALID_ROW'});
});
