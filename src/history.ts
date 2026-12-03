// SPDX-License-Identifier: Apache-2.0
import type { GraphPort } from '../.generated/packages/contracts/src/index.js';
import { snapshot } from '../.generated/packages/core/src/graph.js';
import { history } from '../.generated/packages/core/src/memory.js';
import { CloudError } from './errors.ts';
/** The legacy current flag describes row assertion, not episode lifecycle. */
export async function cloudHistory(store:GraphPort,entity:string,atCommit?:string){
  const h=await history(store,entity,atCommit);
  const state=snapshot(await store.rows(),h.graphCommitId).state;
  const row=state.get(entity);
  if(row?.kind==='episode'&&!row.src){
    const successors=[...state.values()].filter(r=>r.kind==='episode'&&r.status==='hypothesis'&&r.op==='assert'&&!r.src&&r.element_id!==entity&&row.status==='hypothesis'&&row.op==='assert'&&(()=>{const ids=JSON.parse(r.props??'{}').supersedes;return Array.isArray(ids)&&ids.includes(entity);})()).map(r=>r.element_id);
    if(successors.length>1)throw new CloudError('STATE_CONFLICT','Ambiguous episode supersession.',409);
    return {...h,lifecycleStatus:successors.length?'superseded':'current',...(successors.length?{supersededBy:successors[0]}:{})};
  }
  return h;
}
