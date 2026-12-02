// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';

const root=new URL('../',import.meta.url);
const require=createRequire(import.meta.url);

test('legacy build includes the public launcher and its indexing dependency',()=>{
  const config=ts.readConfigFile(fileURLToPath(new URL('../tsconfig.legacy.json',import.meta.url)),ts.sys.readFile);
  assert.equal(config.error,undefined);
  const parsed=ts.parseJsonConfigFileContent(config.config,ts.sys,fileURLToPath(root));
  assert.deepEqual(parsed.errors,[]);
  for(const file of ['cli/src/public.ts','cli/src/index.ts','indexing-kilo/src/index.ts','indexing-kilo/src/treesitter.ts']){
    assert.ok(parsed.fileNames.some(name=>name.replaceAll('\\','/').endsWith('/packages/'+file)),file+' must be rebuilt, not reused from stale dist');
  }
});

test('local memory dependencies are explicitly pinned and importable',async()=>{
  const manifest=JSON.parse(await readFile(new URL('package.json',root),'utf8'));
  for(const [name,version] of Object.entries({'ignore':'7.0.12','@vscode/tree-sitter-wasm':'0.3.1','tree-sitter-wasms':'0.1.13'})){
    assert.equal(manifest.devDependencies[name],version,name);
    assert.ok(require.resolve(name==='tree-sitter-wasms' ? name+'/package.json' : name));
  }
  assert.equal(manifest.optionalDependencies['@huggingface/transformers'],'4.3.1');
  assert.equal(manifest.overrides['@huggingface/transformers@4.3.1'].sharp,'0.35.5');
  const indexing=await import('../dist/indexing-kilo/src/index.js');
  assert.equal(typeof indexing.readableSource,'function');
});

test('both retained WASM grammar providers load without install scripts',async()=>{
  const {parseWithTreeSitter,closeParsers}=await import('../dist/indexing-kilo/src/treesitter.js');
  try{
    for(const [language,source] of [['typescript','export function packagingProbe(): number { return 1; }'],['c','int packagingProbe(void) { return 1; }']]){
      const parsed=await parseWithTreeSitter(language,source);
      assert.ok(parsed,language+' grammar unavailable');
      assert.ok(parsed.decls.some(declaration=>declaration.name==='packagingProbe'),language+' declaration missing');
    }
  }finally{closeParsers();}
});
