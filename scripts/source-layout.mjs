// SPDX-License-Identifier: Apache-2.0
import {existsSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

/** Resolve the retained source boundary in either the root or nested cloud layout. */
export function sourceRoot(moduleUrl=import.meta.url){
  const project=resolve(dirname(fileURLToPath(moduleUrl)),'..');
  for(const candidate of [project,resolve(project,'..')]){
    if(existsSync(resolve(candidate,'packages/contracts/src/index.ts')))return candidate;
  }
  throw new Error('Retained packages/contracts source boundary is unavailable.');
}
