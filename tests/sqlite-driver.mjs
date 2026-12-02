// SPDX-License-Identifier: Apache-2.0
// Local SQLite harness. This validates SQL and transactions, not workerd scheduling.
import { DatabaseSync } from 'node:sqlite';
export function sqliteDriver(filename=':memory:'){
  const db=new DatabaseSync(filename);
  return {
    db,
    exec(query,...args){const stmt=db.prepare(query);return stmt.columns().length?stmt.all(...args):(stmt.run(...args),[]);},
    transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}},
    close(){db.close();}
  };
}
