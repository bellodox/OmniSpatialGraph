// SPDX-License-Identifier: Apache-2.0
// Copy the actual branch core into an isolated build directory. Never alter upstream.
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceRoot } from './source-layout.mjs';
const cloud = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = sourceRoot(import.meta.url);
const out = resolve(cloud, '.generated');
const base = 'd4ba8db2150afdb4b11382c9862e0a59305b374d';
const paths = ['contracts/src/index.ts', ...['hash','graph','state','memory','embedding','retrieval'].map(n=>`core/src/${n}.ts`)];
let revision = 'unknown';
let verifiedBase=false;
try {
  revision = execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  execFileSync('git',['merge-base','--is-ancestor',base,'HEAD'],{cwd:root,stdio:'ignore'});
  execFileSync('git',['diff','--quiet',base,'--',...paths.map(p=>'packages/'+p)],{cwd:root,stdio:'ignore'});
  verifiedBase=true;
} catch {
  if (process.env.OSG_ALLOW_UNVERIFIED_BASE !== '1') throw new Error(`Expected unchanged core source in a Git checkout descended from ${base}. Fetch multi history first; review any core changes. For an explicitly reviewed source archive set OSG_ALLOW_UNVERIFIED_BASE=1.`);
}
const manifest = {expectedBase:base, sourceRevision:revision, verifiedBase, files:{}};
const sourceBytes=new Map();
// Check inputs before removing a previously staged build.
for (const path of paths) {
  const data = verifiedBase ? execFileSync('git',['show',`${base}:packages/${path}`],{cwd:root,maxBuffer:4*1024*1024}) : await readFile(resolve(root,'packages',path));
  sourceBytes.set(path,data);
  manifest.files[`packages/${path}`] = createHash('sha256').update(data).digest('hex');
}
await rm(out,{recursive:true,force:true});
for(const path of paths){
  const dest=resolve(out,'packages',path);
  await mkdir(dirname(dest),{recursive:true});
  await writeFile(dest,sourceBytes.get(path));
}
await writeFile(resolve(out,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(`Staged ${paths.length} upstream source files from ${revision}. No LanceDB/native code included.`);
