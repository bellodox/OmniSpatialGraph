// SPDX-License-Identifier: Apache-2.0
// The retrieval ceiling is independent of the final item-array budget. Each
// candidate must fit individually; local cumulative packing uses only this
// separately bounded transport limit. The Worker performs final packing once.
export const MAX_CANDIDATE_ITEMS=64;
export const MAX_CANDIDATE_BYTES=96*1024;
export function candidateLimits(maxTokens:number){
  return {maxItems:MAX_CANDIDATE_ITEMS,maxBytes:MAX_CANDIDATE_BYTES,maxItemBytes:maxTokens*4-2};
}

export const CORE_SEED_LIMIT=24;
