import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';

export async function convertPending(store) {
  const items=store.db.prepare("SELECT * FROM blobs WHERE status IN ('downloaded','conversion_pending') ORDER BY updated_at").all();
  let converted=0,pending=0,failed=0;
  const ocrReady=await fetch('http://127.0.0.1:8829/health').then(r=>r.ok).catch(()=>false);
  for(const item of items){
    const full=path.join(store.runtimeDir,item.path); const ext=path.extname(full).toLowerCase();
    try{
      let content;
      if(['.png','.jpg','.jpeg','.gif','.webp','.bmp'].includes(ext)){
        if(!ocrReady){store.db.prepare("UPDATE blobs SET status='conversion_pending',error='PaddleOCR unavailable',updated_at=datetime('now') WHERE hash=?").run(item.hash);pending++;continue;}
        const form=new FormData();form.set('file',new Blob([await readFile(full)]),path.basename(full));form.set('language','zh');
        const r=await fetch('http://127.0.0.1:8829/ocr',{method:'POST',body:form});if(!r.ok)throw new Error(`OCR HTTP ${r.status}`);content=JSON.stringify(await r.json(),null,2);
      }else if(['.pdf','.doc','.docx','.xls','.xlsx','.ppt','.pptx'].includes(ext)){
        content=await runLiteParse(full,ocrReady);
      }else{store.db.prepare("UPDATE blobs SET status='unsupported',error='unsupported format',updated_at=datetime('now') WHERE hash=?").run(item.hash);continue;}
      const rel=path.join('derived',`${item.hash}.txt`);await mkdir(path.dirname(path.join(store.runtimeDir,rel)),{recursive:true});await writeFile(path.join(store.runtimeDir,rel),content);
      store.db.prepare("UPDATE blobs SET status='converted',derived_path=?,error=NULL,updated_at=datetime('now') WHERE hash=?").run(rel,item.hash);converted++;
    }catch(error){store.db.prepare("UPDATE blobs SET status='conversion_failed',error=?,updated_at=datetime('now') WHERE hash=?").run(error.message,item.hash);failed++;}
  }
  return {total:items.length,converted,pending,failed,ocrReady};
}
function runLiteParse(file,ocrReady){return new Promise((resolve,reject)=>{const args=['parse',file];if(ocrReady)args.push('--ocr-server-url','http://127.0.0.1:8829/ocr','--ocr-language','zh');const p=spawn('lit',args,{stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);p.on('error',reject);p.on('close',code=>code===0?resolve(out):reject(new Error(err.trim()||`lit exit ${code}`)));});}
