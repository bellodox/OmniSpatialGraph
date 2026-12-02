// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFile,writeFile,mkdtemp,mkdir,cp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {sourceRoot} from '../scripts/source-layout.mjs';

const root=resolve(import.meta.dirname,'..');
test('source resolver rejects missing boundaries and prefers the nearest retained source root',async()=>{
  const fixture=await mkdtemp(join(tmpdir(),'osg-source-boundary-'));
  try{
    const moduleUrl=pathToFileURL(join(fixture,'cloud/scripts/source-layout.mjs')).href;
    assert.throws(()=>sourceRoot(moduleUrl),/Retained packages\/contracts source boundary is unavailable/);
    await mkdir(join(fixture,'packages/contracts/src'),{recursive:true});
    await writeFile(join(fixture,'packages/contracts/src/index.ts'),'// parent fixture\n');
    assert.equal(sourceRoot(moduleUrl),fixture,'nested cloud layout uses the parent boundary');
    await mkdir(join(fixture,'cloud/packages/contracts/src'),{recursive:true});
    await writeFile(join(fixture,'cloud/packages/contracts/src/index.ts'),'// nearest fixture\n');
    assert.equal(sourceRoot(moduleUrl),join(fixture,'cloud'),'the nearest boundary takes precedence over its parent');
  }finally{await rm(fixture,{recursive:true,force:true});}
});
test('root staging verifies pinned provenance and stages exact source bytes',async()=>{
  const result=spawnSync(process.execPath,['scripts/stage-core.mjs'],{cwd:root,encoding:'utf8',env:{...process.env,OSG_ALLOW_UNVERIFIED_BASE:''}});
  assert.equal(result.status,0,result.stderr);
  const manifest=JSON.parse(await readFile(join(root,'.generated/source-manifest.json'),'utf8'));
  assert.equal(manifest.verifiedBase,true);
  assert.equal(manifest.sourceRevision,execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim());
  for(const [path,digest] of Object.entries(manifest.files)){
    const staged=await readFile(join(root,'.generated',path));
    assert.equal(createHash('sha256').update(staged).digest('hex'),digest);
    assert.deepEqual(staged,execFileSync('git',['show',`${manifest.expectedBase}:${path}`],{cwd:root}));
  }
});
test('nested cloud staging preserves provenance and rejects modified core',async()=>{
  const fixture=await mkdtemp(join(tmpdir(),'osg-stage-'));
  try{
    execFileSync('git',['clone','--shared','--no-checkout',root,fixture],{stdio:'pipe'});
    execFileSync('git',['checkout','HEAD','--','packages'],{cwd:fixture,stdio:'pipe'});
    await mkdir(join(fixture,'cloud/scripts'),{recursive:true});
    await cp(join(root,'scripts'),join(fixture,'cloud/scripts'),{recursive:true});
    const run=()=>spawnSync(process.execPath,['cloud/scripts/stage-core.mjs'],{cwd:fixture,encoding:'utf8',env:{...process.env,OSG_ALLOW_UNVERIFIED_BASE:''}});
    assert.equal(run().status,0);
    const before=await readFile(join(fixture,'cloud/.generated/source-manifest.json'));
    const {appendFile}=await import('node:fs/promises');
    await appendFile(join(fixture,'packages/core/src/hash.ts'),'\n// changed\n');
    assert.notEqual(run().status,0);
    assert.deepEqual(await readFile(join(fixture,'cloud/.generated/source-manifest.json')),before);
  }finally{await rm(fixture,{recursive:true,force:true});}
});
