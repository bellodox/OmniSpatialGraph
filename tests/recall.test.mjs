// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateLimits,MAX_CANDIDATE_BYTES,MAX_CANDIDATE_ITEMS} from '../src/recall.ts';
test('candidate transport budget is independent of the final output budget',()=>{
 for(const n of [256,1600,3000])assert.deepEqual(candidateLimits(n),{maxItems:MAX_CANDIDATE_ITEMS,maxBytes:MAX_CANDIDATE_BYTES,maxItemBytes:n*4-2});
});
