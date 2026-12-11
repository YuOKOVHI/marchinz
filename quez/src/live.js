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

  // 接続ごとの印（誰の接続か・限定リンクか・期限）。hibernation から戻っても残る
  meta(ws) {
    try { return ws.deserializeAttachment() || {}; } catch { return {}; }
  }

  broadcast() {
    const now = Date.now();
    const full = JSON.stringify({ t: 'state', state: this.state, serverNow: now });
    const lite = JSON.stringify({ t: 'state', state: guestView(this.state), serverNow: now });
    for (const ws of this.ctx.getWebSockets()) {
      const m = this.meta(ws);
      // 期限切れの接続はここで切る（限定リンク・セッションの期限）
      if (m.revoked) continue; // 取り消し済みの接続には送らない
      if (m.exp && m.exp < now) { try { ws.send(JSON.stringify({ t: 'bye', reason: 'expired' })); ws.close(4001, 'expired'); } catch { /* */ } continue; }
      try { ws.send(m.guest ? lite : full); } catch { /* 切れた端末は無視 */ }
    }
  }

  async fetch(req) {
    const url = new URL(req.url);
    await this.load();
    const actor = decodeURIComponent(req.headers.get('x-quez-actor') || '');

    if (url.pathname.endsWith('/ws')) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
      const pair = new WebSocketPair();
      const tag = req.headers.get('x-quez-tag') || 'anon';
      const guest = req.headers.get('x-quez-guest') === '1';
      const exp = Number(req.headers.get('x-quez-exp')) || 0;
      this.ctx.acceptWebSocket(pair[1], [tag]);
      pair[1].serializeAttachment({ tag, guest, exp });
      pair[1].send(JSON.stringify({ t: 'state', state: guest ? guestView(this.state) : this.state, serverNow: Date.now() }));
      return new Response(null, { status: 101, webSocket: pair[0] });
    }

    if (req.method === 'GET') {
      const guest = req.headers.get('x-quez-guest') === '1';
      return json({ state: guest ? guestView(this.state) : this.state, serverNow: Date.now() });
    }

    const body = await req.json().catch(() => ({}));
    const s = this.state;
    const op = url.pathname.split('/').pop();

    if (op === 'kick') {
      // メンバー停止・限定リンク取り消し: その人の接続をすぐ切る
      let n = 0;
      for (const ws of this.ctx.getWebSockets(String(body.tag || ''))) {
        // 先に「切ります」を送ってから閉じる（閉じる合図が届かない回線でも画面側で止められるように）
        try { ws.serializeAttachment({ ...this.meta(ws), revoked: true }); } catch { /* */ }
        try { ws.send(JSON.stringify({ t: 'bye', reason: 'revoked' })); } catch { /* */ }
        try { ws.close(4003, 'revoked'); n++; } catch { /* */ }
      }
      return json({ ok: true, closed: n });
    }

    if (op === 'go') {
      // 次の行へGO（rowId 指定）。同じ送信IDの二重押しは無視
      if (!body.rowId) return json({ error: 'rowId required' }, 400);
      if (body.id && s.lastGoId === body.id) return json({ state: s, duplicate: true });
      // 「どの行から進めるか」が今の状態と違えば断る（同時押し・二度押しで行が飛ばないように）
      if ('fromRowId' in body) {
        const cur = s.order.length ? s.order[s.order.length - 1] : null;
        if ((body.fromRowId || null) !== cur) return json({ error: 'conflict', state: s }, 409);
      }
      if (s.actuals[body.rowId] != null) return json({ error: 'already', state: s }, 409);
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
      s.lastGoId = null; // 取り消した後に同じ行へもう一度GOできるように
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
      // 記録の区切り（epoch）を進める。目次などは今の epoch の記録だけを使う
      this.state = EMPTY();
      this.state.rev = s.rev;
      this.state.epoch = (s.epoch || 0) + 1;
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

// 限定リンク向け: 誰が操作したか（メール）や配信・客席の状況は見せない
function guestView(s) {
  return { actuals: s.actuals, order: s.order, rev: s.rev, updatedAt: s.updatedAt };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
}
