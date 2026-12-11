// 使い方: npm run dev のあと  node tools/loadsim.mjs   （N=60 node tools/loadsim.mjs で台数を変える）
// ローカル開発（DEV_LOGIN=1）専用。本番には繋がらない
// QUEZ 負荷の模擬: 120台・本番10時間を圧縮して、実際のAPIとWebSocketで再現する
// 数えるもの: Workerリクエスト数 / D1読み込み・書き込み行数（開発時の計測ヘッダの合計）/ Durable Object への受信メッセージ・リクエスト
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const B = 'http://localhost:8787';
const N = Number(process.env.N || 120);
const PINGS = 600;          // 10時間 × 60秒ごと
const FLAPS = 10;           // 電波が切れて再接続する回数（1台あたり）
const BOOTS = 3;            // 画面を開き直す回数（1台あたり）
const EDITS = 300, ROW_EDITS = 30, MC_DRAFTS = 20, MC_APPROVES = 20, TEAM_EDITS = 10, VIS_EDITS = 5, GOS = 110, STATUS = 20;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(email) { const r = await fetch(`${B}/auth/dev?email=${email}`, { redirect: 'manual' }); return r.headers.get('set-cookie').split(';')[0]; }
const OWN = await login('director@example.test');
const call = async (path, method = 'GET', body, c = OWN) => { const r = await fetch(B + path, { method, headers: { Cookie: c, 'X-Quez': '1', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null) }; };
// 利用者の種類（権限によってログイン確認の読み込み行数が違う）
const accounts = [];
for (const [email, groups] of [['sim-view@example.test', ['g_viewer']], ['sim-lx@example.test', ['g_lx']], ['sim-sq@example.test', ['g_sq']], ['sim-mc@example.test', ['g_mc']], ['sim-sm@example.test', ['g_director']], ['sim-appr@example.test', ['g_approver', 'g_mc']]]) {
  await call('/api/members', 'PUT', { email, name: email.split('@')[0], groups });
  accounts.push({ email, cookie: await login(email) });
}
const DAY = 'd2';
await call(`/api/live/${DAY}/reset`, 'POST', {});
await call('/api/dev/meter?reset=1');
const t0 = Date.now();
let recvPatches = 0, recvStale = 0, recvState = 0;
class Client {
  constructor(i) { this.i = i; this.acc = accounts[i % accounts.length]; this.drev = null; this.epoch = null; this.hasBundle = false; this.notifMax = 0; }
  async boot() {
    await call('/api/me', 'GET', null, this.acc.cookie);
    await call('/api/events', 'GET', null, this.acc.cookie);
    if (!this.hasBundle) { const b = (await call(`/api/day/${DAY}`, 'GET', null, this.acc.cookie)).j; this.drev = b.drev; this.epoch = b.depoch; this.hasBundle = true; }
    const n = (await call(`/api/notifications?after=${this.notifMax}`, 'GET', null, this.acc.cookie)).j;
    for (const x of n.items) this.notifMax = Math.max(this.notifMax, x.id);
    await this.connect();
  }
  connect() {
    return new Promise((res) => {
      const q = this.hasBundle ? `?since=${this.drev}&e=${this.epoch}` : '';
      const ws = new WebSocket(`ws://localhost:8787/api/live/${DAY}/ws${q}`, { headers: { Cookie: this.acc.cookie } });
      this.ws = ws;
      ws.on('message', async (m) => {
        const x = JSON.parse(m);
        if (x.t === 'state') recvState++;
        if (x.t === 'patch') { recvPatches++; if (this.drev != null && x.drev === this.drev + 1) this.drev = x.drev; if (x.p?.k === 'notif') this.notifMax = Math.max(this.notifMax, x.p.d.id); }
        if (x.t === 'patches') { recvPatches += x.list.length; this.drev = x.drev; }
        if (x.t === 'stale') { recvStale++; const b = (await call(`/api/day/${DAY}`, 'GET', null, this.acc.cookie)).j; this.drev = b.drev; this.epoch = b.depoch; }
      });
      ws.on('open', res); ws.on('error', res);
    });
  }
  async flap() { try { this.ws.close(); } catch { /* */ } await sleep(5); await this.connect(); }
}
const clients = Array.from({ length: N }, (_, i) => new Client(i));
// 朝: 全員が開く（1回目は台本一式を読む）
for (let i = 0; i < N; i += 20) await Promise.all(clients.slice(i, i + 20).map((c) => c.boot()));
console.log('boot done', ((Date.now() - t0) / 1000).toFixed(1), 's');
// 日中: 編集・GO・状況・ping・再接続・開き直し を混ぜて流す
const base = (await call(`/api/day/${DAY}`)).j;
const rows = base.rows;
const editor = accounts.find((a) => a.email.startsWith('sim-sm')).cookie;
// 編集する人は版番号を手元の台本から取る（読み直さない）
const ops = [];
const ver = new Map(base.cells.map((c) => [`${c.row_id}|${c.dept}`, c.version]));
for (let k = 0; k < EDITS; k++) ops.push(async () => { const r = rows[(k * 7) % rows.length]; const dept = ['LX', 'SQ', 'VIS', 'STR', 'FLOOR', 'FOH', 'NOTE'][k % 7]; const key = `${r.id}|${dept}`; const j = (await call(`/api/cells/${r.id}/${dept}`, 'PUT', { body: `模擬 ${dept}${k} GO`, version: ver.get(key) || 0 }, editor)).j; if (j?.cell) ver.set(key, j.cell.version); });
const rv = new Map(rows.map((r) => [r.id, r.version]));
for (let k = 0; k < ROW_EDITS; k++) ops.push(async () => { const r = rows[(k * 3) % rows.length]; const j = (await call(`/api/rows/${r.id}`, 'PATCH', { version: rv.get(r.id), note: `模擬メモ${k}` }, editor)).j; if (j?.row) rv.set(r.id, j.row.version); });
const mcRows = rows.filter((r) => (base.mc || []).some((m) => m.row_id === r.id)).slice(0, MC_DRAFTS);
for (let k = 0; k < MC_DRAFTS; k++) ops.push(async () => { const r = mcRows[k % mcRows.length]; await call(`/api/mc/${r.id}/draft`, 'PUT', { text: `模擬原稿 ${k}` }, editor); });
for (let k = 0; k < MC_APPROVES; k++) ops.push(async () => { const r = mcRows[k % mcRows.length]; await call(`/api/mc/${r.id}/approve`, 'POST', {}, editor); });
const teams = (base.teams || []).filter((t) => t.day_id === DAY);
const tv = new Map(teams.map((t) => [t.key, t.version]));
for (let k = 0; k < TEAM_EDITS; k++) ops.push(async () => { const t = teams[k % teams.length]; const j = (await call(`/api/teams/${encodeURIComponent(t.key)}`, 'PATCH', { version: tv.get(t.key), song: `模擬曲${k}` }, editor)).j; if (j?.team) tv.set(t.key, j.team.version); });
for (let k = 0; k < VIS_EDITS; k++) ops.push(async () => { await call('/api/vision', 'POST', { rowId: rows[k].id, label: `模擬送出${k}` }, editor); });
let goIdx = 0; let curRow = null;
for (let k = 0; k < GOS; k++) ops.push(async () => { const next = rows[goIdx]; if (!next) return; const j = await call(`/api/live/${DAY}/go`, 'POST', { rowId: next.id, fromRowId: curRow, at: Date.now() }, editor); if (j.s === 200) { curRow = next.id; goIdx++; } });
for (let k = 0; k < STATUS; k++) ops.push(async () => { await call(`/api/live/${DAY}/status`, 'POST', { key: 'stream', value: `模擬${k}` }, editor); });
// 画面を開き直す（2回目以降は端末の台本を使う）・電波の切断・通知画面
const extra = [];
for (const c of clients) { for (let k = 1; k < BOOTS; k++) extra.push(() => c.flap().then(() => c.boot())); for (let k = 0; k < FLAPS; k++) extra.push(() => c.flap()); for (let k = 0; k < 5; k++) extra.push(async () => { await call(`/api/notifications?after=${c.notifMax}`, 'GET', null, c.acc.cookie); }); }
// GO は順番どおりに、他は混ぜる
const gos = ops.splice(EDITS + ROW_EDITS + MC_DRAFTS + MC_APPROVES + TEAM_EDITS + VIS_EDITS, GOS);
const mixed = [...ops, ...extra].sort(() => Math.random() - 0.5);
// ping: 全員が600回（同時に流す）
let pings = 0;
const pinger = (async () => { for (let k = 0; k < PINGS; k++) { for (const c of clients) if (c.ws?.readyState === 1) { c.ws.send(JSON.stringify({ t: 'ping', c: Date.now() })); pings++; } await sleep(40); } })();
const goer = (async () => { for (const g of gos) { await g(); await sleep(150); } })();
for (let i = 0; i < mixed.length; i += 10) await Promise.all(mixed.slice(i, i + 10).map((f) => f()));
await Promise.all([pinger, goer]);
await sleep(1500);
const m = (await call('/api/dev/meter')).j;
const room = m.rooms[DAY];
const doMsgs = Object.values(m.rooms).reduce((a, r) => a + r.msgs, 0);
const doFetch = Object.values(m.rooms).reduce((a, r) => a + r.fetches, 0);
console.log(JSON.stringify({
  clients: N, simSeconds: Math.round((Date.now() - t0) / 1000), pingsSent: pings, patchesReceivedByClients: recvPatches, staleReloads: recvStale,
  workerRequests: m.req, d1RowsRead: m.r, d1RowsWritten: m.w, doIncomingWsMsgs: doMsgs, doFetches: doFetch, doSockets: room.sockets, roomDrev: room.drev,
}, null, 1));
const top = Object.entries(m.paths).sort((a, b) => b[1].r - a[1].r).slice(0, 12);
console.log('上位（読み込み行数順）');
for (const [k, v] of top) console.log(`${k.padEnd(40)} n=${String(v.n).padStart(5)} read=${String(v.r).padStart(7)} write=${String(v.w).padStart(5)}`);
for (const c of clients) try { c.ws.close(); } catch { /* */ }
process.exit(0);
