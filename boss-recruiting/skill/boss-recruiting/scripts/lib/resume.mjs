import path from 'node:path';
import { mkdir, writeFile, access } from 'node:fs/promises';
import { CDPError, CDP } from './cdp.mjs';
import { sleep, sha256, atomicWrite, safeName, parseJson } from './util.mjs';
import { convertPending } from './convert.mjs';

const RESUME_URL='https://www.zhipin.com/web/geek/resume';

export async function syncResumes(control,store,port=9222){
  const {targetId}=await control.send('Target.createTarget',{url:'about:blank',background:true});
  let page;
  try{
    page=await CDP.connectTarget(targetId,port);
    const captured=new Map(),requests=new Map();
    await page.send('Network.enable');await page.send('Page.enable');
    const off=page.on(async msg=>{
      if(msg.method==='Network.responseReceived'&&/\/wapi\/zpgeek\/resume\/(sidebar|geek\/preview\/data)\.json/.test(msg.params.response.url))requests.set(msg.params.requestId,msg.params.response.url);
      if(msg.method==='Network.loadingFinished'&&requests.has(msg.params.requestId))try{const body=await page.send('Network.getResponseBody',{requestId:msg.params.requestId});captured.set(new URL(requests.get(msg.params.requestId)).pathname,JSON.parse(body.body));}catch{}
    });
    await page.send('Page.navigate',{url:RESUME_URL});
    for(let i=0;i<20&&!captured.has('/wapi/zpgeek/resume/sidebar.json');i++)await sleep(500);
    await sleep(1500);off();
    const current=await page.evaluate('({url:location.href,title:document.title})');
    if(!/zhipin\.com\/web\/geek\/resume/.test(current.url))throw new CDPError('BOSS 简历页需要登录或安全验证',3);
    const sidebar=captured.get('/wapi/zpgeek/resume/sidebar.json')?.zpData;
    const online=captured.get('/wapi/zpgeek/resume/geek/preview/data.json')?.zpData;
    if(!sidebar||!online)throw new CDPError('未捕获在线简历或附件简历接口，页面结构可能已变化',4);
    const downloadLinks=await page.evaluate(`(()=>[...document.querySelectorAll('.annex-item')].map(e=>({name:String(e.querySelector('.annex-content a[title]')?.getAttribute('title')||''),url:String(e.querySelector('a.load-btn')?.href||'')})).filter(x=>x.url))()`);
    const onlineResult=await saveOnline(store,online,sidebar.lastUpdateTime);
    const attachmentResults=[];
    for(const meta of sidebar.attachmentList||[]){const link=downloadLinks.find(x=>x.url.includes(encodeURIComponent(meta.resumeId)))||downloadLinks.find(x=>x.name===meta.showName);attachmentResults.push(await saveAttachment(page,store,meta,link?.url));}
    const conversion=await convertPending(store);
    return{online:onlineResult,attachments:attachmentResults,conversion};
  }finally{page?.close();await control.send('Target.closeTarget',{targetId}).catch(()=>{});}
}

async function saveOnline(store,data,updatedAt){
  const stable=normalizeOnlineResume(data);const raw=JSON.stringify(stable,null,2);const hash=sha256(raw);const base=path.join('resumes','online',hash);const rawPath=`${base}.json`,markdownPath=`${base}.md`;
  await atomicWrite(path.join(store.runtimeDir,rawPath),raw+'\n');await atomicWrite(path.join(store.runtimeDir,markdownPath),onlineMarkdown(stable,updatedAt));
  const result=store.addResumeVersion({kind:'online',sourceId:'online',contentHash:hash,name:'BOSS 在线简历',platformUpdatedAt:updatedAt,rawPath,markdownPath,metadata:{lastUpdateTime:updatedAt}});
  return{contentHash:hash,created:Boolean(result.changes),rawPath:path.join(store.runtimeDir,rawPath),markdownPath:path.join(store.runtimeDir,markdownPath),platformUpdatedAt:updatedAt};
}

export function normalizeOnlineResume(data){const stable=structuredClone(data);if(stable?.extendInfo)delete stable.extendInfo.shareUrl;return stable;}

