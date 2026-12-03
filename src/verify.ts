// SPDX-License-Identifier: Apache-2.0
import type { GraphRow } from '../.generated/packages/contracts/src/index.js';
import { verify, snapshot } from '../.generated/packages/core/src/graph.js';
import { checkedRow, MAX_ROWS, MAX_GRAPH_BYTES } from '../packages/storage-cloudflare/src/index.ts';
import { CloudError } from './errors.ts';
import { byteLength } from './http.ts';
export function verifySnapshot(input:{head:string;rows:unknown[]}):GraphRow[]{
  if(input.rows.length>MAX_ROWS)throw new CloudError('CAPACITY','Snapshot exceeds graph row limit.',413);
  const rows=input.rows.map(checkedRow);
  if(rows.reduce((n,r)=>n+byteLength(JSON.stringify(r)),0)>MAX_GRAPH_BYTES)throw new CloudError('CAPACITY','Snapshot exceeds graph byte limit.',413);
  const heads=rows.filter(r=>r.row_type==='head');
  if(heads.length!==1||heads[0].head!==input.head||new Set(rows.map(r=>r.row_key)).size!==rows.length)throw new CloudError('BAD_SNAPSHOT','Snapshot HEAD or row identities invalid.');
  const view=snapshot(rows,input.head);
  for(const row of rows)if(row.row_type!=='head'&&(!row.commit_id||!view.reachable.has(row.commit_id)))throw new CloudError('UNREACHABLE_ROWS','Snapshot contains unreachable rows. Export committed lineage only.');
  verify(rows);return rows;
}
