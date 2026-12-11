// MarchinZ QUEZ（キューズ） — 画面
import { compute, liveStatus, fmt, fmtDur, toMin, followLogistics, DEPTS } from './schedule.js';
import { render, teamCtx, VARS } from './template.js';
import { PERM_SECTIONS, PERMS, permLabel, effectivePerms } from './perms.js';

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
async function loadDay(dayId, { quiet } = {}) {
  const key = `quez:day:${dayId}`;
  try {
    S.bundle = await api(`/api/day/${dayId}`);
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), b: S.bundle }));
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw e;
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    if (!cached) throw e;
    S.bundle = cached.b;
    if (!quiet) toast('通信できないため、端末に保存した台本を表示しています');
  }
  S.day = dayId;
  connectLive(dayId);
}

// 本番の同期（WebSocket。切れたら再接続し、その間は手元の時計で動く）
function connectLive(dayId) {
  if (S.wsDay === dayId && S.ws && S.ws.readyState <= 1) return;
  try { S.ws?.close(); } catch { /* */ }
  S.wsDay = dayId;
  const cached = JSON.parse(localStorage.getItem(`quez:live:${dayId}`) || 'null');
  if (cached) S.live = cached;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/api/live/${dayId}/ws`);
  S.ws = ws;
  let pingT;
  ws.onopen = () => {
    setNet(true); S.wsRetry = 0;
    const ping = () => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'ping', c: Date.now() }));
    ping(); pingT = setInterval(ping, 20000);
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
let liveRerender = null;
function onLiveChange() { if (liveRerender) liveRerender(); }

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
        [`#/vision/${dayId}`, '送出表'], [`#/finalists/${dayId}`, 'ファイナリスト'], [`#/teams/${dayId}`, '団体'], [`#/print/${dayId}`, 'PDF']);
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
  const j = await api('/api/events');
  S.events = j.events; S.days = j.days;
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
        const td = h('td', { class: `cell d-${d.key}${ro ? ' ro' : ''}`, html: c ? cueHtml(renderTpl(c.body, r, i, live)) : '' });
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
function editCell(r, dept) {
  const c = cellOf(r.id, dept);
  const label = DEPTS.find((d) => d.key === dept).label;
  openDialog((f) => {
    const ta = h('textarea', { name: 'body' }, c?.body || '');
    f.append(h('h3', {}, `${label}｜${rowName(r)}`),
      h('p', { class: 'muted small' }, 'キュー番号は「LX12 スタンバイ」「LX12 GO」のように書くと強調されます。'),
      ta,
      c ? h('p', { class: 'muted small' }, `最終更新: ${c.updated_by || ''} ${c.updated_at ? new Date(c.updated_at).toLocaleString('ja-JP') : ''}`) : null,
      h('div', { class: 'dlg-actions' }, h('button', { value: 'cancel' }, 'やめる'), h('button', {
        class: 'primary', onclick: async (e) => {
          e.preventDefault();
          try {
            const j = await api(`/api/cells/${r.id}/${dept}`, { method: 'PUT', body: { body: ta.value, version: c?.version || 0 } });
            S.bundle.cells = S.bundle.cells.filter((x) => !(x.row_id === r.id && x.dept === dept)).concat(j.cell);
            $dlg.close(); toast('保存しました'); liveRerender?.();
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
        h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); if (!confirm('この行を消しますか？（取り消しは管理から）')) return; await api(`/api/rows/${r.id}`, { method: 'DELETE', body: { version: r.version } }).then(() => { $dlg.close(); reload(); }).catch((x) => toast(x.message)); } }, '行を消す'),
        h('button', { onclick: (e) => { e.preventDefault(); $dlg.close(); addRow(S.day, r.id); } }, '下に行を追加'),
        h('button', { value: 'cancel' }, 'やめる'),
        h('button', {
          class: 'primary', onclick: async (e) => {
            e.preventDefault();
            const body = { version: r.version };
            for (const [k, el] of Object.entries(fields)) body[k] = el.type === 'checkbox' ? el.checked : el.value;
            try { await api(`/api/rows/${r.id}`, { method: 'PATCH', body }); $dlg.close(); toast('保存しました。以降の時刻を計算し直しました'); reload(); } catch (x) { toast(x.message); if (x.status === 409) reload(); }
          },
        }, '保存')));
  });
}
async function addRow(dayId, afterId) {
  const title = prompt('新しい行の内容', '');
  if (title == null) return;
  const dur = Number(prompt('尺（分）', '5')) || 0;
  await api('/api/rows', { method: 'POST', body: { dayId, afterId, title, duration_min: dur } }).catch((e) => toast(e.message));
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
    const chips = h('div', { class: 'row-flex' }, VARS.map((v) => h('span', { class: 'chip', onclick: () => { const s = ta.selectionStart; ta.setRangeText(`{{${v.key}}}`, s, ta.selectionEnd, 'end'); ta.focus(); upd(); } }, v.label)));
    f.append(h('h3', {}, `司会原稿｜${rowName(r)}`),
      m.adopted ? h('div', {}, h('label', {}, `本採用の原稿（第${m.adopted_version}版）`), h('div', { class: 'block' }, h('div', { class: 'text', html: renderedHtml(m.adopted, ctx).html }))) : h('p', { class: 'muted' }, 'まだ本採用の原稿はありません。'),
      m.draft != null ? h('p', {}, h('span', { class: 'badge draft' }, '次回原稿（承認待ち）'), ` ${m.draft_by || ''}`) : null,
      canDraft() ? h('div', {}, h('label', {}, '次回原稿（ここで直して「承認に出す」）'), chips, ta, h('label', {}, 'プレビュー（差し込み後）'), prev) : null,
      h('details', {}, h('summary', {}, `変更履歴（${hist.length}件）`), h('div', { class: 'hist' }, hist.map((x) => h('div', {},
        h('b', {}, { adopt: '本採用', draft: '下書き', revert: '巻き戻し', reject: '差し戻し' }[x.kind] || x.kind), ` 第${x.version}版 ${new Date(x.at).toLocaleString('ja-JP')} ${x.by || ''} ${x.note || ''}`,
        h('div', { class: 'small muted', style: 'white-space:pre-wrap' }, x.text.slice(0, 300)),
        canDraft() ? h('button', { onclick: async (e) => { e.preventDefault(); await api(`/api/mc/${r.id}/revert`, { method: 'POST', body: { historyId: x.id } }); toast('この版を次回原稿に戻しました'); $dlg.close(); reload(); } }, 'この版に戻す（次回原稿へ）') : null)))),
      h('div', { class: 'dlg-actions' },
        h('button', { value: 'cancel' }, '閉じる'),
        canApprove() && m.draft != null ? h('button', { class: 'danger', onclick: async (e) => { e.preventDefault(); const note = prompt('差し戻しの理由（任意）', '') ?? ''; await api(`/api/mc/${r.id}/reject`, { method: 'POST', body: { note } }); $dlg.close(); reload(); } }, '差し戻す') : null,
        canDraft() ? h('button', { onclick: async (e) => { e.preventDefault(); await api(`/api/mc/${r.id}/draft`, { method: 'PUT', body: { text: ta.value } }); toast('次回原稿として保存しました（承認待ち）'); $dlg.close(); reload(); } }, '承認に出す') : null,
        canApprove() && m.draft != null ? h('button', { class: 'primary', onclick: async (e) => { e.preventDefault(); try { await api(`/api/mc/${r.id}/approve`, { method: 'POST', body: { draft_at: m.draft_at } }); toast('本採用にしました'); $dlg.close(); reload(); } catch (x) { toast(x.message); } } }, '承認して本採用') : null));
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
        edit ? h('button', { onclick: async () => { const label = prompt('名前', v.label); if (label == null) return; const imageRef = prompt('画像のURL（空で未設定）', v.image_ref || ''); await api(`/api/vision/${v.id}`, { method: 'PATCH', body: { label, imageRef, version: v.version } }).catch((e) => toast(e.message)); reload(); } }, '編集') : null,
        edit ? h('button', { class: 'danger', onclick: async () => { if (confirm('消しますか？')) { await api(`/api/vision/${v.id}`, { method: 'DELETE', body: {} }); reload(); } } }, '×') : null));
    }
    if (edit) box.append(h('button', { onclick: async () => { const label = prompt('送出するもの（例: 団体名テロップ）', ''); if (!label) return; const imageRef = prompt('画像のURL（任意）', '') || null; await api('/api/vision', { method: 'POST', body: { rowId: r.id, label, imageRef } }).catch((e) => toast(e.message)); reload(); } }, '＋ 送出を追加'));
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
        await api(`/api/finalists/${dayId}`, { method: 'PUT', body: { items: sels.map((s) => ({ slot_group: s.dataset.group, slot_index: Number(s.dataset.index), team_key: s.value || null })) } });
        toast('保存しました。台本と原稿に反映されます'); reload();
      },
    }, '保存')));
  }
  liveRerender = null;
}

