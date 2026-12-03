// SPDX-License-Identifier: Apache-2.0
import { z } from 'zod';
import type { GraphOperation } from './http.ts';
import { DOMAIN_PATTERN } from './domains.ts';
import { MAX_ROWS } from '../packages/storage-cloudflare/src/index.ts';
const exactHead=z.string().regex(/^(ROOT|c[0-9a-f]{64})$/);
const commitSelector=z.string().regex(/^(ROOT|c[0-9a-f]{11,64})$/);
const entity=z.string().min(1).max(512);
const text=(max:number)=>z.string().trim().min(1).max(max);
const key=z.string().regex(/^[A-Za-z0-9._:-]{12,128}$/);
const episode=z.string().regex(/^agent:episode:[A-Za-z0-9._:%-]{1,128}$/);
export const empty=z.object({}).strict();
export const recall=z.object({query:text(1000).optional(),entity:entity.optional(),max_tokens:z.number().int().min(256).max(3000).default(1600),at_commit:commitSelector.optional(),at_time_micros:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional()}).strict().refine(v=>Boolean(v.query)!==Boolean(v.entity),{message:'Supply query or entity, not both.'});
// Keep MCP input as a plain object schema; the service enforces the XOR after parsing.
export const recallTool=z.object({query:text(1000).optional(),entity:entity.optional(),max_tokens:z.number().int().min(256).max(3000).default(1600),at_commit:commitSelector.optional(),at_time_micros:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional()}).strict();
const fields={
  expected_head:exactHead,
  idempotency_key:key,
  task:text(240),decision:text(1000),outcome:text(600),
  tags:z.array(text(64)).max(8).default([]),
  topics:z.array(z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/)).max(6).default([]),
  entities:z.array(entity).max(12).default([]),
  source_ref:text(240).optional()
};
export const remember=z.object(fields).strict();
export const supersede=z.object({...fields,supersedes:z.array(episode).min(1).max(6)}).strict();
export const history=z.object({entity,at_commit:commitSelector.optional()}).strict();
export const diff=z.object({from:commitSelector,to:commitSelector}).strict();
// Verified rows are validated independently; never pass user-supplied proposals to core.commit.
export const importSnapshot=z.object({confirm:z.literal('IMPORT INTO EMPTY GRAPH'),snapshot:z.object({format:z.literal('osg-cloud-snapshot-v1'),head:exactHead,rows:z.array(z.unknown()).min(1).max(MAX_ROWS)}).strict()}).strict();
export const init=z.object({confirm:z.literal('INITIALIZE NEW GRAPH')}).strict();
export const schemas={init,status:empty,recall,history,diff,verify:empty,remember,supersede,export:empty,import:importSnapshot} satisfies Record<GraphOperation,z.ZodType>;
export type RememberInput=z.infer<typeof remember> & {supersedes?:string[]};

// Domain selection belongs to transport, not the OSG core schema.
const domain=z.string().regex(DOMAIN_PATTERN).describe('Exact registered knowledge domain.');
const routing={domain};
export const domainsSchema=empty;
export const createDomainSchema=z.object({name:domain,description:z.string().trim().max(240).default('')}).strict();
export const federatedRecallTool=recallTool.extend({domains:z.union([z.literal('*'),z.array(domain).min(1).max(32)]).describe('One or more domain names, or * for all registered domains.')});
export const mcpSchemas={status:empty.extend(routing),recall:federatedRecallTool,history:history.extend(routing),diff:diff.extend(routing),verify:empty.extend(routing),remember:remember.extend(routing),supersede:supersede.extend(routing),domains:domainsSchema,create_domain:createDomainSchema};
