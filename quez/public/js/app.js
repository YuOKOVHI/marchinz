// MarchinZ QUEZ（キューズ） — 画面
import { compute, liveStatus, fmt, fmtDur, toMin, followLogistics, DEPTS } from './schedule.js';
import { render, teamCtx, VARS } from './template.js';
import { PERM_SECTIONS, PERMS, permLabel, effectivePerms } from './perms.js';
import * as OB from './outbox.js';

const $app = document.getElementById('app');
const $dlg = document.getElementById('dlg');
const $dlgBody = document.getElementById('dlg-body');

const S = {
  me: null, events: [], days: [], day: null, bundle: null,
  live: null, offset: 0, ws: null, wsDay: null, online: navigator.onLine,
  showDepts: JSON.parse(localStorage.getItem('quez:depts') || 'null'),
  withDrafts: true, notifLastSeen: 0,
};

// ---------- 道具 ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
// 端末に残した台本・本番の記録を消す（ログアウト・停止・取り消しのとき）
function clearLocal() {
  for (const k of Object.keys(localStorage)) if (k.startsWith('quez:') && k !== 'quez:pfont' && k !== 'quez:depts') localStorage.removeItem(k);
  navigator.serviceWorker?.controller?.postMessage('logout');
}
async function api(path, opt = {}) {
  const init = { method: opt.method || 'GET', headers: {} };
  if (opt.body !== undefined) { init.body = JSON.stringify(opt.body); init.headers['Content-Type'] = 'application/json'; }
  if (init.method !== 'GET') init.headers['X-Quez'] = '1';
  const r = await fetch(path, init);
  if (r.status === 401) { clearLocal(); location.href = '/login.html'; throw new Error('401'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || `エラー ${r.status}`); e.status = r.status; e.data = j; throw e; }
  return j;
}
const serverNow = () => Date.now() + S.offset;
// 時刻は会場（日本時間）の「その日の0時からの分」で扱う
function nowMinJST() {
  const d = new Date(serverNow() + 9 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + d.getUTCMilliseconds() / 60000;
}
function msToMinJST(ms) {
  const d = new Date(ms + 9 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
}
function minToMsToday(min) {
  const d = new Date(serverNow() + 9 * 3600_000);
  const base = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 9 * 3600_000;
  return base + min * 60_000;
}
const role = () => S.me?.role;
// 権限（サーバの can() と同じ考え方。最終判断はサーバ）
const has = (k) => !!S.me && (S.me.owner || (S.me.perms || []).includes(k));
const canEditDept = (dept) => has(`cell:${dept}`);
const canDraft = () => has('cell:MC');
const canApprove = () => has('mc:approve');
// テンプレ: SCRIPT = 司会原稿の本文、ほかは部門の列
const canSnip = (scope) => (scope === 'SCRIPT' ? canDraft() : canEditDept(scope));
const SCOPE_LABEL = (scope) => (scope === 'SCRIPT' ? '司会原稿' : (DEPTS.find((d) => d.key === scope)?.label || scope));
const canAdminPage = () => has('admin') || has('upload') || has('live:go');

// キュー番号（LX12 GO / SQ3 スタンバイ 等）を目立たせる
function cueHtml(text) {
  return esc(text).replace(/\b(LX|SQ|VIS|STR|FL|MC)\s?(\d+(?:\.\d+)?)(\s*(?:予告|スタンバイ|SB|GO|ゴー))?/g, (m, a, n, st) => {
    const go = st && /GO|ゴー/.test(st);
    return `<span class="cue c-${a}${go ? ' go' : ''}">${a}${n}${st ? ' ' + st.trim() : ''}</span>`;
  });
}

// 凡例（画面と印刷で同じ色）
const KIND_LABEL = { segment: '進行', team: '団体（予選）', finalist: '決勝', break: '休憩・入替' };
function legend(depts = DEPTS) {
  return h('div', { class: 'legend' },
    h('span', { class: 'lg-h' }, '行'), Object.entries(KIND_LABEL).map(([k, l]) => h('span', { class: `lg k-${k}` }, l)),
    h('span', { class: 'lg-h' }, '部門'), depts.map((d) => h('span', { class: `lg d-${d.key}` }, d.label)),
    h('span', { class: 'lg-h' }, 'キュー'), h('span', { class: 'cue c-LX' }, 'LX1 スタンバイ'), h('span', { class: 'cue c-LX go' }, 'LX1 GO'));
}

// ---------- データの組み立て ----------
function teamMap() { return Object.fromEntries((S.bundle?.teams || []).map((t) => [t.key, t])); }
function resolveTeam(row) {
  const tm = teamMap();
  if (row.team_key) return tm[row.team_key] || null;
  if (row.kind === 'finalist') {
    const f = (S.bundle.finalists || []).find((x) => x.slot_group === row.slot_group && x.slot_index === row.slot_index);
    return f?.team_key ? tm[f.team_key] || null : null;
  }
  return null;
}
function rowName(row) {
  const t = resolveTeam(row);
  if (t) return t.name;
  return row.title;
}
function cellOf(rowId, dept) { return (S.bundle.cells || []).find((c) => c.row_id === rowId && c.dept === dept); }
function mcOf(rowId) { return (S.bundle.mc || []).find((m) => m.row_id === rowId); }

function actualsMin() {
  const a = {};
  for (const [id, ms] of Object.entries(S.live?.actuals || {})) a[id] = msToMinJST(ms);
  return a;
}
function timing() {
  const rows = S.bundle.rows;
  const hasLive = S.live && Object.keys(S.live.actuals || {}).length;
  const opt = { dayStart: S.bundle.day.start_time };
  const planned = compute(rows, opt);
  const live = hasLive ? compute(rows, { ...opt, actuals: actualsMin(), now: nowMinJST() }) : planned;
  return { planned, live, hasLive };
}
function mcCtx(row, i, tm) {
  const rows = S.bundle.rows;
  const team = resolveTeam(row);
  let next = null, nextRow = null, nextK = -1;
  for (let k = i + 1; k < rows.length; k++) {
    if (rows[k].kind === 'team' || rows[k].kind === 'finalist') { nextRow = rows[k]; next = resolveTeam(rows[k]); nextK = k; break; }
  }
  const slotLabel = row.kind === 'finalist' ? `${row.slot_group} ファイナリスト枠${row.slot_index}` : '';
  const t = tm.rows[i];
  return {
    team: team ? teamCtx(team) : (row.kind === 'finalist' ? { name: '', slot: slotLabel } : {}),
    next: { ...(next ? teamCtx(next) : (nextRow ? { name: nextRow.kind === 'finalist' ? '' : nextRow.title } : {})), start: nextK >= 0 ? fmt(tm.rows[nextK]?.start) : '' },
    day: { label: S.bundle.day.label },
    row: { start: fmt(t?.start), end: fmt(t?.end) },
    slot: slotLabel,
  };
}
function renderedHtml(src, ctx) {
  const r = render(src, ctx);
  return { html: r.parts.map((p) => (p.t === 'text' ? esc(p.s) : `<span class="var${p.missing ? ' miss' : ''}" title="${esc(p.name)}">${esc(p.s)}</span>`)).join(''), text: r.text, missing: r.missing };
}

// ---------- 読み込み ----------
// 台本一式（その日）をサーバから読むのは「端末に無いとき」「部屋から取り直してと言われたとき」だけ。
// ふだんは端末に保存した台本を使い、変わった分は WebSocket で届く（定期的にD1を読みに行かない＝無料枠を守る）
function saveDayCache(b) {
  if (!b?.day) return;
  try { localStorage.setItem(`quez:day:${b.day.id}`, JSON.stringify({ at: Date.now(), b })); } catch { /* 端末の容量 */ }
}
let cacheT = null;
function saveDayCacheSoon(b) { clearTimeout(cacheT); cacheT = setTimeout(() => saveDayCache(b), 800); }
function readDayCache(dayId) { try { return JSON.parse(localStorage.getItem(`quez:day:${dayId}`) || 'null')?.b || null; } catch { return null; } }
async function fetchDay(dayId) {
  S.loadingDay = dayId; S.patchBuf = [];
  try {
    const b = await api(`/api/day/${dayId}`);
    // 読み直している間に届いた変更を足す
    for (const x of S.patchBuf) if (x.drev > (b.drev ?? 0)) { applyPatchTo(b, x.p); b.drev = x.drev; }
    return b;
  } finally { S.loadingDay = null; S.patchBuf = []; }
}
async function loadDay(dayId, { quiet, force } = {}) {
  if (!force && S.bundle?.day?.id === dayId) { S.day = dayId; connectLive(dayId); return; }
  const cached = readDayCache(dayId);
  if (!force && cached?.depoch) {
    // 端末の台本で表示し、足りない変更は再接続のときに部屋から受け取る
    S.bundle = cached; S.day = dayId; overlayPending(); connectLive(dayId); return;
  }
  try {
    S.bundle = await fetchDay(dayId);
    overlayPending();
    saveDayCache(S.bundle);
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw e;
    if (!cached) throw e;
    S.bundle = cached; overlayPending();
    if (!quiet) toast('通信できないため、端末に保存した台本を表示しています');
  }
  S.day = dayId;
  connectLive(dayId);
}

// ---------- 届いた変更を台本に足す ----------
function upsertBy(list, item, keyOf) {
  const i = list.findIndex((x) => keyOf(x) === keyOf(item));
  if (i < 0) { list.push(item); return true; }
  if (list[i]._pending) return false; // 自分の未送信を表示中（送ったときに衝突を確かめる）
  if ((list[i].version ?? 0) > (item.version ?? 0)) return false;
  list[i] = item; return true;
}
// force: 自分の書き込みが通ったときの結果（未送信の印を外して置き換える）
function applyPatchTo(b, p, force = false) {
  if (!b || !p) return;
  const put = (name, item, keyOf) => {
    b[name] ||= [];
    if (force) { const i = b[name].findIndex((x) => keyOf(x) === keyOf(item)); if (i >= 0) b[name][i] = item; else b[name].push(item); return; }
    upsertBy(b[name], item, keyOf);
  };
  switch (p.k) {
    case 'cell': put('cells', p.d, (c) => `${c.row_id}|${c.dept}`); break;
    case 'row': {
      b.rows ||= [];
      if (p.d.deleted) { b.rows = b.rows.filter((r) => r.id !== p.d.id); break; }
      put('rows', p.d, (r) => r.id);
      b.rows.sort((x, y) => x.sort - y.sort);
      break;
    }
    case 'rows': b.rows = p.d.filter((r) => !r.deleted); break;
    case 'mc': put('mc', p.d, (m) => m.row_id); break;
    case 'team': put('teams', p.d, (t) => t.key); break;
    case 'finalists': b.finalists = p.d; break;
    case 'vision': put('vision', p.d, (v) => v.id); (b.vision || []).sort((x, y) => x.sort - y.sort); break;
    case 'vision-del': b.vision = (b.vision || []).filter((v) => v.id !== p.id); break;
    case 'snip': {
      b.snippets ||= [];
      if (p.d.deleted) { b.snippets = b.snippets.filter((x) => x.id !== p.d.id); break; }
      put('snippets', p.d, (x) => x.id);
      b.snippets.sort((x, y) => (x.scope < y.scope ? -1 : x.scope > y.scope ? 1 : x.sort - y.sort));
      break;
    }
    default: break;
  }
}
async function onPatches(dayId, list) {
  for (const x of list) if (x.p?.k === 'notif') onNotif(x.p.d);
  if (S.loadingDay === dayId) { S.patchBuf.push(...list); return; }
  const inMem = S.bundle?.day?.id === dayId;
  const b = inMem ? S.bundle : readDayCache(dayId);
  if (!b) return;
  let changed = false;
  for (const x of list) {
    if (b.drev != null && x.drev <= b.drev) continue; // もう持っている
    if (b.drev != null && x.drev > b.drev + 1) return onStale(dayId); // 抜けがある → 取り直す
    if (x.p?.k === 'reload') return onStale(dayId);
    applyPatchTo(b, x.p); b.drev = x.drev; changed = true;
  }
  if (!changed) return;
  if (inMem) { saveDayCacheSoon(b); scheduleRerender(); } else saveDayCache(b);
}
async function onStale(dayId) {
  if (S.bundle?.day?.id !== dayId) { localStorage.removeItem(`quez:day:${dayId}`); return; }
  try { S.bundle = await fetchDay(dayId); overlayPending(); saveDayCache(S.bundle); scheduleRerender(); } catch { /* オフラインなら次の接続で */ }
}
// 画面の描き直し（入力中は待つ。印刷画面は動かさない）
let rrT = null;
function scheduleRerender() {
  clearTimeout(rrT);
  rrT = setTimeout(() => {
    const a = document.activeElement;
    if (a && $app.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) { a.addEventListener('blur', scheduleRerender, { once: true }); return; }
    const view = (location.hash || '#/').split('/')[1];
    if (view === 'print') return;
    const y = window.scrollY;
    if (liveRerender) liveRerender();
    else if (['mc', 'prompter', 'vision', 'finalists', 'teams'].includes(view)) route();
    else return;
    window.scrollTo(0, y);
  }, 250);
}

// 本番の同期（WebSocket。切れたら再接続し、その間は手元の時計で動く）
// 同じ回線で、台本の変更（patch）と通知も受け取る
function connectLive(dayId) {
  if (S.wsDay === dayId && S.ws && S.ws.readyState <= 1) return;
  try { S.ws?.close(); } catch { /* */ }
  S.wsDay = dayId;
  const cachedLive = JSON.parse(localStorage.getItem(`quez:live:${dayId}`) || 'null');
  if (cachedLive) S.live = cachedLive;
  const b = S.bundle?.day?.id === dayId ? S.bundle : readDayCache(dayId);
  const q = b?.depoch && b.drev != null ? `?since=${b.drev}&e=${encodeURIComponent(b.depoch)}` : '';
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/live/${dayId}/ws${q}`);
  S.ws = ws;
  let pingT;
  ws.onopen = () => {
    setNet(true); S.wsRetry = 0;
    // 時刻合わせ: つないだ直後と、そのあと60秒ごと
    const ping = () => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', c: Date.now() }));
    ping(); pingT = setInterval(ping, 60000);
    if (!b) syncNotif(); // 台本を持っていない部屋では、切れていた間の通知を取りに行く
    flushOutbox();
  };
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.t === 'pong') {
      const rtt = Date.now() - m.c;
      S.offset = m.serverNow + rtt / 2 - Date.now();
    }
    if (m.t === 'bye') { S.wsDay = null; try { ws.close(); } catch { /* */ } clearLocal(); location.href = '/login.html'; return; }
    if (m.t === 'state') {
      S.live = m.state;
      localStorage.setItem(`quez:live:${dayId}`, JSON.stringify(m.state));
      onLiveChange();
    }
    if (m.t === 'patch') onPatches(dayId, [{ drev: m.drev, p: m.p }]);
    if (m.t === 'patches') onPatches(dayId, m.list.map((x) => ({ drev: x.drev, p: x.p })));
    if (m.t === 'stale') onStale(dayId);
  };
  ws.onclose = (ev) => {
    clearInterval(pingT); setNet(false);
    if (ev.code === 4003 || ev.code === 4001) {
      // 停止・取り消し・期限切れ: 端末に残した台本も消してログイン画面へ
      S.wsDay = null; clearLocal(); location.href = '/login.html'; return;
    }
    // 再接続は少しずつ間をあける（3秒→最大30秒）
    S.wsRetry = Math.min(30000, (S.wsRetry || 1500) * 2);
    if (S.wsDay === dayId) setTimeout(() => S.wsDay === dayId && connectLive(dayId), S.wsRetry);
  };
}
function setNet(ok) {
  const n = document.getElementById('net');
  n.className = `net ${ok ? 'ok' : 'off'}`;
  n.title = ok ? '同期中' : '同期が切れています（手元の時計で動作中）';
}

// ---------- 未送信の書き込み（電波が無いとき端末に貯め、つながったら送る） ----------
S.outbox = [];
const isNetErr = (e) => !e.status;
async function refreshOutbox() {
  try { S.outbox = (await OB.all()).filter((e) => e.email === S.me?.email); } catch { S.outbox = []; }
  updateSyncBadge();
}
function updateSyncBadge() {
  const el = document.getElementById('sync');
  if (!el) return;
  const pend = S.outbox.filter((e) => e.status === 'pending').length;
  const bad = S.outbox.length - pend;
  el.hidden = !S.outbox.length;
  el.className = `sync${bad ? ' bad' : ''}`;
  el.textContent = bad ? `要確認 ${bad}${pend ? `・未送信 ${pend}` : ''}` : `未送信 ${pend}`;
  el.title = bad ? '他の人が先に変えた書き込みがあります。押して選んでください（あなたの入力は消えていません）' : '端末に保存してあります。電波が戻ると自動で送ります';
}
// 端末に貯めた書き込みを、画面の台本に重ねて表示する
function overlayOne(b, e) {
  if (!b) return;
  const [kind, a, c] = e.key.split('|');
  if (kind === 'cell') {
    if (!(b.rows || []).some((r) => r.id === a)) return;
    b.cells ||= [];
    const i = b.cells.findIndex((x) => x.row_id === a && x.dept === c);
    const cur = i >= 0 ? b.cells[i] : { row_id: a, dept: c };
    const next = { ...cur, body: e.body.body, version: e.body.version, _pending: e.status || 'pending' };
    if (i >= 0) b.cells[i] = next; else b.cells.push(next);
  } else if (kind === 'row') {
    const r = (b.rows || []).find((x) => x.id === a);
    if (r) { const { version, ...f } = e.body; Object.assign(r, f, { absorb: f.absorb ? 1 : 0, _pending: e.status || 'pending' }); }
  } else if (kind === 'team') {
    const t = (b.teams || []).find((x) => x.key === a);
    if (t) { const { version, ...f } = e.body; Object.assign(t, f, { _pending: e.status || 'pending' }); }
  } else if (kind === 'mc') {
    if (!(b.rows || []).some((r) => r.id === a)) return;
    b.mc ||= [];
    let m = b.mc.find((x) => x.row_id === a);
    if (!m) { m = { row_id: a, adopted: '', adopted_version: 0 }; b.mc.push(m); }
    Object.assign(m, { draft: e.body.text, draft_by: S.me?.email, _pending: e.status || 'pending' });
  }
}
function overlayPending() { for (const e of S.outbox) overlayOne(S.bundle, e); }
// 書き込み: 送れたらそのまま返す。電波が無ければ端末に貯めて「未送信」にする（入力は消えない）
async function sendOrQueue(op) {
  const queuedSame = S.outbox.some((e) => e.key === op.key);
  if (navigator.onLine && !queuedSame) {
    try { return { ok: true, j: await api(op.path, { method: op.method, body: op.body }) }; } catch (e) { if (!isNetErr(e)) throw e; }
  }
  // 同じものが既に未送信なら、それにまとめる（順番が入れ替わって自分の書き込み同士がぶつからないように）
  await OB.add({ kind: op.kind, key: op.key, method: op.method, path: op.path, body: op.body, label: op.label, email: S.me.email });
  await refreshOutbox();
  overlayOne(S.bundle, { key: op.key, body: op.body });
  saveDayCache(S.bundle);
  if (navigator.onLine) flushOutbox();
  else toast('電波が無いため端末に保存しました。つながったら自動で送ります（未送信）');
  return { ok: false, queued: true };
}
function applyResult(kind, j) {
  const d = j.cell || j.row || j.team || j.block;
  if (d && S.bundle) applyPatchTo(S.bundle, { k: kind === 'cell' ? 'cell' : kind === 'row' ? 'row' : kind === 'team' ? 'team' : 'mc', d }, true);
}
let flushing = false;
async function flushOutbox() {
  if (flushing || !S.me || role() === 'guest' || !navigator.onLine) return;
  flushing = true;
  let sent = 0, newBad = 0;
  try {
    for (const e of (await OB.all()).filter((x) => x.email === S.me.email && x.status === 'pending')) {
      try {
        const j = await api(e.path, { method: e.method, body: e.body });
        await OB.del(e.id); sent++;
        applyResult(e.kind, j);
      } catch (err) {
        if (isNetErr(err) || err.status === 401) break; // まだつながらない → あとでもう一度
        if (err.status === 409) { e.status = 'conflict'; e.current = err.data?.current ?? err.data?.block ?? null; } else { e.status = 'failed'; e.error = err.message; }
        newBad++;
        await OB.put(e);
      }
    }
  } catch { /* IndexedDB が使えない端末 */ } finally { flushing = false; }
  await refreshOutbox();
  overlayPending();
  if (sent || newBad) { saveDayCache(S.bundle); scheduleRerender(); }
  if (sent) toast(`未送信だった書き込み ${sent}件を送りました`);
  if (newBad) setTimeout(() => toast('他の人が先に変えた書き込みがあります。上の「要確認」から選んでください'), 2700);
}
const FIELD_LABEL = { title: '内容', duration_min: '尺（分）', fixed_start: '固定時刻', absorb: '吸収', min_duration: '下限', inner_note: '行メモ', note: '備考', kana: '読み仮名', song: '曲名', director: '指揮者', eyez_no: 'EYEZ番号' };
function mineText(e) {
  if (e.kind === 'cell') return e.body.body ?? '';
  if (e.kind === 'mc') return e.body.text ?? '';
  return Object.entries(e.body).filter(([k]) => k !== 'version').map(([k, v]) => `${FIELD_LABEL[k] || k}: ${v ?? ''}`).join('\n');
}
function theirsText(e) {
  const c = e.current;
  if (!c) return '';
  if (e.kind === 'cell') return c.body ?? '';
  if (e.kind === 'mc') return c.draft ?? c.adopted ?? '';
  return Object.keys(e.body).filter((k) => k !== 'version').map((k) => `${FIELD_LABEL[k] || k}: ${c[k] ?? ''}`).join('\n') + (c.updated_by ? `\n（${c.updated_by}）` : '');
}
function openOutboxDialog() {
  openDialog((f) => {
    f.append(h('h3', {}, '未送信・要確認の書き込み'),
      h('p', { class: 'muted small' }, 'あなたの入力は、ここで選ぶまで消えません。未送信は電波が戻ると自動で送ります。'));
    if (!S.outbox.length) f.append(h('p', {}, '未送信の書き込みはありません。'));
    for (const e of S.outbox) {
      const editable = e.kind === 'cell' || e.kind === 'mc';
      const ta = editable ? h('textarea', {}, mineText(e)) : h('div', { class: 'block small', style: 'white-space:pre-wrap' }, mineText(e));
      const st = { pending: '未送信', conflict: '他の人が先に変更', failed: '送れません' }[e.status];
      f.append(h('div', { class: `ob-item ob-${e.status}` },
        h('div', {}, h('b', {}, e.label || e.key), ' ', h('span', { class: `badge ${e.status === 'pending' ? 'pend' : 'warn'}` }, st), h('span', { class: 'muted small' }, ` ${new Date(e.createdAt).toLocaleString('ja-JP')}`)),
        e.status === 'failed' ? h('p', { class: 'small' }, `理由: ${e.error || ''}`) : null,
        h('label', {}, editable ? 'あなたの入力（ここで直せます）' : 'あなたの入力'), ta,
        e.status === 'conflict' ? h('div', {}, h('label', {}, 'いまの内容（他の人が保存したもの）'), h('div', { class: 'block small', style: 'white-space:pre-wrap' }, theirsText(e) || '（空）')) : null,
        h('div', { class: 'dlg-actions' },
          h('button', { onclick: (ev) => { ev.preventDefault(); navigator.clipboard?.writeText(editable ? ta.value : mineText(e)).then(() => toast('コピーしました'), () => toast('コピーできませんでした')); } }, '自分の入力をコピー'),
          e.status !== 'pending' ? h('button', {
            class: 'danger', onclick: async (ev) => {
              ev.preventDefault();
              if (!confirm('あなたの入力を捨てて、いまの内容にします。よろしいですか？（コピーしておくと安心です）')) return;
              await OB.del(e.id); await refreshOutbox();
              if (e.current) applyPatchTo(S.bundle, { k: e.kind === 'cell' ? 'cell' : e.kind === 'mc' ? 'mc' : e.kind, d: e.current }, true);
              else if (S.day) await onStale(S.day);
              saveDayCache(S.bundle); scheduleRerender(); openOutboxDialog();
            },
          }, e.status === 'conflict' ? 'いまの内容にする（自分の入力は捨てる）' : 'この書き込みを捨てる') : null,
          h('button', {
            class: 'primary', onclick: async (ev) => {
              ev.preventDefault();
              if (editable) { if (e.kind === 'cell') e.body.body = ta.value; else e.body.text = ta.value; }
              if (e.status === 'conflict') {
                // 相手の版を元にして、自分の内容で上書きする
                if (e.kind === 'mc') e.body.base = e.current?.draft_at ?? null; else e.body.version = e.current?.version ?? 0;
              }
              e.status = 'pending'; delete e.error; delete e.current;
              await OB.put(e); await refreshOutbox(); overlayOne(S.bundle, e);
              if (!navigator.onLine) { toast('まだ電波がありません。つながったら送ります'); openOutboxDialog(); return; }
              await flushOutbox(); openOutboxDialog();
            },
          }, e.status === 'conflict' ? '自分の内容で上書きする' : '今すぐ送る'))));
    }
    f.append(h('div', { class: 'dlg-actions' }, h('button', { value: 'cancel' }, '閉じる')));
  });
}

// ---------- 通知（WebSocket で届く。端末に無い分だけ読みに行く） ----------
const NKEY = 'quez:notif';
function notifCache() { try { return JSON.parse(localStorage.getItem(NKEY) || 'null') || { items: [], lastSeen: 0 }; } catch { return { items: [], lastSeen: 0 }; } }
function saveNotif(c) { c.items = c.items.sort((a, b) => b.id - a.id).slice(0, 200); localStorage.setItem(NKEY, JSON.stringify(c)); }
function updateBell(c = notifCache()) {
  const n = c.items.filter((x) => x.id > (c.lastSeen || 0) && x.actor !== S.me?.email).length;
  const el = document.getElementById('bell-n');
  if (el) el.textContent = n ? String(n) : '';
}
function onNotif(n) {
  if (!n?.id || role() === 'guest') return;
  const c = notifCache();
  if (c.items.some((x) => x.id === n.id)) return;
  c.items.push(n); saveNotif(c); updateBell(c);
}
async function syncNotif() {
  if (!S.me || role() === 'guest') return;
  const c = notifCache();
  const max = c.items.reduce((m, x) => Math.max(m, x.id || 0), 0);
  try {
    const j = await api(`/api/notifications?after=${max}`);
    for (const n of j.items) if (!c.items.some((x) => x.id === n.id)) c.items.push(n);
    c.lastSeen = Math.max(c.lastSeen || 0, j.lastSeen || 0);
    saveNotif(c); updateBell(c);
  } catch { /* */ }
}
let liveRerender = null;
function onLiveChange() { if (liveRerender) liveRerender(); }

// 大会と日の一覧（端末にも保存して、電波が無いときはそれを使う）
async function loadEvents() {
  try {
    const j = await api('/api/events');
    localStorage.setItem('quez:events', JSON.stringify(j));
    S.events = j.events; S.days = j.days; return j;
  } catch (e) {
    const c = JSON.parse(localStorage.getItem('quez:events') || 'null');
    if (!c || e.status) throw e;
    S.events = c.events; S.days = c.days; return c;
  }
}

// ---------- 画面: 共通 ----------
function navFor(dayId) {
  const nav = document.getElementById('nav');
  nav.innerHTML = '';
  const cur = location.hash;
  const links = [];
  if (role() === 'guest') {
    links.push(['#/guest', '照明キュー']);
  } else {
    links.push(['#/', '日の一覧']);
    if (dayId) {
      links.push([`#/day/${dayId}`, '台本'], [`#/mc/${dayId}`, '司会原稿'], [`#/live/${dayId}`, '本番'], [`#/prompter/${dayId}`, 'プロンプター'],
        [`#/vision/${dayId}`, '送出表'], [`#/finalists/${dayId}`, 'ファイナリスト'], [`#/teams/${dayId}`, '団体'], [`#/snippets/${dayId}`, 'テンプレ'], [`#/print/${dayId}`, 'PDF']);
    }
    links.push(['#/perms', '権限']);
    if (canAdminPage()) links.push(['#/admin', '管理']);
  }
  for (const [href, label] of links) nav.append(h('a', { href, class: cur.startsWith(href) && (href !== '#/' || cur === '#/' || cur === '') ? 'on' : '' }, label));
}
function dayHeader(title) {
  const d = S.bundle.day;
  const sel = h('select', { onchange: (e) => { location.hash = location.hash.replace(/\/d[^/]+/, `/${e.target.value}`); } },
    S.days.map((x) => h('option', { value: x.id, selected: x.id === d.id }, x.label)));
  return h('div', { class: 'toolbar' }, h('h2', {}, title), sel);
}

