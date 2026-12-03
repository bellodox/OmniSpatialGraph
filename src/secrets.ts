// SPDX-License-Identifier: Apache-2.0
import { sha256 } from '@noble/hashes/sha2.js';
import { wordlist } from '@scure/bip39/wordlists/english.js';
import { redact } from '../.generated/packages/core/src/memory.js';

// History is permanent, so credential-like text is refused, never partially redacted.
// This adds to the upstream `redact` patterns, which cover API keys and password=value.
// Detection is deliberately conservative toward refusing: a false positive costs a
// rewrite, a false negative stores a secret forever. Matched text is never reported.

// Invisible and control characters can split a pattern without changing what a reader sees.
const INVISIBLE=/[\u0000-\u0008\u000b-\u001f\u007f\p{Cf}]/gu;
const ALPHABET='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const INDEX=new Map([...ALPHABET].map((c,i)=>[c,BigInt(i)]));

function base58Decode(text:string):Uint8Array|null{
  let n=0n;for(const c of text){const v=INDEX.get(c);if(v===undefined)return null;n=n*58n+v;}
  const bytes:number[]=[];while(n>0n){bytes.push(Number(n&0xffn));n>>=8n;}
  for(const c of text){if(c!=='1')break;bytes.push(0);}
  return Uint8Array.from(bytes.reverse());
}
function checksumOk(data:Uint8Array):boolean{
  if(data.length<5)return false;
  const body=data.subarray(0,-4),check=sha256(sha256(body));
  return [0,1,2,3].every(i=>check[i]===data[data.length-4+i]);
}
// Base58Check private keys of any network: WIF (37 or 38 bytes, valid checksum) and
// BIP32 extended private keys (82 bytes, private key marker 0x00). Public addresses
// (25 bytes) and extended public keys fail both tests.
function hasBase58PrivateKey(text:string):boolean{
  for(const run of text.match(/[1-9A-HJ-NP-Za-km-z]{51,}/g)??[]){
    for(let i=0;i<run.length;i++)for(const len of [51,52,111,112]){
      if(i+len>run.length)continue;
      const data=base58Decode(run.slice(i,i+len));
      if(!data||!checksumOk(data))continue;
      if(data.length===37||data.length===38||(data.length===82&&data[45]===0))return true;
    }
  }
  return false;
}
const words=new Set(wordlist);
// Twelve or more BIP39 words in a row, the shortest recovery phrase length. Enumeration
// markers ("1.", "2)", "#3") and list punctuation between words are skipped, so numbered
// and comma-separated phrases are caught. No checksum is required: a partial or mistyped
// phrase is still sensitive, and ordinary prose rarely has 12 consecutive wordlist words.
function hasMnemonic(text:string):boolean{
  let run=0;
  for(const token of text.toLowerCase().match(/[a-z]+|\d+[.)]?|#\d+|[^a-z\d\s]+/g)??[]){
    if(words.has(token)){if(++run>=12)return true;continue;}
    if(/^(?:\d+[.)]?|#\d+|[,;\-]+)$/.test(token)&&run>0)continue;
    run=0;
  }
  return false;
}
const KEYWORD='(?:secret|token|api[ _-]?key|apikey|password|passwd|passphrase|credential|bearer|private[ _-]?key|privkey|signing[ _-]?key|seed|mnemonic|wif)';
const SPECIFIC:RegExp[]=[
  /\bn(?:sec|cryptsec)1[02-9ac-hj-np-z]{20,}/i,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bnpm_[A-Za-z0-9]{36}\b/,
  /\bglpat-[A-Za-z0-9_-]{20,}/,
  /\b(?:private[ _-]?key|privkey|secret[ _-]?key|seed|wif)\b[^\n]{0,24}?\b[0-9a-f]{64}\b/i
];
const CONTEXT=new RegExp(`\\b${KEYWORD}\\b[^\\n]{0,24}?(?<![A-Za-z0-9_\\-+/=])([A-Za-z0-9_\\-+/=]{24,})(?![A-Za-z0-9_\\-+/=])`,'gi');
// A credential-like value has letters and digits and at least one 16+ character stretch
// without separators. Ordinary identifiers built from short words and version suffixes
// (2024_create_users_table_v2, rate_limit_per_minute_v2) are not refused.
function hasContextToken(text:string):boolean{
  for(const m of text.matchAll(CONTEXT)){
    const value=m[1];
    if(/[A-Za-z]/.test(value)&&/[0-9]/.test(value)&&value.split(/[_\-./]+/).some(part=>part.length>=16))return true;
  }
  return false;
}
export function containsSecret(text:string):boolean{
  const normalized=text.normalize('NFC'),stripped=normalized.replace(INVISIBLE,'');
  if(redact(normalized).changed||redact(stripped).changed)return true;
  return SPECIFIC.some(p=>p.test(stripped))||hasContextToken(stripped)||hasBase58PrivateKey(stripped)||hasMnemonic(stripped);
}
