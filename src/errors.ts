// SPDX-License-Identifier: Apache-2.0
import { CloudflareStorageError } from '../packages/storage-cloudflare/src/index.ts';
export class CloudError extends Error {
  readonly code: string;
  readonly httpStatus: number;
  constructor(code: string, message: string, httpStatus = 400) {
    super(message); this.code = code; this.httpStatus = httpStatus;
  }
}
export function fault(error: unknown): {status:number; error:{code:string;message:string}} {
  if (error instanceof CloudError) return {status:error.httpStatus,error:{code:error.code,message:error.message}};
  if (error instanceof CloudflareStorageError) {
    const status = {invalid:400,limit:413,conflict:409,unavailable:503}[error.kind];
    return {status,error:{code:error.code,message:error.message}};
  }
  // Recognize a narrow list of OSG errors; never forward untrusted raw inputs, stack traces or SQL.
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  const known: Record<string,[number,string]> = {
    STALE_HEAD:[409,'Graph HEAD changed. Recall/status again and review before retrying.'],
    INVALID_SCHEMA:[400,'Invalid graph input.'], INVALID_DELTA:[400,'Invalid graph delta.'],
    USAGE:[400,'Invalid graph request.'], COMMIT_NOT_FOUND:[404,'Commit not found.'],
    BRANCH_NOT_FOUND:[404,'Branch not found.'], NOT_INITIALIZED:[503,'Graph not initialized; contact the operator.'],
    VERIFY_FAILED:[503,'Graph verification failed; stop writes and investigate.'],
    STATE_CONFLICT:[503,'Graph state conflict; stop writes and investigate.']
  };
  const entry=Object.hasOwn(known,code)?known[code]:undefined;
  return entry ? {status:entry[0],error:{code,message:entry[1]}} : {status:500,error:{code:'INTERNAL',message:'Operation failed; no success was acknowledged. Inspect status and the original idempotency key before retrying.'}};
}