// ---------- 日の一覧 ----------
async function viewHome() {
  navFor(null);
  await loadEvents();
  $app.innerHTML = '';
  $app.append(h('h1', {}, 'MarchinZ QUEZ（キューズ）'));
  if (!S.days.length) {
    $app.append(h('div', { class: 'card' }, h('p', {}, 'まだ台本がありません。'), has('upload') ? h('a', { href: '#/admin' }, '管理 → 取り込み から、タイムテーブルの取り込みデータを入れてください。') : h('p', { class: 'muted' }, '「データ更新」の権限がある人の取り込みを待っています。')));
    return;
  }
  for (const ev of S.events) {
    $app.append(h('h2', {}, ev.title, h('span', { class: 'muted small' }, ` ＠${ev.venue || ''}`)));
    $app.append(h('div', { class: 'cards' }, S.days.filter((d) => d.event_id === ev.id).map((d) =>
      h('div', { class: 'card' },
        h('a', { class: 'big', href: `#/day/${d.id}` }, d.label),
        h('div', { class: 'muted small' }, `${d.date}　開始 ${d.start_time}`),
        h('div', { class: 'row-flex', style: 'margin-top:8px' },
          h('a', { href: `#/day/${d.id}` }, '台本'), h('a', { href: `#/mc/${d.id}` }, '司会原稿'), h('a', { href: `#/live/${d.id}` }, '本番'))))));
  }
}

