// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {boundedBytes,readJson,parseScopes,requireScope,scopeFor,json} from '../src/http.ts';
const req=(body,headers={'content-type':'application/json'})=>new Request('https://localhost/api',{method:'POST',headers,body});
test('strict scope separation: write is not read or admin',()=>{const s=parseScopes('osg:write  osg:read');requireScope(s,'osg:write');assert.throws(()=>requireScope(s,'osg:admin'),{code:'INSUFFICIENT_SCOPE'});assert.equal(scopeFor('remember'),'osg:write');assert.equal(scopeFor('supersede'),'osg:write');assert.equal(scopeFor('recall'),'osg:read');assert.equal(scopeFor('init'),'osg:admin');assert.equal(scopeFor('export'),'osg:admin');assert.equal(scopeFor('import'),'osg:admin');});
test('bounded stream and declared length rejected',async()=>{await assert.rejects(boundedBytes(req('abcdef'),5),{code:'BODY_LIMIT'});await assert.rejects(boundedBytes(req('a',{'content-length':'100'}),5),{code:'BODY_LIMIT'});assert.equal(new TextDecoder().decode(await boundedBytes(req('abc'),3)),'abc');});
test('invalid JSON, invalid content type and compressed bodies rejected',async()=>{await assert.rejects(readJson(req('not json')),{code:'INVALID_JSON'});await assert.rejects(readJson(req('{}',{'content-type':'text/plain'})),{code:'CONTENT_TYPE'});await assert.rejects(readJson(req('{}',{'content-type':'application/json','content-encoding':'gzip'})),{code:'ENCODING'});assert.deepEqual(await readJson(req('{"x":1}')),{x:1});});
test('responses never opt into caching',()=>{const r=json({ok:true});assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('x-content-type-options'),'nosniff');});

test('unfinished body times out even if producer cancellation never resolves',async()=>{
 let cancelled=false;
 const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array([123]));},cancel(){cancelled=true;return new Promise(()=>{});}});
 const request=new Request('https://localhost/api',{method:'POST',body:stream,duplex:'half'});
 await assert.rejects(boundedBytes(request,100,30),{code:'BODY_TIMEOUT'});
 assert.equal(cancelled,true);
 assert.equal(new TextDecoder().decode(await boundedBytes(req('ok'),5,30)),'ok');
});
test('cancelled request releases an unfinished body',async()=>{
 const ctrl=new AbortController();let cancelled=false;
 const stream=new ReadableStream({cancel(){cancelled=true;}});
 const request=new Request('https://localhost/api',{method:'POST',body:stream,duplex:'half',signal:ctrl.signal});
 const pending=boundedBytes(request,100,1000);ctrl.abort();
 await assert.rejects(pending,{code:'REQUEST_ABORTED'});assert.equal(cancelled,true);
});
test('unknown and inherited error codes map to controlled HTTP 500',async()=>{
 const {fault}=await import('../src/errors.ts');
 for(const code of ['constructor','__proto__','toString','UNKNOWN'])assert.equal(fault({code}).status,500);
 assert.equal(fault({code:'STALE_HEAD'}).status,409);
});
