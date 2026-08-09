import { sleep } from './util.mjs';

const BOSS_CHAT_URL='https://www.zhipin.com/web/geek/chat';

export async function resolveBossPage(pages,createPage){
  const existing=pages.find(x=>x.type==='page'&&/zhipin\.com\/web\/geek\/chat/.test(x.url));
  return existing||await createPage(BOSS_CHAT_URL);
}

export class CDPError extends Error { constructor(message, code = 2) { super(message); this.exitCode = code; } }

export class CDP {
  constructor(ws) {
    this.ws = ws; this.seq = 0; this.pending = new Map(); this.listeners = new Set();
    ws.addEventListener('message', event => {
      const msg = JSON.parse(event.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        msg.error ? p.reject(new CDPError(msg.error.message, 5)) : p.resolve(msg.result);
      }
      for (const listener of this.listeners) listener(msg);
    });
  }
  static async connect(port = 9222) {
    let pages;
    try { pages = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json()); }
    catch { throw new CDPError(`Chrome/CDP 不可达：127.0.0.1:${port}`, 2); }
    const page=await resolveBossPage(pages,async url=>{
      let browser;
      try{
        const version=await fetch(`http://127.0.0.1:${port}/json/version`).then(r=>r.json());
        browser=await CDP.connectWebSocket(version.webSocketDebuggerUrl);
        const {targetId}=await browser.send('Target.createTarget',{url});
        for(let i=0;i<20;i++){
          const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());
          const created=targets.find(x=>x.id===targetId);
          if(created?.webSocketDebuggerUrl)return created;
          await sleep(100);
        }
        throw new CDPError('已创建 BOSS 聊天页，但无法连接页面 Target',2);
      }finally{browser?.close();}
    });
    return CDP.connectWebSocket(page.webSocketDebuggerUrl);
  }
  static async connectTarget(targetId, port = 9222) {
    const targets=await fetch(`http://127.0.0.1:${port}/json/list`).then(r=>r.json());
    const target=targets.find(x=>x.id===targetId);
    if(!target?.webSocketDebuggerUrl)throw new CDPError(`找不到 CDP Target：${targetId}`,2);
    return CDP.connectWebSocket(target.webSocketDebuggerUrl);
  }
  static async connectWebSocket(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new CDPError('连接 CDP 超时', 2)), 10_000);
      ws.addEventListener('open', () => { clearTimeout(timer); resolve(); }, { once: true });
      ws.addEventListener('error', () => { clearTimeout(timer); reject(new CDPError('连接 CDP 失败', 2)); }, { once: true });
    });
    return new CDP(ws);
  }
  send(method, params = {}) {
    const id = ++this.seq; this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new CDPError(result.exceptionDetails.text || '页面脚本异常', 5);
    return result.result.value;
  }
  async pageFetch(url, options = {}) {
    const expression = `(async()=>{const r=await fetch(${JSON.stringify(url)},${JSON.stringify({ credentials: 'include', ...options })});const text=await r.text();return {status:r.status,url:r.url,text};})()`;
    const result = await this.evaluate(expression);
    if (result.status === 401 || result.status === 403 || /login|security-check|captcha/i.test(result.url)) throw new CDPError('BOSS 登录失效或触发安全验证，请人工处理后重试', 3);
    let payload; try { payload = JSON.parse(result.text); } catch { throw new CDPError(`接口返回非 JSON（HTTP ${result.status}）`, 4); }
    if (payload.code && payload.code !== 0) throw new CDPError(`BOSS 接口错误 ${payload.code}: ${payload.message || 'unknown'}`, 4);
    return payload;
  }
  async pageFetchBinary(url) {
    const expression=`(async()=>{const r=await fetch(${JSON.stringify(url)},{credentials:'include'});const bytes=new Uint8Array(await r.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));return{status:r.status,url:r.url,contentType:r.headers.get('content-type')||'',base64:btoa(binary)};})()`;
    const result=await this.evaluate(expression);
    return{status:result.status,url:result.url,contentType:result.contentType,buffer:Buffer.from(result.base64,'base64')};
  }
  close() { this.ws.close(); }
}

export async function captureContactResponses(cdp, waitMs = 5000) {
  const bodies = [];
  const requests = new Map();
  await cdp.send('Network.enable'); await cdp.send('Page.enable');
  const off = cdp.on(async msg => {
    if (msg.method === 'Network.responseReceived' && /\/wapi\/zprelation\/friend\/(getGeekFriendList\.json|geekFilterByLabel)/.test(msg.params.response.url)) {
      requests.set(msg.params.requestId, msg.params.response.url);
    }
    if (msg.method === 'Network.loadingFinished' && requests.has(msg.params.requestId)) {
      try {
        const result = await cdp.send('Network.getResponseBody', { requestId: msg.params.requestId });
        bodies.push({ url: requests.get(msg.params.requestId), body: JSON.parse(result.body) });
      } catch {}
    }
  });
  await cdp.send('Page.reload', { ignoreCache: false });
  await sleep(waitMs);
  const expectedCount=()=>Math.max(0,...bodies.map(x=>x.body?.zpData?.friendList?.length||0));
  const observedCount=()=>{
    const ids=new Set();
    for(const x of bodies)for(const row of x.body?.zpData?.result||[])if(row.securityId)ids.add(String(row.encryptBossId||row.uid));
    return ids.size;
  };
  await scrollContactList(cdp,{expectedCount:expectedCount(),getObservedCount:observedCount});
  await sleep(1500); off();
  const current = await cdp.evaluate('({url:location.href,title:document.title})');
  if (!/zhipin\.com\/web\/geek\/chat/.test(current.url)) throw new CDPError('BOSS 页面不在聊天页，可能需要登录或安全验证', 3);
  return bodies;
}

export async function scrollContactList(cdp, options = {}) {
  const wait=options.wait||sleep;
  const expectedCount=Number(options.expectedCount||0);
  const getObservedCount=options.getObservedCount||(()=>0);
  const maxRounds=Number(options.maxRounds||200);
  const idleLimit=Number(options.idleLimit||8);
  let idle=0,rounds=0,observedCount=getObservedCount();
  for(;rounds<maxRounds&&idle<idleLimit;rounds++){
    const state=await cdp.evaluate(`(()=>{const e=[...document.querySelectorAll('*')].find(x=>x.scrollHeight>x.clientHeight+20&&x.querySelector?.('.friend-content-warp'));if(!e)return null;const before=e.scrollTop;e.scrollTop=Math.min(e.scrollHeight,e.scrollTop+Math.max(300,e.clientHeight*.8));e.dispatchEvent(new Event('scroll',{bubbles:true}));return{before,after:e.scrollTop,max:e.scrollHeight-e.clientHeight,scrollHeight:e.scrollHeight}})()`);
    if(!state)throw new CDPError('未找到 BOSS 联系人滚动容器，页面结构可能已变化',4);
    await wait(state.after===state.before?1500:400);
    const nextCount=getObservedCount();
    if(expectedCount&&nextCount>=expectedCount){observedCount=nextCount;rounds++;break;}
    if(nextCount>observedCount||state.after!==state.before)idle=0;else idle++;
    observedCount=nextCount;
  }
  return{rounds,observedCount,expectedCount,complete:expectedCount>0&&observedCount>=expectedCount,idleRounds:idle};
}