// ---------- 台本（中心） ----------
async function viewDay(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const draw = () => {
    const { planned, live, hasLive } = timing();
    const rows = S.bundle.rows;
    const show = S.showDepts || DEPTS.map((d) => d.key);
    const curIdx = hasLive ? rows.findIndex((r) => r.id === S.live.order?.[S.live.order.length - 1]) : -1;
    $app.innerHTML = '';
    $app.append(dayHeader('進行台本'));
    const tb = h('div', { class: 'toolbar' },
      DEPTS.map((d) => h('span', {
        class: `chip${show.includes(d.key) ? ' on' : ''}`,
        onclick: () => {
          const s = new Set(S.showDepts || DEPTS.map((x) => x.key));
          s.has(d.key) ? s.delete(d.key) : s.add(d.key);
          S.showDepts = DEPTS.map((x) => x.key).filter((k) => s.has(k));
          localStorage.setItem('quez:depts', JSON.stringify(S.showDepts));
          draw();
        },
      }, d.label)),
      (S.me.depts || []).length && (S.me.depts || []).length < DEPTS.length ? h('button', { onclick: () => { S.showDepts = DEPTS.map((d) => d.key).filter((k) => k === 'MC' || S.me.depts.includes(k)); localStorage.setItem('quez:depts', JSON.stringify(S.showDepts)); draw(); } }, '自分の列だけ') : null,
      has('rows') ? h('button', { onclick: () => addRow(dayId, rows[rows.length - 1]?.id) }, '＋ 行を追加') : null,
      h('span', { class: 'muted small' }, `終演見込み ${fmt(live.end)}${hasLive ? `（予定 ${fmt(planned.end)}）` : ''}`));
    $app.append(tb, legend(DEPTS.filter((d) => show.includes(d.key))));
    const warnRows = planned.rows.filter((r) => r.warn.length);
    if (warnRows.length) {
      $app.append(h('div', { class: 'card', style: 'border-color:var(--warn);margin-bottom:10px' },
        warnRows.map((w) => { const r = rows.find((x) => x.id === w.id); return h('div', {}, ...w.warn.map((x) => `${r.title}: ${x.type === 'late' ? `固定時刻 ${r.fixed_start} に ${fmtDur(x.min)} 遅れます` : `固定時刻 ${r.fixed_start} の前に ${fmtDur(x.min)} 空きがあります`}`)); })));
    }
    const table = h('table', { class: 'sheet' });
    table.append(h('thead', {}, h('tr', {}, h('th', { class: 'time' }, '時刻'), h('th', {}, '内容'), ...DEPTS.filter((d) => show.includes(d.key)).map((d) => h('th', { class: `d-${d.key}` }, d.label)))));
    const tbody = h('tbody');
    rows.forEach((r, i) => {
      const T = live.rows[i], P = planned.rows[i];
      const team = resolveTeam(r);
      const moved = hasLive && Math.abs(T.start - P.start) >= 0.5;
      const timeTd = h('td', { class: 'time' },
        h('div', { class: 't-start' }, fmt(T.start)),
        moved ? h('div', { class: 't-plan' }, fmt(P.start)) : null,
        h('div', { class: 't-dur' }, `${r.duration_min}分${P.shrunk ? `→${Math.round(P.dur)}` : ''}`),
        r.fixed_start ? h('span', { class: 'badge fixed' }, '固定') : null,
        r.import_missing ? h('span', { class: 'badge warn', title: '最新のタイムテーブルに無い行です。要否を確かめてください' }, 'PDFに無い') : null,
        r.absorb ? h('span', { class: 'badge absorb', title: `下限 ${r.min_duration ?? 0}分` }, '吸収') : null,
        ...P.warn.map((w) => h('span', { class: 'badge warn' }, w.type === 'late' ? `遅れ${fmtDur(w.min)}` : `空き${fmtDur(w.min)}`)));
      if (has('rows')) { timeTd.style.cursor = 'pointer'; timeTd.addEventListener('click', () => editRow(r)); }
      const lg = r.logistics ? followLogistics(JSON.parse(r.logistics), P ? fmt(P.start) : null, T.start) : null;
      const titleTd = h('td', { class: 'title' },
        h('b', {}, team ? team.name : r.title),
        r.kind !== 'team' ? h('span', { class: `kind k-${r.kind}` }, KIND_LABEL[r.kind] || r.kind) : null,
        r.kind === 'finalist' ? h('div', { class: 'sub' }, `${r.slot_group} ファイナリスト枠${r.slot_index}${team ? '' : '（予選結果で決定）'}`) : null,
        team ? h('div', { class: 'sub' }, [team.cat1, team.cat2, team.members ? `${team.members}名` : '', team.area ? `エリア${team.area}` : ''].filter(Boolean).join('・')) : null,
        r.inner_note ? h('div', { class: 'sub' }, r.inner_note) : null,
        lg ? h('div', { class: 'sub' }, `待機2 ${lg.wait2.original}${lg.wait2.shift ? `→${lg.wait2.follow}` : ''}／待機1 ${lg.wait1.original}${lg.wait1.shift ? `→${lg.wait1.follow}` : ''}`) : null,
        r.note ? h('div', { class: 'sub' }, r.note) : null);
      const tr = h('tr', { class: `k-${r.kind}${i === curIdx ? ' now' : ''}` }, timeTd, titleTd);
      for (const d of DEPTS.filter((x) => show.includes(x.key))) {
        if (d.key === 'MC') {
          const m = mcOf(r.id);
          const ctx = mcCtx(r, i, live);
          const td = h('td', { class: 'cell mc-cell d-MC' });
          if (m?.adopted) td.append(h('div', { html: renderedHtml(m.adopted, ctx).html }));
          if (m?.draft != null) td.append(h('div', { class: 'mc-draft' }, h('span', { class: 'badge draft' }, '次回原稿'), h('div', { html: renderedHtml(m.draft, ctx).html })));
          if (!m?.adopted && m?.draft == null) td.append(h('span', { class: 'muted' }, '—'));
          td.addEventListener('click', () => editMc(r, i));
          tr.append(td);
          continue;
        }
        const c = cellOf(r.id, d.key);
        const ro = !canEditDept(d.key);
        const td = h('td', { class: `cell d-${d.key}${ro ? ' ro' : ''}${c?._pending ? ' pending' : ''}`, html: c ? cueHtml(renderTpl(c.body, r, i, live)) : '' });
        if (c?._pending) td.prepend(h('span', { class: 'badge pend' }, c._pending === 'pending' ? '未送信' : '要確認'));
        if (!ro) td.addEventListener('click', () => editCell(r, d.key));
        tr.append(td);
      }
      tbody.append(tr);
    });
    table.append(tbody);
    $app.append(h('div', { class: 'sheet-wrap' }, table));
  };
  liveRerender = draw;
  draw();
}
function renderTpl(text, r, i, tm) {
  if (!text || !text.includes('{{')) return text || '';
  return render(text, mcCtx(r, i, tm)).text;
}

// 1マスの編集（同時編集は version で検出）
function openDialog(build) {
  $dlgBody.innerHTML = '';
  build($dlgBody);
  if (!$dlg.open) $dlg.showModal();
}
// 変更履歴（前の版を入力欄に入れる。保存は通常どおり＝ほかの人とぶつかれば分かる）
function histBox(kind, key, use) {
  const box = h('div', { class: 'hist' });
  const det = h('details', { ontoggle: async () => {
    if (!det.open || box.dataset.loaded) return;
    box.textContent = '読み込み中…';
    try {
      const j = await api(`/api/history?kind=${kind}&key=${encodeURIComponent(key)}`);
      box.dataset.loaded = '1'; box.innerHTML = '';
      if (!j.history.length) box.append(h('p', { class: 'muted small' }, 'まだ履歴はありません'));
      for (const x of j.history) {
        const before = x.before ? JSON.parse(x.before) : null;
        const after = x.after ? JSON.parse(x.after) : null;
        const text = after?.body ?? '';
        box.append(h('div', {}, h('span', { class: 'muted small' }, `${new Date(x.at).toLocaleString('ja-JP')} ${x.by || ''}`),
          h('div', { class: 'small', style: 'white-space:pre-wrap' }, text || '（空）'),
          h('button', { onclick: (e) => { e.preventDefault(); use(text); } }, 'この内容を入れる'),
          before ? h('button', { onclick: (e) => { e.preventDefault(); use(before.body ?? ''); } }, 'この変更の前の内容を入れる') : null));
      }
    } catch (e) { box.textContent = `読めませんでした（${e.message}）`; }
  } }, h('summary', {}, 'これまでの版'), box);
  return det;
}
// 入力欄の上に出す「テンプレ」の道具（プルダウン・ボタン・差し込み項目）。
// ブロック = まるごと入れる定型（置き換え／カーソル位置に足す）、ことば = ボタン1つでカーソル位置に足す短い言葉
function insertAt(ta, text) {
  // まだ入力欄を触っていなければ末尾に足す（カーソルが先頭にあるだけのことが多い）
  if (!ta.dataset.touched) ta.setSelectionRange(ta.value.length, ta.value.length);
  const s = ta.selectionStart ?? ta.value.length;
  ta.setRangeText(text, s, ta.selectionEnd ?? s, 'end');
  ta.focus();
  ta.dispatchEvent(new Event('input'));
}
function snipBar(scope, ta, ctx) {
  for (const ev of ['keyup', 'mouseup', 'touchend']) ta.addEventListener(ev, () => { ta.dataset.touched = '1'; });
  const all = (S.bundle?.snippets || []).filter((x) => x.scope === scope && !x.deleted);
  const blocks = all.filter((x) => x.kind !== 'phrase');
  const phrases = all.filter((x) => x.kind === 'phrase');
  const sel = h('select', { class: 'snip-sel', 'aria-label': 'テンプレを選ぶ' },
    h('option', { value: '' }, blocks.length ? `テンプレを選ぶ（${blocks.length}）…` : 'テンプレはまだありません'),
    blocks.map((x) => h('option', { value: x.id }, x.label)));
  const peek = h('div', { class: 'snip-peek', hidden: true });
  const pick = () => blocks.find((x) => x.id === sel.value);
  sel.addEventListener('change', () => {
    const x = pick();
    peek.hidden = !x;
    if (x) peek.innerHTML = ctx ? renderedHtml(x.body, ctx).html : esc(x.body);
  });
  const need = (fn) => (e) => { e.preventDefault(); const x = pick(); if (!x) { toast('先にプルダウンからテンプレを選んでください'); sel.focus(); return; } fn(x); };
  const bar = h('div', { class: 'snipbar' },
    h('div', { class: 'row-flex' }, sel,
      h('button', { type: 'button', onclick: need((x) => { if (ta.value.trim() && !confirm('いまの内容をテンプレで置き換えますか？（前の内容は「これまでの版」に残ります）')) return; ta.value = x.body; ta.focus(); ta.dispatchEvent(new Event('input')); }) }, '置き換える'),
      h('button', { type: 'button', onclick: need((x) => { if (!ta.dataset.touched) ta.setSelectionRange(ta.value.length, ta.value.length); const s = ta.selectionStart; insertAt(ta, (s > 0 && ta.value[s - 1] !== '\n' ? '\n' : '') + x.body); }) }, 'カーソル位置に足す'),
      canSnip(scope) ? h('button', { type: 'button', class: 'ghost', onclick: async (e) => {
        e.preventDefault();
        if (!ta.value.trim()) { toast('入力欄が空です'); return; }
        const label = prompt('テンプレの名前（プルダウンに出ます）', ''); if (!label) return;
        try { const j = await api('/api/snippets', { method: 'POST', body: { scope, label, body: ta.value, kind: 'block' } }); applyPatchTo(S.bundle, { k: 'snip', d: j.snippet }, true); saveDayCache(S.bundle); sel.append(h('option', { value: j.snippet.id }, j.snippet.label)); blocks.push(j.snippet); toast('テンプレに保存しました'); } catch (x) { toast(x.message); }
      } }, 'この内容をテンプレに保存') : null),
    peek,
    phrases.length ? h('div', { class: 'row-flex snip-phr' }, h('span', { class: 'muted small' }, 'ことば:'), phrases.map((x) => h('button', { type: 'button', class: 'chip', title: x.body, onclick: (e) => { e.preventDefault(); insertAt(ta, x.body); } }, x.label))) : null,
    h('div', { class: 'row-flex snip-var' }, h('span', { class: 'muted small' }, '差し込み:'), VARS.map((v) => h('button', { type: 'button', class: 'chip', title: `{{${v.key}}}`, onclick: (e) => { e.preventDefault(); insertAt(ta, `{{${v.key}}}`); } }, v.label))));
  return bar;
}

function editCell(r, dept) {
  const c = cellOf(r.id, dept);
  const label = DEPTS.find((d) => d.key === dept).label;
  openDialog((f) => {
    const ta = h('textarea', { name: 'body' }, c?.body || '');
    const idx = S.bundle.rows.findIndex((x) => x.id === r.id);
    const ctx = idx >= 0 ? mcCtx(r, idx, timing().live) : null;
    const prev = h('div', { class: 'block small', hidden: true });
    const upd = () => { const has = ta.value.includes('{{'); prev.hidden = !has || !ctx; if (has && ctx) prev.innerHTML = `<div class="text">${renderedHtml(ta.value, ctx).html}</div>`; };
    ta.addEventListener('input', upd);
    f.append(h('h3', {}, `${label}｜${rowName(r)}`),
      h('p', { class: 'muted small' }, 'キュー番号は「LX12 スタンバイ」「LX12 GO」のように書くと強調されます。'),
      canEditDept(dept) ? snipBar(dept, ta, ctx) : null,
      ta, prev,
      c?._pending ? h('p', { class: 'small' }, h('span', { class: 'badge pend' }, '未送信'), ' この内容はまだ送っていません（端末に保存済み）') : null,
      c && !c._pending ? h('p', { class: 'muted small' }, `最終更新: ${c.updated_by || ''} ${c.updated_at ? new Date(c.updated_at).toLocaleString('ja-JP') : ''}`) : null,
      histBox('cell', `${r.id}|${dept}`, (text) => { ta.value = text; ta.focus(); }),
      h('div', { class: 'dlg-actions' }, h('button', { value: 'cancel' }, 'やめる'), h('button', {
        class: 'primary', onclick: async (e) => {
          e.preventDefault();
          try {
            const res = await sendOrQueue({ kind: 'cell', key: `cell|${r.id}|${dept}`, method: 'PUT', path: `/api/cells/${r.id}/${dept}`, body: { body: ta.value, version: c?.version || 0 }, label: `${label}｜${rowName(r)}` });
            if (res.ok) { applyPatchTo(S.bundle, { k: 'cell', d: res.j.cell }, true); saveDayCache(S.bundle); toast('保存しました'); }
            $dlg.close(); liveRerender?.();
          } catch (err) {
            if (err.status === 409) {
              const cur = err.data.current;
              if (cur) S.bundle.cells = S.bundle.cells.filter((x) => !(x.row_id === r.id && x.dept === dept)).concat(cur);
              alert(`${err.message}\n\n相手の内容:\n${cur?.body || '(空)'}\n\nあなたの入力は残してあります。相手の内容を確かめてから、もう一度保存してください。`);
              const keep = ta.value; editCell(r, dept); $dlgBody.querySelector('textarea').value = keep;
            } else toast(err.message);
          }
        },
      }, '保存')));
    upd();
  });
}

