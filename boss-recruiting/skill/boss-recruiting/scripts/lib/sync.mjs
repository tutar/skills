import { captureContactResponses, CDPError } from './cdp.mjs';
import { jitter, walkUrls, sha256, safeName } from './util.mjs';
import { mkdir, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

export async function refreshContacts(cdp, store, runId) {
  const responses = await captureContactResponses(cdp);
  let count = 0;
  for (const { url, body } of responses) {
    const state = url.includes('geekFilterByLabel') ? 'filter-index' : 'conversation';
    const list = body?.zpData?.result || body?.zpData?.friendList || [];
    for (const item of list) if (store.upsertContact(item, state)) count++;
  }
  store.snapshot(runId);
  return { observed: count, stored: store.status().contacts };
}

export async function syncConversation(cdp, store, contact, options = {}) {
  if (!contact.security_id) return { contactId:contact.contact_id,status:'partial',error:'联系人缺少 securityId，无法读取历史' };
  let maxMsgId = options.resume ? (store.db.prepare('SELECT min_msg_id FROM conversations WHERE contact_id=?').get(contact.contact_id)?.min_msg_id || '0') : '0';
  let page = 1, inserted = 0, hasMore = true, earliest = null, latest = null;
  try {
    while (hasMore) {
      const u = new URL('https://www.zhipin.com/wapi/zpchat/geek/historyMsg');
      u.searchParams.set('bossId', contact.contact_id); u.searchParams.set('maxMsgId', String(maxMsgId));
      u.searchParams.set('c','20'); u.searchParams.set('page',String(page)); u.searchParams.set('src',String(contact.source||0)); u.searchParams.set('securityId',contact.security_id);
      const data = (await cdp.pageFetch(u.href)).zpData || {};
      const messages = data.messages || [];
      for (const message of messages) {
        const result = store.addMessage(contact.contact_id,message); inserted += result.inserted;
        const t = Number(message.time||0); if(t){earliest=earliest==null? t:Math.min(earliest,t);latest=latest==null?t:Math.max(latest,t);}
        if (result.inserted) await downloadMessageAssets(store,result.id,message.body||{});
      }
      hasMore = Boolean(data.hasMore); maxMsgId = String(data.minMsgId || maxMsgId);
      if (!messages.length && hasMore) throw new Error('历史接口声明 hasMore 但未返回消息');
      if (++page > (options.maxPages || 500)) throw new Error('达到历史分页安全上限');
      if (hasMore) await jitter();
    }
    store.updateConversation(contact.contact_id,{earliest,latest,completeness:'complete',hasMore:false,minMsgId:maxMsgId});
    return {contactId:contact.contact_id,status:'complete',inserted,pages:page-1};
  } catch (error) {
    store.updateConversation(contact.contact_id,{earliest,latest,completeness:'partial',hasMore,minMsgId:maxMsgId,error:error.message});
    if (error instanceof CDPError && error.exitCode === 3) throw error;
    return {contactId:contact.contact_id,status:'partial',inserted,pages:page-1,error:error.message};
  }
}

async function downloadMessageAssets(store,messageId,body) {
  const urls = walkUrls(body).filter(u => /\.(png|jpe?g|gif|webp|bmp|pdf|docx?|xlsx?|pptx?)(\?|$)/i.test(u));
  for (const url of urls) {
    try {
      const response = await fetch(url); if(!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer()); const hash=sha256(buffer);
      const ext=(new URL(url).pathname.match(/\.[a-z0-9]{2,5}$/i)||['.bin'])[0].toLowerCase();
      const rel=path.join('blobs',hash.slice(0,2),`${hash}${ext}`); const full=path.join(store.runtimeDir,rel);
      try{await access(full)}catch{await mkdir(path.dirname(full),{recursive:true});await writeFile(full,buffer);}
      store.db.prepare(`INSERT INTO blobs(hash,url,mime,size,path,status,updated_at) VALUES(?,?,?,?,?,'downloaded',datetime('now')) ON CONFLICT(hash) DO UPDATE SET url=excluded.url,updated_at=datetime('now')`)
        .run(hash,url,response.headers.get('content-type')||'',buffer.length,rel);
      store.db.prepare('INSERT OR IGNORE INTO message_blobs(message_id,hash) VALUES(?,?)').run(messageId,hash);
    } catch (error) {
      const hash=sha256(url); const rel=path.join('blobs','failed',`${hash}-${safeName(new URL(url).pathname.split('/').pop())}`);
      store.db.prepare(`INSERT INTO blobs(hash,url,mime,size,path,status,error,updated_at) VALUES(?,?,NULL,NULL,?,'download_failed',?,datetime('now')) ON CONFLICT(hash) DO UPDATE SET error=excluded.error,updated_at=datetime('now')`).run(hash,url,rel,error.message);
    }
  }
}
