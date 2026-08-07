// 最小 CDP 客户端：只用 Node 内置 fetch 与 WebSocket，零第三方依赖。
// 连接本机已登录的 Chrome（--remote-debugging-port），新建页面并执行 JS。

export interface CDPMessage {
  id?: number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
  sessionId?: string;
}

export class CDPError extends Error {
  readonly exitCode: number;
  constructor(
    message: string,
    exitCode: number,
  ) {
    super(message);
    this.exitCode = exitCode;
  }
}

export class CDPConnection {
  private ws: WebSocket;
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: CDPMessage) => void; reject: (e: Error) => void }>();
  private listeners = new Set<(msg: CDPMessage) => void>();

  private constructor(ws: WebSocket) {
    this.ws = ws;
    this.ws.addEventListener("message", (ev) => {
      const data = ev.data as unknown;
      void (async () => {
        const text = typeof data === "string" ? data : await (data as Blob).text();
        let msg: CDPMessage;
        try {
          msg = JSON.parse(text) as CDPMessage;
        } catch {
          return;
        }
        if (msg.id !== undefined) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new CDPError(`CDP ${msg.error.code}: ${msg.error.message}`, 5));
            else p.resolve(msg);
          }
        } else {
          for (const l of this.listeners) l(msg);
        }
      })();
    });
  }

  static async connect(wsUrl: string, timeoutMs = 15_000): Promise<CDPConnection> {
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => {
        ws.close();
        reject(new CDPError("连接 Chrome 调试端口超时", 2));
      }, timeoutMs);
      ws.addEventListener("open", () => {
        clearTimeout(t);
        resolve();
      }, { once: true });
      ws.addEventListener("error", () => {
        clearTimeout(t);
        reject(new CDPError("连接 Chrome 调试端口失败", 2));
      }, { once: true });
    });
    return new CDPConnection(ws);
  }

  send(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<CDPMessage> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const msg = { id, method, params, ...(sessionId ? { sessionId } : {}) };
      this.ws.send(JSON.stringify(msg));
    });
  }

  onMessage(listener: (msg: CDPMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.ws.close();
  }
}

export async function getBrowserWsUrl(port: number): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`http://127.0.0.1:${port}/json/version`);
  } catch {
    throw new CDPError(
      `无法访问 http://127.0.0.1:${port}/json/version —— Chrome 是否以 --remote-debugging-port=${port} 启动？`,
      2,
    );
  }
  if (!res.ok) {
    throw new CDPError(`调试端口返回 HTTP ${res.status}`, 2);
  }
  const info = (await res.json()) as { webSocketDebuggerUrl?: string };
  if (!info.webSocketDebuggerUrl) {
    throw new CDPError("调试端口响应缺少 webSocketDebuggerUrl", 2);
  }
  return info.webSocketDebuggerUrl;
}

export interface PageHandle {
  targetId: string;
  sessionId: string;
}

export async function createPage(conn: CDPConnection): Promise<PageHandle> {
  const created = await conn.send("Target.createTarget", { url: "about:blank" });
  const targetId = created.result?.targetId as string | undefined;
  if (!targetId) throw new CDPError("Target.createTarget 未返回 targetId", 5);
  const attached = await conn.send("Target.attachToTarget", { targetId, flatten: true });
  const sessionId = attached.result?.sessionId as string | undefined;
  if (!sessionId) throw new CDPError("Target.attachToTarget 未返回 sessionId", 5);
  return { targetId, sessionId };
}

export async function evaluate(conn: CDPConnection, sessionId: string, expression: string): Promise<unknown> {
  const res = await conn.send(
    "Runtime.evaluate",
    { expression, returnByValue: true, awaitPromise: true },
    sessionId,
  );
  if (res.error) throw new CDPError(`页面执行失败: ${res.error.message}`, 5);
  const r = res.result as {
    exceptionDetails?: { text?: string; exception?: { description?: string } };
    result?: { value?: unknown };
  };
  if (r.exceptionDetails) {
    const desc = r.exceptionDetails.exception?.description ?? r.exceptionDetails.text ?? "unknown";
    throw new CDPError(`页面脚本异常: ${desc}`, 5);
  }
  return r.result?.value;
}

export async function navigate(conn: CDPConnection, sessionId: string, url: string): Promise<void> {
  await conn.send("Page.navigate", { url }, sessionId);
}

export async function waitForReady(conn: CDPConnection, sessionId: string, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const state = await evaluate(conn, sessionId, "document.readyState");
    if (state === "complete") return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new CDPError("页面加载超时", 5);
}