async function saveAttachment(page,store,meta,url){
  if(!url)return{resumeId:meta.resumeId,name:meta.showName,status:'download_failed',error:'未找到下载链接'};
  try{
    const response=await authenticatedDownload(page,url);const buffer=response.buffer;validateDownloadedResume(buffer,response.contentType);const hash=sha256(buffer);const ext=String(meta.suffixName||path.extname(meta.showName)||'.bin').replace(/^([^\.])/,'-$1').replace('-', '.').toLowerCase();const rel=path.join('resumes','attachments',hash.slice(0,2),`${hash}${ext}`);const full=path.join(store.runtimeDir,rel);
    try{await access(full)}catch{await mkdir(path.dirname(full),{recursive:true});await writeFile(full,buffer);}
    store.db.prepare(`INSERT INTO blobs(hash,url,mime,size,path,status,updated_at) VALUES(?,?,?,?,?,'downloaded',datetime('now')) ON CONFLICT(hash) DO UPDATE SET url=excluded.url,mime=excluded.mime,size=excluded.size,path=excluded.path,status=CASE WHEN blobs.status='converted' THEN blobs.status ELSE 'downloaded' END,error=CASE WHEN blobs.status='converted' THEN blobs.error ELSE NULL END,updated_at=datetime('now')`).run(hash,url,'application/pdf',buffer.length,rel);
    const result=store.addResumeVersion({kind:'attachment',sourceId:String(meta.resumeId),contentHash:hash,name:meta.showName,platformUpdatedAt:meta.uploadTime,rawPath:rel,blobHash:hash,metadata:meta});
    const blobStatus=store.db.prepare('SELECT status FROM blobs WHERE hash=?').get(hash)?.status||'downloaded';
    return{resumeId:meta.resumeId,name:meta.showName,contentHash:hash,created:Boolean(result.changes),path:full,status:blobStatus};
  }catch(error){return{resumeId:meta.resumeId,name:meta.showName,status:'download_failed',error:error.message};}
}

async function authenticatedDownload(page,url){
  const {cookies}=await page.send('Network.getAllCookies');
  const userAgent=await page.evaluate('navigator.userAgent');
  const cookie=cookies.filter(x=>/(^|\.)zhipin\.com$/.test(x.domain)).map(x=>`${x.name}=${x.value}`).join('; ');
  const response=await fetch(url,{headers:{cookie,'user-agent':userAgent,referer:RESUME_URL,accept:'application/pdf,application/octet-stream;q=0.9,*/*;q=0.8'},redirect:'follow'});
  const buffer=Buffer.from(await response.arrayBuffer());
  if(!response.ok)throw new Error(`HTTP ${response.status}`);
  return{buffer,contentType:response.headers.get('content-type')||''};
}

export function validateDownloadedResume(buffer,contentType=''){
  if(!buffer?.length)throw new Error('附件响应为空');
  const head=buffer.subarray(0,16).toString('utf8').trimStart();
  if(head.startsWith('{')||/json/i.test(contentType)){let message='附件下载返回 JSON';try{const j=JSON.parse(buffer.toString('utf8'));message=j.message||message;}catch{}throw new Error(message);}
  if(head.startsWith('<')||/text\/html/i.test(contentType))throw new Error('附件下载返回 HTML，登录状态可能失效');
}

export function listResumes(store){return store.resumeVersions().map(row=>({id:row.id,type:row.kind,resumeId:row.source_id,name:row.name,contentHash:row.content_hash,platformUpdatedAt:row.platform_updated_at,fetchedAt:row.fetched_at,originalPath:row.raw_path?path.join(store.runtimeDir,row.raw_path):null,markdownPath:row.markdown_path?path.join(store.runtimeDir,row.markdown_path):null,derivedPath:row.blob_hash?derivedFor(store,row.blob_hash):null}));}
export function exportResume(store,{type='online',id=null}={}){let rows=store.resumeVersions(type);if(id)rows=rows.filter(x=>String(x.id)===String(id)||x.source_id===id);if(!rows.length)throw new Error(`未找到简历：type=${type}${id?`, id=${id}`:''}`);const row=rows[0];return{id:row.id,type:row.kind,resumeId:row.source_id,name:row.name,contentHash:row.content_hash,platformUpdatedAt:row.platform_updated_at,originalPath:row.raw_path?path.join(store.runtimeDir,row.raw_path):null,markdownPath:row.markdown_path?path.join(store.runtimeDir,row.markdown_path):null,derivedPath:row.blob_hash?derivedFor(store,row.blob_hash):null,metadata:parseJson(row.metadata_json,{})};}
function derivedFor(store,hash){const b=store.db.prepare('SELECT derived_path,status,error FROM blobs WHERE hash=?').get(hash);return b?{status:b.status,path:b.derived_path?path.join(store.runtimeDir,b.derived_path):null,error:b.error}:null;}
function onlineMarkdown(data,updatedAt){const lines=['# BOSS 在线简历','',`- 平台更新时间：${updatedAt||'未知'}`,''];for(const [key,value] of Object.entries(data)){lines.push(`## ${key}`,'');if(Array.isArray(value)){for(const [i,item] of value.entries())lines.push(`### ${item?.name||item?.title||item?.companyName||item?.schoolName||`${key} ${i+1}`}`,'',formatValue(item),'');}else lines.push(formatValue(value),'');}return lines.join('\n')+'\n';}
function formatValue(value){if(value==null)return '_无_';if(typeof value!=='object')return String(value);return Object.entries(value).map(([k,v])=>typeof v==='object'?`- **${k}**: \`${JSON.stringify(v)}\``:`- **${k}**: ${String(v)}`).join('\n');}
