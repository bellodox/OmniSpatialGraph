// SPDX-License-Identifier: Apache-2.0
// Compile-only regression: candidate callers receive required metrics; ordinary callers do not.
import {context,type ContextOptions} from '../.generated/packages/core/src/retrieval.js';
import type {GraphPort} from '../.generated/packages/contracts/src/index.js';

/** Checked by the installed compiler without invoking a store or changing runtime state. */
export async function retrievalResultTypes(store:GraphPort,options:ContextOptions){
 const stale=async()=>false;
 const candidate=await context(store,'C++20',800,stale,undefined,{candidates:{maxItems:24,maxBytes:3200,maxItemBytes:1000}});
 const omitted:number=candidate.omittedCandidates;
 const lexical:number=candidate.lexicalMatches;
 const distinct:number=candidate.distinctLexicalMatches;
 const capped:boolean=candidate.lexicalSeedLimitReached;
 const ordinary=await context(store,'C++20',800,stale);
 const explicitOrdinary=await context(store,'C++20',800,stale,undefined,{now:0});
 const unspecified=await context(store,'C++20',800,stale,undefined,options);
 const ordinaryHasNoMetrics:Extract<'omittedCandidates'|'lexicalMatches'|'distinctLexicalMatches'|'lexicalSeedLimitReached',keyof typeof ordinary> extends never?true:false=true;
 const explicitHasNoMetrics:Extract<'omittedCandidates'|'lexicalMatches'|'distinctLexicalMatches'|'lexicalSeedLimitReached',keyof typeof explicitOrdinary> extends never?true:false=true;
 if('omittedCandidates' in unspecified){const narrowed:number=unspecified.omittedCandidates;void narrowed;}
 return {omitted,lexical,distinct,capped,ordinaryHasNoMetrics,explicitHasNoMetrics};
}
