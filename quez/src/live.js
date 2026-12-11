// MarchinZ QUEZ — 本番モードの即時同期（Durable Object。1日=1部屋）
// 状態: どの行がいつGOしたか（actuals）、配信・客入り・ビジョンの状況。
// 端末は WebSocket で受け取り、切れても手元の時計と最後の状態で動き続ける（app.js側）。
// 認証は手前の Worker で済ませ、ここには確認済みの操作だけが来る。

const EMPTY = () => ({ actuals: {}, order: [], status: {}, rev: 0, updatedAt: 0 });

export class LiveRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async load() {
    if (!this.state) this.state = (await this.ctx.storage.get('state')) || EMPTY();
    return this.state;
  }

  async save(actor, change) {
    const s = this.state;
    s.rev += 1;
    s.updatedAt = Date.now();
    s.lastChange = { actor, ...change };
    await this.ctx.storage.put('state', s);
    this.broadcast();
  }

  broadcast() {
    const msg = JSON.stringify({ t: 'state', state: this.state, serverNow: Date.now() });
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(msg); } catch { /* 切れた端末は無視 */ }
    }
  }

  async fetch(req) {
    const url = new URL(req.url);
    await this.load();
    const actor = req.headers.get('x-quez-actor') || '';

    if (url.pathname.endsWith('/ws')) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      pair[1].send(JSON.stringify({ t: 'state', state: this.state, serverNow: Date.now() }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (req.method === 'GET') return json({ state: this.state, serverNow: Date.now() });

    const body = await req.json().catch(() => ({}));
    const s = this.state;
    const op = url.pathname.split('/').pop();

    if (op === 'go') {
      // 次の行へGO（rowId 指定）。同じ送信IDの二重押しは無視
      if (!body.rowId) return json({ error: 'rowId required' }, 400);
      if (body.id && s.lastGoId === body.id) return json({ state: s, duplicate: true });
      const at = Number.isFinite(body.at) ? body.at : Date.now();
      s.actuals[body.rowId] = at;
      s.order = s.order.filter((r) => r !== body.rowId).concat(body.rowId);
      s.lastGoId = body.id || null;
      await this.save(actor, { op: 'go', rowId: body.rowId, at });
      return json({ state: s });
    }
    if (op === 'undo') {
      // 直前のGOを取り消す（押し間違い用）
      const last = s.order.pop();
      if (last) delete s.actuals[last];
      await this.save(actor, { op: 'undo', rowId: last || null });
      return json({ state: s });
    }
    if (op === 'adjust') {
      // GO時刻の手直し（例: 押すのが遅れた）
      if (!body.rowId || !Number.isFinite(body.at) || s.actuals[body.rowId] == null) return json({ error: 'bad request' }, 400);
      s.actuals[body.rowId] = body.at;
      await this.save(actor, { op: 'adjust', rowId: body.rowId, at: body.at });
      return json({ state: s });
    }
    if (op === 'status') {
      const allowed = ['stream', 'audience', 'vision', 'message'];
      if (!allowed.includes(body.key)) return json({ error: 'bad key' }, 400);
      s.status[body.key] = { value: String(body.value ?? '').slice(0, 500), at: Date.now(), by: actor };
      await this.save(actor, { op: 'status', key: body.key });
      return json({ state: s });
    }
    if (op === 'reset') {
      this.state = EMPTY();
      this.state.rev = s.rev;
      await this.save(actor, { op: 'reset' });
      return json({ state: this.state });
    }
    return json({ error: 'not found' }, 404);
  }

  async webSocketMessage(ws, msg) {
    // 端末からは時刻合わせの ping だけ受ける（操作は認証付きHTTPで）
    try {
      const m = JSON.parse(msg);
      if (m.t === 'ping') ws.send(JSON.stringify({ t: 'pong', c: m.c, serverNow: Date.now() }));
    } catch { /* 無視 */ }
  }

  async webSocketClose(ws, code) {
    try { ws.close(code, 'bye'); } catch { /* 無視 */ }
  }
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}
