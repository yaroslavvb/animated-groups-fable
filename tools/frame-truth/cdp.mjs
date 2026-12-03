// A minimal Chrome DevTools Protocol client over Node's built-in WebSocket (Node 22 or later).
// Enough to place a window, evaluate in a page, and pull a trace: no dependencies.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8'));
      if (m.id !== undefined) {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(p.method + ': ' + m.error.message));
        else p.resolve(m.result);
      } else if (m.method) {
        const list = this.handlers.get(m.method);
        if (list) for (const h of list.slice()) h(m.params, m.sessionId);
      }
    });
  }

  /** Wait for a Chrome started with --remote-debugging-port=PORT and attach to the browser target. */
  static async connect(port, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/json/version`);
        const info = await res.json();
        const ws = new WebSocket(info.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => {
          ws.addEventListener('open', resolve, { once: true });
          ws.addEventListener('error', () => reject(new Error('websocket error')), { once: true });
        });
        const cdp = new CDP(ws);
        cdp.version = info;
        return cdp;
      } catch (e) {
        lastErr = e;
        await sleep(200);
      }
    }
    throw new Error('could not attach to Chrome on port ' + port + ': ' + (lastErr && lastErr.message));
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const msg = { id, method, params };
    if (sessionId) msg.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify(msg));
    });
  }

  on(method, handler) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(handler);
  }

  once(method) {
    return new Promise((resolve) => {
      const h = (params) => {
        const list = this.handlers.get(method);
        list.splice(list.indexOf(h), 1);
        resolve(params);
      };
      this.on(method, h);
    });
  }

  /** Attach to the first page whose URL starts with `urlPrefix` (or the first page at all). */
  async attachToPage(urlPrefix, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const { targetInfos } = await this.send('Target.getTargets');
      const pages = targetInfos.filter((t) => t.type === 'page');
      const hit = pages.find((t) => !urlPrefix || t.url.startsWith(urlPrefix)) || (Date.now() > deadline ? pages[0] : null);
      if (hit) {
        const { sessionId } = await this.send('Target.attachToTarget', { targetId: hit.targetId, flatten: true });
        return { targetId: hit.targetId, sessionId, url: hit.url };
      }
      if (Date.now() > deadline) throw new Error('no page target found');
      await sleep(200);
    }
  }

  /** Evaluate an expression in the page and return its JSON value. */
  async evaluate(sessionId, expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('page threw: ' + ((d.exception && d.exception.description) || d.text));
    }
    return r.result.value;
  }

  /** Record a browser-wide trace; returns a function that stops it and resolves to a Buffer. */
  async startTrace(categories) {
    await this.send('Tracing.start', {
      transferMode: 'ReturnAsStream',
      traceConfig: { recordMode: 'recordUntilFull', includedCategories: categories },
    });
    return async () => {
      const done = this.once('Tracing.tracingComplete');
      await this.send('Tracing.end');
      const { stream } = await done;
      const chunks = [];
      for (;;) {
        const r = await this.send('IO.read', { handle: stream, size: 1 << 20 });
        chunks.push(r.base64Encoded ? Buffer.from(r.data, 'base64') : Buffer.from(r.data, 'utf8'));
        if (r.eof) break;
      }
      await this.send('IO.close', { handle: stream });
      return Buffer.concat(chunks);
    };
  }

  close() {
    try { this.ws.close(); } catch { /* already closed */ }
  }
}

export { sleep };
