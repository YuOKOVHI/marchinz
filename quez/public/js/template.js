// MarchinZ QUEZ — 司会原稿の差し込み（サーバとブラウザで共用）
//
// 書き方: {{team.name}} {{team.kana}} {{team.members}} {{team.song}} {{team.director}} {{team.show_title}} {{team.show_desc}}
//         {{team.cat}} {{next.name}} {{next.kana}} {{day.label}} {{row.start}} {{slot}}
// 値が無いものは【◯◯ 未入力】として目立たせ、missing に名前を返す。

const LABELS = {
  'team.name': '団体名', 'team.kana': '読み仮名', 'team.members': '人数', 'team.song': '曲名',
  'team.director': '指揮者', 'team.cat': '部門', 'team.show_title': 'ショウタイトル', 'team.show_desc': 'ショウの説明', 'next.name': '次の団体', 'next.kana': '次の団体の読み',
  'day.label': '日', 'row.start': '開始時刻', 'row.end': '終了時刻', 'next.start': '次の開始時刻', 'slot': '枠',
};

export const VARS = Object.keys(LABELS).map((k) => ({ key: k, label: LABELS[k] }));

function lookup(ctx, path) {
  let v = ctx;
  for (const p of path.split('.')) {
    if (v == null) return undefined;
    v = v[p];
  }
  return v;
}

/** @returns {{parts:Array<{t:'text'|'var', s:string, name?:string, missing?:boolean}>, text:string, missing:string[]}} */
export function render(src, ctx) {
  const parts = [];
  const missing = [];
  let last = 0;
  const re = /\{\{\s*([a-zA-Z_.]+)\s*\}\}/g;
  let m;
  const text = String(src || '');
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ t: 'text', s: text.slice(last, m.index) });
    const name = m[1];
    const v = lookup(ctx, name);
    if (v == null || v === '') {
      missing.push(name);
      parts.push({ t: 'var', name, s: `【${LABELS[name] || name} 未入力】`, missing: true });
    } else {
      parts.push({ t: 'var', name, s: String(v) });
    }
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ t: 'text', s: text.slice(last) });
  return { parts, text: parts.map((p) => p.s).join(''), missing };
}

export function teamCtx(team, slotLabel) {
  if (!team) return { name: '', kana: '', slot: slotLabel || '' };
  return {
    name: team.name || '',
    kana: team.kana || '',
    members: team.members != null ? String(team.members) : '',
    song: team.song || '',
    director: team.director || '',
    show_title: team.show_title || '',
    show_desc: team.show_desc || '',
    cat: [team.cat1, team.cat2].filter(Boolean).join(' '),
  };
}
