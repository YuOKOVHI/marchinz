// MarchinZ QUEZ — 認証と権限
// EYEZ と同じ考え方: 本人確認（Googleの検証済みメール）→ サーバで許可リスト(members)を照会 → 役割で分ける。
// 入力されたメールだけでは認証しない。許可の取り消しは毎リクエスト照会するので既存セッションにも効く。

const enc = new TextEncoder();

export const ROLES = ['director', 'dept', 'approver', 'mc', 'viewer'];
export const DEPT_KEYS = ['MC', 'LX', 'SQ', 'VIS', 'STR', 'FLOOR', 'FOH', 'NOTE'];

export function normEmail(e) {
  return String(e || '').trim().toLowerCase();
}

function b64url(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function sha256hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 24) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

// セッションcookie: base64url(JSON).署名
export async function signSession(payload, secret) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${b64url(sig)}`;
}

export async function verifySession(token, secret) {
  if (!token || !secret) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64urlDecode(sig), enc.encode(body));
  if (!ok) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

export function getCookie(req, name) {
  const c = req.headers.get('Cookie') || '';
  for (const part of c.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

export function sessionCookie(value, maxAgeSec, secure = true) {
  return `quez_s=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
}

// Google ID トークン（Google Identity Services の credential）の検証
let jwksCache = { at: 0, keys: null };
async function googleKeys() {
  if (jwksCache.keys && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!r.ok) throw new Error('jwks fetch failed');
  const j = await r.json();
  jwksCache = { at: Date.now(), keys: j.keys };
  return j.keys;
}

export async function verifyGoogleIdToken(idToken, clientId) {
  const [h, p, s] = String(idToken || '').split('.');
  if (!h || !p || !s || !clientId) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h)));
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
  const jwk = (await googleKeys()).find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== 'RS256') return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(s), enc.encode(`${h}.${p}`));
  if (!ok) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss)) return null;
  if (payload.aud !== clientId) return null;
  if (!payload.exp || payload.exp * 1000 < Date.now()) return null;
  if (!payload.email || payload.email_verified !== true) return null;
  return { sub: payload.sub, email: normEmail(payload.email), name: payload.name || '' };
}

// 権限の判定（サーバ側の唯一の窓口）
export function can(user, action, target = {}) {
  if (!user) return false;
  const r = user.role;
  switch (action) {
    case 'read:all':
      return ['director', 'dept', 'approver', 'mc', 'viewer'].includes(r);
    case 'read:dept':
      if (r === 'guest') return user.scope === target.dept || target.dept === 'TIME';
      return can(user, 'read:all');
    case 'edit:cell':
      if (r === 'director') return true;
      return r === 'dept' && user.dept === target.dept;
    case 'edit:rows':
    case 'edit:teams':
    case 'edit:finalists':
    case 'admin':
    case 'live:go':
      return r === 'director';
    case 'mc:draft':
      return r === 'director' || (r === 'dept' && user.dept === 'MC');
    case 'mc:approve':
      return r === 'director' || r === 'approver';
    case 'read:mc':
      return ['director', 'dept', 'approver', 'mc', 'viewer'].includes(r);
    case 'live:status':
      // 配信状況は配信担当、客入りは客席担当も更新できる
      if (r === 'director') return true;
      if (r !== 'dept') return false;
      return (target.key === 'stream' && user.dept === 'STR') || (target.key === 'audience' && user.dept === 'FOH') || (target.key === 'vision' && user.dept === 'VIS');
    default:
      return false;
  }
}
