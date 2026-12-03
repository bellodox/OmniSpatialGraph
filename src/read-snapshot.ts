// SPDX-License-Identifier: Apache-2.0
import type { GraphPort, GraphRow } from '../.generated/packages/contracts/src/index.js';
import { CloudError } from './errors.ts';

export function freezeRow(row:GraphRow):GraphRow{
  if(row.extent){for(const key of ['t','q','ext_min','ext_max'] as const){const values=row.extent[key];if(values)Object.freeze(values);}Object.freeze(row.extent);}
  return Object.freeze(row);
}
function immutableRow(row:GraphRow):GraphRow{
  if(Object.isFrozen(row)&&(!row.extent||(Object.isFrozen(row.extent)&&(['t','q','ext_min','ext_max'] as const).every(k=>row.extent![k]===null||Object.isFrozen(row.extent![k])))))return row;
  return freezeRow(structuredClone(row));
}

// A per-operation, read-only view over verified rows. The core treats returned
// rows as read-only; return fresh array containers without copying every row on
// the retrieval pass. No persistent cache or independently mutable state.
export async function verifiedReadSnapshot(
  source:Pick<GraphPort,'rows'>,
  validate:(input:{head:string;rows:unknown[]})=>GraphRow[]
):Promise<GraphPort>{
  let rows:GraphRow[],head:string;
  try{
    const raw=await source.rows();
    const heads=raw.filter(row=>row.row_type==='head');
    if(heads.length!==1||heads[0].branch!=='main'||typeof heads[0].head!=='string')throw Error('Missing or ambiguous HEAD');
    head=heads[0].head;
    // Derive HEAD from the same row read, rather than a separate storage query.
    rows=validate({head,rows:raw}).map(immutableRow);
    const confirmed=rows.filter(row=>row.row_type==='head');
    if(confirmed.length!==1||confirmed[0].branch!=='main'||confirmed[0].head!==head)throw Error('Verifier returned a different HEAD');
  }catch{throw new CloudError('VERIFY_FAILED','Graph verification failed; stop and investigate.',503);}
  const commits=rows.filter(row=>row.row_type==='commit');
  const elements=rows.filter(row=>row.row_type==='elem');
  return {
    async rows(){return rows.slice();},
    async head(branch){return branch==='main'?head:null;},
    async commitRows(){return commits.slice();},
    async commitRow(id){return commits.find(row=>row.commit_id===id)??null;},
    async rowsOfCommits(ids){const wanted=new Set(ids);return elements.filter(row=>wanted.has(row.commit_id!));},
    async rowsOfKind(kind){return elements.filter(row=>row.kind===kind);},
    async rowsOfElement(id){return elements.filter(row=>row.element_id===id);},
    async publish(){throw new CloudError('READ_ONLY','Verified recall snapshot cannot publish.',403);}
  };
}
