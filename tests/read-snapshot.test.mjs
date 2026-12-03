// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedReadSnapshot} from '../src/read-snapshot.ts';
import {SQLiteGraphPort,rootRow,checkedRow} from '../packages/storage-cloudflare/src/index.ts';
import {sqliteDriver} from './sqlite-driver.mjs';

test('regression F03/F08: one SQLite rows read and one validation for a pinned graph read',async()=>{
 const db=sqliteDriver();try{
  const store=new SQLiteGraphPort(db,true);let reads=0,checks=0;
  const port=await verifiedReadSnapshot({async rows(){reads++;return store.rows();}},({head,rows})=>{
   checks++;assert.equal(head,'ROOT');return rows.map(checkedRow);
  });
  // Structural fixture only; real hash verification is covered by retrieval.test.ts.
  const rows=await port.rows();await port.commitRows();await port.rowsOfElement('missing');
  assert.deepEqual(rows,[rootRow()]);assert.equal(reads,1);assert.equal(checks,1);
  assert.throws(()=>{rows[0].head='tampered';},TypeError);
  rows.length=0;assert.equal((await port.rows()).length,1);
  await assert.rejects(port.publish([],'ROOT'),{code:'READ_ONLY'});
  assert.equal(await port.head('other'),null);
 }finally{db.close();}
});
test('regression F03/F08: missing or duplicate HEAD and verifier failure fail closed',async()=>{
 let checks=0;
 for(const rows of [[],[rootRow(),rootRow()],[{...rootRow(),branch:'other'}]]){
  await assert.rejects(verifiedReadSnapshot({async rows(){return rows;}},()=>{checks++;return [];}),{code:'VERIFY_FAILED'});
 }
 assert.equal(checks,0);
 await assert.rejects(verifiedReadSnapshot({async rows(){return [rootRow()];}},()=>{checks++;throw Error('hash mismatch');}),{code:'VERIFY_FAILED'});
 assert.equal(checks,1);
});
