// SPDX-License-Identifier: Apache-2.0
// Explicit offline-to-local-runtime acceptance gate; never deploys remotely.
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
if(Number(process.versions.node.split('.')[0])!==24)throw new Error('Release validation requires Node.js 24 LTS.');
const manifest=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const lock=JSON.parse(readFileSync(new URL('../package-lock.json',import.meta.url),'utf8'));
const ordered=o=>JSON.stringify(Object.entries(o??{}).sort(([a],[b])=>a.localeCompare(b)));
if(lock.lockfileVersion!==3||lock.version!==manifest.version||lock.packages?.['']?.version!==manifest.version||lock.packages?.['']?.name!==manifest.name)throw new Error('Root package identity does not match the reviewed lockfile.');
for(const key of ['dependencies','devDependencies','optionalDependencies'])if(ordered(manifest[key])!==ordered(lock.packages[''][key]))throw new Error(`Dependency lock mismatch: ${key}`);
const npm=process.platform==='win32'?'npm.cmd':'npm';
for(const args of [['ci','--ignore-scripts','--include=optional'],['run','typecheck'],['test'],['run','test:legacy:full'],['run','test:worker']]){
  console.log(`Release gate: npm ${args.join(' ')}`);
  const child=spawnSync(npm,args,{cwd:root,stdio:'inherit',shell:process.platform==='win32'});
  if(child.error)throw child.error;
  if(child.status!==0)process.exit(child.status??1);
}
console.log('Local dependency, type, core, adapter and Worker gates passed. Remote deployment, OAuth and cross-conversation acceptance still required. Review any reported skips before approval.');
