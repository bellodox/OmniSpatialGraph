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
const base='d4ba8db2150afdb4b11382c9862e0a59305b374d';
const pinnedPaths=['contracts/src/index.ts',...['hash','graph','state','memory','embedding','retrieval'].map(name=>`core/src/${name}.ts`)];
const gitAvailable=spawnSync('git',['--version']).status===0;
const gitRoot=spawnSync('git',['rev-parse','--show-toplevel'],{cwd:root,encoding:'utf8'});
const hasAncestor=gitRoot.status===0&&resolve(gitRoot.stdout.trim())===root&&spawnSync('git',['cat-file','-e',`${base}^{commit}`],{cwd:root}).status===0&&spawnSync('git',['merge-base','--is-ancestor',base,'HEAD'],{cwd:root}).status===0;
const hasHistory=hasAncestor&&spawnSync('git',['rev-parse','--is-shallow-repository'],{cwd:root,encoding:'utf8'}).stdout.trim()==='false'&&spawnSync('git',['cat-file','-e',`${base}^`],{cwd:root}).status===0;
const historyTest=(name,fn)=>test(name,{skip:hasHistory?false:'Pinned ancestor history is not available in this checkout'},fn);
const gitTest=(name,fn)=>test(name,{skip:gitAvailable?false:'Git executable not available'},fn);
const canonical=async path=>Buffer.from((await readFile(join(root,'packages',path),'utf8')).replace(/\r\n/g,'\n'));
async function copySources(directory){for(const path of pinnedPaths){const dest=join(directory,'packages',path);await mkdir(resolve(dest,'..'),{recursive:true});await writeFile(dest,await canonical(path));}}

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
  assert.equal(manifest.verifiedBase,hasAncestor);
  if(hasAncestor)assert.equal(manifest.sourceRevision,execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim());
  else assert.notEqual(manifest.ancestry,'verified');
  for(const [path,digest] of Object.entries(manifest.files)){
    const staged=await readFile(join(root,'.generated',path));
    assert.equal(createHash('sha256').update(staged).digest('hex'),digest);
    assert.deepEqual(staged,await canonical(path.slice('packages/'.length)));
    const pin=JSON.parse(await readFile(join(root,'scripts/core-source-lock.json'),'utf8'));
    assert.equal(digest,(pin.reviewedFiles[path]??pin.files[path]).sha256);
  }
});
test('nested cloud staging preserves provenance and rejects modified core',async()=>{
  const fixture=await mkdtemp(join(tmpdir(),'osg-stage-'));
  try{
    await copySources(fixture);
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

/** Exercise current scripts with exact approved bytes, including disposable Git fixtures. */
async function stagingFixture(mode,exercise){
  const temp=await mkdtemp(join(tmpdir(),'osg-stage-ci-'));
  const directory=join(temp,'checkout');await mkdir(directory);
  try{
    if(mode==='archive')await copySources(directory);
    else if(mode==='full'){
      execFileSync('git',['clone','--shared','--no-checkout',root,directory],{stdio:'pipe'});
      execFileSync('git',['checkout','HEAD','--','packages'],{cwd:directory,stdio:'pipe'});
      await copySources(directory);
    }else{
      // A synthetic commit is sufficient to test shallow missing-ancestor behavior.
      // It is not evidence of ancestry to the actual pinned upstream commit.
      const origin=join(temp,'origin');await mkdir(origin);
      await copySources(origin);
      execFileSync('git',['init','-q'],{cwd:origin});
      execFileSync('git',['add','packages'],{cwd:origin});
      execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-qm','fixture'],{cwd:origin});
      execFileSync('git',['clone','--no-local','--depth=1','--no-tags',origin,directory],{stdio:'pipe'});
    }
    await cp(join(root,'scripts'),join(directory,'scripts'),{recursive:true});
    const run=(env={})=>spawnSync(process.execPath,['scripts/stage-core.mjs'],{cwd:directory,encoding:'utf8',env:{...process.env,OSG_ALLOW_UNVERIFIED_BASE:'',...env}});
    await exercise(directory,run);
  }finally{await rm(temp,{recursive:true,force:true});}
}

/** Check every staged byte, not just the generated receipt, survives rejected input. */
async function stagedSnapshot(directory){
  return Promise.all(['source-manifest.json',...pinnedPaths.map(path=>`packages/${path}`)].map(path=>readFile(join(directory,'.generated',path))));
}

historyTest('approved hash manifest is derived from the exact seven pinned Git blobs',async()=>{
  const pin=JSON.parse(await readFile(join(root,'scripts/core-source-lock.json'),'utf8'));
  assert.equal(pin.expectedBase,base);
  assert.deepEqual(Object.keys(pin.files),pinnedPaths.map(path=>`packages/${path}`));
  for(const [path,hashes] of Object.entries(pin.files)){
    const bytes=execFileSync('git',['show',`${base}:${path}`],{cwd:root});
    assert.equal(hashes.sha256,createHash('sha256').update(bytes).digest('hex'));
    assert.equal(hashes.crlfSha256,createHash('sha256').update(Buffer.from(bytes.toString('utf8').replace(/\n/g,'\r\n'))).digest('hex'));
  }
});

gitTest('depth-one committed CI checkout builds offline without the baseline object',async()=>{
  await stagingFixture('shallow',async(directory,run)=>{
    assert.equal(execFileSync('git',['rev-parse','--is-shallow-repository'],{cwd:directory,encoding:'utf8'}).trim(),'true');
    assert.notEqual(spawnSync('git',['cat-file','-e',`${base}^{commit}`],{cwd:directory}).status,0);
    const result=run();assert.equal(result.status,0,result.stderr);
    const receipt=JSON.parse(await readFile(join(directory,'.generated/source-manifest.json'),'utf8'));
    assert.equal(receipt.verifiedBase,false);
    assert.equal(receipt.verification,'pinned-content-sha256');
    assert.equal(receipt.ancestry,'baseline-unavailable');
    for(const path of pinnedPaths)assert.deepEqual(await readFile(join(directory,'.generated/packages',path)),await canonical(path));
  });
});

historyTest('shallow ancestry remains explicitly unverified even when baseline objects are available',async()=>{
  await stagingFixture('shallow',async(directory,run)=>{
    const objects=execFileSync('git',['rev-parse','--git-path','objects'],{cwd:root,encoding:'utf8'}).trim();
    await writeFile(join(directory,'.git/objects/info/alternates'),resolve(root,objects).replaceAll('\\','/')+'\n');
    assert.equal(spawnSync('git',['cat-file','-e',`${base}^{commit}`],{cwd:directory}).status,0);
    assert.equal(spawnSync('git',['merge-base','--is-ancestor',base,'HEAD'],{cwd:directory}).status,1);
    const result=run();assert.equal(result.status,0,result.stderr);
    const receipt=JSON.parse(await readFile(join(directory,'.generated/source-manifest.json'),'utf8'));
    assert.equal(receipt.verifiedBase,false);assert.equal(receipt.ancestry,'shallow-unverified');
  });
});

for(const mode of ['archive','full'])(mode==='full'?historyTest:test)(`${mode} checkout supports absent Git only with exact pinned content`,async()=>{
  await stagingFixture(mode,async(directory,run)=>{
    const result=run({PATH:'',Path:''});assert.equal(result.status,0,result.stderr);
    const receipt=JSON.parse(await readFile(join(directory,'.generated/source-manifest.json'),'utf8'));
    assert.equal(receipt.verifiedBase,false);assert.equal(receipt.ancestry,'git-unavailable');
    const before=await stagedSnapshot(directory);
    await writeFile(join(directory,'packages/core/src/hash.ts'),'// altered\n');
    const failed=run({PATH:'',Path:''});assert.notEqual(failed.status,0);assert.match(failed.stderr,/Pinned core content mismatch/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

test('source archive with Git installed reports no checkout rather than claiming ancestry',async()=>{
  await stagingFixture('archive',async(directory,run)=>{
    const result=run();assert.equal(result.status,0,result.stderr);
    const receipt=JSON.parse(await readFile(join(directory,'.generated/source-manifest.json'),'utf8'));
    assert.equal(receipt.verifiedBase,false);assert.equal(receipt.ancestry,'git-unavailable');
  });
});

test('Git exit 128 for dubious ownership fails closed and preserves all staged bytes',async()=>{
  await stagingFixture('archive',async(directory,run)=>{
    assert.equal(run().status,0);const before=await stagedSnapshot(directory);
    await mkdir(join(directory,'tests'),{recursive:true});
    const preload=join(directory,'tests/git-dubious-ownership.mjs');
    await writeFile(preload,`
      import childProcess from 'node:child_process';
      import {syncBuiltinESMExports} from 'node:module';
      const spawnSync=childProcess.spawnSync;
      childProcess.spawnSync=(command,...args)=>command==='git'
        ? {status:128,stdout:'',stderr:'fatal: detected dubious ownership in repository; configure safe.directory\\n'}
        : spawnSync(command,...args);
      syncBuiltinESMExports();
    `);
    const failed=run({NODE_OPTIONS:`--import=${pathToFileURL(preload).href}`});
    assert.notEqual(failed.status,0,'dubious ownership must not be treated as an archive');
    assert.match(failed.stderr,/Cannot inspect Git source boundary.*exit 128/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

gitTest('nested shadow packages cannot hide modified real root core from verification',async()=>{
  await stagingFixture('shallow',async(directory)=>{
    await mkdir(join(directory,'cloud'),{recursive:true});
    await cp(join(directory,'scripts'),join(directory,'cloud/scripts'),{recursive:true});
    await cp(join(directory,'packages'),join(directory,'cloud/packages'),{recursive:true});
    await writeFile(join(directory,'packages/core/src/hash.ts'),'// altered real core\n');
    const result=spawnSync(process.execPath,['cloud/scripts/stage-core.mjs'],{cwd:directory,encoding:'utf8',env:{...process.env,OSG_ALLOW_UNVERIFIED_BASE:''}});
    assert.notEqual(result.status,0,'must reject a nested source boundary that differs from the Git root');
    assert.match(result.stderr,/source boundary.*Git root/i);
  });
});

for(const path of pinnedPaths)test(`changed pinned ${path} fails closed and preserves all staged output`,async()=>{
  await stagingFixture('archive',async(directory,run)=>{
    assert.equal(run().status,0);
    const before=await stagedSnapshot(directory);
    const source=join(directory,'packages',path);
    await writeFile(source,Buffer.concat([await readFile(source),Buffer.from('\n// tampered\n')]));
    const failed=run();assert.notEqual(failed.status,0);assert.match(failed.stderr,/Pinned core content mismatch/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

test('missing core fails closed without replacing any staged bytes',async()=>{
  await stagingFixture('archive',async(directory,run)=>{
    assert.equal(run().status,0);const before=await stagedSnapshot(directory);
    await rm(join(directory,'packages/core/src/retrieval.ts'));
    const failed=run();assert.notEqual(failed.status,0);assert.match(failed.stderr,/Pinned core source unavailable/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

test('only exact LF or exact CRLF checkout forms are accepted and staged as pinned LF',async()=>{
  await stagingFixture('archive',async(directory,run)=>{
    for(const path of pinnedPaths){
      const bytes=await canonical(path);
      await writeFile(join(directory,'packages',path),bytes.toString('utf8').replace(/\n/g,'\r\n'));
    }
    const result=run();assert.equal(result.status,0,result.stderr);
    for(const path of pinnedPaths)assert.deepEqual(await readFile(join(directory,'.generated/packages',path)),await canonical(path));
    const before=await stagedSnapshot(directory);
    const source=join(directory,'packages/core/src/hash.ts');
    await writeFile(source,(await readFile(source,'utf8')).replace('\r\n','\n'));
    const failed=run();assert.notEqual(failed.status,0);assert.match(failed.stderr,/Pinned core content mismatch/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

gitTest('non-shallow checkout with missing baseline fails rather than falling back to content-only',async()=>{
  await stagingFixture('shallow',async(directory,run)=>{
    assert.equal(run().status,0);const before=await stagedSnapshot(directory);
    // Alter only the disposable clone's shallow marker, never the real repository.
    await rm(join(directory,'.git/shallow'));
    const failed=run();assert.notEqual(failed.status,0);assert.match(failed.stderr,/baseline.*unavailable in a non-shallow/i);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

historyTest('available full history still rejects a non-descendant even with matching pinned files',async()=>{
  await stagingFixture('full',async(directory,run)=>{
    assert.equal(run().status,0);const before=await stagedSnapshot(directory);
    const earlier=execFileSync('git',['rev-parse',`${base}^`],{cwd:directory,encoding:'utf8'}).trim();
    // Move only disposable HEAD; keep the exact checked-out core bytes and scripts.
    execFileSync('git',['update-ref','--no-deref','HEAD',earlier],{cwd:directory,stdio:'pipe'});
    const failed=run();assert.notEqual(failed.status,0);assert.match(failed.stderr,/Git ancestry verification failed.*exit 1/);
    assert.deepEqual(await stagedSnapshot(directory),before);
  });
});

test('approved derivative is separately locked and original six content hashes are preserved',async()=>{
  const pin=JSON.parse(await readFile(join(root,'scripts/core-source-lock.json'),'utf8'));
  assert.deepEqual(Object.keys(pin.reviewedFiles),['packages/core/src/retrieval.ts']);
  for(const path of pinnedPaths){const key='packages/'+path,bytes=await canonical(path),approved=pin.reviewedFiles[key]??pin.files[key];assert.equal(createHash('sha256').update(bytes).digest('hex'),approved.sha256);assert.equal(createHash('sha256').update(bytes.toString('utf8').replace(/\n/g,'\r\n')).digest('hex'),approved.crlfSha256);}
  assert.notEqual(pin.reviewedFiles['packages/core/src/retrieval.ts'].sha256,pin.files['packages/core/src/retrieval.ts'].sha256);
});
