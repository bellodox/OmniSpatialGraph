// SPDX-License-Identifier: Apache-2.0
import type { GraphRow } from '../.generated/packages/contracts/src/index.js';
import { verify, snapshot } from '../.generated/packages/core/src/graph.js';
import { context } from '../.generated/packages/core/src/retrieval.js';
import { history, diff } from '../.generated/packages/core/src/memory.js';
import { checkedRow, SQLiteGraphPort, MAX_ROWS, MAX_GRAPH_BYTES } from './storage.ts';
import { recordMemory } from './memory.ts';
import { schemas } from './schemas.ts';
import type { GraphOperation } from './http.ts';
import { CloudError } from './errors.ts';
import { byteLength, MAX_RESULT_BYTES } from './http.ts';
import { z } from 'zod';
import { resolveCurrent } from './recall.ts';
import { verifiedReadSnapshot } from './read-snapshot.ts';
import { VerifiedStore } from './verified-store.ts';
export function verifySnapshot(input:{head:string;rows:unknown[]}):GraphRow[]{
  if(input.rows.length>MAX_ROWS)throw new CloudError('CAPACITY','Snapshot exceeds graph row limit.',413);
  const rows=input.rows.map(checkedRow);
  if(rows.reduce((n,r)=>n+byteLength(JSON.stringify(r)),0)>MAX_GRAPH_BYTES)throw new CloudError('CAPACITY','Snapshot exceeds graph byte limit.',413);
  const heads=rows.filter(r=>r.row_type==='head');
  if(heads.length!==1||heads[0].head!==input.head||new Set(rows.map(r=>r.row_key)).size!==rows.length)throw new CloudError('BAD_SNAPSHOT','Snapshot HEAD or row identities invalid.');
  const view=snapshot(rows,input.head);
  for(const row of rows)if(row.row_type!=='head'&&(!row.commit_id||!view.reachable.has(row.commit_id)))throw new CloudError('UNREACHABLE_ROWS','Snapshot contains unreachable rows. Export committed lineage only.');
  verify(rows);return rows;
}
function parsed<T extends z.ZodType>(schema:T,value:unknown):z.infer<T>{const r=schema.safeParse(value);if(!r.success)throw new CloudError('INVALID_INPUT','Arguments do not match the operation schema.');return r.data;}
// A VerifiedStore (the Durable Object's long-lived instance) keeps verified rows in
// memory between operations. A bare SQLite store is verified afresh for every call.
export async function execute(source:SQLiteGraphPort|VerifiedStore,op:GraphOperation,body:unknown,actor:string):Promise<unknown>{
  const store=source instanceof VerifiedStore?source:new VerifiedStore(source,verifySnapshot);
  let result:unknown;
  switch(op){
    case 'init': throw new CloudError('NO_OPERATION','Init is handled by the operator provisioning path.',400);
    case 'status': parsed(schemas.status,body);result={graphCommitId:await store.quickHead(),...store.stats(),retrieval:'lexical+typed-graph',memoryPolicy:'hypothesis-only',sourceVerification:'unavailable'};break;
    case 'recall': {
      const v=parsed(schemas.recall,body);
      // A larger internal budget lets us resolve successors before packing the caller's budget.
      // Keep the entire query on the same historical revision and valid-time selection.
      const pinned=await verifiedReadSnapshot(store,({rows})=>rows as GraphRow[]);
      const first=await context(pinned,v.query??'',16000,async()=>true,v.entity,{atCommit:v.at_commit,atTime:v.at_time_micros});
      result=await resolveCurrent(first,v.max_tokens,id=>context(pinned,'',16000,async()=>true,id,{atCommit:first.graphCommitId,atTime:v.at_time_micros}));
      break;
    }
    case 'history': {const v=parsed(schemas.history,body);result=await history(store,v.entity,v.at_commit);break;}
    case 'diff': {const v=parsed(schemas.diff,body);result=await diff(store,v.from,v.to);break;}
    case 'verify': {parsed(schemas.verify,body);const {head,rows}=await store.reverify();result={graphCommitId:head,commits:rows.filter(r=>r.row_type==='commit').length,elements:rows.filter(r=>r.row_type==='elem').length,valid:true};break;}
    case 'remember': {const v=parsed(schemas.remember,body);await store.ensure();result=await recordMemory(store,v,actor);break;}
    case 'supersede': {const v=parsed(schemas.supersede,body);await store.ensure();result=await recordMemory(store,v,actor);break;}
    case 'export': {parsed(schemas.export,body);const {head,rows}=await store.reverify();return {format:'osg-cloud-snapshot-v1',head,rows};}
    case 'import': throw new CloudError('IMPORT_DISABLED','Snapshot import is disabled pending semantic validation.',403);
    default: throw new CloudError('NO_OPERATION','Unknown operation.',404);
  }
  if(byteLength(JSON.stringify(result))>MAX_RESULT_BYTES)throw new CloudError('RESULT_LIMIT','Result is too large; narrow the query or select an earlier commit.',413);
  return result;
}
