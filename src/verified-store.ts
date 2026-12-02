// SPDX-License-Identifier: Apache-2.0
import type { GraphPort, GraphRow } from '../.generated/packages/contracts/src/index.js';
import { CloudError } from './errors.ts';
import { checkedRow, type SQLiteGraphPort } from './storage.ts';

export type Validate=(input:{head:string;rows:unknown[]})=>GraphRow[];
const byKey=(a:GraphRow,b:GraphRow)=>a.row_key<b.row_key?-1:a.row_key>b.row_key?1:0;
// Every public read owns its rows; nested extent arrays must not alias the cache.
const copyRows=(rows:GraphRow[])=>structuredClone(rows);
const push=<K>(map:Map<K,GraphRow[]>,key:K,row:GraphRow)=>{const list=map.get(key);if(list)list.push(row);else map.set(key,[row]);};

// A GraphPort that verifies the whole graph once, keeps the verified rows in this
// Durable Object instance's memory and then serves reads from them. The only write
// path is publish(), which appends to the same SQLite store and the cache together,
// so the cache never diverges from storage. Any failure drops the cache and the next
// operation re-reads and re-verifies from SQLite. Nothing here is persisted or shared.
// `reverify()` always re-reads SQLite, for the explicit verify and export operations.
export class VerifiedStore implements GraphPort {
  private all:GraphRow[]|null=null;
  private current='ROOT';
  private commits:GraphRow[]=[];
  private commitById=new Map<string,GraphRow>();
  private byElement=new Map<string,GraphRow[]>();
  private byCommit=new Map<string,GraphRow[]>();
  private byKind=new Map<string,GraphRow[]>();
  constructor(readonly inner:SQLiteGraphPort,private readonly validate:Validate){}

  stats(){return this.inner.stats();}
  /** Cheap, unverified HEAD for readiness reporting. */
  quickHead(){return this.inner.head('main');}
  private drop(){this.all=null;this.commits=[];this.commitById.clear();this.byElement.clear();this.byCommit.clear();this.byKind.clear();}
  private index(rows:GraphRow[],head:string){
    this.drop();
    const sorted=copyRows(rows).sort(byKey);
    for(const row of sorted){
      if(row.row_type==='commit'){this.commits.push(row);this.commitById.set(row.commit_id!,row);}
      else if(row.row_type==='elem'){push(this.byElement,row.element_id,row);push(this.byCommit,row.commit_id,row);push(this.byKind,row.kind,row);}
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
  async reverify(){await this.load();return {head:this.current,rows:copyRows(this.all!)};}

  async rows(){await this.ensure();return copyRows(this.all!);}
  async head(branch:string){await this.ensure();return branch==='main'?this.current:null;}
  async commitRows(){await this.ensure();return copyRows(this.commits);}
  async commitRow(id:string){await this.ensure();return structuredClone(this.commitById.get(id)??null);}
  async rowsOfCommits(ids:string[]){await this.ensure();return copyRows([...new Set(ids)].flatMap(id=>this.byCommit.get(id)??[]));}
  async rowsOfKind(kind:string){await this.ensure();return copyRows(this.byKind.get(kind)??[]);}
  async rowsOfElement(id:string){await this.ensure();return copyRows(this.byElement.get(id)??[]);}
  async publish(values:GraphRow[],expectedHead:string):Promise<boolean>{
    await this.ensure();
    let accepted:boolean;
    try{accepted=await this.inner.publish(values,expectedHead);}
    catch(error){this.drop();throw error;}
    if(!accepted){this.drop();return false;}
    try{
      const written=values.map(checkedRow);
      const head=written.find(row=>row.row_type==='head')!;
      const kept=this.all!.filter(row=>row.row_type!=='head');
      this.index([...kept,...written.filter(row=>row.row_type!=='head')],head.head!);
      // Keep the HEAD row in the cached row set, as SQLite returns it.
      this.all!.push(head);this.all!.sort(byKey);
    }catch{this.drop();}
    return true;
  }
}
