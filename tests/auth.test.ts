// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT,generateKeyPair,exportJWK,createLocalJWKSet } from 'jose';
import { authenticate,protectedMetadata,validateOrigin,authChallenge,type AuthEnv } from '../src/auth.ts';
const env:AuthEnv={RESOURCE_URL:'https://memory.example.com/mcp',AUTH_ISSUER:'https://id.example.com/',AUTH_JWKS_URL:'https://id.example.com/jwks',OWNER_SUB:'owner-id',OSG_API_TOKEN:'x'.repeat(48),API_TOKEN_SCOPES:'osg:read osg:admin'};
const req=(token:string,origin?:string)=>new Request(env.RESOURCE_URL,{headers:{authorization:`Bearer ${token}`,...(origin?{origin}:{})}});
test('OAuth metadata and challenge use canonical HTTPS resource; origin is restricted',()=>{
 assert.equal(protectedMetadata(env).resource,env.RESOURCE_URL);assert.match(authChallenge(env,'osg:read'),/oauth-protected-resource\/mcp/);validateOrigin(req('abc','https://memory.example.com'),env);assert.throws(()=>validateOrigin(req('abc','https://evil.example.com'),env),{code:'ORIGIN_DENIED'});assert.throws(()=>protectedMetadata({...env,RESOURCE_URL:'http://memory.example.com/mcp'}),{code:'AUTH_CONFIG'});
});
test('verified signed tokens, wrong subject, wrong audience/issuer, expiry and missing scopes',async()=>{
 const {privateKey,publicKey}=await generateKeyPair('ES256',{extractable:true});const jwk=await exportJWK(publicKey);const keys=createLocalJWKSet({keys:[{...jwk,kid:'test',alg:'ES256'}]});
 const token=async(o:{sub?:string;aud?:string;iss?:string;expiration?:string;scope?:string;client?:string;typ?:string;noJti?:boolean;age?:number}={})=>new SignJWT({...(o.scope===undefined?{scope:'osg:read'}:o.scope?{scope:o.scope}:{}),client_id:o.client??'chatgpt-client',...(o.noJti?{}:{jti:'test-token-id'})}).setProtectedHeader({alg:'ES256',kid:'test',typ:o.typ??'at+jwt'}).setSubject(o.sub??env.OWNER_SUB!).setAudience(o.aud??env.RESOURCE_URL).setIssuer(o.iss??env.AUTH_ISSUER).setIssuedAt(Math.floor(Date.now()/1000)-(o.age??0)).setExpirationTime(o.expiration??'5m').sign(privateKey);
 const a=await authenticate(req(await token()),env,false,keys);assert.equal(a.mode,'oauth');assert.equal(a.scopes.has('osg:read'),true);assert.equal(a.scopes.has('osg:write'),false);assert.match(a.actor,/^agent:cloud:[0-9a-f]{32}$/);
 const b=await authenticate(req(await token({client:'codex-client'})),env,false,keys);assert.notEqual(a.actor,b.actor);
 await assert.rejects(authenticate(req(await token({client:'codex-client'})),{...env,AUTH_CLIENT_IDS:'chatgpt-client'},false,keys),{code:'UNAUTHORIZED'});
 for(const o of [{sub:'intruder'},{aud:'https://wrong.example.com/mcp'},{iss:'https://evil.example.com/'},{expiration:'-2m'},{scope:''},{scope:'openid'},{typ:'JWT'},{noJti:true},{client:''},{age:7200},{expiration:'2h'}])await assert.rejects(authenticate(req(await token(o)),env,false,keys),{code:'UNAUTHORIZED'});
 await assert.rejects(authenticate(req('invalid-token'),env,false,keys),{code:'UNAUTHORIZED'});
 const machine=await authenticate(req(env.OSG_API_TOKEN!),env,true,keys);assert.equal(machine.mode,'machine');assert.equal(machine.scopes.has('osg:admin'),true);assert.equal(machine.scopes.has('osg:write'),false);await assert.rejects(authenticate(req(env.OSG_API_TOKEN!),env,false,keys),{code:'UNAUTHORIZED'});
});
