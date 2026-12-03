// SPDX-License-Identifier: Apache-2.0
// Stage six pinned upstream blobs and one explicitly locked retrieval derivative; Git history is additional evidence.
import { mkdir, readFile, rm, writeFile, mkdtemp, rename, realpath } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceRoot } from './source-layout.mjs';
const cloud = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = sourceRoot(import.meta.url);
const out = resolve(cloud, '.generated');
const base = 'd4ba8db2150afdb4b11382c9862e0a59305b374d';
const paths = ['contracts/src/index.ts', ...['hash','graph','state','memory','embedding','retrieval'].map(n=>`core/src/${n}.ts`)];
const pin = JSON.parse(await readFile(new URL('./core-source-lock.json', import.meta.url), 'utf8'));
if (pin.expectedBase !== base || JSON.stringify(Object.keys(pin.files)) !== JSON.stringify(paths.map(path=>'packages/'+path))) {
  throw new Error('Invalid pinned core source lock.');
}
const reviewedPath='packages/core/src/retrieval.ts';
if (JSON.stringify(Object.keys(pin.reviewedFiles??{}))!==JSON.stringify([reviewedPath]) || !['sha256','crlfSha256'].every(k=>/^[0-9a-f]{64}$/.test(pin.reviewedFiles[reviewedPath][k]))) {
  throw new Error('Invalid reviewed retrieval source lock.');
}
const approved=path=>pin.reviewedFiles[path]??pin.files[path];

/** Read local Git evidence only; partial clones must not silently fetch missing objects. */
function git(args) {
  return spawnSync('git', args, {cwd:root, encoding:'utf8', env:{...process.env,GIT_NO_LAZY_FETCH:'1',LC_ALL:'C'}, maxBuffer:4*1024*1024});
}

/** Verify the bytes actually read, allowing only the exact pinned LF or whole-file CRLF form. */
function pinnedBytes(path, data) {
  const expected = approved('packages/'+path);
  const digest = createHash('sha256').update(data).digest('hex');
  if (digest === expected.sha256) return data;
  if (digest === expected.crlfSha256) {
    const canonical = Buffer.from(data.toString('utf8').replace(/\r\n/g, '\n'));
    if (createHash('sha256').update(canonical).digest('hex') === expected.sha256) return canonical;
  }
  throw new Error(`Pinned core content mismatch: packages/${path}. Expected approved bytes from ${base}.`);
}

let revision = 'unknown';
let ancestry = 'git-unavailable';
let verifiedBase = false;
const gitRoot = git(['rev-parse','--show-toplevel']);
if (gitRoot.status === 0) {
  const actualRoot = await realpath(gitRoot.stdout.trim());
  const selectedRoot = await realpath(root);
  const sameRoot = process.platform === 'win32' ? actualRoot.toLowerCase() === selectedRoot.toLowerCase() : actualRoot === selectedRoot;
  // A stray cloud/packages must not redirect relative Git pathspecs away from the real retained core.
  if (!sameRoot) throw new Error('Retained source boundary differs from the Git root; refusing shadow packages.');
  const head = git(['rev-parse','HEAD']);
  if (head.status !== 0) throw new Error('Cannot read Git HEAD for pinned core verification.');
  revision = head.stdout.trim();
  const shallow = git(['rev-parse','--is-shallow-repository']);
  if (shallow.status !== 0) throw new Error('Cannot determine Git shallow history state.');
  const baseline = git(['cat-file','-e',`${base}^{commit}`]);
  if (baseline.status !== 0) {
    if (shallow.stdout.trim() !== 'true') throw new Error(`Pinned baseline ${base} unavailable in a non-shallow Git checkout.`);
    ancestry = 'baseline-unavailable';
  } else {
    const ancestor = git(['merge-base','--is-ancestor',base,'HEAD']);
    if (ancestor.status === 0) { verifiedBase = true; ancestry = 'verified'; }
    else if (ancestor.status === 1 && shallow.stdout.trim() === 'true') ancestry = 'shallow-unverified';
    else throw new Error(`Git ancestry verification failed for pinned baseline ${base} (exit ${ancestor.status}).`);
  }
} else if (gitRoot.error?.code !== 'ENOENT' && !(
  !gitRoot.error && gitRoot.status === 128 &&
  /^fatal: not a git repository \(or any of the parent directories\): \.git\s*$/.test(gitRoot.stderr)
)) {
  throw new Error(`Cannot inspect Git source boundary (exit ${gitRoot.status}).`);
}

// Original upstream hashes are retained. The one reviewed derivative is separately locked.
// This proves exact approved content, not authenticity of the checkout/lock itself.
const manifest = {expectedBase:base, sourceRevision:revision, verifiedBase, verification:'pinned-content-sha256', ancestry, reviewedChanges:{[reviewedPath]:{baseSha256:pin.files[reviewedPath].sha256,approvedSha256:approved(reviewedPath).sha256}}, files:{}};
const sourceBytes = new Map();
for (const path of paths) {
  let data;
  try { data = await readFile(resolve(root,'packages',path)); }
  catch { throw new Error(`Pinned core source unavailable: packages/${path}.`); }
  sourceBytes.set(path, pinnedBytes(path, data));
  manifest.files[`packages/${path}`] = approved(`packages/${path}`).sha256;
}
if (verifiedBase) {
  const original = git(['show',`${base}:${reviewedPath}`]);
  if(original.status!==0 || createHash('sha256').update(original.stdout).digest('hex')!==pin.files[reviewedPath].sha256)throw new Error('Reviewed retrieval base content mismatch.');
  const unchanged = git(['diff','--no-ext-diff','--no-textconv','--quiet',base,'--',...paths.map(path=>'packages/'+path).filter(path=>path!==reviewedPath)]);
  if (unchanged.status !== 0) throw new Error(`Tracked core differs from pinned baseline ${base} (Git diff exit ${unchanged.status}).`);
}

// Validate and write the complete next tree before replacing a previous staged build.
const temporary = await mkdtemp(resolve(cloud,'.generated-stage-'));
const next = resolve(temporary,'next');
const previous = resolve(temporary,'previous');
try {
  for (const [path,data] of sourceBytes) {
    const dest = resolve(next,'packages',path);
    await mkdir(dirname(dest),{recursive:true});
    await writeFile(dest,data);
  }
  await writeFile(resolve(next,'source-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
} catch (error) {
  await rm(temporary,{recursive:true,force:true});
  throw error;
}
let hadPrevious = false;
try {
  try { await rename(out,previous); hadPrevious = true; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  await rename(next,out);
} catch (error) {
  // If restoration itself fails, keep the backup directory rather than deleting the last good build.
  if (hadPrevious) await rename(previous,out);
  await rm(temporary,{recursive:true,force:true});
  throw error;
}
await rm(temporary,{recursive:true,force:true});
console.log(`Staged ${paths.length} source files from ${revision}; approved content verified (one retrieval derivative), ancestry: ${ancestry}. No LanceDB/native code included.`);