function editRow(r) {
  openDialog((f) => {
    const v = (name, val, attrs = {}) => h('input', { name, value: val ?? '', ...attrs });
    const fields = {
      title: v('title', r.title), duration_min: v('duration_min', r.duration_min, { type: 'number', min: 0, max: 600 }),
      fixed_start: v('fixed_start', r.fixed_start, { placeholder: '例 15:00（空=前から続く）' }),
      absorb: h('input', { type: 'checkbox', name: 'absorb', checked: !!r.absorb }),
      min_duration: v('min_duration', r.min_duration, { type: 'number', min: 0 }),
      inner_note: v('inner_note', r.inner_note), note: v('note', r.note),
    };
    f.append(h('h3', {}, `行の編集｜${rowName(r)}`),
      h('label', {}, '内容'), fields.title,
      h('div', { class: 'row-flex' }, h('div', {}, h('label', {}, '尺（分）'), fields.duration_min), h('div', {}, h('label', {}, '固定時刻'), fields.fixed_start)),
      h('div', { class: 'row-flex' }, h('label', { style: 'display:flex;gap:6px;align-items:center' }, fields.absorb, '吸収枠（遅れを吸って縮む）'), h('div', {}, h('label', {}, '下限（分）'), fields.min_duration)),
      h('label', {}, '行の中の時刻・メモ'), fields.inner_note, h('label', {}, '備考'), fields.note,
      h('div', { class: 'dlg-actions' },
        h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); if (!confirm('この行を消しますか？（管理 →「消した行・送出を戻す」から戻せます）')) return; await api(`/api/rows/${r.id}`, { method: 'DELETE', body: { version: r.version } }).then(() => { applyPatchTo(S.bundle, { k: 'row', d: { ...r, deleted: 1 } }, true); saveDayCache(S.bundle); $dlg.close(); toast('消しました（管理 →「消した行・送出を戻す」から戻せます）'); reload(); }).catch((x) => toast(x.message)); } }, '行を消す'),
        h('button', { onclick: (e) => { e.preventDefault(); $dlg.close(); addRow(S.day, r.id); } }, '下に行を追加'),
        h('button', { value: 'cancel' }, 'やめる'),
        h('button', {
          class: 'primary', onclick: async (e) => {
            e.preventDefault();
            const body = { version: r.version };
            for (const [k, el] of Object.entries(fields)) body[k] = el.type === 'checkbox' ? el.checked : el.value;
            try {
              const res = await sendOrQueue({ kind: 'row', key: `row|${r.id}`, method: 'PATCH', path: `/api/rows/${r.id}`, body, label: `行｜${rowName(r)}` });
              if (res.ok) { applyPatchTo(S.bundle, { k: 'row', d: res.j.row }, true); saveDayCache(S.bundle); toast('保存しました。以降の時刻を計算し直しました'); }
              $dlg.close(); reload();
            } catch (x) { toast(x.message); if (x.status === 409) { await onStale(S.day); reload(); } }
          },
        }, '保存')));
  });
}
async function addRow(dayId, afterId) {
  const title = prompt('新しい行の内容', '');
  if (title == null) return;
  const dur = Number(prompt('尺（分）', '5')) || 0;
  try { const j = await api('/api/rows', { method: 'POST', body: { dayId, afterId, title, duration_min: dur } }); applyPatchTo(S.bundle, { k: 'row', d: j.row }, true); saveDayCache(S.bundle); } catch (e) { toast(e.message); }
  reload();
}
async function reload() { await route(); }

// 司会原稿のブロック編集・承認・履歴
async function editMc(r, i) {
  const { live } = timing();
  const ctx = mcCtx(r, i, live);
  const m = mcOf(r.id) || { adopted: '', draft: null };
  let hist = [];
  try { hist = (await api(`/api/mc/${r.id}/history`)).history; } catch { /* オフライン */ }
  openDialog((f) => {
    const ta = h('textarea', { style: 'min-height:220px' }, m.draft ?? m.adopted ?? '');
    const prev = h('div', { class: 'block' });
    const upd = () => { const x = renderedHtml(ta.value, ctx); prev.innerHTML = `<div class="text">${x.html}</div>${x.missing.length ? `<p class="small muted">未入力: ${x.missing.map(esc).join('、')}</p>` : ''}`; };
    ta.addEventListener('input', upd);
    const chips = snipBar('SCRIPT', ta, ctx);
    f.append(h('h3', {}, `司会原稿｜${rowName(r)}`),
      m.adopted ? h('div', {}, h('label', {}, `本採用の原稿（第${m.adopted_version}版）`), h('div', { class: 'block' }, h('div', { class: 'text', html: renderedHtml(m.adopted, ctx).html }))) : h('p', { class: 'muted' }, 'まだ本採用の原稿はありません。'),
      m.draft != null ? h('p', {}, h('span', { class: 'badge draft' }, '次回原稿（承認待ち）'), ` ${m.draft_by || ''}`) : null,
      canDraft() ? h('div', {}, h('label', {}, '次回原稿（ここで直して「承認に出す」）'), chips, ta, h('label', {}, 'プレビュー（差し込み後）'), prev) : null,
      h('details', {}, h('summary', {}, `変更履歴（${hist.length}件）`), h('div', { class: 'hist' }, hist.map((x) => h('div', {},
        h('b', {}, { adopt: '本採用', draft: '下書き', revert: '巻き戻し', reject: '差し戻し' }[x.kind] || x.kind), ` 第${x.version}版 ${new Date(x.at).toLocaleString('ja-JP')} ${x.by || ''} ${x.note || ''}`,
        h('div', { class: 'small muted', style: 'white-space:pre-wrap' }, x.text.slice(0, 300)),
        canDraft() ? h('button', { onclick: async (e) => { e.preventDefault(); const j = await api(`/api/mc/${r.id}/revert`, { method: 'POST', body: { historyId: x.id } }); applyPatchTo(S.bundle, { k: 'mc', d: j.block }, true); toast('この版を次回原稿に戻しました'); $dlg.close(); reload(); } }, 'この版に戻す（次回原稿へ）') : null)))),
      h('div', { class: 'dlg-actions' },
        h('button', { value: 'cancel' }, '閉じる'),
        canApprove() && m.draft != null ? h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); const note = prompt('差し戻しの理由（任意）', '') ?? ''; const j = await api(`/api/mc/${r.id}/reject`, { method: 'POST', body: { note } }); applyPatchTo(S.bundle, { k: 'mc', d: j.block }, true); $dlg.close(); reload(); } }, '差し戻す') : null,
        canDraft() ? h('button', { onclick: async (e) => { e.preventDefault(); try { const res = await sendOrQueue({ kind: 'mc', key: `mc|${r.id}`, method: 'PUT', path: `/api/mc/${r.id}/draft`, body: { text: ta.value, base: m._pending ? undefined : (m.draft_at ?? null) }, label: `司会原稿｜${rowName(r)}` }); if (res.ok) { applyPatchTo(S.bundle, { k: 'mc', d: res.j.block }, true); toast('次回原稿として保存しました（承認待ち）'); } $dlg.close(); reload(); } catch (x) { toast(x.message); if (x.status === 409) { applyPatchTo(S.bundle, { k: 'mc', d: x.data.current }, true); alert(`${x.message}\n\nあなたの入力は残してあります。相手の原稿を確かめてから、もう一度出してください。`); const keep = ta.value; await editMc(r, i); $dlgBody.querySelector('textarea').value = keep; } } } }, '承認に出す') : null,
        canApprove() && m.draft != null ? h('button', { class: 'primary', onclick: async (e) => { e.preventDefault(); try { const j = await api(`/api/mc/${r.id}/approve`, { method: 'POST', body: { draft_at: m.draft_at } }); applyPatchTo(S.bundle, { k: 'mc', d: j.block }, true); toast('本採用にしました'); $dlg.close(); reload(); } catch (x) { toast(x.message); } } }, '承認して本採用') : null));
    if (canDraft()) upd();
  });
}

// ---------- 司会原稿（全体） ----------
async function viewMc(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const { live } = timing();
  const rows = S.bundle.rows;
  $app.innerHTML = '';
  $app.append(dayHeader('司会原稿（全体）'));
  const pending = (S.bundle.mc || []).filter((m) => m.draft != null).length;
  $app.append(h('div', { class: 'toolbar no-print' },
    h('label', { style: 'display:flex;gap:6px;align-items:center;margin:0' }, h('input', { type: 'checkbox', checked: S.withDrafts, onchange: (e) => { S.withDrafts = e.target.checked; viewMc(dayId); } }), '次回原稿（承認待ち）も表示'),
    h('span', { class: 'muted small' }, `承認待ち ${pending}件`),
    h('button', { onclick: () => window.print() }, '1冊にまとめて出力（PDFとして保存）'),
    h('a', { href: `#/prompter/${dayId}` }, 'プロンプターで開く')));
  const wrap = h('div', { class: 'script' }, h('div', { class: 'print-only' }, h('h1', {}, `${S.bundle.day.label} 司会原稿`), h('p', {}, `出力 ${new Date().toLocaleString('ja-JP')}　${S.withDrafts ? '※次回原稿（承認待ち）を含む' : '本採用のみ'}`)));
  rows.forEach((r, i) => {
    const m = mcOf(r.id);
    if (!m || (!m.adopted && (m.draft == null || !S.withDrafts))) return;
    const ctx = mcCtx(r, i, live);
    const b = h('div', { class: `block k-${r.kind}`, id: `b-${r.id}` }, h('h3', {}, h('span', { class: 'tm' }, fmt(live.rows[i].start)), rowName(r), m.draft != null ? h('span', { class: 'badge draft' }, '承認待ちあり') : null));
    if (m.adopted) b.append(h('div', { class: 'text', html: renderedHtml(m.adopted, ctx).html }));
    else b.append(h('p', { class: 'muted' }, '（本採用の原稿なし）'));
    if (S.withDrafts && m.draft != null) b.append(h('div', { class: 'draft' }, h('div', { class: 'lbl' }, `次回原稿（承認待ち）${m.draft_by ? '・' + m.draft_by : ''}`), h('div', { class: 'text', html: renderedHtml(m.draft, ctx).html })));
    b.addEventListener('dblclick', () => editMc(r, i));
    wrap.append(b);
  });
  $app.append(wrap);
  liveRerender = null;
}

// ---------- プロンプター ----------
async function viewPrompter(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const rows = S.bundle.rows;
  let size = Number(localStorage.getItem('quez:pfont') || 44);
  let follow = true, mirror = false, manual = null;
  const el = h('div', { class: 'prompter' });
  const body = h('div', { class: 'body' });
  const info = h('span', {});
  const bar = h('div', { class: 'bar' },
    h('button', { onclick: () => { location.hash = `#/mc/${dayId}`; } }, '閉じる'),
    h('button', { onclick: () => { size = Math.max(20, size - 6); localStorage.setItem('quez:pfont', size); draw(); } }, 'A−'),
    h('button', { onclick: () => { size = Math.min(120, size + 6); localStorage.setItem('quez:pfont', size); draw(); } }, 'A＋'),
    h('button', { onclick: () => step(-1) }, '◀ 前'), h('button', { onclick: () => step(1) }, '次 ▶'),
    h('label', { style: 'display:flex;gap:4px;align-items:center;margin:0;color:#ccc' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { follow = e.target.checked; manual = null; draw(); } }), '進行に合わせて送る'),
    h('label', { style: 'display:flex;gap:4px;align-items:center;margin:0;color:#ccc' }, h('input', { type: 'checkbox', onchange: (e) => { mirror = e.target.checked; el.classList.toggle('mirror', mirror); } }), '左右反転'),
    info);
  el.append(bar, body);
  $app.innerHTML = '';
  $app.append(el);
  const blocks = rows.map((r, i) => ({ r, i, m: mcOf(r.id) })).filter((x) => x.m && (x.m.adopted || x.m.draft != null));
  function curBlock() {
    if (!follow && manual != null) return manual;
    const curId = S.live?.order?.[S.live.order.length - 1];
    const idx = curId ? rows.findIndex((r) => r.id === curId) : 0;
    let k = blocks.findIndex((b) => b.i >= idx);
    return k < 0 ? blocks.length - 1 : k;
  }
  function step(d) { follow = false; bar.querySelector('input[type=checkbox]').checked = false; manual = Math.min(blocks.length - 1, Math.max(0, curBlock() + d)); draw(); }
  function draw() {
    const { live } = timing();
    const k = curBlock();
    body.style.fontSize = `${size}px`;
    body.innerHTML = '';
    blocks.forEach((b, j) => {
      const ctx = mcCtx(b.r, b.i, live);
      const text = b.m.adopted || b.m.draft || '';
      body.append(h('div', { class: `pb${j === k ? ' cur' : ''}`, id: `pb-${j}` }, h('h4', {}, `${fmt(live.rows[b.i].start)}　${rowName(b.r)}${!b.m.adopted ? '（次回原稿）' : ''}`), h('div', { class: 'text', html: renderedHtml(text, ctx).html })));
    });
    info.textContent = `${k + 1} / ${blocks.length}`;
    document.getElementById(`pb-${k}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  document.onkeydown = (e) => { if (!location.hash.startsWith('#/prompter')) return; if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); step(1); } if (e.key === 'ArrowLeft') step(-1); };
  liveRerender = draw;
  draw();
}

// ---------- 本番 ----------
const STREAM_STATES = ['待機', 'テスト中', '配信中', '休憩画面', 'トラブル', '終了'];
const AUDIENCE_STATES = ['開場前', '客入れ中', '着席完了', '入替中', '客出し中'];
async function viewLive(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  // 画面は「状態が変わったとき」だけ組み直す。毎秒は数字の文字だけ書き換える
  // （ボタンを毎秒作り直すと、押した瞬間に別のボタンに替わって空振りするため）
  $app.innerHTML = '';
  $app.append(dayHeader('本番'));
  const grid = h('div', { class: 'live-grid' });
  $app.append(grid);
  const refs = {};
  let sig = '';
  const status = () => liveStatus(S.bundle.rows, { dayStart: S.bundle.day.start_time, actuals: actualsMin(), now: nowMinJST() });

  // GOの帯は一度だけ作り、文字と押せる/押せないだけ変える
  let sending = false;
  const goBtn = h('button', { class: 'go' });
  const undoBtn = h('button', { class: 'undo' }, '1つ戻す（直前のGOを取り消し）');
  if (has('live:go')) $app.append(h('div', { class: 'go-bar' }, undoBtn, goBtn));
  const curId = () => (S.live?.order?.length ? S.live.order[S.live.order.length - 1] : null);
  goBtn.addEventListener('click', async () => {
    if (sending) return;
    const rows = S.bundle.rows;
    const from = curId();
    const idx = from ? rows.findIndex((r) => r.id === from) : -1;
    const target = rows[idx + 1];
    if (!target) return;
    sending = true; updateGo();
    const t0 = Date.now();
    try {
      await api(`/api/live/${dayId}/go`, { method: 'POST', body: { fromRowId: from, rowId: target.id, at: serverNow() } });
    } catch (e) {
      toast(e.status === 409 ? '他の端末で先に進んでいました。画面を最新にしました（GOは送っていません）' : e.message);
    } finally {
      // 応答が来ても最低1.2秒は押せない（二度押し防止）
      setTimeout(() => { sending = false; updateGo(); }, Math.max(0, 1200 - (Date.now() - t0)));
    }
  });
  undoBtn.addEventListener('click', () => {
    const r = S.bundle.rows.find((x) => x.id === curId());
    if (!r) return;
    if (confirm(`「${rowName(r)}」のGOを取り消して、1つ前の行に戻しますか？`)) api(`/api/live/${dayId}/undo`, { method: 'POST', body: {} }).catch((e) => toast(e.message));
  });
  function updateGo() {
    const rows = S.bundle.rows;
    const from = curId();
    const idx = from ? rows.findIndex((r) => r.id === from) : -1;
    const target = rows[idx + 1];
    goBtn.disabled = sending || !target;
    goBtn.textContent = sending ? '送信中…' : !target ? '最後の行です' : idx < 0 ? `GO　開始：${rowName(target)}` : `次へGO　${rowName(target)}`;
    undoBtn.disabled = sending || !from;
  }

  function render(st) {
    const rows = S.bundle.rows;
    const cur = st.currentIndex, nxt = st.nextIndex;
    const L = st.live.rows;
    grid.innerHTML = '';
    const left = h('div');
    if (cur >= 0) {
      const r = rows[cur];
      left.append(h('div', { class: 'now-box' }, h('div', { class: 'lbl' }, 'NOW　いま'), h('div', { class: 'name' }, rowName(r)),
        h('div', { class: 'row-flex', style: 'margin-top:10px;gap:24px' },
          h('div', {}, h('div', { class: 'muted small' }, r.absorb ? '残り（調整後）' : '残り'), refs.big = h('div', { class: 'big-num' })),
          h('div', {}, h('div', { class: 'muted small' }, '開始'), h('div', { style: 'font-size:22px;font-weight:700' }, fmt(L[cur].start, true)), h('div', { class: 'muted small' }, `予定 ${r.duration_min}分${L[cur].shrunk ? `→${Math.round(L[cur].planEnd - L[cur].start)}分` : ''}`)))));
    } else {
      left.append(h('div', { class: 'now-box idle' }, h('div', { class: 'lbl' }, 'まだ始まっていません'), h('div', { class: 'muted small' }, '開始まで'), refs.big = h('div', { class: 'big-num' })));
    }
    if (nxt >= 0) {
      const r = rows[nxt];
      const vis = (S.bundle.vision || []).filter((v) => v.row_id === r.id);
      left.append(h('div', { class: 'next-box' }, h('div', { class: 'muted small' }, `NEXT　次（見込み ${fmt(L[nxt].start)}）`), h('div', { class: 'name' }, rowName(r)),
        vis.length ? h('div', { class: 'sub' }, 'ビジョン: ', vis.map((v) => renderTpl(v.label, r, nxt, st.live)).join(' → ')) : null));
    }
    const up = h('ul', { class: 'upcoming' });
    for (let k = Math.max(0, cur + 1); k < Math.min(rows.length, cur + 9); k++) up.append(h('li', {}, h('span', { class: 'tm' }, fmt(L[k].start)), rowName(rows[k]), rows[k].fixed_start ? h('span', { class: 'badge fixed' }, `固定${rows[k].fixed_start}`) : null));
    left.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('div', { class: 'muted small' }, 'この先（見込み）'), up));
    const s = S.live?.status || {};
    const statusSel = (key, list, label) => {
      const editable = has(`status:${key}`);
      const val = s[key]?.value || '';
      return h('div', { class: 'stat' }, h('div', { class: 'k' }, label), h('div', { class: 'v', style: key === 'stream' && val === 'トラブル' ? 'color:var(--warn)' : '' }, val || '—'),
        editable ? h('div', { class: 'row-flex', style: 'margin-top:6px' }, list.map((x) => h('button', { class: x === val ? 'on' : '', 'aria-pressed': x === val ? 'true' : 'false', onclick: () => api(`/api/live/${dayId}/status`, { method: 'POST', body: { key, value: x } }).catch((e) => toast(e.message)) }, x))) : null,
        s[key]?.at ? h('div', { class: 'muted small' }, `${new Date(s[key].at).toLocaleTimeString('ja-JP')} ${s[key].by || ''}`) : null);
    };
    const curVision = cur >= 0 ? (S.bundle.vision || []).filter((v) => v.row_id === rows[cur].id) : [];
    const right = h('div', {},
      h('div', { class: 'stat' }, h('div', { class: 'k' }, '遅れ（今の行の開始）'), h('div', { class: `v ${st.delayStart > 0.5 ? 'delay-plus' : st.delayStart < -0.5 ? 'delay-minus' : ''}` }, st.delayStart != null ? `${st.delayStart > 0 ? '+' : ''}${fmtDur(st.delayStart)}` : '—')),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, '終演の見込み'), refs.end = h('div', { class: 'v' })),
      statusSel('stream', STREAM_STATES, '配信'),
      statusSel('audience', AUDIENCE_STATES, '客入り・客席'),
      h('div', { class: 'stat' }, h('div', { class: 'k' }, 'ビジョン（今の行の送出）'), h('div', {}, curVision.length ? curVision.map((v) => h('div', {}, `・${renderTpl(v.label, rows[cur], cur, st.live)}`)) : h('span', { class: 'muted' }, '送出表に登録なし'))));
    grid.append(left, right);
  }

  function tick() {
    if (!location.hash.startsWith(`#/live/${dayId}`)) { clearInterval(viewLive._t); return; }
    const st = status();
    // 分の単位で見え方が変わったときだけ組み直す（押し出しで「この先」の時刻が動いたとき等）
    const L = st.live.rows;
    const nsig = [S.live?.rev, S.live?.updatedAt, st.currentIndex, ...L.slice(Math.max(0, st.currentIndex), st.currentIndex + 10).map((r) => fmt(r.start))].join('|');
    if (nsig !== sig) { sig = nsig; render(st); }
    const big = st.currentIndex >= 0 ? st.remaining : st.countdown;
    refs.big.textContent = big != null ? fmtDur(big) : '—';
    refs.big.classList.toggle('over', st.currentIndex >= 0 && st.remaining < 0);
    refs.end.textContent = `${fmt(st.live.end)}（${st.delayEnd >= 0 ? '+' : ''}${fmtDur(st.delayEnd)}）`;
    refs.end.classList.toggle('delay-plus', st.delayEnd > 0.5);
    updateGo();
  }
  liveRerender = () => { sig = ''; tick(); };
  tick();
  clearInterval(viewLive._t);
  viewLive._t = setInterval(tick, 1000);
}

