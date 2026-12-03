// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {SQLiteGraphPort,type SqlDriver} from '../packages/storage-cloudflare/src/index.ts';
import {VerifiedStore} from '../src/verified-store.ts';
import {verifySnapshot} from '../src/verify.ts';
import {commit} from '../.generated/packages/core/src/graph.js';
import {sqliteDriver} from './sqlite-driver.mjs';

const proposal={element_id:'phys:object:cup',kind:'object',op:'assert' as const,status:'observed' as const,src:null,dst:null,predicate:null,props:{name:'cup',nested:{labels:['original']}},source_hash:null,valid_from:1,valid_to:null,observed_at:1,extent:{frame_id:'phys:frame:lab',t:[1,2,3],q:[0,0,0,1],ext_min:[0],ext_max:[1]}};
function setup(){const driver=sqliteDriver();const port=new SQLiteGraphPort(driver as unknown as SqlDriver,true);return {driver,port,store:new VerifiedStore(port,verifySnapshot)};}
test('cached rows are immutable for every verified read method, including nested extent arrays',async()=>{
  const {driver,port,store}=setup();
  try{
    const first=await commit(store,[structuredClone(proposal)],'fixture');
    const expected=await port.rows();
    const readers=[()=>store.rows(),()=>store.commitRows(),async()=>[await store.commitRow(first.commitId)],()=>store.rowsOfCommits([first.commitId]),()=>store.rowsOfKind('object'),()=>store.rowsOfElement(proposal.element_id),async()=>(await store.reverify()).rows];
    for(const read of readers){
      const rows=await read();
      for(const row of rows){if(!row)continue;
        assert.throws(()=>{row.actor='poisoned';},TypeError);assert.throws(()=>{row.props='{"name":"poisoned"}';},TypeError);
        if(row.extent){assert.throws(()=>{row.extent!.frame_id='poisoned';},TypeError);for(const field of ['t','q','ext_min','ext_max'] as const)if(row.extent[field])assert.throws(()=>{row.extent![field]![0]=999;},TypeError);}}
      // Returned arrays are fresh: reordering or emptying one does not touch the cache.
      (rows as unknown[]).reverse();(rows as unknown[]).length=0;
      assert.deepEqual(await store.rows(),expected);
    }
  }finally{driver.close();}
});
test('accepted publication takes ownership of nested input values',async()=>{
  const {driver,port,store}=setup();
  try{
    const original=port.publish.bind(port);let submitted:any[]=[];
    port.publish=async(rows,head)=>{submitted=rows;return original(rows,head);};
    await commit(store,[structuredClone(proposal)],'fixture');
    const expected=await port.rows();
    for(const field of ['t','q','ext_min','ext_max'])assert.throws(()=>{submitted.find(row=>row.extent).extent[field][0]=999;},TypeError);
    assert.deepEqual(await store.rows(),expected);
  }finally{driver.close();}
});
test('publication exceptions discard cached state even when storage committed before throwing',async()=>{
  for(const committed of [false,true]){
    const {driver,port,store}=setup();
    try{
      await store.ensure();
      const publish=port.publish.bind(port);
      const failure=new Error('injected storage publication failure');
      port.publish=async(rows,head)=>{if(committed)await publish(rows,head);throw failure;};
      await assert.rejects(commit(store,[structuredClone(proposal)],'fixture'),error=>error===failure);
      port.publish=publish;
      if(!committed)await commit(port,[structuredClone(proposal)],'external');
      assert.notEqual(await store.head('main'),'ROOT','a publication error must not leave the old cached head');
      assert.deepEqual(await store.rows(),await port.rows(),'reads must reload verified durable state after an ambiguous publication');
    }finally{driver.close();}
  }
});
test('cache refresh failure after durable publication still succeeds and reloads on the next read',async()=>{
  const {driver,port,store}=setup();
  try{
    const publish=port.publish.bind(port);
    let injected=false;
    port.publish=async(rows,head)=>{
      const accepted=await publish(rows,head);
      if(accepted)(store as any).add=()=>{injected=true;throw new Error('injected cache refresh failure');};
      return accepted;
    };
    const result=await commit(store,[structuredClone(proposal)],'fixture');
    assert.equal(injected,true,'exercise the post-publication cache-refresh catch');
    assert.equal(await port.head('main'),result.commitId,'the publish was durably committed');
    assert.equal(await store.head('main'),result.commitId,'the next read must reload the committed head');
    assert.deepEqual(await store.rows(),await port.rows());
    assert.equal((await store.commitRows()).length,1,'refresh failure must not duplicate the committed batch');
  }finally{driver.close();}
});
test('failed CAS drops an obsolete verified cache before the next read',async()=>{
  const {driver,port,store}=setup();
  try{
    await store.ensure();
    const first=await commit(port,[structuredClone(proposal)],'external');
    await assert.rejects(commit(store,[{...structuredClone(proposal),element_id:'phys:object:other'}],'fixture'),{code:'STALE_HEAD'});
    assert.equal(await store.head('main'),first.commitId);
    assert.deepEqual(await store.rows(),await port.rows());
  }finally{driver.close();}
});

test('F04: a warm verified cache cannot append to same-HEAD corrupted SQLite history',async()=>{
 const {driver,port,store}=setup();try{
  const first=await commit(store,[structuredClone(proposal)],'fixture');await store.view();
  const row=(await port.rowsOfElement(proposal.element_id))[0];const altered=JSON.stringify(row).replace('original','tampered');
  assert.equal(Buffer.byteLength(altered),Buffer.byteLength(JSON.stringify(row)));
  driver.exec('UPDATE graph_rows SET payload=? WHERE row_key=?',altered,row.row_key);
  assert.equal(await store.quickHead(),first.commitId);
  await assert.rejects(commit(store,[{...structuredClone(proposal),element_id:'phys:object:other'}],'fixture'),{code:'VERIFY_FAILED'});
  assert.equal(await port.head('main'),first.commitId);await assert.rejects(store.rows(),{code:'VERIFY_FAILED'});
 }finally{driver.close();}
});
