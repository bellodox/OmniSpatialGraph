// SPDX-License-Identifier: Apache-2.0
import type { GraphPort, GraphRow } from '../.generated/packages/contracts/src/index.js';
import { snapshot, type HeadView } from '../.generated/packages/core/src/graph.js';
import { CloudError } from './errors.ts';
import { checkedRow, CloudflareStorageError, MAX_ROWS, type SQLiteGraphPort } from '../packages/storage-cloudflare/src/index.ts';
import { freezeRow } from './read-snapshot.ts';

export type Validate=(input:{head:string;rows:unknown[]})=>GraphRow[];
const byKey=(a:GraphRow,b:GraphRow)=>a.row_key<b.row_key?-1:a.row_key>b.row_key?1:0;
// Cached rows are deeply frozen once and then shared. A caller that tries to change one
// gets a TypeError (ES modules run in strict mode) instead of silently corrupting the cache.
// Returned arrays are always fresh, so callers may sort or filter them freely.
// Insert into a list kept in row_key order, as SQLite returns it (ORDER BY row_key).
function insertSorted(list:GraphRow[],row:GraphRow){
  let lo=0,hi=list.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(byKey(list[mid],row)<0)lo=mid+1;else hi=mid;}
  list.splice(lo,0,row);
}
const push=<K>(map:Map<K,GraphRow[]>,key:K,row:GraphRow)=>{const list=map.get(key);if(list)insertSorted(list,row);else map.set(key,[row]);};

// A GraphPort that verifies the whole graph once, keeps the verified rows in this
// Durable Object instance's memory and then serves reads from them. The only write
// path is publish(), which appends to the same SQLite store and then to the cache, so
// the cache follows the exclusive writer. Warm reads are not fresh durable verification. Any failure drops the cache and the next
// operation re-reads and re-verifies from SQLite. Nothing here is persisted or shared.
// `reverify()` always re-reads SQLite, for the explicit verify and export operations.
export class VerifiedStore implements GraphPort {
  private all:GraphRow[]|null=null;
  private current='ROOT';
  private headRow:GraphRow|null=null;
  private commits:GraphRow[]=[];
  private commitById=new Map<string,GraphRow>();
  private byElement=new Map<string,GraphRow[]>();
  private byCommit=new Map<string,GraphRow[]>();
  private byKind=new Map<string,GraphRow[]>();
  private headState:HeadView|null=null;
  constructor(readonly inner:SQLiteGraphPort,private readonly validate:Validate){}

  stats(){return this.inner.stats();}
  /** Cheap, unverified HEAD for readiness reporting. */
  async quickHead(){const head=await this.inner.head('main');if(this.all!==null&&head!==this.current)this.drop();if(!head)throw new CloudError('VERIFY_FAILED','Graph HEAD missing; stop and investigate.',503);return head;}
  invalidate(){this.drop();}
  private drop(){this.all=null;this.headRow=null;this.headState=null;this.commits=[];this.commitById.clear();this.byElement.clear();this.byCommit.clear();this.byKind.clear();}
  private add(row:GraphRow){
    if(row.row_type==='commit'){insertSorted(this.commits,row);this.commitById.set(row.commit_id!,row);}
    else if(row.row_type==='elem'){push(this.byElement,row.element_id!,row);push(this.byCommit,row.commit_id!,row);push(this.byKind,row.kind!,row);}
  }
  private index(rows:GraphRow[],head:string){
    this.drop();
    const sorted=rows.map(freezeRow).sort(byKey);
    // Bulk load: rows are already in order, so plain appends keep every list sorted.
    for(const row of sorted){
      if(row.row_type==='commit'){this.commits.push(row);this.commitById.set(row.commit_id!,row);}
      else if(row.row_type==='elem'){
        for(const [map,key] of [[this.byElement,row.element_id!],[this.byCommit,row.commit_id!],[this.byKind,row.kind!]] as const){const list=map.get(key);if(list)list.push(row);else map.set(key,[row]);}
      }else if(row.row_type==='head')this.headRow=row;
    }
    this.all=sorted;this.current=head;
  }
  private async load(){
    this.drop();
    try{
      const raw=await this.inner.rows();
      const heads=raw.filter(row=>row.row_type==='head');
      if(heads.length!==1||heads[0].branch!=='main'||typeof heads[0].head!=='string')throw Error('Missing or ambiguous HEAD');
      const head=heads[0].head;
      this.index(this.validate({head,rows:raw}),head);
    }catch{this.drop();throw new CloudError('VERIFY_FAILED','Graph verification failed; stop and investigate.',503);}
  }
  async ensure(){if(this.all===null)await this.load();}
  /** Discard the cache and verify the stored graph again. */
  async reverify(){await this.load();return {head:this.current,rows:this.all!.slice()};}
  /**
   * The verified current state at HEAD, equal to the core's headView() for this store.
   * Built once from the verified rows and then advanced on each publish, so a write no
   * longer rebuilds the whole graph state. Read-only for callers.
   */
  async view():Promise<HeadView>{
    await this.ensure();
    if(!this.headState){
      const commits=new Map(this.commits.map(row=>[row.commit_id!,row]));
      this.headState={head:this.current,commits,state:this.current==='ROOT'?new Map():snapshot(this.all!,this.current).state};
    }
    // Maps are mutable even when Object.freeze() is applied; never expose cache-owned maps.
    return {head:this.headState.head,commits:new Map(this.headState.commits),state:new Map(this.headState.state)};
  }

