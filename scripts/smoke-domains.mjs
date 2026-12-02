// SPDX-License-Identifier: Apache-2.0
// Integration acceptance for a fresh disposable deployed Worker; no silent mutations.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {call} from '../client/osg-cloud.mjs';
if(process.env.OSG_SMOKE_WRITE!=='1')throw Error('Use a fresh disposable deployment and explicitly set OSG_SMOKE_WRITE=1; domains and synthetic records are permanent.');
const suffix=randomUUID().replaceAll('-',''),a='test-a-'+suffix,b='test-b-'+suffix;
const create=async name=>(await call('create_domain',{name,description:'Disposable synthetic domain'})).domain;
assert.equal((await create(a)).state,'ready');assert.equal((await create(b)).state,'ready');assert.equal((await create(a)).state,'ready');
const list=await call('domains');assert.ok(list.domains.some(d=>d.name===a&&d.state==='ready'));assert.ok(list.domains.some(d=>d.name===b&&d.state==='ready'));
assert.equal((await call('status',{domain:a})).graphCommitId,'ROOT');assert.equal((await call('status',{domain:b})).graphCommitId,'ROOT');
const marker='marker'+suffix;
const first=await call('remember',{domain:a,expected_head:'ROOT',idempotency_key:randomUUID(),task:marker,decision:'Synthetic domain isolation test.',outcome:'Test only.',topics:[marker]});
assert.equal((await call('status',{domain:b})).graphCommitId,'ROOT');
const recall=domains=>call('recall',{domains,query:marker,max_tokens:3000});
for(const selection of [[a],[a,b],'*']){
 const result=await recall(selection);assert.equal(result.complete,true);const group=result.groups.find(g=>g.domain===a);assert.equal(group.graphCommitId,first.commitId);assert.ok(group.items.some(i=>i.elementId===first.episodeId));
 if(selection==='*'||selection.includes(b)){const other=result.groups.find(g=>g.domain===b);assert.equal(other.graphCommitId,'ROOT');assert.equal(other.items.length,0);}
}
const mixed=await recall([a,'missing-'+suffix]);assert.equal(mixed.complete,false);assert.equal(mixed.groups[1].error.code,'UNKNOWN_DOMAIN');
assert.equal((await call('verify',{domain:a})).valid,true);assert.equal((await call('verify',{domain:b})).valid,true);
console.log('Dynamic domain and multidomain runtime smoke passed.',{a,b,marker,commitId:first.commitId});
