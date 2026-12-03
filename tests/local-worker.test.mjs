// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {request as httpRequest} from 'node:http';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

test('disposable workerd REST proof: provisioning, retry, recall, supersession, history, export and isolation survive restart',{timeout:120000},async()=>{
  const directory=await mkdtemp(join(tmpdir(),'osg-worker-'));
  const token='synthetic-local-proof-token-000000000000';
  const options=convertV4MiniflareOptions({workers:[{name:'osg-local-proof',modules:true,scriptPath:resolve('.build/index.js'),compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],durableObjects:{OSG_MEMORY:{className:'OsgMemory',useSQLite:true},OSG_REGISTRY:{className:'OsgRegistry',useSQLite:true}},bindings:{RESOURCE_URL:'https://local.example.com/mcp',OSG_API_TOKEN:token,API_TOKEN_SCOPES:'osg:read osg:write osg:admin'}}]});
  options.resourcePersistencePath=directory;
  let runtime=new Miniflare(options);
  const request=async(op,body,expected=200,headers={})=>{
    const response=await runtime.dispatchFetch(`https://local.example.com/api/v1/${op}`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json',...headers},body:JSON.stringify(body)});
    const value=await response.json();
    assert.equal(response.status,expected,JSON.stringify(value));
    return value;
  };
  try{
    assert.equal((await request('status',{domain:'alpha'},404)).error.code,'UNKNOWN_DOMAIN');
    for(const name of ['alpha','beta'])assert.equal((await request('create_domain',{name,description:'Synthetic local proof'})).result.domain.state,'ready');
    assert.equal((await request('create_domain',{name:'alpha',description:'Synthetic local proof'})).result.domain.state,'ready');
    const base={domain:'alpha',expected_head:'ROOT',idempotency_key:'local-proof-key-0001',task:'quartzmarker',decision:'Synthetic initial choice',outcome:'Test only',topics:[],tags:[],entities:[]};
    const first=(await request('remember',base)).result;
    const retry=(await request('remember',base)).result;
    assert.equal(retry.idempotent,true);assert.equal(retry.commitId,first.commitId);
    assert.equal((await request('remember',{...base,decision:'different'},409)).error.code,'IDEMPOTENCY_CONFLICT');
    assert.equal((await request('remember',{...base,idempotency_key:'local-proof-key-stale'},409)).error.code,'STALE_HEAD');
    assert.equal((await request('remember',{...base,expected_head:first.commitId,idempotency_key:'local-proof-key-secret',decision:'password=synthetic-secret'},400)).error.code,'SECRET_DETECTED');
    const second=(await request('supersede',{...base,expected_head:first.commitId,idempotency_key:'local-proof-key-0002',task:'newtopic',decision:'Synthetic replacement',supersedes:[first.episodeId]})).result;
    const recalled=(await request('recall',{domains:['alpha','beta'],query:'quartzmarker',max_tokens:3000})).result;
    assert.equal(recalled.complete,true);
    assert.ok(recalled.groups[0].items.some(item=>item.elementId===second.episodeId));
    assert.ok(!recalled.groups[0].items.some(item=>item.elementId===first.episodeId));
    assert.equal(recalled.groups[1].graphCommitId,'ROOT');assert.deepEqual(recalled.groups[1].items,[]);
    const past=(await request('recall',{domains:['alpha'],query:'quartzmarker',at_commit:first.commitId,max_tokens:3000})).result;
    assert.equal(past.groups[0].graphCommitId,first.commitId);assert.ok(past.groups[0].items.some(item=>item.elementId===first.episodeId));
    assert.equal((await request('history',{domain:'alpha',entity:first.episodeId})).result.versions.length,1);
    assert.ok((await request('diff',{domain:'alpha',from:first.commitId,to:second.commitId})).result.added.ids.includes(second.episodeId));
    assert.equal((await request('verify',{domain:'alpha'})).result.valid,true);
    const exported=(await request('export',{domain:'alpha'})).result;
    assert.equal(exported.head,second.commitId);assert.equal(exported.format,'osg-cloud-snapshot-v1');
    assert.equal((await request('import',{},403)).error.code,'IMPORT_DISABLED');
    assert.equal((await request('status',{domain:'alpha'},403,{origin:'https://hostile.example.com'})).error.code,'ORIGIN_DENIED');
    const denied=await runtime.dispatchFetch('https://local.example.com/mcp',{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:'{}'});
    assert.equal(denied.status,503,'machine token is not accepted as MCP OAuth; OAuth configuration is deliberately absent');
    await runtime.dispose();runtime=new Miniflare(options);
    assert.equal((await request('status',{domain:'alpha'})).result.graphCommitId,second.commitId);
    assert.equal((await request('remember',base)).result.idempotent,true);
    assert.equal((await request('verify',{domain:'alpha'})).result.valid,true);
    assert.deepEqual((await request('export',{domain:'alpha'})).result,exported);
    assert.equal((await request('status',{domain:'beta'})).result.graphCommitId,'ROOT');
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});

// Exercise the real bundled Worker/SDK with a locally generated RFC 9068 access token.
// Only the issuer's JWKS is substituted by Miniflare; no production auth bypass.
import {generateKeyPair,exportJWK,SignJWT} from 'jose';
import {randomUUID} from 'node:crypto';
for(const oauthAdmin of [false,true])test(`disposable workerd authenticated MCP proof (OAuth admin ${oauthAdmin}): modern and legacy discovery, tools, scopes and owner checks`,{timeout:120000},async()=>{
 const {privateKey,publicKey}=await generateKeyPair('RS256',{extractable:true});
 const issuer='https://issuer.example.com/',url='https://local.example.com/mcp',jwksUrl=issuer+'.well-known/jwks.json',owner='synthetic-owner';
 const jwk={...await exportJWK(publicKey),kid:'fixture-key',alg:'RS256',use:'sig'};
 const now=Math.floor(Date.now()/1000),machine='synthetic-mcp-fixture-token-0000000000';
 const sign=(scope,sub=owner,expired=false,client='fixture-client')=>new SignJWT({scope,client_id:client,jti:randomUUID()}).setProtectedHeader({alg:'RS256',typ:'at+jwt',kid:jwk.kid}).setIssuer(issuer).setAudience(url).setSubject(sub).setIssuedAt(expired?now-900:now).setExpirationTime(expired?now-600:now+600).sign(privateKey);
 const full=await sign('osg:read osg:write osg:admin'),read=await sign('osg:read'),write=await sign('osg:write'),wrong=await sign('osg:read','wrong-owner'),expired=await sign('osg:read',owner,true),wrongClient=await sign('osg:read',owner,false,'wrong-client');
 let jwksCalls=0;
 const outboundService=async request=>{
  if(request.method==='GET'&&request.url===jwksUrl){jwksCalls++;return Response.json({keys:[jwk]});}
  return new Response('Unexpected outbound request',{status:502});
 };
 const options=convertV4MiniflareOptions({workers:[{name:'osg-mcp-proof',modules:true,scriptPath:resolve('.build/index.js'),compatibilityDate:'2026-12-01',compatibilityFlags:['nodejs_compat'],outboundService,durableObjects:{OSG_MEMORY:{className:'OsgMemory',useSQLite:true},OSG_REGISTRY:{className:'OsgRegistry',useSQLite:true}},bindings:{RESOURCE_URL:url,AUTH_ISSUER:issuer,AUTH_JWKS_URL:jwksUrl,OWNER_SUB:owner,AUTH_CLIENT_IDS:'fixture-client',AUTH_OAUTH_ADMIN:String(oauthAdmin),OSG_API_TOKEN:machine,API_TOKEN_SCOPES:'osg:read osg:write osg:admin'}}]});
 const runtime=new Miniflare(options);
 try{
  // Miniflare's fetch dispatcher rewrites Host to loopback. Send raw HTTP to the
  // disposable entrypoint so the real SDK sees the canonical Host, not a bypass.
  const endpoint=await runtime.ready;
  const worker={fetch:(url,init)=>new Promise((resolve,reject)=>{
   const target=new URL(url);
   const request=httpRequest(new URL(target.pathname,endpoint),{method:init.method,headers:{host:target.host,'MF-Original-URL':url,...init.headers}},response=>{
    const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('error',reject);response.on('end',()=>resolve(new Response(Buffer.concat(chunks).length?Buffer.concat(chunks):null,{status:response.statusCode,headers:response.headers})));
   });
   request.on('error',reject);request.end(init.body);
  })};
  const provision=await worker.fetch('https://local.example.com/api/v1/create_domain',{method:'POST',headers:{authorization:`Bearer ${machine}`,'content-type':'application/json'},body:JSON.stringify({name:'mcp-proof',description:'Synthetic runtime proof'})});
  assert.equal(provision.status,200,await provision.clone().text());
  let id=0;
  const rpc=async(method,params,token=full,version='2026-07-28',expected=200,notification=false,extraHeaders={})=>{
   const modern=version==='2026-07-28',requestId=++id;
   const headers={host:'local.example.com',authorization:`Bearer ${token}`,'content-type':'application/json',accept:'application/json, text/event-stream','MCP-Protocol-Version':version};
   if(modern){headers['Mcp-Method']=method;if(method==='tools/call')headers['Mcp-Name']=params.name;params={...params,_meta:{'io.modelcontextprotocol/protocolVersion':version,'io.modelcontextprotocol/clientCapabilities':{},'io.modelcontextprotocol/clientInfo':{name:'fixture',version:'1'}}};}
   const response=await worker.fetch(url,{method:'POST',headers:{...headers,...extraHeaders},body:JSON.stringify({jsonrpc:'2.0',...(notification?{}:{id:requestId}),method,params})});
   const text=await response.text();assert.equal(response.status,expected,text);
   if(expected!==200||notification)return {response,text};
   const messages=response.headers.get('content-type')?.includes('text/event-stream')?text.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>JSON.parse(line.slice(5).trim())):[JSON.parse(text)];
   const message=messages.find(m=>m.id===requestId);assert.ok(message,text);assert.equal(message.error,undefined,text);return message.result;
  };
  await rpc('server/discover',{});
  const listed=await rpc('tools/list',{});assert.deepEqual(listed.tools.map(t=>t.name).sort(),['osg_status','osg_recall','osg_history','osg_diff','osg_verify','osg_remember','osg_supersede','osg_domains',...(oauthAdmin?['osg_create_domain']:[])].sort());
  if(oauthAdmin){const created=await rpc('tools/call',{name:'osg_create_domain',arguments:{name:'mcp-admin-proof',description:'Synthetic admin tool proof'}});assert.equal(JSON.parse(created.content[0].text).result.domain.state,'ready');}
  const args={domain:'mcp-proof',expected_head:'ROOT',idempotency_key:'mcp-proof-fixture-0001',task:'mcpquartzmarker',decision:'Synthetic technical choice',outcome:'Test only',topics:[],tags:[],entities:[]};
  for(const version of ['2026-07-28','2025-11-25']){
   if(version==='2025-11-25')await rpc('initialize',{protocolVersion:version,capabilities:{},clientInfo:{name:'fixture',version:'1'}},read,version);
   for(const name of ['osg_remember','osg_supersede']){
    const denied=await rpc('tools/call',{name,arguments:args},read,version,403);
    assert.match(denied.response.headers.get('www-authenticate')??'',/^Bearer /);
    assert.match(denied.response.headers.get('www-authenticate')??'',/error="insufficient_scope"/);
    assert.match(denied.response.headers.get('www-authenticate')??'',/scope="osg:write"/);
    assert.match(denied.response.headers.get('www-authenticate')??'',/resource_metadata="https:\/\/local\.example\.com\/\.well-known\/oauth-protected-resource\/mcp"/);
    assert.equal(JSON.parse(denied.text).error,'insufficient_scope');
    assert.match(denied.response.headers.get('content-type')??'',/application\/json/);
    assert.equal(denied.response.headers.get('cache-control'),'no-store');
   }
   const readList=await rpc('tools/list',{},read,version);assert.equal(readList.tools.length,8);assert.ok(!readList.tools.some(tool=>tool.name==='osg_create_domain'));
   const readDenied=await rpc('tools/call',{name:'osg_status',arguments:{domain:'mcp-proof'}},write,version,403);
   assert.match(readDenied.response.headers.get('www-authenticate')??'',/error="insufficient_scope"/);assert.match(readDenied.response.headers.get('www-authenticate')??'',/scope="osg:read"/);
   const hostileHost=await rpc('tools/list',{},full,version,403,false,{host:'hostile.example.com'});assert.match(hostileHost.text,/Invalid Host/);
   const hostileOrigin=await rpc('tools/list',{},full,version,403,false,{origin:'https://hostile.example.com'});assert.equal(JSON.parse(hostileOrigin.text).error.code,'ORIGIN_DENIED');
   const unchanged=await rpc('tools/call',{name:'osg_status',arguments:{domain:'mcp-proof'}},read,version);
   assert.equal(JSON.parse(unchanged.content[0].text).result.graphCommitId,'ROOT','scope denial must not write');
  }
  const saved=await rpc('tools/call',{name:'osg_remember',arguments:args});assert.equal(saved.isError??false,false);const envelope=JSON.parse(saved.content[0].text);assert.equal(envelope.ok,true);
  const recalled=await rpc('tools/call',{name:'osg_recall',arguments:{domains:['mcp-proof'],query:'mcpquartzmarker',max_tokens:3000}},read);
  assert.equal(recalled.isError??false,false);assert.ok(JSON.parse(recalled.content[0].text).result.groups[0].items.some(item=>item.elementId===envelope.result.episodeId));
  for(const version of ['2026-07-28','2025-11-25'])for(const token of [wrong,expired,wrongClient,machine]){const r=await rpc('tools/list',{},token,version,401);assert.match(r.response.headers.get('www-authenticate')??'',/Bearer/);}
  const legacy='2025-11-25';const initialized=await rpc('initialize',{protocolVersion:legacy,capabilities:{},clientInfo:{name:'fixture',version:'1'}},full,legacy);assert.equal(initialized.protocolVersion,legacy);
  await rpc('notifications/initialized',{},full,legacy,202,true);
  const legacyList=await rpc('tools/list',{},read,legacy);assert.ok(legacyList.tools.some(t=>t.name==='osg_recall'));
  const legacyStatus=await rpc('tools/call',{name:'osg_status',arguments:{domain:'mcp-proof'}},read,legacy);assert.equal(JSON.parse(legacyStatus.content[0].text).result.graphCommitId,envelope.result.commitId);
  assert.ok(jwksCalls>0,'the real jose verifier must fetch the fixture JWKS');
 }finally{await runtime.dispose();}
});