  async rows(){await this.ensure();return this.all!.slice();}
  async head(branch:string){await this.ensure();return branch==='main'?this.current:null;}
  async commitRows(){await this.ensure();return this.commits.slice();}
  async commitRow(id:string){if(!/^c[0-9a-f]{64}$/.test(id))throw new CloudflareStorageError('INVALID_ROW','Malformed or unsupported graph row.');await this.ensure();return this.commitById.get(id)??null;}
  async rowsOfCommits(ids:string[]){const unique=[...new Set(ids)];if(unique.length>MAX_ROWS||unique.some(id=>!/^c[0-9a-f]{64}$/.test(id)))throw new CloudflareStorageError('INVALID_ROW','Malformed or unsupported graph row.');await this.ensure();return unique.flatMap(id=>this.byCommit.get(id)??[]).sort(byKey);}
  async rowsOfKind(kind:string){if(typeof kind!=='string'||!kind)throw new CloudflareStorageError('INVALID_ROW','Malformed or unsupported graph row.');await this.ensure();return (this.byKind.get(kind)??[]).slice();}
  async rowsOfElement(id:string){await this.ensure();return (this.byElement.get(id)??[]).slice();}
  async publish(values:GraphRow[],expectedHead:string):Promise<boolean>{
    // Capture and validate exactly the batch that will be durably published BEFORE any await.
    // The cached rows and SQLite payload derive from the same owned immutable values.
    const written=values.map(row=>freezeRow(structuredClone(checkedRow(row))));
    // A cached HEAD alone cannot detect same-HEAD durable corruption. Verify before publication.
    await this.load();
    let accepted:boolean;
    try{accepted=await this.inner.publish(written.slice(),expectedHead);}
    catch(error){this.drop();throw error;}
    if(!accepted){this.drop();return false;}
    try{
      const head=written.find(row=>row.row_type==='head')!;
      const additions=written.filter(row=>row.row_type!=='head');
      const all=this.all!;
      if(this.headRow){const at=all.indexOf(this.headRow);if(at>=0)all.splice(at,1);}
      for(const row of additions){insertSorted(all,row);this.add(row);}
      insertSorted(all,head);this.headRow=head;this.current=head.head!;
      this.advanceView(additions,expectedHead);
    }catch{this.drop();}
    return true;
  }
  // Equivalent to snapshot(rows, newHead).state for current time: the core's prepare()
  // always sets `supersedes` to the prior row of the same element, so a new row replaces
  // it; a retraction or a row closed by valid_to leaves the current state.
  private advanceView(additions:GraphRow[],parent:string){
    const view=this.headState;
    if(!view)return;
    if(view.head!==parent){this.headState=null;return;}
    // Check every row before changing anything, then update in place: the core's commit()
    // does not read the view after publish, and operations are serialized per object.
    for(const row of additions){
      if(row.row_type!=='elem')continue;
      const prior=view.state.get(row.element_id);
      if(row.supersedes!==(prior?.row_key??null)){this.headState=null;return;}
    }
    for(const row of additions){
      if(row.row_type==='commit'){view.commits.set(row.commit_id!,row);continue;}
      if(row.op==='retract'||row.valid_to!=null)view.state.delete(row.element_id);else view.state.set(row.element_id,row);
    }
    view.head=this.current;
  }
}
