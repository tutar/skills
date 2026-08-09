#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
import { CDP } from './lib/cdp.mjs';
import { Store } from './lib/store.mjs';
import { refreshContacts, syncConversation } from './lib/sync.mjs';
import { convertPending } from './lib/convert.mjs';
import { atomicWrite, parseJson } from './lib/util.mjs';
import { syncResumes, listResumes, exportResume } from './lib/resume.mjs';

if(Number(process.versions.node.split('.')[0])<24){console.error('需要 Node.js 24 或更高版本');process.exit(1);}
const here=path.dirname(fileURLToPath(import.meta.url));
const projectRoot=path.resolve(here,'../../..');
const runtime=process.env.BOSS_RUNTIME_DIR||path.join(projectRoot,'.runtime');
const args=process.argv.slice(2);const command=args.shift()||'help';
const store=new Store(runtime,{readOnly:['status','contacts'].includes(command)||(command==='resume'&&['list','export'].includes(args[0]))});

try{
  if(command==='status') print(store.status());
  else if(command==='contacts') print(store.contacts(args.join(' ')).map(publicContact));
  else if(command==='sync') await syncCommand();
  else if(command==='conversation') await exportConversation();
  else if(command==='jobs') await exportJobs();
  else if(command==='convert') print(await convertPending(store));
  else if(command==='resume') await resumeCommand();
  else help(command==='help'?0:1);
}catch(error){console.error(error.message);process.exitCode=error.exitCode||1;}finally{store.close();}

async function syncCommand(){
  const all=args.includes('--all');const selectors=values('--contact');const cdp=await CDP.connect(Number(value('--port')||9222));const runId=store.beginRun(all?'all':selectors.length?'contacts':'refresh');
  const stats={contacts:null,conversations:[]};
  try{
    stats.contacts=await refreshContacts(cdp,store,runId);
    let targets=[];
    if(all)targets=store.contacts().filter(x=>x.security_id);
    else if(selectors.length)targets=resolveContacts(selectors);
    else if(!args.includes('--refresh-only')&&store.status().messages===0)targets=store.contacts().filter(x=>x.security_id);
    const limit=Number(value('--limit')||0);if(limit>0)targets=targets.slice(0,limit);
    for(const contact of targets)stats.conversations.push(await syncConversation(cdp,store,contact,{maxPages:Number(value('--max-pages')||500)}));
    const conversion=args.includes('--convert')?await convertPending(store):null;
    const failed=stats.conversations.filter(x=>x.status!=='complete').length;store.finishRun(runId,failed?'partial':'complete',{...stats,conversion});print({runId,status:failed?'partial':'complete',...stats,conversion,dataAsOf:new Date().toISOString()});
  }catch(error){store.finishRun(runId,'failed',stats,error.message);throw error;}finally{cdp.close();}
}

async function exportConversation(){
  const contacts=resolveContacts(values('--contact'));const rows=store.messages(contacts.map(x=>x.contact_id));const format=value('--format')||'jsonl';const stamp=new Date().toISOString().replace(/[:.]/g,'-');const ext=format==='markdown'?'md':'jsonl';const file=path.join(runtime,'exports',`conversations-${stamp}.${ext}`);
  const data=format==='markdown'?toMarkdown(rows,contacts):rows.map(x=>JSON.stringify({...x,body:parseJson(x.body_json),raw:undefined,body_json:undefined,raw_json:undefined})).join('\n')+'\n';await atomicWrite(file,data);print({contacts:contacts.map(publicContact),messageCount:rows.length,format,path:file,dataAsOf:lastDataTime(rows)});
}
async function exportJobs(){
  const contacts=resolveContacts(values('--contact'));const ids=contacts.map(x=>x.contact_id),jobs=store.jobs(ids),messages=store.messages(ids).filter(x=>x.text||/jobDesc|salary|experience|education/i.test(x.body_json));const stamp=new Date().toISOString().replace(/[:.]/g,'-');const file=path.join(runtime,'exports',`job-evidence-${stamp}.json`);await atomicWrite(file,JSON.stringify({contacts:contacts.map(publicContact),platformJobs:jobs.map(x=>({...x,platform:parseJson(x.platform_json),platform_json:undefined})),conversationEvidence:messages.map(x=>({messageId:x.message_id,contactId:x.contact_id,time:x.time,text:x.text,body:parseJson(x.body_json)}))},null,2));print({contacts:contacts.map(publicContact),jobs:jobs.length,evidenceMessages:messages.length,path:file,dataAsOf:lastDataTime(messages)});
}
async function resumeCommand(){const sub=args.shift()||'list';if(sub==='sync'){const port=Number(value('--port')||9222);const cdp=await CDP.connect(port);try{print({...await syncResumes(cdp,store,port),dataAsOf:new Date().toISOString()});}finally{cdp.close();}}else if(sub==='list')print(listResumes(store));else if(sub==='export')print(exportResume(store,{type:value('--type')||'online',id:value('--id')}));else throw new Error(`未知 resume 子命令：${sub}`);}
function resolveContacts(selectors){if(!selectors.length)throw new Error('至少提供一个 --contact <ID|姓名|公司>');const out=[];for(const selector of selectors){const hits=store.contacts(selector);if(!hits.length)throw new Error(`未找到联系人：${selector}`);if(hits.length>1&&!hits.some(x=>x.contact_id===selector))throw new Error(`联系人“${selector}”有 ${hits.length} 个候选，请先运行 contacts ${selector} 并改用 contact_id`);out.push(hits.find(x=>x.contact_id===selector)||hits[0]);}return [...new Map(out.map(x=>[x.contact_id,x])).values()];}
function values(flag){const out=[];for(let i=0;i<args.length;i++)if(args[i]===flag&&args[i+1])out.push(args[++i]);return out;}
function value(flag){const i=args.indexOf(flag);return i>=0?args[i+1]:null;}
function publicContact(x){return{contactId:x.contact_id,name:x.name,company:x.company,title:x.title,jobId:x.job_id,jobName:x.job_name,lastTs:x.last_ts,unreadCount:x.unread_count,hasHistoryAccess:Boolean(x.security_id)};}
function lastDataTime(rows){const n=Math.max(0,...rows.map(x=>Number(x.time||0)));return n?new Date(n).toISOString():null;}
function toMarkdown(rows,contacts){const names=new Map(contacts.map(x=>[x.contact_id,x.name||x.contact_id]));return rows.map(x=>`- ${new Date(Number(x.time||0)).toISOString()} · ${names.get(x.contact_id)} · ${x.direction}\n  ${x.text||'['+x.type+']'}\n  <!-- message_id: ${x.message_id} -->`).join('\n\n')+'\n';}
function print(x){console.log(JSON.stringify(x,null,2));}
function help(code){console.log(`用法:
  boss.mjs status
  boss.mjs sync [--all | --contact <ID> ... | --refresh-only] [--limit N] [--convert] [--port 9222]
  boss.mjs contacts [姓名|公司|ID]
  boss.mjs conversation --contact <ID> ... [--format jsonl|markdown]
  boss.mjs jobs --contact <ID> ...
  boss.mjs convert
  boss.mjs resume sync [--port 9222]
  boss.mjs resume list
  boss.mjs resume export [--type online|attachment] [--id <version-id|resume-id>]`);process.exitCode=code;}
