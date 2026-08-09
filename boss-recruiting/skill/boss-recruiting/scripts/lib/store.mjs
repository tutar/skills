import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { json } from './util.mjs';

export class Store {
  constructor(runtimeDir, options = {}) {
    this.readOnly=Boolean(options.readOnly);
    if(!this.readOnly) mkdirSync(runtimeDir, { recursive: true });
    this.runtimeDir = runtimeDir;
    const dbPath=path.join(runtimeDir,'boss.sqlite');
    if(this.readOnly){this.tempDir=mkdtempSync(path.join(os.tmpdir(),'boss-readonly-'));const snapshot=path.join(this.tempDir,'boss.sqlite');copyFileSync(dbPath,snapshot);this.db=new DatabaseSync(snapshot);this.db.exec('PRAGMA query_only=ON;');}
    else{this.db = new DatabaseSync(dbPath);this.db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');this.migrate();}
  }
  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sync_runs(id INTEGER PRIMARY KEY,started_at TEXT NOT NULL,finished_at TEXT,scope TEXT NOT NULL,status TEXT NOT NULL,stats_json TEXT,error TEXT);
      CREATE TABLE IF NOT EXISTS contacts(
        contact_id TEXT PRIMARY KEY,security_id TEXT,name TEXT,company TEXT,title TEXT,source INTEGER,uid TEXT,
        job_id TEXT,job_name TEXT,last_ts INTEGER,unread_count INTEGER DEFAULT 0,list_state TEXT,raw_json TEXT NOT NULL,updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS conversations(
        contact_id TEXT PRIMARY KEY REFERENCES contacts(contact_id),earliest_ts INTEGER,latest_ts INTEGER,message_count INTEGER DEFAULT 0,
        completeness TEXT NOT NULL DEFAULT 'partial',has_more INTEGER DEFAULT 1,min_msg_id TEXT,last_error TEXT,updated_at TEXT
      );
      CREATE TABLE IF NOT EXISTS messages(
        message_id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES contacts(contact_id),platform_mid TEXT,time INTEGER,type INTEGER,direction TEXT,
        text TEXT,body_json TEXT NOT NULL,raw_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS messages_contact_time ON messages(contact_id,time,message_id);
      CREATE TABLE IF NOT EXISTS jobs(
        job_key TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES contacts(contact_id),platform_job_id TEXT,name TEXT,platform_json TEXT NOT NULL,updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS blobs(
        hash TEXT PRIMARY KEY,url TEXT NOT NULL,mime TEXT,size INTEGER,path TEXT NOT NULL,status TEXT NOT NULL,derived_path TEXT,error TEXT,updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS message_blobs(message_id TEXT REFERENCES messages(message_id),hash TEXT REFERENCES blobs(hash),PRIMARY KEY(message_id,hash));
      CREATE TABLE IF NOT EXISTS unread_snapshots(run_id INTEGER REFERENCES sync_runs(id),contact_id TEXT,unread_count INTEGER,PRIMARY KEY(run_id,contact_id));
      CREATE TABLE IF NOT EXISTS resume_versions(
        id INTEGER PRIMARY KEY,kind TEXT NOT NULL,source_id TEXT NOT NULL,content_hash TEXT NOT NULL,name TEXT,
        platform_updated_at TEXT,fetched_at TEXT NOT NULL,raw_path TEXT,markdown_path TEXT,blob_hash TEXT REFERENCES blobs(hash),metadata_json TEXT NOT NULL,
        UNIQUE(kind,source_id,content_hash)
      );
      CREATE INDEX IF NOT EXISTS resume_versions_kind_source ON resume_versions(kind,source_id,fetched_at DESC);
    `);
  }
  beginRun(scope) { return Number(this.db.prepare("INSERT INTO sync_runs(started_at,scope,status) VALUES(datetime('now'),?,'running')").run(scope).lastInsertRowid); }
  finishRun(id, status, stats, error = null) { this.db.prepare("UPDATE sync_runs SET finished_at=datetime('now'),status=?,stats_json=?,error=? WHERE id=?").run(status, json(stats), error, id); }
  upsertContact(c, state = 'conversation') {
    const id = String(c.encryptBossId || c.encryptFriendId || c.uid || c.friendId);
    if (!id || id === 'undefined') return null;
    this.db.prepare(`INSERT INTO contacts(contact_id,security_id,name,company,title,source,uid,job_id,job_name,last_ts,unread_count,list_state,raw_json,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(contact_id) DO UPDATE SET
      security_id=COALESCE(excluded.security_id,contacts.security_id),name=COALESCE(excluded.name,contacts.name),company=COALESCE(excluded.company,contacts.company),
      title=COALESCE(excluded.title,contacts.title),source=COALESCE(excluded.source,contacts.source),uid=COALESCE(excluded.uid,contacts.uid),
      job_id=COALESCE(excluded.job_id,contacts.job_id),job_name=COALESCE(excluded.job_name,contacts.job_name),last_ts=MAX(COALESCE(excluded.last_ts,0),COALESCE(contacts.last_ts,0)),
      unread_count=excluded.unread_count,list_state=excluded.list_state,raw_json=excluded.raw_json,updated_at=datetime('now')`)
      .run(id,c.securityId||null,c.name||null,c.brandName||c.companyName||null,c.title||c.bossTitle||null,c.friendSource??c.sourceType??0,String(c.uid||c.friendId||''),String(c.encryptJobId||c.jobId||''),c.jobName||c.positionName||null,c.lastTS||c.updateTime||0,c.unreadMsgCount||0,state,json(c));
    this.db.prepare("INSERT INTO conversations(contact_id,updated_at) VALUES(?,datetime('now')) ON CONFLICT(contact_id) DO NOTHING").run(id);
    return id;
  }
  snapshot(runId) { this.db.prepare('INSERT OR REPLACE INTO unread_snapshots SELECT ?,contact_id,unread_count FROM contacts').run(runId); }
  contacts(query = '') {
    if (!query) return this.db.prepare('SELECT * FROM contacts ORDER BY COALESCE(last_ts,0) DESC,name').all();
    const q = `%${query}%`; return this.db.prepare('SELECT * FROM contacts WHERE contact_id=? OR name LIKE ? OR company LIKE ? ORDER BY COALESCE(last_ts,0) DESC').all(query,q,q);
  }
  contact(id) { return this.db.prepare('SELECT * FROM contacts WHERE contact_id=?').get(id); }
  addMessage(contactId, m, selfUid = null) {
    const mid = String(m.mid || m.cmid || `${contactId}:${m.time}:${m.type}:${JSON.stringify(m.body).slice(0,80)}`);
    const direction = selfUid && String(m.from?.uid) === String(selfUid) ? 'outgoing' : 'incoming';
    const text = extractText(m.body);
    const result = this.db.prepare('INSERT OR IGNORE INTO messages(message_id,contact_id,platform_mid,time,type,direction,text,body_json,raw_json) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(mid,contactId,String(m.mid||''),m.time||0,m.type||m.body?.type||0,direction,text,json(m.body||{}),json(m));
    const jd = m.body?.jobDesc;
    if (jd) {
      const key = String(jd.encryptJobId || jd.jobId || `${contactId}:${jd.title||'job'}`);
      this.db.prepare(`INSERT INTO jobs(job_key,contact_id,platform_job_id,name,platform_json,updated_at) VALUES(?,?,?,?,?,datetime('now'))
        ON CONFLICT(job_key) DO UPDATE SET platform_json=excluded.platform_json,name=excluded.name,updated_at=datetime('now')`)
        .run(key,contactId,String(jd.encryptJobId||jd.jobId||''),jd.title||null,json(jd));
    }
    return { inserted: Number(result.changes), id: mid };
  }
  updateConversation(contactId, patch) {
    this.db.prepare(`UPDATE conversations SET earliest_ts=COALESCE(?,earliest_ts),latest_ts=COALESCE(?,latest_ts),message_count=(SELECT COUNT(*) FROM messages WHERE contact_id=?),completeness=?,has_more=?,min_msg_id=?,last_error=?,updated_at=datetime('now') WHERE contact_id=?`)
      .run(patch.earliest??null,patch.latest??null,contactId,patch.completeness,patch.hasMore?1:0,patch.minMsgId??null,patch.error??null,contactId);
  }
  messages(contactIds) { const marks=contactIds.map(()=>'?').join(','); return this.db.prepare(`SELECT * FROM messages WHERE contact_id IN (${marks}) ORDER BY time,message_id`).all(...contactIds); }
  jobs(contactIds) { const marks=contactIds.map(()=>'?').join(','); return this.db.prepare(`SELECT * FROM jobs WHERE contact_id IN (${marks}) ORDER BY updated_at DESC`).all(...contactIds); }
  addResumeVersion(v){return this.db.prepare(`INSERT OR IGNORE INTO resume_versions(kind,source_id,content_hash,name,platform_updated_at,fetched_at,raw_path,markdown_path,blob_hash,metadata_json) VALUES(?,?,?,?,?,datetime('now'),?,?,?,?)`).run(v.kind,v.sourceId,v.contentHash,v.name||null,v.platformUpdatedAt||null,v.rawPath||null,v.markdownPath||null,v.blobHash||null,json(v.metadata||{}));}
  resumeVersions(kind=null){return kind?this.db.prepare('SELECT * FROM resume_versions WHERE kind=? ORDER BY fetched_at DESC,id DESC').all(kind):this.db.prepare('SELECT * FROM resume_versions ORDER BY fetched_at DESC,id DESC').all();}
  status() {
    const last=this.db.prepare('SELECT id,started_at,finished_at,scope,status,stats_json,error FROM sync_runs ORDER BY id DESC LIMIT 1').get()||null;
    if(last?.stats_json){const stats=JSON.parse(last.stats_json);last.stats={contacts:stats.contacts,conversations:{total:stats.conversations?.length||0,complete:stats.conversations?.filter(x=>x.status==='complete').length||0,partial:stats.conversations?.filter(x=>x.status!=='complete').length||0},conversion:stats.conversion};delete last.stats_json;}
    return { contacts:this.db.prepare('SELECT COUNT(*) n FROM contacts').get().n,historyAccessibleContacts:this.db.prepare('SELECT COUNT(*) n FROM contacts WHERE security_id IS NOT NULL').get().n,conversationCompleteness:Object.fromEntries(this.db.prepare('SELECT completeness,COUNT(*) n FROM conversations GROUP BY completeness').all().map(x=>[x.completeness,x.n])),messages:this.db.prepare('SELECT COUNT(*) n FROM messages').get().n,jobs:this.db.prepare('SELECT COUNT(*) n FROM jobs').get().n,blobs:this.db.prepare('SELECT COUNT(*) n FROM blobs').get().n,resumeVersions:this.db.prepare('SELECT COUNT(*) n FROM resume_versions').get().n,pendingConversions:this.db.prepare("SELECT COUNT(*) n FROM blobs WHERE status IN ('downloaded','conversion_pending')").get().n,lastRun:last };
  }
  close() { this.db.close();if(this.tempDir)rmSync(this.tempDir,{recursive:true,force:true}); }
}

function extractText(body) {
  const preferred = ['text','content','title','headTitle','description','desc'];
  for (const key of preferred) if (typeof body?.[key] === 'string' && body[key].trim()) return body[key].trim();
  return null;
}
