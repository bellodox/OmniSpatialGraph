// SPDX-License-Identifier: Apache-2.0
import { createRemoteJWKSet,jwtVerify,type JWTVerifyGetKey } from 'jose';
import type { AuthInfo } from '@modelcontextprotocol/server';
import { CloudError } from './errors.ts';
import { parseScopes,scopes,type Scope } from './http.ts';
export interface AuthEnv {
  RESOURCE_URL:string; AUTH_ISSUER:string; AUTH_JWKS_URL:string; OWNER_SUB?:string; AUTH_CLIENT_IDS?:string;
  OSG_API_TOKEN?:string; API_TOKEN_SCOPES?:string; ALLOWED_ORIGINS?:string;
  /** Longest accepted OAuth access-token lifetime in seconds: 300..86400, default 3600. */
  AUTH_MAX_TOKEN_SECONDS?:string;
  /** "true" lets an OAuth token carry osg:admin. Off by default: assistants only read and append. */
  AUTH_OAUTH_ADMIN?:string;
}
export type Principal = {actor:string;scopes:Set<string>} & ({mode:'oauth';authInfo:AuthInfo}|{mode:'machine'});
export function httpsUrl(value:string|undefined,label:string):URL {
  try{const u=new URL(value??'');if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.hostname.endsWith('.invalid'))throw Error();return u;}catch{throw new CloudError('AUTH_CONFIG',`${label} requires an explicitly configured HTTPS URL.`,503);}
}
export function resource(env:AuthEnv):URL {const u=httpsUrl(env.RESOURCE_URL,'RESOURCE_URL');if(u.pathname!=='/mcp'||u.href!==env.RESOURCE_URL)throw new CloudError('AUTH_CONFIG','RESOURCE_URL must be the exact canonical /mcp URL.',503);return u;}
// Scopes an OAuth client may hold. osg:admin (domain creation, export) stays with the operator's
// REST credential unless explicitly enabled, and is then also the only time it is advertised.
export function oauthScopes(env:AuthEnv):Scope[]{return env.AUTH_OAUTH_ADMIN==='true'?[...scopes]:['osg:read','osg:write'];}
export function maxTokenSeconds(env:AuthEnv):number{
  const raw=env.AUTH_MAX_TOKEN_SECONDS?.trim();if(!raw)return 3600;
  const value=/^\d+$/.test(raw)?Number(raw):NaN;
  if(!Number.isSafeInteger(value)||value<300||value>86400)throw new CloudError('AUTH_CONFIG','AUTH_MAX_TOKEN_SECONDS must be an integer from 300 to 86400.',503);
  return value;
}
export function protectedMetadata(env:AuthEnv){httpsUrl(env.AUTH_ISSUER,'AUTH_ISSUER');return {resource:resource(env).href,authorization_servers:[env.AUTH_ISSUER],scopes_supported:[...oauthScopes(env),'offline_access'],bearer_methods_supported:['header'],resource_name:'OSG Cloud'};}
// Without a specific operation, ask for read and write together so a client obtains both in
// one sign-in instead of failing later on its first save.
export function authChallenge(env:AuthEnv,scope?:Scope,insufficient=false){const url=resource(env);const wanted=scope??'osg:read osg:write';return `Bearer resource_metadata="${url.origin}/.well-known/oauth-protected-resource/mcp", scope="${wanted}"${insufficient?', error="insufficient_scope", error_description="Grant the required OSG scope to continue"':''}`;}
export function validateOrigin(request:Request,env:AuthEnv){const origin=request.headers.get('origin');if(!origin)return;const allowed=new Set([resource(env).origin,...(env.ALLOWED_ORIGINS??'').split(',').map(s=>s.trim()).filter(Boolean)]);if(!allowed.has(origin))throw new CloudError('ORIGIN_DENIED','Origin is not allowed.',403);}
async function sha(value:string):Promise<Uint8Array>{return new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));}
async function constantEqual(a:string,b:string){const [x,y]=await Promise.all([sha(a),sha(b)]);let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;}
async function actor(parts:string[]){const bytes=await sha(JSON.stringify(parts));return 'agent:cloud:'+Array.from(bytes.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');}
const jwks=new Map<string,ReturnType<typeof createRemoteJWKSet>>();
function remoteKeys(url:URL){let key=jwks.get(url.href);if(!key){key=createRemoteJWKSet(url,{timeoutDuration:5000,cooldownDuration:30000,cacheMaxAge:600000});jwks.set(url.href,key);}return key;}
export async function authenticate(request:Request,env:AuthEnv,allowMachine:boolean,localKeys?:JWTVerifyGetKey):Promise<Principal>{
  const header=request.headers.get('authorization');const match=header?.match(/^Bearer ([A-Za-z0-9._~+\/-]+=*)$/i);if(!match||match[1].length>8192)throw new CloudError('UNAUTHORIZED','Bearer authorization required.',401);
  const token=match[1];
  // A separate operator-created bearer secret is useful for REST smoke tests and automation.
  // It is never accepted at /mcp. It is not a substitute for ChatGPT OAuth.
  if(allowMachine&&env.OSG_API_TOKEN&&env.OSG_API_TOKEN.length>=32&&await constantEqual(token,env.OSG_API_TOKEN)){
    const granted=parseScopes(env.API_TOKEN_SCOPES);if(![...granted].every(s=>(scopes as readonly string[]).includes(s))||!granted.size)throw new CloudError('AUTH_CONFIG','Machine token scopes must be explicitly configured.',503);
    return {actor:await actor(['machine',resource(env).href]),scopes:granted,mode:'machine'};
  }
  httpsUrl(env.AUTH_ISSUER,'AUTH_ISSUER');const audience=resource(env).href,keyUrl=httpsUrl(env.AUTH_JWKS_URL,'AUTH_JWKS_URL');
  if(!env.OWNER_SUB||env.OWNER_SUB.startsWith('replace-with-'))throw new CloudError('AUTH_CONFIG','Set exact issuer and owner subject before OAuth use.',503);
  const lifetime=maxTokenSeconds(env);
  try{
    const {payload,protectedHeader}=await jwtVerify(token,localKeys??remoteKeys(keyUrl),{issuer:env.AUTH_ISSUER,audience,algorithms:['RS256','ES256'],typ:'at+jwt',requiredClaims:['sub','exp','iat','iss','aud','client_id','jti'],maxTokenAge:lifetime,clockTolerance:5});
    if(payload.sub!==env.OWNER_SUB)throw Error('wrong owner sub');
    if(typeof payload.scope!=='string')throw Error('missing scope claim');
    if(payload.nbf!==undefined&&typeof payload.nbf!=='number')throw Error('nbf');
    const client=payload.client_id;
    if(typeof client!=='string'||!client.trim()||client.length>512||typeof payload.jti!=='string'||!payload.jti.trim())throw Error('client or token identity');
    if(protectedHeader.typ?.toLowerCase()!=='at+jwt'&&protectedHeader.typ?.toLowerCase()!=='application/at+jwt')throw Error('token type');
    const allowed=(env.AUTH_CLIENT_IDS??'').split(',').map(s=>s.trim()).filter(Boolean);
    if(allowed.length&&!allowed.includes(client))throw Error('client not allowed');
    if(typeof payload.iat!=='number'||typeof payload.exp!=='number'||payload.exp-payload.iat>lifetime||payload.exp<=payload.iat)throw Error('token lifetime');
    const allowedScopes:readonly string[]=oauthScopes(env);
    const granted=new Set([...parseScopes(payload.scope)].filter(s=>allowedScopes.includes(s)));
    if(!granted.size)throw Error('no OSG scopes');
    // Forward only cryptographically verified identity and policy-filtered scopes to the SDK.
    return {actor:await actor([env.AUTH_ISSUER,payload.sub,client]),scopes:granted,mode:'oauth',authInfo:{token,clientId:client,scopes:[...granted],expiresAt:payload.exp,resource:new URL(audience)}};
  }catch(error){
    // The client only sees a generic 401. Log the category (never the token or its claims) so
    // the operator can diagnose a provider misconfiguration with `wrangler tail`.
    // jose errors carry a code (and the failing claim); our own checks use short fixed messages;
    // anything else (for example a failed JWKS fetch) is reported by error name only.
    const e=error as {code?:unknown;claim?:unknown;message?:unknown;name?:unknown};
    const reason=typeof e.code==='string'?`${e.code}${typeof e.claim==='string'?':'+e.claim:''}`:e instanceof Error&&e.constructor===Error&&typeof e.message==='string'&&e.message.length<40?e.message:typeof e.name==='string'?e.name:'unknown';
    console.warn(JSON.stringify({event:'oauth_rejected',reason}));
    throw new CloudError('UNAUTHORIZED','Access token invalid, expired or not authorized for this owner.',401);
  }
}
