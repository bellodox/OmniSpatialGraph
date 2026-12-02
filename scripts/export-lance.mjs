// SPDX-License-Identifier: Apache-2.0
// Explicit offline export only. Never transfers data or initializes an OSG workspace.
import {lstat,readdir,readFile,realpath,writeFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const args=process.argv.slice(2);
if(args.length!==4||args[0]!=='--workspace'||args[2]!=='--out')throw Error('Usage: node cloud/scripts/export-lance.mjs --workspace <explicit-existing-workspace> --out <new-file>');
const ws=await realpath(args[1]),runtime=join(ws,'.osg'),storeDir=join(runtime,'store'),output=resolve(args[3]);
async function safeDir(path){const s=await lstat(path);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Linked or invalid runtime directory; stop.');}
async function checkTree(path){await safeDir(path);for(const entry of await readdir(path,{withFileTypes:true})){const p=join(path,entry.name);if(entry.isDirectory())await checkTree(p);else{const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink()||s.nlink!==1)throw Error('Linked or invalid runtime file; stop.');}}}
await safeDir(runtime);await checkTree(storeDir);const config=join(runtime,'config.json');const configStat=await lstat(config);if(!configStat.isFile()||configStat.isSymbolicLink()||configStat.nlink!==1)throw Error('Invalid runtime config file.');
const cfg=JSON.parse(await readFile(config,'utf8'));if(cfg.schemaVersion!==1||cfg.format!==2||typeof cfg.workspaceId!=='string')throw Error('Only format-2 workspaces are supported. Do not migrate automatically.');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');const {openStore}=await import(pathToFileURL(join(root,'dist/storage-lance/src/index.js')).href);const {verify,snapshot}=await import(pathToFileURL(join(root,'dist/core/src/graph.js')).href);
const store=await openStore(storeDir,false);try{const head=await store.head('main');if(!head)throw Error('Missing HEAD.');const all=await store.rows();verify(all);const view=snapshot(all,head);const rows=all.filter(r=>r.row_type==='head'?r.row_key==='head:main':view.reachable.has(r.commit_id));if(await store.head('main')!==head)throw Error('HEAD changed during export; stop writers and retry.');if(rows.filter(r=>r.row_type==='head').length!==1)throw Error('Unexpected branch schema.');verify(rows);const size=rows.reduce((n,r)=>n+Buffer.byteLength(JSON.stringify(r)),0);if(rows.length>20000||size>12*1024*1024)throw Error('Snapshot exceeds OSG Cloud MVP limits.');
 await writeFile(output,JSON.stringify({format:'osg-cloud-snapshot-v1',head,rows})+'\n',{flag:'wx',mode:0o600});console.log('Verified committed-lineage snapshot written. Review ALL contents for sensitive data before any upload. No network transfer performed.');
}finally{store.close?.();}
