import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../skill/boss-recruiting/scripts/lib/store.mjs';

test('store upserts contacts and messages idempotently',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'boss-store-'));t.after(()=>rm(dir,{recursive:true,force:true}));const s=new Store(dir);t.after(()=>s.close());
  const id=s.upsertContact({encryptBossId:'b1',securityId:'sec',name:'招聘者',unreadMsgCount:2});assert.equal(id,'b1');
  assert.equal(s.addMessage(id,{mid:1,time:100,type:1,body:{text:'你好'}}).inserted,1);
  assert.equal(s.addMessage(id,{mid:1,time:100,type:1,body:{text:'你好'}}).inserted,0);
  assert.equal(s.status().messages,1);assert.equal(s.contacts('招聘者')[0].unread_count,2);
});

test('resume versions are content-addressed and idempotent',async t=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'boss-resume-'));t.after(()=>rm(dir,{recursive:true,force:true}));const s=new Store(dir);t.after(()=>s.close());
  const v={kind:'online',sourceId:'online',contentHash:'h1',name:'在线简历',rawPath:'r.json',markdownPath:'r.md',metadata:{updated:'now'}};
  assert.equal(Number(s.addResumeVersion(v).changes),1);assert.equal(Number(s.addResumeVersion(v).changes),0);
  assert.equal(s.resumeVersions('online').length,1);assert.equal(s.status().resumeVersions,1);
});
