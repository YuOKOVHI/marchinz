// MarchinZ QUEZ — 権限の一覧（サーバとブラウザで共用）
// 人には「グループ」と「個別の権限」を付ける。実際に使える権限はその合計。
// オーナー（OWNER_EMAILS）は全部できる。管理人（admin）を付け外しできるのはオーナーだけ。

export const PERM_SECTIONS = [
  { key: 'see', label: '見る', perms: [
    { key: 'view', label: '台本・原稿を見る', short: '見る' },
  ] },
  { key: 'write', label: '列に書く', perms: [
    { key: 'cell:MC', label: 'MC原稿を書く', short: 'MC原稿', dept: 'MC' },
    { key: 'cell:LX', label: '照明', dept: 'LX' },
    { key: 'cell:SQ', label: '音響', dept: 'SQ' },
    { key: 'cell:VIS', label: '映像・ビジョン', short: '映像', dept: 'VIS' },
    { key: 'cell:STR', label: '配信', dept: 'STR' },
    { key: 'cell:FLOOR', label: 'フロア・舞台', short: 'フロア', dept: 'FLOOR' },
    { key: 'cell:FOH', label: '客入り・客席', short: '客席', dept: 'FOH' },
    { key: 'cell:NOTE', label: '備考', dept: 'NOTE' },
  ] },
  { key: 'plan', label: '進行', perms: [
    { key: 'mc:approve', label: '原稿を承認' },
    { key: 'rows', label: '行・時間を直す', short: '行・時間' },
    { key: 'teams', label: '団体情報' },
    { key: 'finalists', label: 'ファイナリスト', short: 'ファイナル' },
    { key: 'vision', label: '送出表' },
  ] },
  { key: 'live', label: '本番', perms: [
    { key: 'live:go', label: 'GO・リセット' },
    { key: 'status:stream', label: '配信の状況' },
    { key: 'status:audience', label: '客席の状況' },
  ] },
  { key: 'data', label: 'データ', perms: [
    { key: 'upload', label: '取り込み・書き出し（スケジュール更新）', short: '取り込み' },
  ] },
  { key: 'admin', label: '管理', perms: [
    { key: 'admin', label: '管理人（権限を付ける）', short: '管理人' },
  ] },
];

export const PERMS = PERM_SECTIONS.flatMap((s) => s.perms.map((p) => ({ ...p, section: s.key })));
export const PERM_KEYS = PERMS.map((p) => p.key);
export const permLabel = (k) => PERMS.find((p) => p.key === k)?.label || k;

// 人の権限を計算する: グループの権限＋個別の権限（オーナーは全部）
export function effectivePerms({ owner = false, groups = [], extra = [] }) {
  if (owner) return [...PERM_KEYS];
  const set = new Set();
  for (const g of groups) for (const p of g.perms || []) if (PERM_KEYS.includes(p)) set.add(p);
  for (const p of extra || []) if (PERM_KEYS.includes(p)) set.add(p);
  // 何か書ける人・管理できる人は、見ることもできる
  if (set.size) set.add('view');
  return PERM_KEYS.filter((k) => set.has(k));
}

// 権限ごとに「どこから来ているか」（可視化用）
export function permSources({ owner = false, groups = [], extra = [] }) {
  const out = {};
  for (const k of PERM_KEYS) out[k] = [];
  if (owner) for (const k of PERM_KEYS) out[k].push({ type: 'owner' });
  for (const g of groups) for (const p of g.perms || []) if (out[p]) out[p].push({ type: 'group', id: g.id, name: g.name, color: g.color });
  for (const p of extra || []) if (out[p]) out[p].push({ type: 'extra' });
  if (Object.values(out).some((a) => a.length) && !out.view.length) out.view.push({ type: 'implied' });
  return out;
}
