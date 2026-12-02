// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {call} from '../client/osg-cloud.mjs';
if(!process.env.OSG_CLOUD_DOMAIN)throw Error('Set OSG_CLOUD_DOMAIN to a registered disposable domain.');
const status=await call('status');assert.ok(status.graphCommitId);assert.equal((await call('verify')).valid,true);console.log('Read-only checks passed:',status.graphCommitId);
if(process.env.OSG_SMOKE_WRITE!=='1'){console.log('No writes performed. For a disposable initialized domain only, set OSG_SMOKE_WRITE=1.');process.exit(0);}
const marker='osgtest'+randomUUID().replaceAll('-','');
const body={expected_head:status.graphCommitId,idempotency_key:randomUUID(),task:marker+' synthetic test',decision:'First synthetic value.',outcome:'Disposable integration test.',topics:[marker],tags:['synthetic-test'],entities:[]};
const first=await call('remember',body);const retry=await call('remember',body);assert.equal(retry.episodeId,first.episodeId);assert.equal(retry.idempotent,true);
async function recall(body){const result=await call('recall',body);assert.equal(result.complete,true);assert.equal(result.groups.length,1);assert.equal(result.groups[0].domain,process.env.OSG_CLOUD_DOMAIN);return result.groups[0];}
const found=await recall({query:marker,max_tokens:3000});assert.ok(found.items.some(i=>i.elementId===first.episodeId));
const second=await call('supersede',{...body,expected_head:first.commitId,idempotency_key:randomUUID(),decision:'Corrected synthetic value.',supersedes:[first.episodeId]});
const before=await recall({query:marker,at_commit:first.commitId,max_tokens:3000});assert.ok(!before.items.some(i=>i.elementId===second.episodeId));
const after=await recall({query:marker,max_tokens:3000});assert.ok(after.items.some(i=>i.elementId===second.episodeId));assert.ok(!after.items.some(i=>i.elementId===first.episodeId));assert.equal((await call('verify')).valid,true);
console.log('Write/read/retry/history/supersession checks passed.',{marker,first:first.commitId,second:second.commitId});console.log('These synthetic records are permanent in this domain. Recheck status after restarting Wrangler or redeploying.');
