// SPDX-License-Identifier: Apache-2.0
import type { GraphRow } from '../.generated/packages/contracts/src/index.js';
import { CloudError } from './errors.ts';
export const TOPIC_SHARD_EDGES=50;
const propsOf=(r:GraphRow)=>JSON.parse(r.props??'{}') as Record<string,unknown>;
/** Pure allocation over the selected current state. Never writes or changes identities. */
export function topicLinks(state:Map<string,GraphRow>,entities:string[],topics:string[]){
  const resolved=new Set<string>();
  const created:{id:string;topic:string}[]=[];
  const logicalTopics=new Set(topics);
  for(const id of entities){
    const row=state.get(id);if(!row||row.src)throw new CloudError('UNRESOLVED_ENTITY','An entity ID was not found or is an edge. Recall exact IDs before linking.',409);
    const name=propsOf(row).name;
    const root=typeof name==='string'?`memory:concept:${name}`:'';
    if(row.kind==='concept'&&typeof name==='string'&&/^[a-z0-9][a-z0-9._-]{0,63}$/.test(name)&&(id===root||(id.startsWith(root+'~')&&/^(?:[2-9]|[1-9][0-9]+)$/.test(id.slice(root.length+1)))))logicalTopics.add(name);
    else resolved.add(id);
  }
  // Route topic and explicit concept links through the same capacity allocation.
  const linked=new Map<string,number>();
  for(const r of state.values())if(r.src&&r.kind==='about')linked.set(r.dst!,(linked.get(r.dst!)??0)+1);
  for(const topic of [...logicalTopics].sort()){
    let id=`memory:concept:${topic}`;
    for(let shard=2;state.has(id)&&(linked.get(id)??0)>=TOPIC_SHARD_EDGES;shard++)id=`memory:concept:${topic}~${shard}`;
    const row=state.get(id);
    if(row&&(row.kind!=='concept'||row.src||propsOf(row).name!==topic))throw new CloudError('TOPIC_COLLISION','Topic ID conflicts with existing graph state.',409);
    if(!row)created.push({id,topic});
    resolved.add(id);
  }
  return {links:[...resolved].sort(),created};
}
