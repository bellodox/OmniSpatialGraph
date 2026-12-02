// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

test('Miniflare WebSocket dependency enables bounded automatic pong buffering (GHSA-37g9-w4hg-h9qr)',()=>{
  const require=createRequire(import.meta.url);
  const fromMiniflare=createRequire(require.resolve('miniflare'));
  const {WebSocketServer}=fromMiniflare('ws');
  const server=new WebSocketServer({noServer:true});
  try{assert.equal(server.options.maxPendingAutoPongs,60);}
  finally{server.close();}
});
