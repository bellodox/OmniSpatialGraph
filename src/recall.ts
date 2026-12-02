// SPDX-License-Identifier: Apache-2.0
// Bounded post-processing of the unchanged OSG retrieval result. Never return an
// obsolete episode as current, even if its successor cannot fit the caller budget.
import { CloudError } from './errors.ts';
import { byteLength } from './http.ts';
export interface RecallItem { elementId:string; provenance:{supersededBy?:string}; }
export interface RecallResult<T extends RecallItem> {graphCommitId:string;items:T[];estimatedTokens:number;maxTokens:number;asOf?:unknown}
export async function resolveCurrent<T extends RecallItem>(initial:RecallResult<T>,maxTokens:number,lookup:(id:string)=>Promise<RecallResult<T>>){
  const known=new Map(initial.items.map(item=>[item.elementId,item]));
  const chosen=new Map<string,T>();
  let lookups=0,omitted=0;
  for(const candidate of initial.items){
    let item:T|undefined=candidate;
    const visited=new Set<string>();
    while(item?.provenance.supersededBy){
      if(visited.has(item.elementId))throw new CloudError('STATE_CONFLICT','Supersession cycle detected; inspect graph.',503);
      visited.add(item.elementId);
      const next:string=item.provenance.supersededBy;
      if(!known.has(next)&&lookups<8){
        lookups++;
        const result=await lookup(next);
        if(result.graphCommitId!==initial.graphCommitId)throw new CloudError('STALE_HEAD','Recall revision changed; retry.',409);
        for(const entry of result.items)known.set(entry.elementId,entry);
      }
      item=known.get(next);
    }
    if(!item){omitted++;continue;}
    chosen.set(item.elementId,item);
  }
  // Match the federated packer exactly: UTF-8 bytes of the item array only.
  const items:T[]=[];
  let used=2;
  for(const item of chosen.values()){
    const cost=byteLength(JSON.stringify(item))+(items.length?1:0);
    if(used+cost>maxTokens*4){omitted++;continue;}
    items.push(item);used+=cost;
  }
  return {...initial,items,maxTokens,estimatedTokens:Math.ceil(used/4),
    recallMode:'current-at-selected-revision',omittedCandidates:omitted,
    // OSG's own bounded ranking may omit candidates before this filter.
    exhaustive:false};
}