// ---------- 送出表（ビジョン） ----------
async function viewVision(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const { live } = timing();
  const edit = has('vision');
  $app.innerHTML = '';
  $app.append(dayHeader('ビジョン送出表'));
  $app.append(h('p', { class: 'muted small' }, '画像はPenpotで作ったもの／過去アーカイブのスクショのURL（Drive等）を入れると縮小表示します。'));
  S.bundle.rows.forEach((r, i) => {
    const items = (S.bundle.vision || []).filter((v) => v.row_id === r.id);
    const cell = cellOf(r.id, 'VIS');
    if (!items.length && !cell?.body && !edit) return;
    const box = h('div', { class: 'block' }, h('h3', {}, h('span', { class: 'tm' }, fmt(live.rows[i].start)), rowName(r)));
    if (cell?.body) box.append(h('div', { class: 'sub', html: cueHtml(renderTpl(cell.body, r, i, live)) }));
    for (const v of items) {
      const isUrl = v.image_ref && /^https?:\/\//.test(v.image_ref);
      const thumb = h('div', { class: 'vis-thumb' }, isUrl ? '' : (v.image_ref ? `仮枠\n${v.image_ref}` : '画像未設定'));
      if (isUrl) thumb.style.backgroundImage = `url("${v.image_ref.replace(/"/g, '')}")`;
      box.append(h('div', { class: 'vis-item' }, thumb, h('div', { style: 'flex:1' }, h('b', {}, renderTpl(v.label, r, i, live)), h('span', { class: 'badge' }, v.kind), v.note ? h('div', { class: 'sub' }, v.note) : null),
        edit ? h('button', { onclick: async () => { const label = prompt('名前', v.label); if (label == null) return; const imageRef = prompt('画像のURL（空で未設定）', v.image_ref || ''); try { const j = await api(`/api/vision/${v.id}`, { method: 'PATCH', body: { label, imageRef, version: v.version } }); applyPatchTo(S.bundle, { k: 'vision', d: j.item }, true); } catch (e) { toast(e.message); } reload(); } }, '編集') : null,
        edit ? h('button', { class: 'danger', onclick: async () => { if (confirm('消しますか？（管理 →「消した行・送出を戻す」から戻せます）')) { await api(`/api/vision/${v.id}`, { method: 'DELETE', body: {} }); applyPatchTo(S.bundle, { k: 'vision-del', id: v.id }); reload(); } } }, '×') : null));
    }
    if (edit) box.append(h('button', { onclick: async () => { const label = prompt('送出するもの（例: 団体名テロップ）', ''); if (!label) return; const imageRef = prompt('画像のURL（任意）', '') || null; try { const j = await api('/api/vision', { method: 'POST', body: { rowId: r.id, label, imageRef } }); applyPatchTo(S.bundle, { k: 'vision', d: j.item }, true); } catch (e) { toast(e.message); } reload(); } }, '＋ 送出を追加'));
    $app.append(box);
  });
  liveRerender = null;
}

// ---------- ファイナリスト ----------
async function viewFinalists(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const rows = S.bundle.rows.filter((r) => r.kind === 'finalist');
  const teams = S.bundle.teams.filter((t) => t.day_id === dayId);
  $app.innerHTML = '';
  $app.append(dayHeader('ファイナリスト枠（予選結果）'));
  $app.append(h('p', { class: 'muted small' }, '団体を選んで保存すると、台本・司会原稿・送出表の団体名が入れ替わります。候補は同じ部門で、予選のみ・審査対象外を除いた団体です。出演順の決め方は要確認。'));
  const groups = [...new Set(rows.map((r) => r.slot_group))];
  const sels = [];
  for (const g of groups) {
    const cands = teams.filter((t) => t.cat1 === g && t.finalist_eligible);
    const box = h('div', { class: 'block' }, h('h3', {}, g, h('span', { class: 'muted small' }, `候補 ${cands.length}団体`)));
    for (const r of rows.filter((x) => x.slot_group === g)) {
      const f = (S.bundle.finalists || []).find((x) => x.slot_group === g && x.slot_index === r.slot_index);
      const sel = h('select', { disabled: !has('finalists') }, h('option', { value: '' }, '（未定）'), cands.map((t) => h('option', { value: t.key, selected: f?.team_key === t.key }, t.name)));
      sel.dataset.group = g; sel.dataset.index = r.slot_index;
      sels.push(sel);
      box.append(h('div', { class: 'row-flex', style: 'margin:4px 0' }, h('span', { style: 'width:120px' }, `枠${r.slot_index}`), sel));
    }
    $app.append(box);
  }
  if (has('finalists')) {
    $app.append(h('div', { class: 'toolbar' }, h('button', {
      class: 'primary', onclick: async () => {
        const chosen = sels.map((s) => s.value).filter(Boolean);
        if (new Set(chosen).size !== chosen.length) return toast('同じ団体が2つの枠に入っています');
        const items = sels.map((s) => ({ slot_group: s.dataset.group, slot_index: Number(s.dataset.index), team_key: s.value || null }));
        try { await api(`/api/finalists/${dayId}`, { method: 'PUT', body: { items } }); } catch (e) { return toast(e.message); }
        S.bundle.finalists = items.map((x) => ({ ...x, day_id: dayId })); saveDayCache(S.bundle);
        toast('保存しました。台本と原稿に反映されます'); reload();
      },
    }, '保存')));
  }
  liveRerender = null;
}

// ---------- 団体（読み仮名・曲名・指揮者） ----------
// 取り込みの前に「時間がどう変わるか」を見せ、まとめて変えるかを選んでもらう
async function importWithTimeCheck(bundle) {
  const pv = await api('/api/import/preview', { method: 'POST', body: bundle });
  const run = async (times) => {
    try {
      const j = await api(`/api/import?times=${times}`, { method: 'POST', body: bundle });
      $dlg.close();
      toast(`取り込みました: ${j.rows}行 / ${j.teams}団体 / 原稿${j.mc} / テンプレ${j.snippets ?? 0}（時間は${times === 'keep' ? '今のまま' : 'PDFに合わせました'}）`);
    } catch (e) { toast(e.message); }
  };
  openDialog((f) => {
    f.append(h('h3', {}, '時間をまとめて変えますか？'),
      h('p', { class: 'small' }, pv.timeChanges
        ? `取り込むと、${pv.timeChanges}行の開始時刻・尺が変わります。下で確かめてから選んでください。人が直した行の時間は、どちらを選んでも変えません。`
        : '時間の変わる行はありません（新しい行・人が直した行だけ）。'));
    for (const d of pv.days) {
      const ch = d.changes;
      f.append(h('h4', {}, `${d.label}${d.startBefore && d.startAfter && d.startBefore !== d.startAfter ? `（開始 ${d.startBefore} → ${d.startAfter}）` : ''}`));
      if (!ch.length && !d.missing.length) { f.append(h('p', { class: 'muted small' }, '変わりません')); continue; }
      const t = h('table', { class: 'list small' }, h('tr', {}, ['行', '今', '取り込み後', ''].map((x) => h('th', {}, x))));
      for (const c of ch) {
        t.append(h('tr', {}, h('td', {}, c.title),
          h('td', { class: 'time' }, c.before ? `${c.before.start}（${c.before.dur}分）` : '—'),
          h('td', { class: 'time' }, `${c.after.start}（${c.after.dur}分）`),
          h('td', {}, c.isNew ? h('span', { class: 'badge' }, '新しい行') : c.human ? h('span', { class: 'badge draft' }, `人が直した行（PDFは${c.pdf?.dur}分・変えない）`) : null)));
      }
      f.append(t);
      if (d.missing.length) f.append(h('p', { class: 'small' }, `PDFに無い行（消さずに印を付けます）: ${d.missing.map((x) => x.title).join('、')}`));
    }
    f.append(h('div', { class: 'dlg-actions' },
      h('button', { value: 'cancel' }, 'やめる'),
      h('button', { onclick: (e) => { e.preventDefault(); run('keep'); } }, '時間は今のまま取り込む'),
      h('button', { class: 'primary', onclick: (e) => { e.preventDefault(); if (pv.timeChanges && !confirm(`${pv.timeChanges}行の時間をPDFに合わせて変えます。よろしいですか？`)) return; run('apply'); } }, '時間もPDFに合わせる')));
  });
}

