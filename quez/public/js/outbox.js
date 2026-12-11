// MarchinZ QUEZ — 未送信の書き込み（電波が無いときに端末へ貯め、つながったら順に送る）
// IndexedDB に保存するので、画面を閉じても・再読み込みしても消えない。
// 1件 = { id, key, kind, method, path, body, label, email, status, createdAt, updatedAt, current?, error? }
//   key   : 同じもの（同じ行の同じ部門など）への書き込みは1件にまとめる
//   status: pending（送る前）/ conflict（他の人が先に変えた。人が選ぶ）/ failed（権限などで受け付けられない）

const DB = 'quez';
const STORE = 'outbox';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'id' }); };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const st = t.objectStore(STORE);
    let out;
    Promise.resolve(fn(st)).then((v) => { out = v; });
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
const req = (r) => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export async function all() {
  const list = await tx('readonly', (st) => req(st.getAll()));
  return (list || []).sort((a, b) => a.createdAt - b.createdAt);
}
export async function put(e) {
  e.updatedAt = Date.now();
  await tx('readwrite', (st) => req(st.put(e)));
  return e;
}
export async function del(id) {
  await tx('readwrite', (st) => req(st.delete(id)));
}
export async function clear() {
  await tx('readwrite', (st) => req(st.clear()));
}
// 同じ key の「送る前」の書き込みがあれば、本文だけ差し替える（元にした版はそのまま＝衝突を見逃さない）
export async function add(e) {
  const list = await all();
  const prev = list.find((x) => x.key === e.key && x.status === 'pending' && x.email === e.email);
  if (prev) {
    const old = prev.body || {};
    prev.body = { ...e.body };
    if ('version' in old) prev.body.version = old.version;
    if ('base' in old) prev.body.base = old.base;
    prev.label = e.label;
    return put(prev);
  }
  return put({ ...e, id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, status: 'pending', createdAt: Date.now() });
}
