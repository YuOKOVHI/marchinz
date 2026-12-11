// MarchinZ QUEZ — 時刻計算（サーバとブラウザで共用。依存なし）
//
// 考え方
// - 行は「尺」で前から順につながる。
// - fixed_start を持つ行はアンカー（固定時刻）。前の区間が長すぎると、
//   区間内の「吸収枠」(absorb=1) を後ろから下限 (min_duration) まで縮めて間に合わせる。
//   それでも足りない分はアンカー行に「遅れ」の警告を付け、実際の開始は後ろへずれる。
//   短すぎるときは「空き」の警告を付け、アンカーの時刻まで待つ。
// - 本番中は actuals（行ID→実際の開始分）を渡すと、そこから先を見込みで計算し直す。
//   今の行が尺を超えていれば、終わりは「今」まで伸びる。

export function toMin(hhmm) {
  if (hhmm == null || hhmm === '') return null;
  if (typeof hhmm === 'number') return hhmm;
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm).trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fmt(min, withSec = false) {
  if (min == null || Number.isNaN(min)) return '';
  const neg = min < 0;
  let total = Math.round(Math.abs(min) * (withSec ? 60 : 1));
  let h, m, s;
  if (withSec) {
    h = Math.floor(total / 3600); m = Math.floor((total % 3600) / 60); s = total % 60;
    return `${neg ? '-' : ''}${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  h = Math.floor(total / 60); m = total % 60;
  return `${neg ? '-' : ''}${h}:${String(m).padStart(2, '0')}`;
}

// 残り時間などの「分:秒」表示
export function fmtDur(min) {
  if (min == null || Number.isNaN(min)) return '';
  const neg = min < 0;
  const total = Math.round(Math.abs(min) * 60);
  const m = Math.floor(total / 60), s = total % 60;
  return `${neg ? '-' : ''}${m}:${String(s).padStart(2, '0')}`;
}

/**
 * @param {Array<{id:string,duration_min:number,fixed_start?:string|null,absorb?:number|boolean,min_duration?:number|null}>} rows 並び順どおり
 * @param {{dayStart?:string, actuals?:Record<string,number>, now?:number}} opt
 */
export function compute(rows, opt = {}) {
  const n = rows.length;
  const actuals = opt.actuals || {};
  const now = opt.now;
  const res = rows.map((r) => ({
    id: r.id,
    plannedDur: Number(r.duration_min) || 0,
    dur: Number(r.duration_min) || 0,
    start: null,
    end: null,
    shrunk: 0,
    actual: false,
    warn: [],
  }));
  let lastActual = -1;
  for (let i = 0; i < n; i++) if (actuals[rows[i].id] != null) lastActual = i;

  let cursor = toMin(opt.dayStart) ?? (toMin(rows[0]?.fixed_start) ?? 0);
  let i = 0;
  while (i < n) {
    const r = rows[i];
    const fixed = toMin(r.fixed_start);

    // 本番で既に通った行（今の行まで）
    if (i <= lastActual) {
      const a = actuals[r.id];
      let start;
      if (a != null) {
        if (i > 0 && res[i - 1].start != null) {
          // 飛ばした行などで前の行の開始より早くGOしたときは、前の行を0分にする（マイナスにしない）
          if (a < res[i - 1].start) res[i - 1].start = a;
          res[i - 1].end = a;
          res[i - 1].dur = a - res[i - 1].start;
        }
        start = a;
        res[i].actual = true;
      } else {
        start = fixed != null ? Math.max(fixed, cursor) : cursor;
      }
      if (i === lastActual && r.absorb) {
        // 今の行が遅れ調整枠なら、次の固定時刻に間に合うよう縮める（後ろの調整枠が先に縮む）
        let j = i + 1;
        while (j < n && toMin(rows[j].fixed_start) == null) j++;
        if (j < n) {
          const anchor = toMin(rows[j].fixed_start);
          let after = 0, laterCap = 0;
          for (let k = i + 1; k < j; k++) {
            after += res[k].dur;
            if (rows[k].absorb) laterCap += Math.max(0, res[k].dur - (rows[k].min_duration != null ? Number(rows[k].min_duration) : 0));
          }
          const overflow = start + res[i].dur + after - laterCap - anchor;
          if (overflow > 1e-9) {
            const min = r.min_duration != null ? Number(r.min_duration) : 0;
            const take = Math.min(Math.max(0, res[i].dur - min), overflow);
            res[i].dur -= take;
            res[i].shrunk += take;
          }
        }
      }
      let end = start + res[i].dur;
      if (i === lastActual) res[i].planEnd = end; // 縮めた後の「この行の終わる予定」（残り時間の計算用）
      if (i === lastActual && now != null) end = Math.max(end, now);
      res[i].start = start;
      res[i].end = end;
      res[i].dur = end - start;
      cursor = end;
      i++;
      continue;
    }

    // この行がアンカーなら、ここから区間を始める
    if (fixed != null) {
      if (cursor > fixed + 1e-9) res[i].warn.push({ type: 'late', min: cursor - fixed });
      else if (cursor < fixed - 1e-9 && i > 0) res[i].warn.push({ type: 'gap', min: fixed - cursor });
      cursor = Math.max(fixed, cursor);
    }

    // 区間 = この行から、次のアンカーの手前まで
    let j = i + 1;
    while (j < n && toMin(rows[j].fixed_start) == null) j++;
    if (j < n) {
      const anchor = toMin(rows[j].fixed_start);
      let sum = 0;
      for (let k = i; k < j; k++) sum += res[k].dur;
      let overflow = cursor + sum - anchor;
      if (overflow > 1e-9) {
        for (let k = j - 1; k >= i && overflow > 1e-9; k--) {
          const row = rows[k];
          if (!row.absorb) continue;
          const min = row.min_duration != null ? Number(row.min_duration) : 0;
          const can = Math.max(0, res[k].dur - min);
          const take = Math.min(can, overflow);
          if (take > 0) {
            res[k].dur -= take;
            res[k].shrunk += take;
            overflow -= take;
          }
        }
      }
    }
    for (let k = i; k < j; k++) {
      res[k].start = cursor;
      res[k].end = cursor + res[k].dur;
      cursor = res[k].end;
    }
    i = j;
  }
  return { rows: res, end: cursor };
}

// 本番の状況（今・次・残り・遅れ）
export function liveStatus(rows, opt = {}) {
  const planned = compute(rows, { dayStart: opt.dayStart });
  const live = compute(rows, opt);
  const actuals = opt.actuals || {};
  let cur = -1;
  for (let i = 0; i < rows.length; i++) if (actuals[rows[i].id] != null) cur = i;
  const now = opt.now;
  const out = { planned, live, currentIndex: cur, nextIndex: cur + 1 < rows.length ? cur + 1 : -1 };
  if (cur >= 0) {
    const L = live.rows[cur];
    const P = planned.rows[cur];
    out.delayStart = L.start - P.start;                       // 今の行が何分遅れて始まったか
    out.remaining = now != null ? (L.planEnd ?? (L.start + rows[cur].duration_min)) - now : null; // 残り（マイナス=押している。調整枠は縮めた後の尺）
  } else {
    const first = planned.rows[0];
    out.countdown = now != null && first ? first.start - now : null;
  }
  const lastP = planned.rows[planned.rows.length - 1];
  const lastL = live.rows[live.rows.length - 1];
  out.delayEnd = lastP && lastL ? lastL.end - lastP.end : 0;  // 終演の見込みのずれ
  return out;
}

// 団体の動きの時刻（取り込み時の元の時刻）を、開始時刻の変化に合わせてずらした見込み
export function followLogistics(logistics, originalStart, newStart) {
  if (!logistics) return null;
  const o = toMin(originalStart);
  if (o == null || newStart == null) return null;
  const shift = newStart - o;
  const out = {};
  for (const [k, v] of Object.entries(logistics)) {
    const t = toMin(v);
    out[k] = { original: v || '', follow: t == null ? '' : fmt(t + shift), shift };
  }
  return out;
}

export const DEPTS = [
  { key: 'MC', label: 'MC' },
  { key: 'LX', label: '照明' },
  { key: 'SQ', label: '音響' },
  { key: 'VIS', label: '映像・ビジョン' },
  { key: 'STR', label: '配信' },
  { key: 'FLOOR', label: 'フロア・舞台' },
  { key: 'FOH', label: '客入り・客席' },
  { key: 'NOTE', label: '備考' },
];