// ---------- 団体（読み仮名・曲名・指揮者） ----------
async function viewTeams(dayId) {
  await loadDay(dayId);
  navFor(dayId);
  const teams = S.bundle.teams.filter((t) => t.day_id === dayId);
  $app.innerHTML = '';
  $app.append(dayHeader('団体'));
  $app.append(h('p', { class: 'muted small' }, '読み仮名・曲名・指揮者は司会原稿の差し込みに使います。EYEZ番号は EYEZ の団体番号（team.no）。'));
  const t = h('table', { class: 'list' }, h('tr', {}, ['団体名', '読み仮名', '人数', '曲名', '指揮者', 'EYEZ番号', '決勝候補', ''].map((x) => h('th', {}, x))));
  for (const tm of teams) {
    const inp = (k, w = 140) => h('input', { value: tm[k] ?? '', style: `width:${w}px`, disabled: !has('teams') });
    const f = { kana: inp('kana', 180), song: inp('song', 180), director: inp('director'), eyez_no: inp('eyez_no', 80) };
    t.append(h('tr', {}, h('td', {}, tm.name, h('div', { class: 'sub' }, [tm.cat1, tm.cat2].filter(Boolean).join(' '))), h('td', {}, f.kana), h('td', {}, tm.members ?? ''), h('td', {}, f.song), h('td', {}, f.director), h('td', {}, f.eyez_no), h('td', {}, tm.finalist_eligible ? '○' : '—'),
      h('td', {}, has('teams') ? h('button', { onclick: async () => { try { await api(`/api/teams/${encodeURIComponent(tm.key)}`, { method: 'PATCH', body: { version: tm.version, kana: f.kana.value, song: f.song.value, director: f.director.value, eyez_no: f.eyez_no.value } }); toast('保存しました'); reload(); } catch (e) { toast(e.message); } } }, '保存') : null)));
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
  const j = await api('/api/events');
  S.days = j.days;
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
  const j = await api('/api/notifications');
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
  if (j.items[0]) await api('/api/notifications/seen', { method: 'POST', body: { id: j.items[0].id } });
  document.getElementById('bell-n').textContent = '';
}
async function pollBell() {
  if (role() === 'guest') return;
  try {
    const j = await api('/api/notifications');
    const n = j.items.filter((x) => x.id > j.lastSeen && x.actor !== S.me.email).length;
    document.getElementById('bell-n').textContent = n ? String(n) : '';
  } catch { /* */ }
}

// ---------- 管理（限定リンク・取り込み・本番の記録） ----------
// 人とグループの権限は「権限」の画面（#/perms）で扱う
async function viewAdmin() {
  navFor(S.day);
  if (!canAdminPage()) { $app.textContent = 'この画面を使う権限がありません'; return; }
  const ev = await api('/api/events');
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
      h('p', { class: 'muted small' }, 'タイムテーブルPDFから作った取り込みデータ（tools/import_timetable.py の出力JSON）を入れます。人が直した行・各列の本文・承認待ちや本採用の原稿は上書きしません。PDFから無くなった行は消さずに「PDFに無い」と印が付きます。'),
      file, h('button', { class: 'primary', onclick: async () => { const f = file.files[0]; if (!f) return toast('ファイルを選んでください'); try { const j = await api('/api/import', { method: 'POST', body: JSON.parse(await f.text()) }); toast(`取り込みました: ${j.rows}行 / ${j.teams}団体 / 原稿${j.mc}`); } catch (e) { toast(e.message); } } }, '取り込む'),
      h('div', { style: 'margin-top:10px' }, '書き出し（バックアップJSON）: ', ev.days.map((d) => h('a', { href: `/api/export/${d.id}`, style: 'margin-right:10px' }, d.label)))));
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
    if (!S.days.length) { const j = await api('/api/events'); S.events = j.events; S.days = j.days; }
    switch (view) {
      case 'day': return await viewDay(a);
      case 'mc': return await viewMc(a);
      case 'prompter': return await viewPrompter(a);
      case 'live': return await viewLive(a);
      case 'vision': return await viewVision(a);
      case 'finalists': return await viewFinalists(a);
      case 'teams': return await viewTeams(a);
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
  document.querySelector('#who a[href="/auth/logout"]')?.addEventListener('click', clearLocal); // ログアウト時は端末に残した台本も消す
  if (role() === 'guest') document.getElementById('bell').hidden = true;
  window.addEventListener('hashchange', route);
  window.addEventListener('online', () => setNet(true));
  window.addEventListener('offline', () => setNet(false));
  await route();
  pollBell(); setInterval(pollBell, 60000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();
