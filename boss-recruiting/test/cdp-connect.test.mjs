import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBossPage } from '../skill/boss-recruiting/scripts/lib/cdp.mjs';

test('missing BOSS chat page is created instead of reported as an error',async()=>{
  let created=0;
  const target=await resolveBossPage([],async url=>{created++;return{id:'new-chat',type:'page',url,webSocketDebuggerUrl:'ws://new-chat'};});
  assert.equal(created,1);
  assert.equal(target.id,'new-chat');
  assert.equal(target.url,'https://www.zhipin.com/web/geek/chat');
});