// ---------- テンプレ（定型文）の一覧・編集・まとめて入れる ----------
async function viewSnippets(dayId, scopeArg) {
  await loadDay(dayId);
  navFor(dayId);
  const scope = scopeArg && (scopeArg === 'SCRIPT' || DEPTS.some((d) => d.key === scopeArg)) ? scopeArg : 'SCRIPT';
  const rows = S.bundle.rows;
  let applyFor = null; // まとめて入れるテンプレ
  const draw = () => {
    const list = (S.bundle.snippets || []).filter((x) => x.scope === scope);
    $app.innerHTML = '';
    $app.append(dayHeader('テンプレ'));
    $app.append(h('p', { class: 'muted small' }, 'よく使う文をテンプレにしておくと、マスや司会原稿の編集画面のプルダウン・ボタンから入れられます。「ブロック」はまるごと入れる定型、「ことば」はボタン1つで足す短い言葉です。{{team.name}} のような差し込みは、その行の団体名などに置き換わって表示されます。'));
    $app.append(h('div', { class: 'toolbar' }, [{ key: 'SCRIPT', label: '司会原稿' }, ...DEPTS].map((d) => h('a', { class: `chip${d.key === scope ? ' on' : ''}`, href: `#/snippets/${dayId}/${d.key}` }, d.key === 'MC' ? 'MC（列）' : d.label,
      ` ${(S.bundle.snippets || []).filter((x) => x.scope === d.key).length}`))));
    const edit = canSnip(scope);
    if (edit) $app.append(h('div', { class: 'row-flex' }, h('button', { class: 'primary', onclick: () => editSnippet({ scope, kind: 'block', label: '', body: '' }) }, `＋ ${SCOPE_LABEL(scope)}のテンプレを作る`), h('button', { onclick: () => editSnippet({ scope, kind: 'phrase', label: '', body: '' }) }, '＋ ことば（ボタン）を作る')));
    if (!list.length) $app.append(h('p', { class: 'muted' }, 'この列のテンプレはまだありません。'));
    const phr = list.filter((x) => x.kind === 'phrase');
    if (phr.length) $app.append(h('div', { class: 'card' }, h('b', {}, 'ことば（ボタン）'), h('span', { class: 'muted small' }, '　押すと直せます'),
      h('div', { class: 'row-flex', style: 'flex-wrap:wrap;gap:6px;margin-top:6px' }, phr.map((x) => h('button', { class: 'chip', title: x.body, onclick: () => (edit ? editSnippet(x) : null) }, x.label)))));
    for (const x of list.filter((y) => y.kind !== 'phrase')) {
      $app.append(h('div', { class: `card snip-card${applyFor?.id === x.id ? ' on' : ''}` },
        h('div', { class: 'row-flex' }, h('b', {}, x.label), h('span', { class: 'badge' }, x.kind === 'phrase' ? 'ことば' : 'ブロック'), x.updated_by === 'import' ? h('span', { class: 'badge draft' }, '仮（取り込み）') : null),
        h('div', { class: 'small snip-body' }, x.body),
        edit ? h('div', { class: 'row-flex' },
          x.kind !== 'phrase' ? h('button', { onclick: () => { applyFor = x; draw(); document.getElementById('apply')?.scrollIntoView({ behavior: 'smooth' }); } }, '行にまとめて入れる…') : null,
          h('button', { onclick: () => editSnippet(x) }, '直す'),
          h('button', { class: 'danger', onclick: async () => { if (!confirm(`テンプレ「${x.label}」を消しますか？（入れ済みの台本は変わりません）`)) return; try { const j = await api(`/api/snippets/${encodeURIComponent(x.id)}`, { method: 'DELETE', body: { version: x.version } }); applyPatchTo(S.bundle, { k: 'snip', d: j.snippet }, true); saveDayCache(S.bundle); draw(); } catch (e) { toast(e.message); } } }, '消す')) : null));
      if (applyFor?.id === x.id) $app.append(applyPanel(x));
    }
  };
  // まとめて入れる: 行を選ぶ → 入れ方を選ぶ → 入れる
  const applyPanel = (x) => {
    const { live } = timing();
    const cur = (r) => (scope === 'SCRIPT' ? ((mcOf(r.id)?.draft ?? mcOf(r.id)?.adopted) || '') : (cellOf(r.id, scope)?.body || ''));
    const boxes = rows.map((r) => h('input', { type: 'checkbox', value: r.id }));
    const sel = (fn) => () => rows.forEach((r, i) => { boxes[i].checked = fn(r); });
    const mode = h('select', {}, h('option', { value: 'fill' }, '空のマスだけに入れる（書いてあるものは残す）'), h('option', { value: 'append' }, 'いまの内容の後ろに足す'), h('option', { value: 'replace' }, '置き換える（前の内容は履歴に残る）'));
    const t = h('table', { class: 'list' }, h('tr', {}, h('th', {}, ''), h('th', {}, '時刻'), h('th', {}, '行'), h('th', {}, 'いまの内容')));
    rows.forEach((r, i) => t.append(h('tr', {}, h('td', {}, boxes[i]), h('td', { class: 'time' }, fmt(live.rows[i]?.start)), h('td', {}, rowName(r)), h('td', { class: 'small muted' }, cur(r).slice(0, 60) || '（空）'))));
    return h('div', { class: 'card', id: 'apply' },
      h('h3', {}, `「${x.label}」を${SCOPE_LABEL(scope)}にまとめて入れる`),
      scope === 'SCRIPT' ? h('p', { class: 'small' }, '司会原稿は「次回原稿（承認待ち）」として入ります。本採用は承認する人が行います。') : null,
      h('div', { class: 'row-flex' }, h('span', { class: 'muted small' }, '選ぶ:'),
        h('button', { onclick: sel((r) => r.kind === 'team') }, '団体の行'), h('button', { onclick: sel((r) => r.kind === 'finalist') }, 'ファイナリスト枠'),
        h('button', { onclick: sel((r) => r.kind === 'segment' || r.kind === 'break') }, '進行・休憩の行'), h('button', { onclick: sel((r) => !cur(r).trim()) }, '空の行'),
        h('button', { onclick: sel(() => true) }, '全部'), h('button', { onclick: sel(() => false) }, '外す')),
      t,
      h('div', { class: 'row-flex' }, mode,
        h('button', { onclick: () => { applyFor = null; draw(); } }, 'やめる'),
        h('button', { class: 'primary', onclick: async () => {
          const rowIds = boxes.filter((b) => b.checked).map((b) => b.value);
          if (!rowIds.length) { toast('行を選んでください'); return; }
          if (mode.value === 'replace' && !confirm(`${rowIds.length}行の内容を置き換えます。よろしいですか？`)) return;
          try {
            const j = await api('/api/snippets/apply', { method: 'POST', body: { snippetId: x.id, rowIds, mode: mode.value } });
            for (const c of j.cells || []) applyPatchTo(S.bundle, { k: 'cell', d: c }, true);
            for (const b of j.blocks || []) applyPatchTo(S.bundle, { k: 'mc', d: b }, true);
            saveDayCache(S.bundle);
            toast(`${j.changed}行に入れました${j.skipped ? `（${j.skipped}行は書いてあったので残しました）` : ''}`);
            applyFor = null; draw();
          } catch (e) { toast(e.message); }
        } }, '入れる')));
  };
  const editSnippet = (x) => openDialog((f) => {
    const label = h('input', { value: x.label || '', placeholder: x.kind === 'phrase' ? 'ボタンに出す短い名前（例: 拍手）' : 'プルダウンに出す名前（例: 団体紹介・2団体目以降）' });
    const kind = h('select', {}, h('option', { value: 'block', selected: x.kind !== 'phrase' }, 'ブロック（まるごと入れる）'), h('option', { value: 'phrase', selected: x.kind === 'phrase' }, 'ことば（ボタンで足す）'));
    const ta = h('textarea', { style: 'min-height:200px' }, x.body || '');
    const sample = rows.findIndex((r) => r.kind === 'team');
    const ctx = sample >= 0 ? mcCtx(rows[sample], sample, timing().live) : null;
    const prev = h('div', { class: 'block small' });
    const upd = () => { prev.innerHTML = `<div class="text">${ctx ? renderedHtml(ta.value, ctx).html : esc(ta.value)}</div>`; };
    ta.addEventListener('input', upd);
    f.append(h('h3', {}, x.id ? `テンプレを直す｜${SCOPE_LABEL(x.scope)}` : `テンプレを作る｜${SCOPE_LABEL(x.scope)}`),
      h('label', {}, '名前'), label, h('label', {}, '種類'), kind,
      h('label', {}, '本文'),
      h('div', { class: 'row-flex snip-var' }, h('span', { class: 'muted small' }, '差し込み:'), VARS.map((v) => h('button', { type: 'button', class: 'chip', onclick: (e) => { e.preventDefault(); insertAt(ta, `{{${v.key}}}`); } }, v.label))),
      ta, ctx ? h('label', {}, `プレビュー（例: ${rowName(rows[sample])}）`) : null, prev,
      h('div', { class: 'dlg-actions' },
        x.id ? h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); if (!confirm(`テンプレ「${x.label}」を消しますか？（入れ済みの台本は変わりません）`)) return; try { const j = await api(`/api/snippets/${encodeURIComponent(x.id)}`, { method: 'DELETE', body: { version: x.version } }); applyPatchTo(S.bundle, { k: 'snip', d: j.snippet }, true); saveDayCache(S.bundle); $dlg.close(); draw(); } catch (er) { toast(er.message); } } }, '消す') : null,
        h('button', { value: 'cancel' }, 'やめる'), h('button', { class: 'primary', onclick: async (e) => {
        e.preventDefault();
        const body = { label: label.value, kind: kind.value, body: ta.value };
        try {
          const j = x.id ? await api(`/api/snippets/${encodeURIComponent(x.id)}`, { method: 'PATCH', body: { ...body, version: x.version } }) : await api('/api/snippets', { method: 'POST', body: { ...body, scope: x.scope } });
          applyPatchTo(S.bundle, { k: 'snip', d: j.snippet }, true); saveDayCache(S.bundle); $dlg.close(); toast('保存しました'); draw();
        } catch (err) { toast(err.message); }
      } }, '保存')));
    upd();
  });
  liveRerender = draw;
  draw();
}

async function viewTeams(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const teams = S.bundle.teams.filter((t) => t.day_id === dayId);
  $app.innerHTML = '';
  $app.append(dayHeader('団体'));
  $app.append(h('p', { class: 'muted small' }, '読み仮名・曲名・指揮者・ショウタイトル・ショウの説明は司会原稿の差し込みに使います（{{team.show_title}} など）。「（サンプル）」の付いた文は仮の文です。団体から届いたら書き換えてください。EYEZ番号は EYEZ の団体番号（team.no）。'));
  const t = h('table', { class: 'list' }, h('tr', {}, ['団体名', '読み仮名', '人数', '曲名・指揮者', 'ショウタイトル・説明', 'EYEZ番号', '決勝候補', ''].map((x) => h('th', {}, x))));
  for (const tm of teams) {
    const inp = (k, w = 140, ph = '') => h('input', { value: tm[k] ?? '', style: `width:${w}px`, placeholder: ph, disabled: !has('teams') });
    const f = { kana: inp('kana', 160), song: inp('song', 170, '曲名'), director: inp('director', 170, '指揮者'), eyez_no: inp('eyez_no', 70),
      show_title: inp('show_title', 240, 'ショウタイトル'), show_desc: h('textarea', { rows: 3, style: 'width:240px;min-height:0', placeholder: 'ショウの説明（司会が読む）', disabled: !has('teams') }, tm.show_desc ?? '') };
    const sample = /（サンプル）/.test(`${tm.show_title || ''}${tm.show_desc || ''}`);
    t.append(h('tr', {}, h('td', {}, tm.name, h('div', { class: 'sub' }, [tm.cat1, tm.cat2].filter(Boolean).join(' '))), h('td', {}, f.kana), h('td', {}, tm.members ?? ''), h('td', {}, f.song, f.director), h('td', {}, f.show_title, f.show_desc, sample ? h('div', {}, h('span', { class: 'badge draft' }, 'サンプル文')) : null), h('td', {}, f.eyez_no), h('td', {}, tm.finalist_eligible ? '○' : '—'),
      h('td', {}, has('teams') ? h('button', { onclick: async () => { try { const res = await sendOrQueue({ kind: 'team', key: `team|${tm.key}`, method: 'PATCH', path: `/api/teams/${encodeURIComponent(tm.key)}`, body: { version: tm.version, kana: f.kana.value, song: f.song.value, director: f.director.value, eyez_no: f.eyez_no.value, show_title: f.show_title.value, show_desc: f.show_desc.value }, label: `団体｜${tm.name}` }); if (res.ok) { applyPatchTo(S.bundle, { k: 'team', d: res.j.team }, true); saveDayCache(S.bundle); toast('保存しました'); } reload(); } catch (e) { toast(e.message); if (e.status === 409) { await onStale(dayId); reload(); } } } }, '保存') : null)));
  }
  $app.append(t);
  liveRerender = null;
}

// ---------- PDF（印刷） ----------
async function viewPrint(dayId, dept) {
  await loadDay(dayId);
  navFor(dayId);
  const { live } = timing();
  const rows = S.bundle.rows;
  $app.innerHTML = '';
  $app.append(dayHeader('PDF出力'));
  const kinds = [['ALL', '全体進行台本'], ['LX', '照明キューシート'], ['VIS', 'ビジョン送出表'], ['STR', '配信進行表'], ['SQ', '音響'], ['FLOOR', 'フロア・舞台'], ['FOH', '客入り・客席']];
  $app.append(h('div', { class: 'toolbar' }, kinds.map(([k, l]) => h('a', { class: `chip${(dept || 'ALL') === k ? ' on' : ''}`, href: `#/print/${dayId}/${k}` }, l)), h('a', { class: 'chip', href: `#/mc/${dayId}` }, 'MC原稿（全体）'), h('button', { class: 'primary', onclick: () => window.print() }, 'PDFとして保存（印刷）')));
  const d = dept || 'ALL';
  const title = kinds.find((k) => k[0] === d)?.[1] || d;
  const cols = d === 'ALL' ? DEPTS.filter((x) => x.key !== 'NOTE') : DEPTS.filter((x) => x.key === d);
  const t = h('table', { class: `print${d === 'ALL' ? ' wide' : ''}` }, h('thead', {}, h('tr', {}, h('th', { class: 'p-time' }, '開始'), h('th', { class: 'p-dur' }, '尺'), h('th', { class: 'p-title' }, '内容'), cols.map((c) => h('th', { class: `d-${c.key}` }, c.label)))));
  const tb = h('tbody');
  rows.forEach((r, i) => {
    const vis = d === 'VIS' ? (S.bundle.vision || []).filter((v) => v.row_id === r.id).map((v) => `・${renderTpl(v.label, r, i, live)}`).join('\n') : '';
    tb.append(h('tr', { class: `k-${r.kind}` }, h('td', { class: 'p-time' }, fmt(live.rows[i].start), r.fixed_start ? h('div', { class: 'badge fixed' }, '固定') : null), h('td', { class: 'p-dur' }, `${r.duration_min}`), h('td', { class: 'p-title' }, h('b', {}, rowName(r)), r.kind !== 'team' ? h('div', { class: `kind k-${r.kind}` }, KIND_LABEL[r.kind] || '') : null),
      cols.map((c) => {
        if (c.key === 'MC') {
          // 全体台本では原稿の頭だけ（全文は「MC原稿（全体）」で1冊に）
          const m = mcOf(r.id); const src = m?.adopted || m?.draft || '';
          const lines = render(src, mcCtx(r, i, live)).text.split('\n').filter((x) => x.trim());
          const head = lines.slice(0, 2).join('\n') + (lines.length > 2 ? ' …' : '');
          return h('td', { class: 'd-MC' }, !m?.adopted && src ? h('span', { class: 'badge draft' }, '案') : null, head);
        }
        const body = renderTpl(cellOf(r.id, c.key)?.body || '', r, i, live);
        return h('td', { class: `d-${c.key}`, html: cueHtml([body, vis].filter(Boolean).join('\n')) });
      })));
  });
  t.append(tb);
  $app.append(h('div', { class: d === 'ALL' ? 'print-wide' : '' }, h('div', { class: 'print-head' }, h('h2', {}, `2026マーチング祭 横浜FINAL　${S.bundle.day.label}　${title}`), h('p', { class: 'small' }, `出力 ${new Date().toLocaleString('ja-JP')}　QUEZ`)), legend(cols), t));
  liveRerender = null;
}

// ---------- 限定リンク（照明さん等） ----------
async function viewGuest() {
  navFor(null);
  if (!S.days.length) await loadEvents(); // 描き直しのたびには読まない
  const dayId = sessionStorage.getItem('quez:guestDay') || S.days[0]?.id;
  if (!dayId) { $app.textContent = 'まだ台本がありません'; return; }
  await loadDay(dayId);
  const scope = S.me.scope;
  const { live } = timing();
  $app.innerHTML = '';
  const sel = h('select', { onchange: (e) => { sessionStorage.setItem('quez:guestDay', e.target.value); viewGuest(); } }, S.days.map((x) => h('option', { value: x.id, selected: x.id === dayId }, x.label)));
  const label = DEPTS.find((x) => x.key === scope)?.label || scope;
  $app.append(h('div', { class: 'toolbar' }, h('h2', {}, `${label}キュー（閲覧専用）`), sel, h('button', { onclick: () => window.print() }, 'PDFとして保存')));
  const t = h('table', { class: 'print' }, h('thead', {}, h('tr', {}, h('th', { class: 'p-time' }, '開始'), h('th', { class: 'p-dur' }, '尺'), h('th', { class: 'p-title' }, '内容'), h('th', { class: `d-${scope}` }, label))));
  const tb = h('tbody');
  S.bundle.rows.forEach((r, i) => tb.append(h('tr', { class: `k-${r.kind}${S.live?.order?.[S.live.order.length - 1] === r.id ? ' now' : ''}` }, h('td', { class: 'p-time' }, fmt(live.rows[i].start)), h('td', { class: 'p-dur' }, r.duration_min), h('td', { class: 'p-title' }, rowName(r)), h('td', { class: `d-${scope}`, html: cueHtml(cellOf(r.id, scope)?.body || '') }))));
  t.append(tb);
  $app.append(h('div', { class: 'print-only' }, h('h2', {}, `${S.bundle.day.label}　${label}キュー`)), t);
  liveRerender = () => viewGuest();
}

