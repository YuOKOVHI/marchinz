// MarchinZ QUEZ — 認証と権限
// EYEZ と同じ考え方: 本人確認（Googleの検証済みメール）→ サーバで許可リスト(members)を照会 → 役割で分ける。
// 入力されたメールだけでは認証しない。許可の取り消しは毎リクエスト照会するので既存セッションにも効く。

const enc = new TextEncoder();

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
// user.perms は perms.js の key の配列（グループ＋個別の合計）。オーナーは全部。限定リンク(guest)は自分の列を見るだけ。
export function can(user, action, target = {}) {
  if (!user) return false;
  if (user.role === 'guest') {
    if (action === 'read:dept') return user.scope === target.dept || target.dept === 'TIME';
    return false;
  }
  const has = (k) => user.owner || (user.perms || []).includes(k);
  switch (action) {
    case 'read:all':
    case 'read:mc':
    case 'read:dept':
      return has('view');
    case 'edit:cell':
      return has(`cell:${target.dept}`);
    case 'mc:draft':
      return has('cell:MC');
    case 'mc:approve':
      return has('mc:approve');
    case 'edit:rows':
      return has('rows');
    case 'edit:teams':
      return has('teams');
    case 'edit:finalists':
      return has('finalists');
    case 'edit:vision':
      return has('vision');
    case 'live:go':
      return has('live:go');
    case 'live:status':
      return target.key === 'vision' ? has('vision') : has(`status:${target.key}`);
    case 'upload':
      return has('upload');
    case 'admin':
      return has('admin');
    default:
      return false;
  }
}
