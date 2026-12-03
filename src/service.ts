// SPDX-License-Identifier: Apache-2.0
import type { GraphRow } from '../.generated/packages/contracts/src/index.js';
import { context } from '../.generated/packages/core/src/retrieval.js';
import { diff } from '../.generated/packages/core/src/memory.js';
import { SQLiteGraphPort } from '../packages/storage-cloudflare/src/index.ts';
import { recordMemory } from './memory.ts';
import { cloudHistory } from './history.ts';
import { schemas } from './schemas.ts';
import type { GraphOperation } from './http.ts';
import { CloudError } from './errors.ts';
import { byteLength, MAX_RESULT_BYTES } from './http.ts';
import { z } from 'zod';
import { candidateLimits,CORE_SEED_LIMIT } from './recall.ts';
import { verifiedReadSnapshot } from './read-snapshot.ts';
import { VerifiedStore } from './verified-store.ts';
import { verifySnapshot } from './verify.ts';
export { verifySnapshot } from './verify.ts';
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
      // Candidate limits bound inter-object transport independently of the final item budget.
      // Resolve successors in the core's selected revision/valid-time state in one pass.
      const pinned=await verifiedReadSnapshot(store,({rows})=>rows as GraphRow[]);
      const candidates=await context(pinned,v.query??'',v.max_tokens,async()=>true,v.entity,{atCommit:v.at_commit,atTime:v.at_time_micros,candidates:candidateLimits(v.max_tokens)});
      if(candidates.omittedCandidates===undefined||candidates.lexicalSeedLimitReached===undefined)throw new CloudError('RETRIEVAL_MODE','Candidate retrieval unavailable.',503);
      result={...candidates,recallMode:'current-at-selected-revision',possiblyTruncated:candidates.lexicalSeedLimitReached||candidates.omittedCandidates>0,seedLimit:CORE_SEED_LIMIT,exhaustive:false};
      break;
    }
    case 'history': {const v=parsed(schemas.history,body);result=await cloudHistory(store,v.entity,v.at_commit);break;}
    case 'diff': {const v=parsed(schemas.diff,body);result=await diff(store,v.from,v.to);break;}
    case 'verify': {parsed(schemas.verify,body);const {head,rows}=await store.reverify();result={graphCommitId:head,commits:rows.filter(r=>r.row_type==='commit').length,elements:rows.filter(r=>r.row_type==='elem').length,valid:true};break;}
    case 'remember': {const v=parsed(schemas.remember,body);await store.quickHead();const written=await recordMemory(store,v,actor,await store.view());if(written.idempotent)await store.reverify();result=written;break;}
    case 'supersede': {const v=parsed(schemas.supersede,body);await store.quickHead();const written=await recordMemory(store,v,actor,await store.view());if(written.idempotent)await store.reverify();result=written;break;}
    case 'export': {parsed(schemas.export,body);const {head,rows}=await store.reverify();return {format:'osg-cloud-snapshot-v1',head,rows};}
    case 'import': throw new CloudError('IMPORT_DISABLED','Snapshot import is disabled pending semantic validation.',403);
    default: throw new CloudError('NO_OPERATION','Unknown operation.',404);
  }
  if(byteLength(JSON.stringify(result))>MAX_RESULT_BYTES)throw new CloudError('RESULT_LIMIT','Result is too large; narrow the query or select an earlier commit.',413);
  return result;
}