// ---------- 通知 ----------
async function viewNotifications() {
  navFor(S.day);
  await syncNotif();
  const c0 = notifCache();
  const j = { items: c0.items, lastSeen: c0.lastSeen || 0 };
  $app.innerHTML = '';
  $app.append(h('h2', {}, '通知'));
  const prefs = (await api('/api/notif-prefs').catch(() => ({}))).prefs;
  const kinds = [['mc_draft', '次回原稿（承認待ち・差し戻し）'], ['mc_adopt', '原稿の本採用'], ['finalist', 'ファイナリスト確定'], ['cell', '各部門の書き込み'], ['row', '尺・時刻の変更'], ['import', '取り込み']];
  const cur = new Set(JSON.parse(prefs?.kinds || '["mc_draft","mc_adopt","finalist"]'));
  const digest = h('input', { type: 'number', min: 10, max: 240, value: prefs?.digest_min || 30, style: 'width:80px' });
  const checks = kinds.map(([k, l]) => h('label', { style: 'display:flex;gap:6px;align-items:center' }, h('input', { type: 'checkbox', value: k, checked: cur.has(k) }), l));
  $app.append(h('details', { class: 'card' }, h('summary', {}, 'メールで受け取る通知の設定'), ...checks, h('label', {}, 'まとめて送る間隔（分）'), digest,
    h('div', {}, h('button', { onclick: async () => { await api('/api/notif-prefs', { method: 'PUT', body: { kinds: checks.map((c) => c.querySelector('input')).filter((x) => x.checked).map((x) => x.value), digest_min: Number(digest.value) } }); toast('保存しました'); } }, '保存'))));
  const list = h('table', { class: 'list' });
  for (const n of j.items) list.append(h('tr', { style: n.id > j.lastSeen ? 'font-weight:700' : '' }, h('td', { class: 'muted small' }, new Date(n.at).toLocaleString('ja-JP')), h('td', {}, n.title, n.body ? h('div', { class: 'sub' }, n.body) : null), h('td', { class: 'muted small' }, n.actor || '')));
  $app.append(list);
  if (j.items[0] && j.items[0].id > j.lastSeen) {
    await api('/api/notifications/seen', { method: 'POST', body: { id: j.items[0].id } }).catch(() => null);
    const c = notifCache(); c.lastSeen = j.items[0].id; saveNotif(c);
  }
  updateBell();
}

// ---------- 管理（限定リンク・取り込み・本番の記録） ----------
// 人とグループの権限は「権限」の画面（#/perms）で扱う
async function viewAdmin() {
  navFor(S.day);
  if (!canAdminPage()) { $app.textContent = 'この画面を使う権限がありません'; return; }
  const ev = await loadEvents();
  $app.innerHTML = '';
  $app.append(h('h2', {}, '管理'));
  $app.append(h('p', { class: 'muted small' }, '人やグループの権限は ', h('a', { href: '#/perms' }, '権限'), ' の画面で付け外しします。'));
  if (has('admin')) {
    const links = await api('/api/guest-links');
    const scope = h('select', {}, DEPTS.filter((d) => d.key !== 'NOTE').map((d) => h('option', { value: d.key, selected: d.key === 'LX' }, d.label)));
    const label = h('input', { placeholder: '例: 照明会社◯◯' });
    const days = h('input', { type: 'number', value: 21, min: 1, max: 60, style: 'width:70px' });
    const out = h('div');
    const lt = h('table', { class: 'list' }, h('tr', {}, ['相手', '列', '期限', '状態', ''].map((x) => h('th', {}, x))));
    for (const l of links.links) lt.append(h('tr', {}, h('td', {}, l.label || ''), h('td', {}, DEPTS.find((d) => d.key === l.scope)?.label || l.scope), h('td', {}, new Date(l.expires_at).toLocaleDateString('ja-JP')), h('td', {}, l.revoked ? '取り消し済み' : '有効'),
      h('td', {}, l.revoked ? null : h('button', { class: 'danger', onclick: async () => { if (!confirm(`「${l.label || l.scope}」のリンクを取り消します。開いている画面もすぐ見られなくなります。`)) return; await api('/api/guest-links/revoke', { method: 'POST', body: { token_hash: l.token_hash } }); viewAdmin(); } }, '取り消す'))));
    $app.append(h('div', { class: 'card' }, h('h3', {}, '外部の方への限定リンク（照明さん等）'), h('p', { class: 'muted small' }, '選んだ列と時刻だけを閲覧できるリンクです。ログイン不要。リンクは作成時に一度だけ表示されます。'),
      h('div', { class: 'row-flex' }, label, scope, days, h('span', { class: 'muted small' }, '日間'), h('button', { class: 'primary', onclick: async () => { const j = await api('/api/guest-links', { method: 'POST', body: { scope: scope.value, label: label.value, days: Number(days.value) } }); out.innerHTML = ''; out.append(h('p', {}, 'このリンクを相手に渡してください（再表示できません）:'), h('input', { value: j.url, style: 'width:100%', readonly: true, onclick: (e) => e.target.select() })); } }, 'リンクを作る')), out, lt));
  }
  if (has('upload')) {
    const file = h('input', { type: 'file', accept: 'application/json' });
    $app.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, 'データの取り込み・書き出し（スケジュールの更新）'),
      h('p', { class: 'muted small' }, 'タイムテーブルPDFから作った取り込みデータ（tools/import_timetable.py の出力JSON）を入れます。取り込む前に、時間がどう変わるかを見せて「時間もPDFに合わせる／時間は今のまま」を選びます。人が直した行・各列の本文・承認待ちや本採用の原稿は上書きしません。PDFから無くなった行は消さずに「PDFに無い」と印が付きます。'),
      file, h('button', { class: 'primary', onclick: async () => { const f = file.files[0]; if (!f) return toast('ファイルを選んでください'); try { await importWithTimeCheck(JSON.parse(await f.text())); } catch (e) { toast(e.message); } } }, '取り込む…'),
      h('div', { style: 'margin-top:10px' }, '書き出し（バックアップJSON）: ', ev.days.map((d) => h('a', { href: `/api/export/${d.id}`, style: 'margin-right:10px' }, d.label)))));
  }
  if (has('rows') || has('vision')) {
    const out = h('div');
    const show = async (d) => {
      out.innerHTML = '';
      const j = await api(`/api/trash/${d.id}`);
      out.append(h('h4', {}, d.label));
      if (!j.rows.length && !j.vision.length) out.append(h('p', { class: 'muted small' }, '消した行・送出はありません'));
      for (const r of j.rows) out.append(h('div', { class: 'row-flex' }, h('span', {}, `行: ${r.title || r.id}`), h('span', { class: 'muted small' }, `${r.updated_by || ''} ${new Date(r.updated_at).toLocaleString('ja-JP')}`),
        has('rows') ? h('button', { onclick: async () => { try { const x = await api(`/api/rows/${r.id}/restore`, { method: 'POST', body: {} }); if (S.bundle?.day?.id === d.id) applyPatchTo(S.bundle, { k: 'row', d: x.row }, true); toast('行を戻しました（キュー・原稿も一緒に戻ります）'); show(d); } catch (e) { toast(e.message); } } }, '戻す') : null));
      for (const v of j.vision) { const b = JSON.parse(v.before); out.append(h('div', { class: 'row-flex' }, h('span', {}, `送出: ${b.label}`), h('span', { class: 'muted small' }, `${v.by || ''} ${new Date(v.at).toLocaleString('ja-JP')}`),
        has('vision') ? h('button', { onclick: async () => { try { const x = await api('/api/vision/restore', { method: 'POST', body: { historyId: v.id } }); if (S.bundle?.day?.id === d.id) applyPatchTo(S.bundle, { k: 'vision', d: x.item }, true); toast('送出を戻しました'); show(d); } catch (e) { toast(e.message); } } }, '戻す') : null)); }
    };
    $app.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, '消した行・送出を戻す'),
      h('p', { class: 'muted small' }, '行を消しても中身（各部門のキュー・原稿・送出）は残っています。戻すと全員の画面に反映されます。'),
      h('div', { class: 'row-flex' }, ev.days.map((d) => h('button', { onclick: () => show(d) }, d.label))), out));
  }
  if (has('admin') || has('upload')) {
    const bk = await api('/api/backups').catch(() => ({ enabled: false, items: [] }));
    const daySel = h('select', {}, h('option', { value: 'all' }, 'すべての日'), ev.days.map((d) => h('option', { value: d.id }, d.label)));
    const askRestore = () => {
      const t = prompt(`${daySel.value === 'all' ? 'すべての日' : ev.days.find((d) => d.id === daySel.value)?.label} の台本（行・キュー・原稿・送出表・ファイナリスト・団体）を、バックアップの時点に戻します。\n今の状態は戻す前に自動で保存します。本番の進行記録（GO）と権限は戻しません。\n実行するなら「復元」と入力してください。`, '');
      if (t !== '復元') { toast('戻しませんでした'); return null; }
      return { confirm: '復元', days: daySel.value === 'all' ? 'all' : [daySel.value] };
    };
    const doRestore = async (body) => { try { const j = await api('/api/restore', { method: 'POST', body }); toast(`戻しました（${j.days.join('・')}／${j.rows}行）`); S.bundle = null; } catch (e) { toast(e.message); } };
    const file = h('input', { type: 'file', accept: 'application/json' });
    const lt = h('table', { class: 'list' }, h('tr', {}, ['保存した時刻', '理由', '大きさ', ''].map((x) => h('th', {}, x))));
    for (const it of bk.items.slice(0, 30)) {
      const m = it.key.match(/quez\/(\d{4}-\d{2}-\d{2})\/(\d{2})(\d{2})(\d{2})_(.+)\.json/);
      lt.append(h('tr', {}, h('td', {}, m ? `${m[1]} ${m[2]}:${m[3]}:${m[4]}` : it.key), h('td', {}, { hourly: '自動（毎時）', manual: '手動', 'before-restore': '戻す前の自動保存' }[m?.[5]] || m?.[5] || ''), h('td', {}, `${Math.round(it.size / 1024)}KB`),
        h('td', {}, h('a', { href: `/api/backups/download?key=${encodeURIComponent(it.key)}` }, 'ダウンロード'), ' ',
          has('admin') ? h('button', { class: 'danger', onclick: async () => { const b = askRestore(); if (b) await doRestore({ ...b, key: it.key }); } }, 'この時点に戻す') : null)));
    }
    $app.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, 'バックアップと復元'),
      h('p', { class: 'muted small' }, bk.enabled ? '1時間ごとに、変更があれば自動で保存します（R2・30日分）。Drive に置くときは「ダウンロード」したファイルを置いてください。' : '自動バックアップの保存先（R2）がまだ設定されていません。'),
      h('div', { class: 'row-flex' },
        bk.enabled ? h('button', { onclick: async () => { try { const j = await api('/api/backups', { method: 'POST', body: {} }); toast(`保存しました（${Math.round(j.bytes / 1024)}KB）`); viewAdmin(); } catch (e) { toast(e.message); } } }, '今すぐ保存') : null,
        h('a', { href: '/api/backup-json' }, '今の全体をJSONでダウンロード')),
      bk.enabled ? lt : null,
      has('admin') ? h('div', { style: 'margin-top:10px' }, h('b', {}, '戻す: '), '戻す日 ', daySel, '　ファイルから ', file,
        h('button', { class: 'danger', onclick: async () => { const f = file.files[0]; if (!f) return toast('バックアップのJSONファイルを選んでください'); let data; try { data = JSON.parse(await f.text()); } catch { return toast('JSONとして読めませんでした'); } const b = askRestore(); if (b) await doRestore({ ...b, backup: data }); } }, 'ファイルから戻す')) : null));
  }
  if (has('live:go')) {
    $app.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h3', {}, '本番の記録'),
      h('div', {}, '本番の記録のリセット（リハーサルの後に使う。GO・状況の記録をすべて消して最初に戻す）: ', ev.days.map((d) => h('button', { class: 'danger', onclick: async () => { const t = prompt(`${d.label} の本番の記録をすべて消します。元に戻せません。\n実行するなら「リセット」と入力してください。`, ''); if (t !== 'リセット') return toast('リセットしませんでした'); try { await api(`/api/live/${d.id}/reset`, { method: 'POST', body: {} }); toast(`${d.label} の本番の記録をリセットしました`); } catch (e) { toast(e.message); } } }, d.label))),
      h('div', { style: 'margin-top:10px' }, 'YouTube目次の下書き（GOの記録から。概要欄へは自動で書きません）: ', ev.days.map((d) => h('button', { onclick: async () => { const t = prompt('配信の開始時刻（例 10:58:30、日本時間）', ''); if (!t) return; const [hh, mm, ss] = t.split(':').map(Number); const base = new Date(`${d.date}T00:00:00+09:00`).getTime(); const j = await api(`/api/live/${d.id}/chapters?streamStart=${base + ((hh * 60 + mm) * 60 + (ss || 0)) * 1000}`); openDialog((f) => f.append(h('h3', {}, '目次の下書き'), h('textarea', {}, j.text), h('div', { class: 'dlg-actions' }, h('button', { value: 'cancel' }, '閉じる')))); } }, d.label)))));
  }
  liveRerender = null;
}

