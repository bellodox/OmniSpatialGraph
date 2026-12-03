// SPDX-License-Identifier: Apache-2.0
import type { GraphPort, GraphRow } from '../../contracts/src/index.js';

// Transport-independent storage failures. The consuming application maps these
// categories to its own HTTP, CLI or other error protocol.
export type StorageErrorKind = 'invalid' | 'limit' | 'conflict' | 'unavailable';
export class CloudflareStorageError extends Error {
  readonly code: string;
  readonly kind: StorageErrorKind;
  constructor(code: string, message: string, kind: StorageErrorKind = 'invalid') {
    super(message); this.name = 'CloudflareStorageError'; this.code = code; this.kind = kind;
  }
}
const byteLength = (text: string): number => new TextEncoder().encode(text).byteLength;

// Deliberately small prototype bound: upstream headView reconstructs all history.
export const MAX_ROWS=20_000;
export const MAX_GRAPH_BYTES=12*1024*1024;
const MAX_ROW_BYTES=48*1024;
const FORMAT=1;
const HEAD_KEY='head:main';
const commitPattern=/^c[0-9a-f]{64}$/;
const identity=/^[a-z][a-z0-9_]*:[a-z][a-z0-9_]*:.+$/;
const isHead=(v:unknown):v is string=>typeof v==='string'&&(v==='ROOT'||commitPattern.test(v));
const ROW_KEYS=['row_key','row_type','element_id','kind','op','supersedes','status','src','dst','predicate','valid_from','valid_to','observed_at','extent','props','source_hash','content_hash','commit_id','branch','parents','delta_hash','actor','generation','committed_at','source_git_revision','head'] as const;
const numeric=new Set(['valid_from','valid_to','observed_at','generation','committed_at']);
const blank=Object.fromEntries(ROW_KEYS.map(k=>[k,null]));
export const rootRow=():GraphRow=>({...blank,row_key:HEAD_KEY,row_type:'head',branch:'main',head:'ROOT'} as unknown as GraphRow);
export interface SqlDriver {
  exec<T extends Record<string,unknown>>(query:string,...bindings:(string|number|null)[]):T[];
  transaction<T>(callback:()=>T):T;
}
// The exact subset of DurableObjectStorage used by this adapter. Structural
// typing keeps the workspace package free of runtime and SDK dependencies.
export interface CloudflareSqlStorage {
  sql: { exec(query: string, ...bindings: (string | number | null)[]): { toArray(): unknown[] } };
  transactionSync<T>(callback: () => T): T;
}
export function cloudflareSqlDriver(storage: CloudflareSqlStorage): SqlDriver {
  return {
    exec<T extends Record<string, unknown>>(query: string, ...bindings: (string | number | null)[]): T[] {
      return storage.sql.exec(query, ...bindings).toArray() as T[];
    },
    transaction<T>(callback: () => T): T { return storage.transactionSync(callback); }
  };
}
type Meta={format:number;n:number;bytes:number};
type Stored={payload:string;row_key:string;row_type:string;element_id:string|null;kind:string|null;commit_id:string|null;head:string|null};
const SELECT='SELECT row_key,row_type,element_id,kind,commit_id,head,payload FROM graph_rows';
const bad=()=>new CloudflareStorageError('INVALID_ROW','Malformed or unsupported graph row.');
export function checkedRow(value:unknown):GraphRow {
  if(!value||typeof value!=='object'||Array.isArray(value))throw bad();
  const row=value as Record<string,unknown>;
  if(Object.keys(row).length!==ROW_KEYS.length||ROW_KEYS.some(k=>!Object.hasOwn(row,k)))throw bad();
  for(const k of ROW_KEYS){
    const v=row[k];if(v===null)continue;
    if(k==='extent'){
      if(!v||typeof v!=='object'||Array.isArray(v))throw bad();
      const x=v as Record<string,unknown>;const ek=['frame_id','t','q','ext_min','ext_max'];
      if(Object.keys(x).length!==ek.length||ek.some(key=>!Object.hasOwn(x,key))||typeof x.frame_id!=='string')throw bad();
      for(const field of ek.slice(1))if(x[field]!==null&&(!Array.isArray(x[field])||!(x[field] as unknown[]).every(Number.isSafeInteger)))throw bad();
      if(!identity.test(x.frame_id)||(x.ext_min===null)!==(x.ext_max===null))throw bad();
      const min=x.ext_min as number[]|null,max=x.ext_max as number[]|null;
      if(min&&max&&(min.length!==max.length||min.some((n,i)=>n>max[i])))throw bad();
      if(x.frame_id.startsWith('code:file:')&&(min?.length!==1||max?.length!==1||min[0]<1))throw bad();
    }else if(numeric.has(k)){if(!Number.isSafeInteger(v))throw bad();}
    else if(typeof v!=='string')throw bad();
  }
  if(typeof row.row_key!=='string'||row.row_key.length>4096)throw bad();
  if(row.row_type==='head'){
    if(row.row_key!==HEAD_KEY||row.branch!=='main'||!isHead(row.head)||ROW_KEYS.some(k=>!['row_key','row_type','branch','head'].includes(k)&&row[k]!==null))throw bad();
  }else if(row.row_type==='commit'){
    if(typeof row.commit_id!=='string'||!commitPattern.test(row.commit_id)||row.row_key!==`commit:${row.commit_id}`||row.branch!=='main'||typeof row.parents!=='string'||typeof row.actor!=='string'||typeof row.delta_hash!=='string'||!Number.isSafeInteger(row.generation)||Number(row.generation)<1||row.head!==null)throw bad();
  }else if(row.row_type==='elem'){
    if(typeof row.commit_id!=='string'||!commitPattern.test(row.commit_id)||typeof row.element_id!=='string'||row.row_key!==`${row.element_id}@${row.commit_id}`||typeof row.kind!=='string'||!row.kind||!['assert','retract'].includes(String(row.op))||!['observed','hypothesis','approved','policy'].includes(String(row.status))||typeof row.content_hash!=='string'||row.head!==null)throw bad();
  }else throw bad();
  if(row.row_type==='elem'){
    const id=String(row.element_id);
    if(!identity.test(id)||id!==id.normalize('NFC')||/%(?![0-9A-F]{2})/.test(id))throw bad();
    if((row.src===null)!==(row.dst===null))throw bad();
    if(row.src!==null&&(!row.predicate||!identity.test(String(row.src))||!identity.test(String(row.dst))))throw bad();
    const edge=id.startsWith('agent:edge:')||id.startsWith('code:edge:');
    if(edge?id!==`${id.split(':')[0]}:edge:${row.predicate}|${row.src}|${row.dst}`:/[|@]/.test(id))throw bad();
    if(row.valid_from!==null&&row.valid_to!==null&&Number(row.valid_from)>=Number(row.valid_to))throw bad();
  }
  if(row.props!==null){try{
    const p=JSON.parse(String(row.props));
    if(p===null||typeof p!=='object'||Array.isArray(p))throw bad();
    if(row.row_type==='elem'&&(row.kind==='episode'||String(row.element_id).startsWith('memory:concept:'))&&Object.hasOwn(p,'tags')&&(!Array.isArray(p.tags)||!p.tags.every((t:unknown)=>typeof t==='string')))throw bad();
  }catch{throw bad();}}
  const ordered=Object.fromEntries(ROW_KEYS.map(k=>[k,row[k]]));
  if(byteLength(JSON.stringify(ordered))>MAX_ROW_BYTES)throw new CloudflareStorageError('ROW_LIMIT','Graph row exceeds prototype limit.','limit');
  return ordered as unknown as GraphRow;
}
function decode(r:Stored):GraphRow {
  let row:GraphRow;
  try{row=checkedRow(JSON.parse(r.payload));}catch{throw new CloudflareStorageError('STORE_CORRUPT','Stored graph row is invalid; stop and investigate.','unavailable');}
  if(row.row_key!==r.row_key||row.row_type!==r.row_type||row.element_id!==r.element_id||row.kind!==r.kind||row.commit_id!==r.commit_id||row.head!==r.head)throw new CloudflareStorageError('STORE_CORRUPT','Graph index and row disagree.','unavailable');
  return row;
}
export class SQLiteGraphPort implements GraphPort {
  private db:SqlDriver;
  constructor(db:SqlDriver,create=false){this.db=db;if(create)this.initialize();else this.openExisting();}
  private tableCount(){return this.db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('graph_rows','graph_meta')").length;}
  private openExisting(){
    const count=this.tableCount();
    if(count===0)throw new CloudflareStorageError('NOT_INITIALIZED','Graph is not initialized; explicitly initialize it before opening.','conflict');
    if(count!==2)throw new CloudflareStorageError('STORE_CORRUPT','Partial graph schema; do not initialize over it.','unavailable');
    this.stats();
    const heads=this.db.exec<Stored>(`${SELECT} WHERE row_key=?`,HEAD_KEY);
    if(heads.length!==1||!isHead(decode(heads[0]).head))throw new CloudflareStorageError('STORE_CORRUPT','Missing or invalid main head.','unavailable');
  }
  private initialize(){
    if(this.tableCount()!==0){this.openExisting();return;}
    this.db.transaction(()=>{
      this.db.exec(`CREATE TABLE IF NOT EXISTS graph_rows (row_key TEXT PRIMARY KEY NOT NULL,row_type TEXT NOT NULL CHECK(row_type IN ('elem','commit','head')),element_id TEXT,kind TEXT,commit_id TEXT,head TEXT,payload TEXT NOT NULL)`);
      this.db.exec('CREATE INDEX IF NOT EXISTS graph_type ON graph_rows(row_type)');
      this.db.exec('CREATE INDEX IF NOT EXISTS graph_element ON graph_rows(row_type,element_id)');
      this.db.exec('CREATE INDEX IF NOT EXISTS graph_kind ON graph_rows(row_type,kind)');
      this.db.exec('CREATE INDEX IF NOT EXISTS graph_commit ON graph_rows(row_type,commit_id)');
      this.db.exec('CREATE TABLE IF NOT EXISTS graph_meta (id INTEGER PRIMARY KEY CHECK(id=1),format INTEGER NOT NULL,n INTEGER NOT NULL,bytes INTEGER NOT NULL)');
      const meta=this.db.exec<Meta>('SELECT format,n,bytes FROM graph_meta WHERE id=1')[0];
      if(!meta){
        if(this.db.exec('SELECT row_key FROM graph_rows LIMIT 1').length)throw new CloudflareStorageError('STORE_CORRUPT','Rows exist without format metadata. Do not initialize over them.','unavailable');
        const bytes=this.insert(rootRow());
        this.db.exec('INSERT INTO graph_meta(id,format,n,bytes) VALUES(1,?,?,?)',FORMAT,1,bytes);
      }else this.checkMeta(meta);
      const heads=this.db.exec<Stored>(`${SELECT} WHERE row_key=?`,HEAD_KEY);
      if(heads.length!==1||!isHead(decode(heads[0]).head))throw new CloudflareStorageError('STORE_CORRUPT','Missing or invalid main head.','unavailable');
    });
  }
  private checkMeta(meta:Meta|undefined):Meta{
    if(!meta||meta.format!==FORMAT||!Number.isSafeInteger(meta.n)||meta.n<1||!Number.isSafeInteger(meta.bytes)||meta.bytes<1)throw new CloudflareStorageError('STORE_FORMAT','Unknown or corrupt cloud storage format; no automatic migration.','unavailable');
    if(meta.n>MAX_ROWS||meta.bytes>MAX_GRAPH_BYTES)throw new CloudflareStorageError('CAPACITY','Prototype graph capacity exceeded.','unavailable');return meta;
  }
  stats(){const meta=this.checkMeta(this.db.exec<Meta>('SELECT format,n,bytes FROM graph_meta WHERE id=1')[0]);return {...meta,maxRows:MAX_ROWS,maxGraphBytes:MAX_GRAPH_BYTES};}
  private insert(row:GraphRow):number {
    const payload=JSON.stringify(row);
    this.db.exec('INSERT INTO graph_rows(row_key,row_type,element_id,kind,commit_id,head,payload) VALUES(?,?,?,?,?,?,?)',row.row_key,row.row_type,row.element_id,row.kind,row.commit_id,row.head,payload);
    return byteLength(payload);
  }
  private select(where='',...args:(string|number|null)[]):GraphRow[]{
    const raw=this.db.exec<Stored>(`${SELECT} ${where} ORDER BY row_key LIMIT ${MAX_ROWS+1}`,...args);
    if(raw.length>MAX_ROWS)throw new CloudflareStorageError('CAPACITY','Graph row limit exceeded.','unavailable');
    return raw.map(decode);
  }
  async rows(){const meta=this.stats();const rows=this.select();if(rows.length!==meta.n||rows.reduce((n,r)=>n+byteLength(JSON.stringify(r)),0)!==meta.bytes)throw new CloudflareStorageError('STORE_CORRUPT','Graph size metadata mismatch.','unavailable');return rows;}
  async head(branch:string){if(branch!=='main')return null;return this.select('WHERE row_key=?',HEAD_KEY)[0]?.head??null;}
  async commitRows(){return this.select("WHERE row_type='commit'");}
  async commitRow(id:string){if(!commitPattern.test(id))throw bad();return this.select('WHERE row_key=?',`commit:${id}`)[0]??null;}
  async rowsOfCommits(ids:string[]){if(ids.some(id=>!commitPattern.test(id)))throw bad();const unique=[...new Set(ids)];if(unique.length>MAX_ROWS)throw bad();const out:GraphRow[]=[];for(let i=0;i<unique.length;i+=90){const chunk=unique.slice(i,i+90);out.push(...this.select(`WHERE row_type='elem' AND commit_id IN (${chunk.map(()=>'?').join(',')})`,...chunk));}return out;}
  async rowsOfKind(kind:string){if(typeof kind!=='string'||!kind)throw bad();return this.select("WHERE row_type='elem' AND kind=?",kind);}
  async rowsOfElement(id:string){return this.select("WHERE row_type='elem' AND element_id=?",id);}
  async publish(values:GraphRow[],expectedHead:string):Promise<boolean>{
    if(!isHead(expectedHead)||values.length<3||values.length>MAX_ROWS)throw bad();
    const rows=values.map(checkedRow), heads=rows.filter(r=>r.row_type==='head'), commits=rows.filter(r=>r.row_type==='commit');
    const head=heads[0],commit=commits[0];
    if(heads.length!==1||commits.length!==1||head.head!==commit.commit_id||commit.parents!==JSON.stringify([expectedHead])||rows.some(r=>r.row_type==='elem'&&r.commit_id!==commit.commit_id)||new Set(rows.map(r=>r.row_key)).size!==rows.length)throw bad();
    return this.db.transaction(()=>{
      const meta=this.stats();const prior=this.select('WHERE row_key=?',HEAD_KEY)[0];
      if(!prior)throw new CloudflareStorageError('STORE_CORRUPT','Missing main head.','unavailable');
      // A stale CAS performs no inserts, unlike a best-effort merge.
      if(prior.head!==expectedHead)return false;
      const additions=rows.filter(r=>r.row_type!=='head');
      const n=meta.n+additions.length;
      const bytes=meta.bytes-byteLength(JSON.stringify(prior))+byteLength(JSON.stringify(head))+additions.reduce((sum,r)=>sum+byteLength(JSON.stringify(r)),0);
      if(n>MAX_ROWS||bytes>MAX_GRAPH_BYTES)throw new CloudflareStorageError('CAPACITY','Prototype graph capacity reached; export and plan additional capacity.','conflict');
      for(const row of additions){if(this.db.exec('SELECT row_key FROM graph_rows WHERE row_key=?',row.row_key).length)throw new CloudflareStorageError('IMMUTABLE_ROW','Existing graph rows cannot be changed.','conflict');this.insert(row);}
      this.db.exec('UPDATE graph_rows SET head=?,payload=? WHERE row_key=?',head.head,JSON.stringify(head),HEAD_KEY);
      this.db.exec('UPDATE graph_meta SET n=?,bytes=? WHERE id=1',n,bytes);
      return true;
    });
  }
  // Private operator path only. Caller MUST verify graph semantics first, inside the serial operation queue.
  importEmpty(values:GraphRow[]){
    if(values.length<1||values.length>MAX_ROWS)throw new CloudflareStorageError('CAPACITY','Import row limit exceeded.','limit');
    const rows=values.map(checkedRow);const heads=rows.filter(r=>r.row_type==='head');
    if(heads.length!==1||new Set(rows.map(r=>r.row_key)).size!==rows.length)throw bad();
    const bytes=rows.reduce((n,r)=>n+byteLength(JSON.stringify(r)),0);
    if(bytes>MAX_GRAPH_BYTES)throw new CloudflareStorageError('CAPACITY','Import byte limit exceeded.','limit');
    this.db.transaction(()=>{
      const meta=this.stats();const old=this.select();
      if(meta.n!==1||old.length!==1||old[0].head!=='ROOT')throw new CloudflareStorageError('NOT_EMPTY','Import requires a new empty graph. Existing memory is never overwritten.','conflict');
      this.db.exec('DELETE FROM graph_rows WHERE row_key=?',HEAD_KEY);
      for(const row of rows)this.insert(row);
      this.db.exec('UPDATE graph_meta SET n=?,bytes=? WHERE id=1',rows.length,bytes);
    });
  }
}
