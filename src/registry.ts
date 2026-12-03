// SPDX-License-Identifier: Apache-2.0
import type { SqlDriver } from '../packages/storage-cloudflare/src/index.ts';
import { CloudError } from './errors.ts';
import { MAX_DOMAINS,requireDomain,type DomainRecord } from './domains.ts';
// Metadata only. Reservations and readiness updates are separate SQLite transactions;
// the named graph's idempotent init occurs between them. Never delete or reset graphs.
export class DomainRegistry {
  private readonly db:SqlDriver;
  constructor(db:SqlDriver){this.db=db;}
  list():DomainRecord[]{
    if(!this.db.exec("SELECT name FROM sqlite_master WHERE type='table' AND name='domains'").length)return [];
    return this.db.exec<DomainRecord>('SELECT name,description,created_at,state FROM domains ORDER BY name');
  }
  reserve(name:string,description:string):DomainRecord{
    requireDomain(name);
    if(typeof description!=='string'||description.length>240||description!==description.trim()||/[\u0000-\u001f\u007f]/.test(description))throw new CloudError('INVALID_INPUT','Invalid domain description.');
    return this.db.transaction(()=>{
      this.db.exec("CREATE TABLE IF NOT EXISTS domains (name TEXT PRIMARY KEY NOT NULL,description TEXT NOT NULL,created_at INTEGER NOT NULL,state TEXT NOT NULL CHECK(state IN ('initializing','ready')))");
      const existing=this.db.exec<DomainRecord>('SELECT name,description,created_at,state FROM domains WHERE name=?',name)[0];
      if(existing){if(existing.description!==description)throw new CloudError('DOMAIN_CONFLICT','Domain already reserved with a different description.',409);return existing;}
      if(this.db.exec<{n:number}>('SELECT COUNT(*) AS n FROM domains')[0].n>=MAX_DOMAINS)throw new CloudError('DOMAIN_LIMIT','Domain registry capacity reached (32).',409);
      const entry:DomainRecord={name,description,created_at:Date.now(),state:'initializing'};
      this.db.exec('INSERT INTO domains(name,description,created_at,state) VALUES(?,?,?,?)',name,description,entry.created_at,entry.state);
      return entry;
    });
  }
  async create(name:string,description:string,initialize:(name:string)=>Promise<void>,checkReady:(name:string)=>Promise<void>):Promise<DomainRecord>{
    const entry=this.reserve(name,description);
    if(entry.state==='ready'){await checkReady(name);return entry;}
    // Concurrent identical creates can both call init. Graph init is serialized and
    // idempotent; if either succeeds the same reservation can transition to ready.
    await initialize(name);
    return this.db.transaction(()=>{
      this.db.exec("UPDATE domains SET state='ready' WHERE name=? AND state='initializing'",name);
      const row=this.db.exec<DomainRecord>('SELECT name,description,created_at,state FROM domains WHERE name=?',name)[0];
      if(!row||row.state!=='ready'||row.description!==description)throw new CloudError('REGISTRY_CORRUPT','Domain reservation inconsistent.',503);
      return row;
    });
  }
}
