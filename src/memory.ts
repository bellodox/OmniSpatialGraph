// SPDX-License-Identifier: Apache-2.0
// Additive cloud-specific episode ingestion: the upstream commit/hash/recall code is reused.
import type { GraphPort, GraphRow } from '../.generated/packages/contracts/src/index.js';
import { commit, type Proposal, type HeadView } from '../.generated/packages/core/src/graph.js';
import { hash } from '../.generated/packages/core/src/hash.js';
import { headView } from '../.generated/packages/core/src/state.js';
import { containsSecret } from './secrets.ts';
import { CloudError } from './errors.ts';
import type { RememberInput } from './schemas.ts';
const unique=(values:string[])=>[...new Set(values)].sort();
export const TOPIC_SHARD_EDGES=50;
const CLOUD_ACTOR=/^agent:cloud:[0-9a-f]{32}$/;
const propsOf=(r:GraphRow)=>JSON.parse(r.props??'{}') as Record<string,unknown>;
const checkedText=(s:string)=>{
  const normalized=s.normalize('NFC');
  // Refuse rather than write partially redacted data to immutable storage.
  if(containsSecret(normalized))throw new CloudError('SECRET_DETECTED','Credential-like content rejected. Remove sensitive information before saving.');
  return normalized;
};
export async function recordMemory(store:GraphPort,input:RememberInput,actor:string,verifiedView?:HeadView){
  if(!CLOUD_ACTOR.test(actor))throw new CloudError('BAD_ACTOR','Missing authenticated actor.',403);
  const tags=unique(input.tags.map(checkedText));
  const topics=unique(input.topics.map(checkedText));
  const entities=unique(input.entities.map(checkedText));
  const supersedes=unique((input.supersedes??[]).map(checkedText));
  const semantic={task:checkedText(input.task),decision:checkedText(input.decision),outcome:checkedText(input.outcome),tags,topics,entities,supersedes,source_ref:input.source_ref?checkedText(input.source_ref):null};
  const fingerprint=hash(semantic);
  const episodeId=`agent:episode:cloud-${hash({actor,key:input.idempotency_key}).slice(0,40)}`;
  const view=verifiedView??await headView(store);
  // Idempotency survives eviction, supersession, and export/import. HEAD is excluded from fingerprint.
  const existing=view.state.get(episodeId);
  if(existing){
    const p=propsOf(existing);
    if(p.cloud_fingerprint!==fingerprint||view.commits.get(existing.commit_id!)?.actor!==actor)throw new CloudError('IDEMPOTENCY_CONFLICT','Idempotency key already used with different content or identity.',409);
    return {episodeId,commitId:existing.commit_id,graphCommitId:view.head,idempotent:true,status:'hypothesis',untrusted:true};
  }
  // Refuse to reuse a historical identity even if a future operator retracted it.
  if((await store.rowsOfElement(episodeId)).length)throw new CloudError('IDEMPOTENCY_CONFLICT','Idempotency key has historical use; inspect history.',409);
  if(view.head!==input.expected_head)throw new CloudError('STALE_HEAD','Graph HEAD changed. Review current context before retrying.',409);
  const time=Date.now()*1000;
  const node=(element_id:string,kind:string,props:Record<string,unknown>):Proposal=>({element_id,kind,op:'assert',status:'hypothesis',src:null,dst:null,predicate:null,extent:null,props,source_hash:null,valid_from:time,valid_to:null,observed_at:time});
  const edge=(kind:string,dst:string):Proposal=>({element_id:`agent:edge:${kind}|${episodeId}|${dst}`,kind,op:'assert',status:'hypothesis',src:episodeId,dst,predicate:kind,extent:null,props:null,source_hash:null,valid_from:time,valid_to:null,observed_at:time});
  const proposals:Proposal[]=[];
  const resolved=new Set<string>();
  for(const id of entities){const row=view.state.get(id);if(!row||row.src)throw new CloudError('UNRESOLVED_ENTITY','An entity ID was not found or is an edge. Recall exact IDs before linking.',409);resolved.add(id);}
  // The upstream expansion skips any node with more than 60 neighbours, so a busy topic would
  // stop linking its episodes. A topic is therefore a series of shard nodes with the same name
  // and tag: memory:concept:<topic>, then memory:concept:<topic>~2 and so on, each taking at most
  // TOPIC_SHARD_EDGES episodes. Name matches reach every shard; expansion works inside each.
  const linked=new Map<string,number>();
  for(const r of view.state.values())if(r.src&&r.kind==='about')linked.set(r.dst!,(linked.get(r.dst!)??0)+1);
  for(const topic of topics){
    let id=`memory:concept:${topic}`;
    for(let shard=2;view.state.has(id)&&(linked.get(id)??0)>=TOPIC_SHARD_EDGES;shard++)id=`memory:concept:${topic}~${shard}`;
    const row=view.state.get(id);
    if(row&&(row.kind!=='concept'||row.src))throw new CloudError('TOPIC_COLLISION','Topic ID conflicts with existing graph state.',409);
    if(!row)proposals.push(node(id,'concept',{name:topic,tags:[topic]}));
    resolved.add(id);
  }
  for(const id of supersedes){
    const row=view.state.get(id);
    if(!row||row.kind!=='episode'||row.status!=='hypothesis'||row.op!=='assert'||row.src||id===episodeId)throw new CloudError('UNRESOLVED_SUPERSEDES','Only a current hypothesis episode can be superseded.',409);
    for(const r of view.state.values()){
      if(r.kind==='episode'&&r.status==='hypothesis'&&r.op==='assert'&&!r.src){const list=propsOf(r).supersedes;if(Array.isArray(list)&&list.includes(id))throw new CloudError('ALREADY_SUPERSEDED','An episode already has a successor; recall and review that successor.',409);}
    }
  }
  const links=[...resolved].sort();
  const anchors=links.flatMap(id=>{const r=view.state.get(id);if(!r)return [];const body=propsOf(r).bodyHash;return r.source_hash||typeof body==='string'?[{entity:id,sourceHash:r.source_hash,bodyHash:typeof body==='string'?body:null}]:[];});
  // Keep the upstream retrieval shape (task/decision/outcome/entities/tags/anchors/supersedes).
  // source_ref is a user-supplied label, NOT verified evidence or permission.
  const body:Record<string,unknown>={task:semantic.task,decision:semantic.decision,outcome:semantic.outcome,entities:links,policy_refs:[],tags,cloud_fingerprint:fingerprint,cloud_schema:1,...(supersedes.length?{supersedes}:{}),...(anchors.length?{anchors}:{}),...(semantic.source_ref?{source_ref:semantic.source_ref}:{})};
  proposals.push(node(episodeId,'episode',body),...links.map(id=>edge('about',id)),...supersedes.map(id=>edge('supersedes',id)));
  const result=await commit(store,proposals,actor,'main',view.head,view);
  return {...result,episodeId,graphCommitId:result.commitId,status:'hypothesis',untrusted:true,warnings:[{code:'POLICY_REFS_UNAVAILABLE',message:'Stored text is untrusted data; no approval or verification is implied.'}]};
}