// ---------- 権限（誰が何をできるか。管理人はここで付け外し） ----------
const SRC_TITLE = { owner: 'オーナー', extra: '個別に付与', implied: '書ける権限があるので見られる' };
function permMark(sources) {
  if (!sources || !sources.length) return h('span', { class: 'pm none' }, '');
  const s0 = sources.find((x) => x.type === 'owner') || sources.find((x) => x.type === 'group') || sources[0];
  const title = sources.map((x) => (x.type === 'group' ? `グループ「${x.name}」` : SRC_TITLE[x.type])).join(' ／ ');
  if (s0.type === 'owner') return h('span', { class: 'pm owner', title }, '★');
  if (s0.type === 'group') return h('span', { class: `pm grp${sources.some((x) => x.type === 'extra') ? ' plus' : ''}`, style: `--g:${s0.color}`, title }, '●');
  if (s0.type === 'extra') return h('span', { class: 'pm extra', title }, '◆');
  return h('span', { class: 'pm implied', title }, '○');
}
function groupChip(g, extra = {}) {
  return h('span', { class: 'gchip', style: `--g:${g.color}`, ...extra }, g.name);
}
async function viewPerms() {
  navFor(S.day);
  const j = await api('/api/perms');
  const gmap = Object.fromEntries(j.groups.map((g) => [g.id, g]));
  $app.innerHTML = '';
  $app.append(h('div', { class: 'toolbar' }, h('h2', {}, '権限'),
    j.canEdit ? h('button', { class: 'primary', onclick: () => editPerson(null, j) }, '＋ 人を追加') : null,
    j.canEdit ? h('button', { onclick: () => editGroup(null, j) }, '＋ グループを作る') : null,
    h('button', { onclick: () => window.print() }, '印刷（PDFとして保存）')));
  // 自分
  const me = j.people.find((p) => p.me);
  $app.append(h('div', { class: 'card me-perms' }, h('h3', {}, 'あなたの権限'),
    S.me.owner ? h('p', {}, h('b', {}, '★ オーナー'), '（すべてできます。管理人を決められるのはオーナーだけです）') : h('div', { class: 'row-flex' }, (me?.groups || []).map((id) => gmap[id] && groupChip(gmap[id])), (me?.extra || []).length ? h('span', { class: 'muted small' }, '＋個別の権限') : null),
    h('div', { class: 'perm-list' }, PERMS.map((p) => h('span', { class: `pchip${has(p.key) ? ' on' : ''}` }, has(p.key) ? '✓ ' : '— ', p.label)))));
  // 凡例
  $app.append(h('div', { class: 'legend' }, h('span', { class: 'lg-h' }, '見方'),
    h('span', {}, h('span', { class: 'pm owner' }, '★'), ' オーナー'), j.groups.map((g) => h('span', {}, h('span', { class: 'pm grp', style: `--g:${g.color}` }, '●'), ` ${g.name}`)),
    h('span', {}, h('span', { class: 'pm extra' }, '◆'), ' 個別に付与'), h('span', {}, h('span', { class: 'pm implied' }, '○'), ' 書けるので見られる'),
    h('span', { class: 'muted' }, '（印にマウスを置くと、どこから来た権限かが出ます）')));
  // 人 × 権限
  const mkHead1 = (a, b) => h('tr', {}, h('th', { rowspan: 2, class: 'p-name' }, a), h('th', { rowspan: 2, class: 'p-groups' }, b), PERM_SECTIONS.map((sec) => h('th', { colspan: sec.perms.length, class: `sec s-${sec.key}` }, sec.label)));
  const head1 = mkHead1('人', 'グループ');
  const head2 = h('tr', {}, PERMS.map((p) => h('th', { class: `pl s-${p.section}`, title: p.label }, h('span', {}, [...(p.short || p.label)].join('\n')))));
  const tb = h('tbody');
  for (const p of j.people) {
    const tr = h('tr', { class: `${p.active ? '' : 'stopped'}${p.me ? ' me' : ''}` },
      h('td', { class: 'p-name' }, h('b', {}, p.owner ? '★ ' : '', p.name || p.email || ''), p.email && p.name ? h('div', { class: 'sub' }, p.email) : null, !p.active ? h('span', { class: 'badge warn' }, '停止中') : null, p.me ? h('span', { class: 'badge' }, 'あなた') : null),
      h('td', { class: 'p-groups' }, p.owner ? h('span', { class: 'muted small' }, 'オーナー') : p.groups.map((id) => gmap[id] && groupChip(gmap[id])), p.extra.length ? h('span', { class: 'muted small' }, ' ＋個別') : null),
      PERMS.map((k) => h('td', { class: `pc s-${k.section}` }, permMark(p.sources[k.key]))));
    if (j.canEdit && !p.owner) { tr.classList.add('click'); tr.addEventListener('click', () => editPerson(p, j)); tr.title = 'クリックで権限を変える'; }
    tb.append(tr);
  }
  $app.append(h('h3', {}, '人ごとの権限'), h('div', { class: 'perm-wrap' }, h('table', { class: 'perm-matrix' }, h('thead', {}, head1, head2), tb)));
  // グループ × 権限
  const gtb = h('tbody');
  for (const g of j.groups) {
    const n = j.people.filter((p) => p.active && p.groups.includes(g.id)).length;
    const tr = h('tr', {}, h('td', { class: 'p-name' }, groupChip(g), h('div', { class: 'sub' }, `${n}人`)), h('td', { class: 'p-groups muted small' }, g.builtin ? '最初からある' : '追加したグループ'),
      PERMS.map((k) => h('td', { class: `pc s-${k.section}` }, g.perms.includes(k.key) ? h('span', { class: 'pm grp', style: `--g:${g.color}` }, '●') : '')));
    if (j.canEdit) { tr.classList.add('click'); tr.addEventListener('click', () => editGroup(g, j)); tr.title = 'クリックでグループを直す'; }
    gtb.append(tr);
  }
  $app.append(h('h3', {}, 'グループの中身'), h('div', { class: 'perm-wrap' }, h('table', { class: 'perm-matrix' }, h('thead', {}, mkHead1('グループ', '種類'), head2.cloneNode(true)), gtb)));
  // 変更履歴
  if (j.audit) {
    const at = h('table', { class: 'list' }, h('tr', {}, ['日時', '誰が', '誰／どのグループ', '何を'].map((x) => h('th', {}, x))));
    const desc = (a) => {
      const A = a.after ? JSON.parse(a.after) : null, B = a.before ? JSON.parse(a.before) : null;
      const gl = (ids) => (ids || []).map((id) => gmap[id]?.name || id).join('・') || 'なし';
      if (a.action === 'member.add') return `追加: ${gl(A.groups)}${A.extra?.length ? ` ＋個別（${A.extra.map(permLabel).join('・')}）` : ''}`;
      if (a.action === 'member.set') return `変更: ${gl(B?.groups)} → ${gl(A.groups)}${(A.extra || []).length || (B?.extra || []).length ? `／個別 ${(B?.extra || []).map(permLabel).join('・') || 'なし'} → ${(A.extra || []).map(permLabel).join('・') || 'なし'}` : ''}`;
      if (a.action === 'member.stop') return '停止';
      if (a.action === 'group.add') return `グループ作成「${A.name}」: ${A.perms.map(permLabel).join('・')}`;
      if (a.action === 'group.set') return `グループ変更「${A.name}」: ${B.perms.map(permLabel).join('・')} → ${A.perms.map(permLabel).join('・')}`;
      if (a.action === 'group.delete') return `グループ削除「${B.name}」`;
      return a.action;
    };
    for (const a of j.audit) at.append(h('tr', {}, h('td', { class: 'small' }, new Date(a.at).toLocaleString('ja-JP')), h('td', { class: 'small' }, a.actor), h('td', { class: 'small' }, a.target.startsWith('group:') ? gmap[a.target.slice(6)]?.name || a.target : a.target), h('td', { class: 'small' }, desc(a))));
    $app.append(h('h3', {}, '権限の変更履歴'), j.audit.length ? at : h('p', { class: 'muted' }, 'まだ変更はありません'));
  }
  liveRerender = null;
}

function permChecks(selected, { lockAdmin }) {
  const box = h('div', { class: 'perm-checks' });
  for (const sec of PERM_SECTIONS) {
    box.append(h('div', { class: 'pc-sec' }, h('div', { class: 'pc-h' }, sec.label), sec.perms.map((p) => {
      const dis = p.key === 'admin' && lockAdmin;
      return h('label', { class: `pc-item${dis ? ' dis' : ''}`, title: dis ? '管理人を付け外しできるのはオーナーだけです' : '' }, h('input', { type: 'checkbox', value: p.key, checked: selected.includes(p.key), disabled: dis }), p.label);
    })));
  }
  return box;
}
const checkedValues = (el) => [...el.querySelectorAll('input[type=checkbox]:checked')].map((x) => x.value);

function editPerson(p, j) {
  const lockAdmin = !j.isOwner;
  const adminGroups = j.groups.filter((g) => g.perms.includes('admin')).map((g) => g.id);
  openDialog((f) => {
    const email = h('input', { type: 'email', value: p?.email || '', placeholder: 'Googleアカウントのメール', readonly: !!p });
    const name = h('input', { value: p?.name || '', placeholder: '名前（表に出ます）' });
    const gbox = h('div', { class: 'group-picks' }, j.groups.map((g) => {
      const dis = lockAdmin && adminGroups.includes(g.id);
      return h('label', { class: `gpick${dis ? ' dis' : ''}`, style: `--g:${g.color}`, title: `${g.perms.map(permLabel).join('・')}${dis ? '（オーナーだけが付け外しできます）' : ''}` },
        h('input', { type: 'checkbox', value: g.id, checked: p?.groups.includes(g.id), disabled: dis }), h('span', {}, g.name));
    }));
    const xbox = permChecks(p?.extra || [], { lockAdmin });
    const preview = h('div', { class: 'perm-list' });
    const upd = () => {
      const groups = checkedValues(gbox).map((id) => j.groups.find((g) => g.id === id));
      const eff = effectivePerms({ groups, extra: checkedValues(xbox) });
      preview.innerHTML = '';
      preview.append(...PERMS.map((x) => h('span', { class: `pchip${eff.includes(x.key) ? ' on' : ''}` }, eff.includes(x.key) ? '✓ ' : '— ', x.label)));
    };
    gbox.addEventListener('change', upd); xbox.addEventListener('change', upd);
    f.append(h('h3', {}, p ? `権限を変える｜${p.name || p.email}` : '人を追加'),
      h('label', {}, 'メール'), email, h('label', {}, '名前'), name,
      h('label', {}, 'グループ（いくつでも）'), gbox,
      h('details', { open: (p?.extra || []).length > 0 }, h('summary', {}, '個別の権限（グループに無いものだけ足す）'), xbox),
      h('label', {}, 'この人ができること（グループ＋個別の合計）'), preview,
      h('div', { class: 'dlg-actions' },
        p && p.active ? h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); if (!confirm(`${p.name || p.email} を停止します。開いている画面もすぐ使えなくなります。`)) return; try { await api('/api/members', { method: 'DELETE', body: { email: p.email } }); $dlg.close(); toast('停止しました'); viewPerms(); } catch (x) { toast(x.message); } } }, '停止（使えなくする）') : null,
        h('button', { value: 'cancel' }, 'やめる'),
        h('button', { class: 'primary', onclick: async (e) => { e.preventDefault(); try { await api('/api/members', { method: 'PUT', body: { email: email.value, name: name.value, groups: checkedValues(gbox), extra: checkedValues(xbox), version: p?.version } }); $dlg.close(); toast('保存しました。すぐに反映されます'); viewPerms(); } catch (x) { toast(x.message); } } }, p && !p.active ? '再開して保存' : '保存')));
    upd();
  });
}

function editGroup(g, j) {
  const lockAdmin = !j.isOwner;
  openDialog((f) => {
    const name = h('input', { value: g?.name || '', placeholder: '例: 照明チーム（サブ）' });
    const color = h('input', { type: 'color', value: g?.color || '#5f6b78', style: 'width:60px;height:36px;padding:2px' });
    const pbox = permChecks(g?.perms || ['view'], { lockAdmin: lockAdmin });
    const members = g ? j.people.filter((p) => p.active && p.groups.includes(g.id)) : [];
    const locked = lockAdmin && g?.perms.includes('admin');
    f.append(h('h3', {}, g ? `グループを直す｜${g.name}` : 'グループを作る'),
      locked ? h('p', { class: 'muted' }, 'このグループは「管理人」の権限を含むので、オーナーだけが直せます。') : null,
      h('div', { class: 'row-flex' }, h('div', { style: 'flex:1' }, h('label', {}, 'グループ名'), name), h('div', {}, h('label', {}, '色'), color)),
      h('label', {}, 'このグループでできること'), pbox,
      g ? h('p', { class: 'muted small' }, `入っている人（${members.length}）: ${members.map((p) => p.name || p.email).join('、') || 'なし'}。変えるとこの人たち全員にすぐ反映されます。`) : null,
      h('div', { class: 'dlg-actions' },
        g && !g.builtin ? h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); if (!confirm(`グループ「${g.name}」を消しますか？`)) return; try { await api(`/api/groups/${g.id}`, { method: 'DELETE', body: {} }); $dlg.close(); viewPerms(); } catch (x) { toast(x.message); } } }, 'グループを消す') : null,
        h('button', { value: 'cancel' }, 'やめる'),
        locked ? null : h('button', { class: 'primary', onclick: async (e) => { e.preventDefault(); try { await api('/api/groups', { method: 'PUT', body: { id: g?.id, name: name.value, color: color.value, perms: checkedValues(pbox), version: g?.version } }); $dlg.close(); toast('保存しました'); viewPerms(); } catch (x) { toast(x.message); } } }, '保存')));
  });
}

// ---------- ルーター ----------
async function route() {
  liveRerender = null;
  const hash = location.hash || '#/';
  const [, view, a, b] = hash.split('/');
  try {
    if (role() === 'guest') return await viewGuest();
    if (!view) return await viewHome();
    if (!S.days.length) await loadEvents();
    switch (view) {
      case 'day': return await viewDay(a);
      case 'mc': return await viewMc(a);
      case 'prompter': return await viewPrompter(a);
      case 'live': return await viewLive(a);
      case 'vision': return await viewVision(a);
      case 'finalists': return await viewFinalists(a);
      case 'teams': return await viewTeams(a);
      case 'snippets': return await viewSnippets(a, b);
      case 'print': return await viewPrint(a, b);
      case 'notifications': return await viewNotifications();
      case 'admin': return await viewAdmin();
      case 'perms': return await viewPerms();
      case 'guest': return await viewGuest();
      default: return await viewHome();
    }
  } catch (e) {
    if (e.message !== '401') { $app.innerHTML = ''; $app.append(h('div', { class: 'card' }, h('p', {}, `表示できませんでした: ${e.message}`), h('a', { href: '#/' }, '日の一覧へ'))); }
  }
}

async function boot() {
  try {
    const j = await api('/api/me');
    S.me = j.user;
  } catch (e) {
    // オフラインで最後のログイン情報があれば、閲覧だけ続ける
    const cached = JSON.parse(localStorage.getItem('quez:me') || 'null');
    if (!cached || e.message === '401') return;
    S.me = cached; toast('オフラインです。端末に保存した内容を表示します');
  }
  localStorage.setItem('quez:me', JSON.stringify(S.me));
  const roleLabel = S.me.role === 'guest' ? '限定リンク' : S.me.owner ? 'オーナー' : (S.me.groups || []).map((g) => g.name).join('・') || '個別の権限';
  document.getElementById('who').innerHTML = `${esc(S.me.name || S.me.email)}（${esc(roleLabel)}） <a href="#/perms">権限</a> <a href="/auth/logout">ログアウト</a>`;
  // ログアウト時は端末に残した台本も消す（未送信があれば確かめる）
  document.querySelector('#who a[href="/auth/logout"]')?.addEventListener('click', (ev) => {
    if (S.outbox.length && !confirm(`まだ送っていない書き込みが ${S.outbox.length}件あります。ログアウトすると消えます。よろしいですか？`)) { ev.preventDefault(); return; }
    OB.clear().catch(() => null); clearLocal();
  });
  document.getElementById('sync')?.addEventListener('click', (ev) => { ev.preventDefault(); openOutboxDialog(); });
  if (role() === 'guest') document.getElementById('bell').hidden = true;
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => { setNet(!!(S.ws && S.ws.readyState === 1)); flushOutbox(); });
  window.addEventListener('offline', () => setNet(false));
  await refreshOutbox();
  await route();
  if (role() !== 'guest') {
    updateBell(); syncNotif();
    // 台本の画面を開いていなくても、通知と変更を受け取れるよう「今日（無ければ最初）の日」の部屋につないでおく
    if (!S.wsDay) {
      if (!S.days.length) { try { await loadEvents(); } catch { /* */ } }
      const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
      const d = S.days.find((x) => x.date === today) || S.days.find((x) => x.date > today) || S.days[0];
      if (d) connectLive(d.id);
    }
    // つながっていないときだけ、10分ごとに新着通知を確かめる（つながっていれば WebSocket で届く）
    setInterval(() => { if (!S.ws || S.ws.readyState !== 1) syncNotif(); }, 600000);
    setInterval(() => { if (S.outbox.some((e) => e.status === 'pending')) flushOutbox(); }, 30000);
    flushOutbox();
  }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();
