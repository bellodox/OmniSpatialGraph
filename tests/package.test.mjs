// Copyright 2026 Vlad Bellomorski
// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
const manifest=JSON.parse(await readFile('package.json','utf8'));
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
test('private cloud root dependency declarations agree with reviewed lockfile',()=>{
 assert.equal(manifest.name,'osg-cloud');assert.equal(manifest.private,true);assert.equal(manifest.license,'Apache-2.0');
 assert.equal(lock.version,manifest.version);assert.equal(lock.packages[''].version,manifest.version);
 for(const key of ['dependencies','devDependencies','optionalDependencies','engines'])assert.deepEqual(lock.packages[''][key],manifest[key]);
 assert.equal(manifest.devDependencies.typescript,'5.9.3');assert.equal(manifest.dependencies.typescript,undefined);
 for(const [name,version] of [['@lancedb/lancedb','0.40.0'],['apache-arrow','18.1.0']])assert.equal(manifest.devDependencies[name],version);
 assert.equal(manifest.optionalDependencies['@huggingface/transformers'],'4.3.1');
 assert.equal(manifest.overrides['@huggingface/transformers@4.3.1'].sharp,'0.35.5');
});
test('compiled checkout exports expose both adapters and all retained core APIs',async()=>{
 const core=await import('osg-cloud/core');assert.equal(core.hash({a:1}),'015abd7f5cc57a2dd94b7590f04ad8084273905ee33ec5cebeae62276a97f862');
 assert.equal(typeof (await import('osg-cloud/storage-cloudflare')).SQLiteGraphPort,'function');
 assert.equal(typeof (await import('osg-cloud/storage-lance')).openStore,'function');
 assert.equal(typeof (await import('osg-cloud/world')).WorldGraph,'function');
 assert.equal(typeof (await import('osg-cloud/participation')).ParticipationGraph,'function');
 for(const folder of ['cli','core','contracts','storage-lance','storage-cloudflare','indexing-kilo']){
  const names=await readdir(path.join('dist',folder,'src'));assert.ok(names.includes('index.js'));assert.ok(names.includes('index.d.ts'));
 }
 for(const folder of ['core','contracts'])for(const name of await readdir(path.join('packages',folder,'src')))if(name.endsWith('.ts'))assert.doesNotMatch(await readFile(path.join('packages',folder,'src',name),'utf8'),/(?:from|import\()\s*['"](?:node:|@lancedb\/)/);
});
