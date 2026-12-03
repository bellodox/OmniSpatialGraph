// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {call} from '../client/osg-cloud.mjs';
test('regression A05: verified export preserves original domain and rows',async()=>{
 const env={url:process.env.OSG_CLOUD_URL,token:process.env.OSG_CLOUD_TOKEN};const original=globalThis.fetch;
 try{process.env.OSG_CLOUD_URL='https://example.test/';process.env.OSG_CLOUD_TOKEN='synthetic';const snapshot={format:'osg-cloud-snapshot-v1',head:'ROOT',rows:[{row_key:'head:main'}]};globalThis.fetch=async()=>Response.json({ok:true,domain:'research',result:snapshot});assert.deepEqual(await call('export',{domain:'research'}),{...snapshot,domain:'research'});
 globalThis.fetch=async()=>Response.json({ok:true,domain:'wrong',result:snapshot});await assert.rejects(call('export',{domain:'research'}),/domain mismatch/);
 }finally{globalThis.fetch=original;for(const [k,v] of [['OSG_CLOUD_URL',env.url],['OSG_CLOUD_TOKEN',env.token]]){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
