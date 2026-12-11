// MarchinZ QUEZ（キューズ） — Cloudflare Worker
// 画面のファイル（コード）は公開でよい。台本・原稿・団体などのデータは API だけで渡し、毎回権限を確かめる。

import { LiveRoom } from './live.js';
import {
  can, normEmail, signSession, verifySession, getCookie, sessionCookie, verifyGoogleIdToken,
  sha256hex, randomToken, DEPT_KEYS,
} from './auth.js';
import { compute, fmt, toMin } from '../public/js/schedule.js';
import { PERM_KEYS, effectivePerms, permSources } from '../public/js/perms.js';

export { LiveRoom };

const SESSION_DAYS = 14;
const now = () => new Date().toISOString();

function json(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });
}
const err = (status, message, extra) => json({ error: message, ...extra }, status);

function secureHeaders(res) {
  const h = new Headers(res.headers);
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'same-origin');
  h.set('X-Frame-Options', 'DENY');
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h, webSocket: res.webSocket });
}

function isLocal(url) {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

// ---------- 認証 ----------
async function currentUser(req, env) {
  const tok = getCookie(req, 'quez_s');
  const p = await verifySession(tok, env.SESSION_SECRET);
  if (!p) return null;
  if (p.guest) {
    const g = await env.DB.prepare('SELECT * FROM guest_links WHERE token_hash=?').bind(p.th).first();
    if (!g || g.revoked || g.expires_at < now()) return null;
    return { role: 'guest', scope: g.scope, label: g.label, email: `guest:${g.label || g.scope}`, tag: `g:${p.th}`, exp: Math.min(Date.parse(g.expires_at), p.exp || Infinity) };
  }
  const email = normEmail(p.email);
  const owner = ownerList(env).includes(email);
  const m = await env.DB.prepare('SELECT * FROM members WHERE email=? AND active=1').bind(email).first();
  if (!m && !owner) return null; // 許可リストから外れたら既存セッションも無効
  const groups = m ? await groupsOf(env, email) : [];
  const extra = m ? parseList(m.extra_perms) : [];
  const perms = effectivePerms({ owner, groups, extra });
  if (!perms.length) return null; // 権限が1つも無い人は入れない
  return {
    email, name: m?.name || p.name || '', role: 'member', owner, perms,
    groups: groups.map((g) => ({ id: g.id, name: g.name, color: g.color })),
    depts: perms.filter((k) => k.startsWith('cell:')).map((k) => k.slice(5)),
    tag: `u:${email}`, exp: p.exp || 0,
  };
}

function ownerList(env) {
  return String(env.OWNER_EMAILS || '').split(',').map(normEmail).filter(Boolean);
}
function parseList(j) {
  try { const a = JSON.parse(j || '[]'); return Array.isArray(a) ? a.filter((x) => PERM_KEYS.includes(x)) : []; } catch { return []; }
}
async function groupsOf(env, email) {
  const rs = (await env.DB.prepare('SELECT g.* FROM perm_groups g JOIN member_groups mg ON mg.group_id=g.id WHERE mg.email=? ORDER BY g.sort').bind(email).all()).results;
  return rs.map((g) => ({ ...g, perms: parseList(g.perms) }));
}

async function startSession(env, url, payload) {
  const exp = Date.now() + SESSION_DAYS * 86400_000;
  const v = await signSession({ ...payload, exp }, env.SESSION_SECRET);
  return sessionCookie(v, SESSION_DAYS * 86400, !isLocal(url));
}

async function handleAuth(req, env, url) {
  if (url.pathname === '/auth/google' && req.method === 'POST') {
    const { credential } = await req.json().catch(() => ({}));
    const info = await verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID).catch(() => null);
    if (!info) return err(401, 'Googleの確認ができませんでした');
    const cookie = await startSession(env, url, { email: info.email, name: info.name, sub: info.sub });
    const u = await currentUser(new Request(req.url, { headers: { Cookie: cookie.split(';')[0] } }), env);
    if (!u) return err(403, 'このアカウントはまだ登録されていません。舞台監督に登録を依頼してください', { email: info.email });
    return json({ ok: true, user: u }, 200, { 'Set-Cookie': cookie });
  }
  if (url.pathname === '/auth/dev' && env.DEV_LOGIN === '1' && isLocal(url)) {
    // ローカル試験専用（本番では DEV_LOGIN=0 かつ localhost 以外で無効）
    const email = normEmail(url.searchParams.get('email'));
    const cookie = await startSession(env, url, { email, name: email });
    return new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': cookie } });
  }
  if (url.pathname === '/auth/logout') {
    return new Response(null, { status: 302, headers: { Location: '/login.html', 'Set-Cookie': sessionCookie('', 0, !isLocal(url)) } });
  }
  if (url.pathname.startsWith('/g/')) {
    // 外部（照明さん等）の限定リンク
    const token = url.pathname.slice(3);
    const th = await sha256hex(token);
    const g = await env.DB.prepare('SELECT * FROM guest_links WHERE token_hash=?').bind(th).first();
    if (!g || g.revoked || g.expires_at < now()) return new Response('このリンクは無効か期限切れです。', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    const cookie = await startSession(env, url, { guest: true, th });
    return new Response(null, { status: 302, headers: { Location: '/#/guest', 'Set-Cookie': cookie } });
  }
  return null;
}

// ---------- 通知 ----------
async function notify(env, n) {
  await env.DB.prepare('INSERT INTO notifications (at,kind,title,body,day_id,row_id,dept,actor) VALUES (?,?,?,?,?,?,?,?)')
    .bind(now(), n.kind, n.title, n.body || null, n.dayId || null, n.rowId || null, n.dept || null, n.actor || null).run();
}

// ---------- データ ----------
async function rowsOf(env, dayId) {
  return (await env.DB.prepare('SELECT * FROM rows WHERE day_id=? AND deleted=0 ORDER BY sort').bind(dayId).all()).results;
}

async function dayBundle(env, user, dayId) {
  const day = await env.DB.prepare('SELECT * FROM days WHERE id=?').bind(dayId).first();
  if (!day) return null;
  const rows = await rowsOf(env, dayId);
  const ids = rows.map((r) => r.id);
  let cells = [];
  if (ids.length) {
    cells = (await env.DB.prepare(`SELECT c.* FROM cells c JOIN rows r ON r.id=c.row_id WHERE r.day_id=? AND r.deleted=0`).bind(dayId).all()).results;
  }
  cells = cells.filter((c) => can(user, 'read:dept', { dept: c.dept }));
  const teams = (await env.DB.prepare('SELECT * FROM teams WHERE day_id=? OR day_id IS NULL').bind(dayId).all()).results;
  const finalists = (await env.DB.prepare('SELECT * FROM finalists WHERE day_id=?').bind(dayId).all()).results;
  const out = { day, rows, cells, finalists };
  if (user.role === 'guest') {
    // 限定リンクには「時刻を出すのに要る項目・団体名・自分の列」だけ。誰が書いたか（メール）、内部メモ、団体の動きは出さない
    const ROW_PUBLIC = ['id', 'sort', 'kind', 'title', 'duration_min', 'fixed_start', 'absorb', 'min_duration', 'team_key', 'slot_group', 'slot_index'];
    out.rows = rows.map((r) => Object.fromEntries(ROW_PUBLIC.map((k) => [k, r[k]])));
    out.cells = cells.map((c) => ({ row_id: c.row_id, dept: c.dept, body: c.body, version: c.version }));
    out.teams = teams.map((t) => ({ key: t.key, name: t.name }));
    out.finalists = finalists.map((f) => ({ slot_group: f.slot_group, slot_index: f.slot_index, team_key: f.team_key }));
    out.day = { id: day.id, label: day.label, date: day.date, start_time: day.start_time };
    return out;
  }
  out.teams = teams;
  if (can(user, 'read:mc')) {
    out.mc = (await env.DB.prepare(`SELECT m.* FROM mc_blocks m JOIN rows r ON r.id=m.row_id WHERE r.day_id=?`).bind(dayId).all()).results;
  }
  out.vision = (await env.DB.prepare(`SELECT v.* FROM vision_items v JOIN rows r ON r.id=v.row_id WHERE r.day_id=? ORDER BY v.sort`).bind(dayId).all()).results;
  return out;
}

const ROW_FIELDS = ['kind', 'title', 'duration_min', 'fixed_start', 'absorb', 'min_duration', 'team_key', 'slot_group', 'slot_index', 'inner_note', 'note'];

async function patchRow(env, user, id, body) {
  const row = await env.DB.prepare('SELECT * FROM rows WHERE id=?').bind(id).first();
  if (!row || row.deleted) return err(404, '行がありません');
  if (body.version !== row.version) return err(409, '他の人が先にこの行を変更しました', { current: row });
  const sets = [];
  const vals = [];
  for (const f of ROW_FIELDS) {
    if (!(f in body)) continue;
    let v = body[f];
    if (f === 'fixed_start' && v !== null && v !== '' && toMin(v) == null) return err(400, '固定時刻は HH:MM で');
    if (f === 'fixed_start' && v === '') v = null;
    if (['duration_min', 'min_duration', 'slot_index'].includes(f) && v !== null && v !== '') {
      v = Number(v);
      if (!Number.isFinite(v) || v < 0 || v > 600) return err(400, `${f} の値が不正です`);
    }
    if (f === 'absorb') v = v ? 1 : 0;
    sets.push(`${f}=?`);
    vals.push(v === '' ? null : v);
  }
  if (!sets.length) return json({ row });
  const r = await env.DB.prepare(`UPDATE rows SET ${sets.join(',')}, version=version+1, updated_by=?, updated_at=? WHERE id=? AND version=?`)
    .bind(...vals, user.email, now(), id, row.version).run();
  if (!r.meta.changes) return err(409, '他の人が先にこの行を変更しました');
  const fresh = await env.DB.prepare('SELECT * FROM rows WHERE id=?').bind(id).first();
  if ('duration_min' in body || 'fixed_start' in body) {
    await notify(env, { kind: 'row', title: `尺・時刻の変更: ${row.title || row.id}`, body: `${row.duration_min}分→${fresh.duration_min}分`, dayId: row.day_id, rowId: id, actor: user.email });
  }
  return json({ row: fresh });
}

async function putCell(env, user, rowId, dept, body) {
  if (!DEPT_KEYS.includes(dept)) return err(400, '部門が不正です');
  if (!can(user, 'edit:cell', { dept })) return err(403, 'この列は編集できません');
  const row = await env.DB.prepare('SELECT id, day_id, title FROM rows WHERE id=? AND deleted=0').bind(rowId).first();
  if (!row) return err(404, '行がありません');
  const text = String(body.body ?? '').slice(0, 5000);
  const cues = body.cues ? JSON.stringify(body.cues).slice(0, 5000) : null;
  const cur = await env.DB.prepare('SELECT * FROM cells WHERE row_id=? AND dept=?').bind(rowId, dept).first();
  const ts = now();
  if (!cur) {
    if (body.version && body.version !== 0) return err(409, '他の人が先に変更しました', { current: null });
    try {
      await env.DB.prepare('INSERT INTO cells (row_id,dept,body,cues,version,updated_by,updated_at) VALUES (?,?,?,?,1,?,?)')
        .bind(rowId, dept, text, cues, user.email, ts).run();
    } catch {
      return err(409, '他の人が先に変更しました', { current: await env.DB.prepare('SELECT * FROM cells WHERE row_id=? AND dept=?').bind(rowId, dept).first() });
    }
  } else {
    if (body.version !== cur.version) return err(409, '他の人が先に変更しました', { current: cur });
    const r = await env.DB.prepare('UPDATE cells SET body=?, cues=?, version=version+1, updated_by=?, updated_at=? WHERE row_id=? AND dept=? AND version=?')
      .bind(text, cues, user.email, ts, rowId, dept, cur.version).run();
    if (!r.meta.changes) return err(409, '他の人が先に変更しました', { current: await env.DB.prepare('SELECT * FROM cells WHERE row_id=? AND dept=?').bind(rowId, dept).first() });
  }
  await notify(env, { kind: 'cell', title: `${dept} を更新: ${row.title}`, body: text.slice(0, 120), dayId: row.day_id, rowId, dept, actor: user.email });
  return json({ cell: await env.DB.prepare('SELECT * FROM cells WHERE row_id=? AND dept=?').bind(rowId, dept).first() });
}

// ---------- 司会原稿 ----------
async function mcRoute(env, user, req, rowId, op) {
  const row = await env.DB.prepare('SELECT id, day_id, title FROM rows WHERE id=? AND deleted=0').bind(rowId).first();
  if (!row) return err(404, '行がありません');
  let blk = await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first();
  if (!blk) {
    await env.DB.prepare('INSERT OR IGNORE INTO mc_blocks (row_id, adopted, adopted_version, updated_at) VALUES (?, "", 0, ?)').bind(rowId, now()).run();
    blk = await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first();
  }
  if (op === 'history' && req.method === 'GET') {
    if (!can(user, 'read:mc')) return err(403, '権限がありません');
    const h = (await env.DB.prepare('SELECT * FROM mc_history WHERE row_id=? ORDER BY id DESC LIMIT 100').bind(rowId).all()).results;
    return json({ block: blk, history: h });
  }
  const body = req.method === 'GET' ? {} : await req.json().catch(() => ({}));
  const ts = now();
  if (op === 'draft' && req.method === 'PUT') {
    if (!can(user, 'mc:draft')) return err(403, '原稿の下書きはできません');
    const text = String(body.text ?? '').slice(0, 20000);
    await env.DB.prepare('UPDATE mc_blocks SET draft=?, draft_by=?, draft_at=?, updated_at=? WHERE row_id=?').bind(text, user.email, ts, ts, rowId).run();
    await env.DB.prepare('INSERT INTO mc_history (row_id,version,kind,text,by,at) VALUES (?,?,?,?,?,?)').bind(rowId, blk.adopted_version, 'draft', text, user.email, ts).run();
    await notify(env, { kind: 'mc_draft', title: `次回原稿（承認待ち）: ${row.title}`, body: text.slice(0, 160), dayId: row.day_id, rowId, dept: 'MC', actor: user.email });
    return json({ block: await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first() });
  }
  if (op === 'approve' && req.method === 'POST') {
    if (!can(user, 'mc:approve')) return err(403, '承認できません');
    if (blk.draft == null) return err(400, '承認待ちの原稿がありません');
    if (body.draft_at && body.draft_at !== blk.draft_at) return err(409, '承認の間に原稿が書き換えられました。もう一度確認してください', { block: blk });
    const v = blk.adopted_version + 1;
    await env.DB.batch([
      env.DB.prepare('UPDATE mc_blocks SET adopted=?, adopted_version=?, draft=NULL, draft_by=NULL, draft_at=NULL, updated_at=? WHERE row_id=? AND adopted_version=?').bind(blk.draft, v, ts, rowId, blk.adopted_version),
      env.DB.prepare('INSERT INTO mc_history (row_id,version,kind,text,by,at,note) VALUES (?,?,?,?,?,?,?)').bind(rowId, v, 'adopt', blk.draft, user.email, ts, `下書き: ${blk.draft_by || ''}`),
    ]);
    await notify(env, { kind: 'mc_adopt', title: `原稿を本採用: ${row.title}`, dayId: row.day_id, rowId, dept: 'MC', actor: user.email });
    return json({ block: await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first() });
  }
  if (op === 'reject' && req.method === 'POST') {
    if (!can(user, 'mc:approve')) return err(403, '権限がありません');
    if (blk.draft == null) return err(400, '承認待ちの原稿がありません');
    await env.DB.batch([
      env.DB.prepare('UPDATE mc_blocks SET draft=NULL, draft_by=NULL, draft_at=NULL, updated_at=? WHERE row_id=?').bind(ts, rowId),
      env.DB.prepare('INSERT INTO mc_history (row_id,version,kind,text,by,at,note) VALUES (?,?,?,?,?,?,?)').bind(rowId, blk.adopted_version, 'reject', blk.draft, user.email, ts, String(body.note || '').slice(0, 500)),
    ]);
    await notify(env, { kind: 'mc_draft', title: `次回原稿を差し戻し: ${row.title}`, body: body.note || '', dayId: row.day_id, rowId, dept: 'MC', actor: user.email });
    return json({ block: await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first() });
  }
  if (op === 'revert' && req.method === 'POST') {
    // 履歴の版を「次回原稿」として戻す（いきなり本採用にはしない）
    if (!can(user, 'mc:draft')) return err(403, '権限がありません');
    const h = await env.DB.prepare('SELECT * FROM mc_history WHERE id=? AND row_id=?').bind(body.historyId, rowId).first();
    if (!h) return err(404, '履歴がありません');
    await env.DB.prepare('UPDATE mc_blocks SET draft=?, draft_by=?, draft_at=?, updated_at=? WHERE row_id=?').bind(h.text, user.email, ts, ts, rowId).run();
    await env.DB.prepare('INSERT INTO mc_history (row_id,version,kind,text,by,at,note) VALUES (?,?,?,?,?,?,?)').bind(rowId, blk.adopted_version, 'revert', h.text, user.email, ts, `履歴#${h.id}から`).run();
    return json({ block: await env.DB.prepare('SELECT * FROM mc_blocks WHERE row_id=?').bind(rowId).first() });
  }
  return err(404, 'not found');
}

// ---------- 取り込み（タイムテーブル・初期原稿） ----------
async function importBundle(env, user, b) {
  if (!b?.event?.id || !Array.isArray(b.days)) return err(400, '取り込みデータの形が違います');
  const st = [];
  st.push(env.DB.prepare('INSERT INTO events (id,title,venue) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, venue=excluded.venue').bind(b.event.id, b.event.title, b.event.venue || null));
  let nRows = 0, nTeams = 0, nMc = 0;
  for (const t of b.teams || []) {
    nTeams++;
    st.push(env.DB.prepare(`INSERT INTO teams (key,event_id,day_id,name,kana,members,perf_min,area,truck,bus,cat1,cat2,song,director,eyez_no,finalist_eligible,note,updated_by,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(key) DO UPDATE SET day_id=excluded.day_id, name=excluded.name, members=excluded.members, perf_min=excluded.perf_min, area=excluded.area,
        truck=excluded.truck, bus=excluded.bus, cat1=excluded.cat1, cat2=excluded.cat2, finalist_eligible=excluded.finalist_eligible, note=excluded.note,
        kana=COALESCE(teams.kana, excluded.kana), song=COALESCE(teams.song, excluded.song), director=COALESCE(teams.director, excluded.director), eyez_no=COALESCE(teams.eyez_no, excluded.eyez_no),
        version=teams.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
      .bind(t.key, b.event.id, t.dayId || null, t.name, t.kana || null, t.members ?? null, t.perfMin ?? null, t.area || null, t.truck || null, t.bus || null,
        t.cat1 || null, t.cat2 || null, t.song || null, t.director || null, t.eyezNo || null, t.finalistEligible === false ? 0 : 1, t.note || null, user.email, now()));
  }
  for (const d of b.days) {
    st.push(env.DB.prepare('INSERT INTO days (id,event_id,date,label,sort,start_time) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET date=excluded.date,label=excluded.label,sort=excluded.sort,start_time=excluded.start_time')
      .bind(d.id, b.event.id, d.date, d.label, d.sort || 0, d.startTime || '11:00'));
    (d.rows || []).forEach((r, i) => {
      nRows++;
      // 人が直した行（updated_by が 'import' 以外）は、題名・尺・時刻・メモを上書きしない。消した行も復活させない
      const keepHuman = (col) => `${col}=CASE WHEN rows.updated_by='import' THEN excluded.${col} ELSE rows.${col} END`;
      st.push(env.DB.prepare(`INSERT INTO rows (id,day_id,sort,kind,title,duration_min,fixed_start,absorb,min_duration,team_key,slot_group,slot_index,inner_note,logistics,source_no,note,origin,import_missing,updated_by,updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'import',0,'import',?)
        ON CONFLICT(id) DO UPDATE SET sort=excluded.sort, kind=excluded.kind, team_key=excluded.team_key, slot_group=excluded.slot_group, slot_index=excluded.slot_index,
          logistics=excluded.logistics, source_no=excluded.source_no, origin='import', import_missing=0,
          ${['title', 'duration_min', 'fixed_start', 'absorb', 'min_duration', 'inner_note', 'note'].map(keepHuman).join(', ')},
          version=rows.version+1`)
        .bind(r.id, d.id, r.sort ?? i + 1, r.kind, r.title || '', r.duration ?? 0, r.fixedStart || null, r.absorb ? 1 : 0, r.minDuration ?? null,
          r.teamKey || null, r.slotGroup || null, r.slotIndex ?? null, r.innerNote || null, r.logistics ? JSON.stringify(r.logistics) : null,
          r.no || null, r.note || null, now()));
      for (const [dept, text] of Object.entries(r.cells || {})) {
        if (!DEPT_KEYS.includes(dept)) continue;
        // 既にある本文は上書きしない（人が書いたものを守る）
        st.push(env.DB.prepare('INSERT OR IGNORE INTO cells (row_id,dept,body,updated_by,updated_at) VALUES (?,?,?,?,?)').bind(r.id, dept, text, 'import', now()));
      }
      if (r.mc) {
        nMc++;
        // 取り込みの原稿は「承認待ち」として入れる。本採用が一度でもあった行、人が出した承認待ちの原稿は置き換えない
        st.push(env.DB.prepare(`INSERT INTO mc_blocks (row_id, adopted, adopted_version, draft, draft_by, draft_at, updated_at) VALUES (?, '', 0, ?, 'import', ?, ?)
          ON CONFLICT(row_id) DO UPDATE SET draft=excluded.draft, draft_by='import', draft_at=excluded.draft_at, updated_at=excluded.updated_at
          WHERE mc_blocks.adopted_version=0 AND (mc_blocks.draft IS NULL OR mc_blocks.draft_by='import')`).bind(r.id, r.mc, now(), now()));
      }
    });
    // 取り込みに無くなった行は消さずに印だけ（人が足した行は対象外）
    st.push(env.DB.prepare(`UPDATE rows SET import_missing = CASE WHEN id IN (SELECT value FROM json_each(?)) THEN 0 ELSE 1 END WHERE day_id=? AND origin='import'`)
      .bind(JSON.stringify((d.rows || []).map((r) => r.id)), d.id));
  }
  for (const v of b.vision || []) {
    st.push(env.DB.prepare('INSERT OR IGNORE INTO vision_items (id,row_id,sort,kind,label,image_ref,note,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(v.id, v.rowId, v.sort || 0, v.kind || 'graphic', v.label, v.imageRef || null, v.note || null, user.email, now()));
  }
  // 1回の batch で入れる（途中で失敗したら全部取り消され、半分だけ入った状態にならない）
  await env.DB.batch(st);
  await notify(env, { kind: 'import', title: `取り込み: ${b.source || b.event.title}`, body: `${nRows}行 / ${nTeams}団体 / 原稿${nMc}`, actor: user.email });
  return json({ ok: true, rows: nRows, teams: nTeams, mc: nMc });
}

// ---------- 本番 ----------
function liveStub(env, dayId) {
  return env.LIVE.get(env.LIVE.idFromName(`day:${dayId}`));
}

// 停止・取り消しした人の、開いたままの本番接続をすべての日で切る
async function kickEverywhere(env, tag) {
  const days = (await env.DB.prepare('SELECT id FROM days').all()).results;
  await Promise.all(days.map((d) => liveStub(env, d.id).fetch('https://live/kick', { method: 'POST', body: JSON.stringify({ tag }) }).catch(() => null)));
}

async function liveLog(env, dayId, ev) {
  await env.DB.prepare('INSERT OR IGNORE INTO live_events (id,day_id,at_ms,source,type,row_id,payload) VALUES (?,?,?,?,?,?,?)')
    .bind(ev.id, dayId, ev.at_ms, ev.source, ev.type, ev.row_id || null, ev.payload ? JSON.stringify(ev.payload).slice(0, 4000) : null).run();
}

async function nextRowId(env, dayId, state, step = 1) {
  const rows = await rowsOf(env, dayId);
  const order = state.order || [];
  const cur = order.length ? rows.findIndex((r) => r.id === order[order.length - 1]) : -1;
  const target = rows[cur + step];
  return target ? target.id : null;
}

// YouTube目次の下書き（概要欄へは書かない。コピー用の文字だけ返す）
async function chapters(env, dayId, streamStartMs) {
  const rows = await rowsOf(env, dayId);
  const teams = Object.fromEntries((await env.DB.prepare('SELECT key,name FROM teams').all()).results.map((t) => [t.key, t.name]));
  const fin = (await env.DB.prepare('SELECT * FROM finalists WHERE day_id=?').bind(dayId).all()).results;
  // 本番の部屋（DO）の今の記録から作る。リセット前・取り消したGO・重複は含まれない。時刻の手直しも反映される
  const st = (await (await liveStub(env, dayId).fetch('https://live/state')).json()).state;
  const evs = Object.entries(st.actuals || {}).map(([row_id, at_ms]) => ({ row_id, at_ms })).sort((a, b) => a.at_ms - b.at_ms);
  const lines = ['0:00 （目次作成用）'];
  for (const e of evs) {
    const r = rows.find((x) => x.id === e.row_id);
    if (!r) continue;
    let name = r.title;
    if (r.team_key && teams[r.team_key]) name = teams[r.team_key];
    if (r.kind === 'finalist') {
      const f = fin.find((x) => x.slot_group === r.slot_group && x.slot_index === r.slot_index);
      if (f?.team_key && teams[f.team_key]) name = teams[f.team_key];
    }
    const sec = Math.max(0, Math.round((e.at_ms - streamStartMs) / 1000));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const t = h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
    lines.push(`${t} ${name}`);
  }
  return lines.join('\n');
}

// ---------- 本体 ----------
async function api(req, env, url, user) {
  const p = url.pathname;
  const m = req.method;
  const seg = p.split('/').filter(Boolean); // ['api', ...]

  // 状態を変える操作は JSON + 独自ヘッダー必須（他サイトからの送信を防ぐ）
  if (m !== 'GET' && !req.headers.get('X-Quez') && !p.startsWith('/api/bridge/')) return err(400, 'bad request');

  if (p === '/api/me') return json({ user, version: env.APP_VERSION });

  if (seg[1] === 'perms' || seg[1] === 'members' || seg[1] === 'groups') return permsApi(req, env, user, seg);

  if (p === '/api/events' && m === 'GET') {
    const events = (await env.DB.prepare('SELECT * FROM events ORDER BY created_at').all()).results;
    const days = (await env.DB.prepare('SELECT * FROM days ORDER BY sort, date').all()).results;
    return json({ events, days });
  }

  if (seg[1] === 'day' && seg[2] && m === 'GET') {
    if (!can(user, 'read:all') && user.role !== 'guest') return err(403, '権限がありません');
    const b = await dayBundle(env, user, seg[2]);
    return b ? json(b) : err(404, '日がありません');
  }

  if (seg[1] === 'rows') {
    if (!can(user, 'edit:rows')) return err(403, '行の編集は舞台監督だけです');
    const body = await req.json().catch(() => ({}));
    if (m === 'POST' && !seg[2]) {
      const day = await env.DB.prepare('SELECT id FROM days WHERE id=?').bind(body.dayId).first();
      if (!day) return err(404, '日がありません');
      const rows = await rowsOf(env, body.dayId);
      const idx = body.afterId ? rows.findIndex((r) => r.id === body.afterId) : rows.length - 1;
      const a = rows[idx]?.sort ?? 0;
      const bnext = rows[idx + 1]?.sort ?? a + 2;
      const id = `r_${randomToken(8)}`;
      await env.DB.prepare('INSERT INTO rows (id,day_id,sort,kind,title,duration_min,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?)')
        .bind(id, body.dayId, (a + bnext) / 2, body.kind || 'segment', String(body.title || '新しい行').slice(0, 200), Number(body.duration_min) || 0, user.email, now()).run();
      return json({ row: await env.DB.prepare('SELECT * FROM rows WHERE id=?').bind(id).first() });
    }
    if (m === 'POST' && seg[2] === 'reorder') {
      const ids = Array.isArray(body.ids) ? body.ids : [];
      await env.DB.batch(ids.map((id, i) => env.DB.prepare('UPDATE rows SET sort=?, version=version+1, updated_by=?, updated_at=? WHERE id=? AND day_id=?').bind(i + 1, user.email, now(), id, body.dayId)));
      return json({ ok: true });
    }
    if (m === 'PATCH' && seg[2]) return patchRow(env, user, seg[2], body);
    if (m === 'DELETE' && seg[2]) {
      const r = await env.DB.prepare('UPDATE rows SET deleted=1, version=version+1, updated_by=?, updated_at=? WHERE id=? AND version=?').bind(user.email, now(), seg[2], body.version).run();
      return r.meta.changes ? json({ ok: true }) : err(409, '他の人が先にこの行を変更しました');
    }
  }

  if (seg[1] === 'cells' && seg[2] && seg[3] && m === 'PUT') {
    return putCell(env, user, seg[2], seg[3], await req.json().catch(() => ({})));
  }

  if (seg[1] === 'teams' && seg[2] && m === 'PATCH') {
    if (!can(user, 'edit:teams')) return err(403, '団体の編集は舞台監督だけです');
    const body = await req.json().catch(() => ({}));
    const t = await env.DB.prepare('SELECT * FROM teams WHERE key=?').bind(decodeURIComponent(seg[2])).first();
    if (!t) return err(404, '団体がありません');
    if (body.version !== t.version) return err(409, '他の人が先に変更しました', { current: t });
    const F = ['name', 'kana', 'members', 'song', 'director', 'eyez_no', 'finalist_eligible', 'note'];
    const sets = [], vals = [];
    for (const f of F) if (f in body) { sets.push(`${f}=?`); vals.push(body[f] === '' ? null : body[f]); }
    if (!sets.length) return json({ team: t });
    await env.DB.prepare(`UPDATE teams SET ${sets.join(',')}, version=version+1, updated_by=?, updated_at=? WHERE key=? AND version=?`).bind(...vals, user.email, now(), t.key, t.version).run();
    return json({ team: await env.DB.prepare('SELECT * FROM teams WHERE key=?').bind(t.key).first() });
  }

  if (seg[1] === 'finalists' && seg[2] && m === 'PUT') {
    if (!can(user, 'edit:finalists')) return err(403, '予選結果の入力は舞台監督だけです');
    const body = await req.json().catch(() => ({}));
    const list = Array.isArray(body.items) ? body.items : [body];
    const st = list.map((f) => env.DB.prepare(`INSERT INTO finalists (day_id,slot_group,slot_index,team_key,set_by,set_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(day_id,slot_group,slot_index) DO UPDATE SET team_key=excluded.team_key, set_by=excluded.set_by, set_at=excluded.set_at`)
      .bind(seg[2], f.slot_group, Number(f.slot_index), f.team_key || null, user.email, now()));
    if (st.length) await env.DB.batch(st);
    await notify(env, { kind: 'finalist', title: 'ファイナリスト枠を更新', body: `${list.length}枠`, dayId: seg[2], actor: user.email });
    return json({ ok: true });
  }

  if (seg[1] === 'vision') {
    if (!can(user, 'edit:vision')) return err(403, '送出表を直す権限がありません');
    const body = await req.json().catch(() => ({}));
    if (m === 'POST') {
      const id = `v_${randomToken(8)}`;
      await env.DB.prepare('INSERT INTO vision_items (id,row_id,sort,kind,label,image_ref,note,updated_by,updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
        .bind(id, body.rowId, Number(body.sort) || Date.now(), body.kind || 'graphic', String(body.label || '').slice(0, 200), body.imageRef || null, body.note || null, user.email, now()).run();
      return json({ item: await env.DB.prepare('SELECT * FROM vision_items WHERE id=?').bind(id).first() });
    }
    if (m === 'PATCH' && seg[2]) {
      const v = await env.DB.prepare('SELECT * FROM vision_items WHERE id=?').bind(seg[2]).first();
      if (!v) return err(404, 'ありません');
      if (body.version !== v.version) return err(409, '他の人が先に変更しました', { current: v });
      await env.DB.prepare('UPDATE vision_items SET kind=?, label=?, image_ref=?, note=?, version=version+1, updated_by=?, updated_at=? WHERE id=?')
        .bind(body.kind ?? v.kind, body.label ?? v.label, body.imageRef ?? v.image_ref, body.note ?? v.note, user.email, now(), v.id).run();
      return json({ item: await env.DB.prepare('SELECT * FROM vision_items WHERE id=?').bind(v.id).first() });
    }
    if (m === 'DELETE' && seg[2]) {
      await env.DB.prepare('DELETE FROM vision_items WHERE id=?').bind(seg[2]).run();
      return json({ ok: true });
    }
  }

  if (seg[1] === 'mc' && seg[2] && seg[3]) return mcRoute(env, user, req, seg[2], seg[3]);

  if (p === '/api/notifications' && m === 'GET') {
    const list = (await env.DB.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 200').all()).results
      .filter((n) => !n.dept || can(user, 'read:dept', { dept: n.dept }));
    const seen = await env.DB.prepare('SELECT last_seen_id FROM notif_reads WHERE email=?').bind(user.email).first();
    return json({ items: user.role === 'guest' ? [] : list, lastSeen: seen?.last_seen_id || 0 });
  }
  if (p === '/api/notifications/seen' && m === 'POST') {
    const body = await req.json().catch(() => ({}));
    await env.DB.prepare('INSERT INTO notif_reads (email,last_seen_id) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET last_seen_id=MAX(last_seen_id, excluded.last_seen_id)').bind(user.email, Number(body.id) || 0).run();
    return json({ ok: true });
  }
  if (p === '/api/notif-prefs') {
    if (user.role === 'guest') return err(403, '権限がありません');
    if (m === 'GET') return json({ prefs: await env.DB.prepare('SELECT * FROM notif_prefs WHERE email=?').bind(user.email).first() });
    const b = await req.json().catch(() => ({}));
    await env.DB.prepare(`INSERT INTO notif_prefs (email,kinds,depts,digest_min) VALUES (?,?,?,?) ON CONFLICT(email) DO UPDATE SET kinds=excluded.kinds, depts=excluded.depts, digest_min=excluded.digest_min`)
      .bind(user.email, JSON.stringify(b.kinds || []), JSON.stringify(b.depts || []), Math.min(240, Math.max(10, Number(b.digest_min) || 30))).run();
    return json({ ok: true });
  }

  // ---- 管理 ----
  if (seg[1] === 'guest-links') {
    if (!can(user, 'admin')) return err(403, '限定リンクを作れるのは管理人だけです');
    if (m === 'GET') return json({ links: (await env.DB.prepare('SELECT token_hash, scope, label, expires_at, revoked, created_by, created_at FROM guest_links ORDER BY created_at DESC').all()).results });
    const b = await req.json().catch(() => ({}));
    if (m === 'POST' && !seg[2]) {
      if (!DEPT_KEYS.includes(b.scope)) return err(400, '部門が不正です');
      const token = randomToken(24);
      const days = Math.min(60, Math.max(1, Number(b.days) || 14));
      await env.DB.prepare('INSERT INTO guest_links (token_hash,scope,label,expires_at,created_by) VALUES (?,?,?,?,?)')
        .bind(await sha256hex(token), b.scope, String(b.label || '').slice(0, 100), new Date(Date.now() + days * 86400_000).toISOString(), user.email).run();
      // リンクはこの1回だけ返す（DBには指紋だけを保存）
      return json({ url: `${url.origin}/g/${token}` });
    }
    if (m === 'POST' && seg[2] === 'revoke') {
      await env.DB.prepare('UPDATE guest_links SET revoked=1 WHERE token_hash=?').bind(b.token_hash).run();
      await kickEverywhere(env, `g:${b.token_hash}`);
      return json({ ok: true });
    }
  }
  if (p === '/api/import' && m === 'POST') {
    if (!can(user, 'upload')) return err(403, '取り込みには「データ更新」の権限が要ります');
    return importBundle(env, user, await req.json().catch(() => null));
  }
  if (seg[1] === 'export' && seg[2] && m === 'GET') {
    if (!can(user, 'upload')) return err(403, '書き出しには「データ更新」の権限が要ります');
    const b = await dayBundle(env, user, seg[2]);
    const hist = (await env.DB.prepare('SELECT h.* FROM mc_history h JOIN rows r ON r.id=h.row_id WHERE r.day_id=? ORDER BY h.id').bind(seg[2]).all()).results;
    const live = (await env.DB.prepare('SELECT * FROM live_events WHERE day_id=? ORDER BY at_ms').bind(seg[2]).all()).results;
    return json({ exportedAt: now(), ...b, mcHistory: hist, liveEvents: live }, 200, { 'Content-Disposition': `attachment; filename="quez-${seg[2]}.json"` });
  }

  // ---- 本番 ----
  if (seg[1] === 'live' && seg[2]) {
    const dayId = seg[2];
    const op = seg[3] || '';
    const isGuest = user.role === 'guest';
    if (op === 'log' && m === 'GET') {
      if (!can(user, 'read:all')) return err(403, '権限がありません');
      return json({ events: (await env.DB.prepare('SELECT * FROM live_events WHERE day_id=? ORDER BY at_ms').bind(dayId).all()).results });
    }
    if (op === 'chapters' && m === 'GET') {
      if (!can(user, 'read:all')) return err(403, '権限がありません');
      const ss = Number(url.searchParams.get('streamStart'));
      if (!Number.isFinite(ss)) return err(400, 'streamStart（配信開始のミリ秒）が必要です');
      return json({ text: await chapters(env, dayId, ss) });
    }
    const stub = liveStub(env, dayId);
    const who = { 'x-quez-actor': encodeURIComponent(user.email), 'x-quez-tag': user.tag || '', 'x-quez-guest': isGuest ? '1' : '0', 'x-quez-exp': String(user.exp || 0) };
    const fwd = (path, init = {}) => stub.fetch(`https://live/${path}`, { ...init, headers: { ...who, ...(init.headers || {}) } });
    if (op === 'ws') return fwd('ws', { headers: { Upgrade: req.headers.get('Upgrade') || '' } });
    if (m === 'GET' && !op) return fwd('state');
    if (isGuest) return err(403, '閲覧専用です');
    const body = await req.json().catch(() => ({}));
    if (op === 'status') {
      if (!can(user, 'live:status', { key: body.key })) return err(403, 'この状況は更新できません');
      const r = await fwd('status', { method: 'POST', body: JSON.stringify(body) });
      if (r.ok) await liveLog(env, dayId, { id: `s_${randomToken(8)}`, at_ms: Date.now(), source: 'app', type: `status:${body.key}`, payload: { value: body.value, by: user.email } });
      return r;
    }
    if (!can(user, 'live:go')) return err(403, 'GOは舞台監督だけです');
    if (['go', 'undo', 'adjust', 'reset'].includes(op)) {
      if (op === 'go') {
        // 「今の行」から次へ。今の行が画面と違えば 409（同時押し・二度押し対策）
        const st = (await (await fwd('state')).json()).state;
        const cur = st.order.length ? st.order[st.order.length - 1] : null;
        if (!('fromRowId' in body)) body.fromRowId = cur;
        if (!body.rowId) {
          body.rowId = await nextRowId(env, dayId, st, 1);
          if (!body.rowId) return err(400, 'これ以上次の行がありません');
        }
        body.id = body.id || `go:${body.fromRowId || 'start'}>${body.rowId}`;
      } else {
        body.id = body.id || `${op}_${randomToken(8)}`;
      }
      const r = await fwd(op, { method: 'POST', body: JSON.stringify(body) });
      if (!r.ok) return r; // DOが断った操作は記録しない
      const out = await r.json();
      if (out.duplicate) return json(out);
      const epoch = out.state?.epoch || 0;
      await liveLog(env, dayId, {
        id: op === 'go' ? `${body.id}#${epoch}#${out.state.rev}` : body.id, at_ms: op === 'go' ? (body.at || Date.now()) : Date.now(), source: 'app', type: op,
        row_id: body.rowId || null, payload: { by: user.email, epoch },
      });
      return json(out);
    }
  }
  return err(404, 'not found');
}

// ---------- 権限（人・グループ・変更履歴） ----------
// 見る: 権限のある人なら誰でも「誰が何をできるか」の表を見られる（メールは管理人だけ）
// 変える: 管理人。ただし「管理人」の権限が絡む変更（付ける・外す・管理人の人を変える）はオーナーだけ
async function permsApi(req, env, user, seg) {
  const m = req.method;
  const owners = ownerList(env);
  const isAdmin = can(user, 'admin');
  const groupsAll = async () => (await env.DB.prepare('SELECT * FROM perm_groups ORDER BY sort, name').all()).results.map((g) => ({ ...g, perms: parseList(g.perms) }));
  const audit = (target, action, before, after) => env.DB.prepare('INSERT INTO perm_audit (at,actor,target,action,before,after) VALUES (?,?,?,?,?,?)')
    .bind(now(), user.email, target, action, before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after)).run();

  if (seg[1] === 'perms' && m === 'GET') {
    if (!can(user, 'read:all')) return err(403, '権限がありません');
    const groups = await groupsAll();
    const gmap = Object.fromEntries(groups.map((g) => [g.id, g]));
    const mems = (await env.DB.prepare('SELECT * FROM members ORDER BY name, email').all()).results;
    const links = (await env.DB.prepare('SELECT * FROM member_groups').all()).results;
    const people = [];
    const seen = new Set();
    const person = (email, mrow) => {
      const owner = owners.includes(email);
      const gs = links.filter((l) => l.email === email).map((l) => gmap[l.group_id]).filter(Boolean);
      const extra = mrow ? parseList(mrow.extra_perms) : [];
      const active = owner || !!mrow?.active;
      const src = permSources({ owner, groups: gs, extra });
      return {
        key: isAdmin ? email : `p_${people.length}`, email: isAdmin ? email : null,
        name: mrow?.name || (owner ? 'オーナー' : (isAdmin ? '' : '（名前未登録）')), owner, active, me: email === user.email,
        groups: gs.map((g) => g.id), extra, version: mrow?.version || 0,
        perms: active ? effectivePerms({ owner, groups: gs, extra }) : [],
        sources: active ? src : {},
      };
    };
    for (const e of owners) { people.push(person(e, mems.find((x) => x.email === e))); seen.add(e); }
    for (const mr of mems) if (!seen.has(mr.email) && (mr.active || isAdmin)) people.push(person(mr.email, mr));
    const out = { groups, people, canEdit: isAdmin, isOwner: !!user.owner };
    if (isAdmin) out.audit = (await env.DB.prepare('SELECT * FROM perm_audit ORDER BY id DESC LIMIT 100').all()).results;
    return json(out);
  }

  if (!isAdmin) return err(403, '権限を変えられるのは管理人だけです');
  const b = m === 'GET' ? {} : await req.json().catch(() => ({}));
  const groups = await groupsAll();
  const adminGroupIds = groups.filter((g) => g.perms.includes('admin')).map((g) => g.id);

  if (seg[1] === 'members' && (m === 'PUT' || m === 'DELETE')) {
    const email = normEmail(b.email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err(400, 'メールアドレスが正しくありません');
    if (owners.includes(email)) return err(400, 'オーナーの権限は変えられません（いつでも全部できます）');
    const cur = await env.DB.prepare('SELECT * FROM members WHERE email=?').bind(email).first();
    const curGroups = (await env.DB.prepare('SELECT group_id FROM member_groups WHERE email=?').bind(email).all()).results.map((x) => x.group_id);
    const curExtra = cur ? parseList(cur.extra_perms) : [];
    const wasAdmin = !!cur?.active && (curExtra.includes('admin') || curGroups.some((g) => adminGroupIds.includes(g)));
    if (wasAdmin && !user.owner) return err(403, '管理人の権限を変えられるのはオーナーだけです');
    if (email === user.email && !user.owner) return err(400, '自分の権限は変えられません（ほかの管理人かオーナーに頼んでください）');
    if (m === 'DELETE') {
      if (!cur) return err(404, 'いません');
      await env.DB.prepare('UPDATE members SET active=0, version=version+1, updated_by=?, updated_at=? WHERE email=?').bind(user.email, now(), email).run();
      await audit(email, 'member.stop', { groups: curGroups, extra: curExtra }, null);
      await kickEverywhere(env, `u:${email}`);
      return json({ ok: true });
    }
    const gids = [...new Set((Array.isArray(b.groups) ? b.groups : []).map(String))].filter((g) => groups.some((x) => x.id === g));
    const extra = parseList(JSON.stringify(b.extra || []));
    const willAdmin = extra.includes('admin') || gids.some((g) => adminGroupIds.includes(g));
    if (willAdmin && !user.owner) return err(403, '管理人にできるのはオーナーだけです');
    if (!gids.length && !extra.length) return err(400, 'グループか権限を1つ以上選んでください（使えなくするときは「停止」）');
    if (cur && b.version != null && Number(b.version) !== cur.version) return err(409, 'ほかの人が先にこの人の権限を変えました。画面を読み直してください');
    const name = String(b.name ?? cur?.name ?? '').trim().slice(0, 60) || null;
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO members (email,name,role,dept,active,extra_perms,version,updated_by,updated_at) VALUES (?,?,'member',NULL,1,?,1,?,?)
        ON CONFLICT(email) DO UPDATE SET name=excluded.name, active=1, extra_perms=excluded.extra_perms, version=members.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
        .bind(email, name, JSON.stringify(extra), user.email, now()),
      env.DB.prepare('DELETE FROM member_groups WHERE email=?').bind(email),
      ...gids.map((g) => env.DB.prepare('INSERT INTO member_groups (email,group_id) VALUES (?,?)').bind(email, g)),
    ]);
    await audit(email, cur ? 'member.set' : 'member.add', cur ? { groups: curGroups, extra: curExtra, active: !!cur.active } : null, { groups: gids, extra, name });
    return json({ ok: true });
  }

  if (seg[1] === 'groups' && m === 'PUT') {
    const id = b.id ? String(b.id) : `g_${randomToken(6)}`;
    const cur = groups.find((g) => g.id === id);
    const perms = parseList(JSON.stringify(b.perms || []));
    const name = String(b.name || '').trim().slice(0, 40);
    if (!name) return err(400, 'グループ名を入れてください');
    if (!/^#[0-9a-fA-F]{6}$/.test(b.color || '')) b.color = cur?.color || '#5f6b78';
    if ((perms.includes('admin') || cur?.perms.includes('admin')) && !user.owner) return err(403, '「管理人」の権限が入ったグループを変えられるのはオーナーだけです');
    if (cur && b.version != null && Number(b.version) !== cur.version) return err(409, 'ほかの人が先にこのグループを変えました。画面を読み直してください');
    await env.DB.prepare(`INSERT INTO perm_groups (id,name,color,perms,sort,builtin,version,updated_by,updated_at) VALUES (?,?,?,?,?,0,1,?,?)
      ON CONFLICT(id) DO UPDATE SET name=excluded.name, color=excluded.color, perms=excluded.perms, version=perm_groups.version+1, updated_by=excluded.updated_by, updated_at=excluded.updated_at`)
      .bind(id, name, b.color, JSON.stringify(perms), cur?.sort ?? 500, user.email, now()).run();
    await audit(`group:${id}`, cur ? 'group.set' : 'group.add', cur ? { name: cur.name, perms: cur.perms } : null, { name, perms });
    return json({ ok: true, id });
  }
  if (seg[1] === 'groups' && m === 'DELETE' && seg[2]) {
    const cur = groups.find((g) => g.id === seg[2]);
    if (!cur) return err(404, 'ありません');
    if (cur.builtin) return err(400, '最初からあるグループは消せません（権限を外すことはできます）');
    if (cur.perms.includes('admin') && !user.owner) return err(403, 'オーナーだけです');
    const n = (await env.DB.prepare('SELECT COUNT(*) AS n FROM member_groups WHERE group_id=?').bind(cur.id).first()).n;
    if (n) return err(400, `このグループには ${n} 人います。先に外してください`);
    await env.DB.prepare('DELETE FROM perm_groups WHERE id=?').bind(cur.id).run();
    await audit(`group:${cur.id}`, 'group.delete', { name: cur.name, perms: cur.perms }, null);
    return json({ ok: true });
  }
  return err(404, 'not found');
}

// 会場ブリッジ（ATEM/Companion）。共有トークンで認証
async function bridge(req, env, url) {
  const auth = req.headers.get('Authorization') || '';
  if (!env.BRIDGE_TOKEN || auth !== `Bearer ${env.BRIDGE_TOKEN}`) return err(401, 'unauthorized');
  const seg = url.pathname.split('/').filter(Boolean); // api bridge op dayId
  const op = seg[2];
  const dayId = seg[3];
  if (!dayId) return err(400, 'dayId required');
  const stub = liveStub(env, dayId);
  const fwd = (path, init = {}) => stub.fetch(`https://live/${path}`, { ...init, headers: { 'x-quez-actor': 'bridge', ...(init.headers || {}) } });

  if (op === 'events' && req.method === 'POST') {
    // まとめて受け取り、送信IDで重複を除いて保存
    const b = await req.json().catch(() => ({}));
    // GO は /command（BRIDGE_ALLOW_GO の門）を通すこと。記録の口から GO を混ぜさせない
    const evs = (Array.isArray(b.events) ? b.events : []).slice(0, 500).filter((e) => e && !/^go\b/i.test(String(e.type || '')));
    const st = evs.filter((e) => e && e.id && Number.isFinite(e.at_ms) && e.type).map((e) =>
      env.DB.prepare('INSERT OR IGNORE INTO live_events (id,day_id,at_ms,source,type,row_id,payload) VALUES (?,?,?,?,?,?,?)')
        .bind(String(e.id).slice(0, 80), dayId, e.at_ms, String(e.source || 'bridge').slice(0, 40), String(e.type).slice(0, 60), e.row_id || null, e.payload ? JSON.stringify(e.payload).slice(0, 4000) : null));
    for (let i = 0; i < st.length; i += 80) await env.DB.batch(st.slice(i, i + 80));
    return json({ ok: true, accepted: evs.map((e) => e.id) });
  }
  if (op === 'state' && req.method === 'GET') {
    const st = await (await fwd('state')).json();
    const rows = await rowsOf(env, dayId);
    const teams = Object.fromEntries((await env.DB.prepare('SELECT key,name FROM teams').all()).results.map((t) => [t.key, t.name]));
    const fin = (await env.DB.prepare('SELECT * FROM finalists WHERE day_id=?').bind(dayId).all()).results;
    const day = await env.DB.prepare('SELECT * FROM days WHERE id=?').bind(dayId).first();
    const nameOf = (r) => {
      if (!r) return '';
      if (r.team_key && teams[r.team_key]) return teams[r.team_key];
      if (r.kind === 'finalist') {
        const f = fin.find((x) => x.slot_group === r.slot_group && x.slot_index === r.slot_index);
        if (f?.team_key && teams[f.team_key]) return teams[f.team_key];
      }
      return r.title;
    };
    return json({
      state: st.state, serverNow: Date.now(), dayStart: day?.start_time,
      rows: rows.map((r) => ({ id: r.id, title: nameOf(r), duration_min: r.duration_min, fixed_start: r.fixed_start, absorb: r.absorb, min_duration: r.min_duration })),
    });
  }
  if (op === 'command' && req.method === 'POST') {
    // Stream Deck のボタン: next（次へGO）/ standby / mark（マーカー）/ delay（遅れ±分を記録）
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || `b_${randomToken(8)}`).slice(0, 80);
    const at = Number.isFinite(b.at_ms) ? b.at_ms : Date.now();
    if (b.action === 'next') {
      if (env.BRIDGE_ALLOW_GO !== '1') return err(403, 'ブリッジからのGOは無効です（BRIDGE_ALLOW_GO）');
      const st = await (await fwd('state')).json();
      const rowId = await nextRowId(env, dayId, st.state, 1);
      if (!rowId) return err(400, '次の行がありません');
      const fromRowId = st.state.order.length ? st.state.order[st.state.order.length - 1] : null;
      const r = await fwd('go', { method: 'POST', body: JSON.stringify({ rowId, at, id, fromRowId }) });
      if (!r.ok) return r;
      await liveLog(env, dayId, { id, at_ms: at, source: 'bridge-companion', type: 'go', row_id: rowId, payload: { button: b.button || null } });
      return r;
    }
    await liveLog(env, dayId, { id, at_ms: at, source: 'bridge-companion', type: `button:${String(b.action || 'mark').slice(0, 30)}`, payload: { value: b.value ?? null, button: b.button || null } });
    return json({ ok: true });
  }
  return err(404, 'not found');
}

// メール通知のまとめ送信（cron）。EYEZと同じ Apps Script 中継に送る想定
async function digest(env) {
  if (!env.MAIL_WEBHOOK_URL || !env.MAIL_WEBHOOK_SECRET) return;
  const prefs = (await env.DB.prepare('SELECT p.* FROM notif_prefs p JOIN members m ON m.email=p.email WHERE m.active=1').all()).results;
  const t = Date.now();
  for (const p of prefs) {
    const kinds = JSON.parse(p.kinds || '[]');
    const items = (await env.DB.prepare('SELECT * FROM notifications WHERE id>? ORDER BY id LIMIT 200').bind(p.last_mailed_id).all()).results
      .filter((n) => kinds.includes(n.kind) && n.actor !== p.email);
    if (!items.length) continue;
    const oldest = Date.parse(items[0].at);
    if (t - oldest < p.digest_min * 60_000) continue; // まだまとめ待ち
    const res = await fetch(env.MAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        secret: env.MAIL_WEBHOOK_SECRET, messageType: 'quez_digest', to: p.email,
        subject: `【QUEZ】更新 ${items.length}件`,
        body: items.map((n) => `・${n.title}${n.body ? `\n  ${n.body}` : ''}`).join('\n'),
        eventId: `quez:${p.email}:${items[items.length - 1].id}`,
      }),
    }).catch(() => null);
    if (res && res.ok) await env.DB.prepare('UPDATE notif_prefs SET last_mailed_id=? WHERE email=?').bind(items[items.length - 1].id, p.email).run();
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // 開発時だけ: D1の読み書き行数を数えて応答ヘッダに出す（無料枠の負荷見積もり用）
    if (env.DEV_LOGIN === '1' && isLocal(url) && env.DB) {
      const meter = { r: 0, w: 0 };
      env = { ...env, DB: meterDb(env.DB, meter) };
      const res = await this.fetch2(req, env, url);
      if (res.status === 101) return res;
      const out = new Response(res.body, res);
      out.headers.set('x-quez-rows-read', String(meter.r));
      out.headers.set('x-quez-rows-written', String(meter.w));
      return out;
    }
    return this.fetch2(req, env, url);
  },
  async fetch2(req, env, url) {
    try {
      if (!env.SESSION_SECRET) return err(500, 'SESSION_SECRET が未設定です');
      const a = await handleAuth(req, env, url);
      if (a) return secureHeaders(a);
      if (url.pathname === '/api/config') {
        return json({ googleClientId: env.GOOGLE_CLIENT_ID || '', devLogin: env.DEV_LOGIN === '1' && isLocal(url), version: env.APP_VERSION });
      }
      if (url.pathname === '/api/time') return json({ serverNow: Date.now() });
      if (url.pathname.startsWith('/api/bridge/')) return secureHeaders(await bridge(req, env, url));
      if (url.pathname.startsWith('/api/')) {
        const user = await currentUser(req, env);
        if (!user) return err(401, 'ログインが必要です');
        const res = await api(req, env, url, user);
        return res.status === 101 ? res : secureHeaders(res);
      }
      // 画面のファイル（データは含まない）
      return secureHeaders(await env.ASSETS.fetch(req));
    } catch (e) {
      console.error(e);
      return err(500, 'サーバでエラーが起きました');
    }
  },
  async scheduled(_ev, env) {
    await digest(env);
  },
};

function meterDb(db, m) {
  const add = (meta) => { if (meta) { m.r += meta.rows_read || 0; m.w += meta.rows_written || 0; } };
  const wrap = (st) => new Proxy(st, {
    get(t, k) {
      if (k === 'bind') return (...a) => wrap(t.bind(...a));
      if (k === 'all' || k === 'run') return async () => { const r = await t[k](); add(r.meta); return r; };
      if (k === 'first') return async (col) => { const r = await t.all(); add(r.meta); const row = r.results[0] ?? null; return col ? (row ? row[col] : null) : row; };
      const v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  return new Proxy(db, {
    get(t, k) {
      if (k === 'prepare') return (q) => wrap(t.prepare(q));
      if (k === 'batch') return async (sts) => { const rs = await t.batch(sts.map((x) => x.__raw || x)); rs.forEach((r) => add(r.meta)); return rs; };
      const v = t[k]; return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

// テスト用に公開
export const _internal = { compute, fmt };
