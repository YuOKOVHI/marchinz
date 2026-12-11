#!/usr/bin/env python3
"""マーチング祭のタイムテーブルPDF → QUEZの取り込みデータ(JSON)

使い方:
  python3 -I tools/import_timetable.py タイムテーブル.pdf --event-id yokohama-final-2026 \
      --title "2026マーチング祭 横浜FINAL" --venue 横浜BUNTAI \
      --dates 2027-01-09,2027-01-10,2027-01-11 \
      --fixes fixes.json --mc mc_templates.json -o seed/private/bundle.json

- PDFは1ページ=1日。表の列: no. / category1 / category2 / team / 人数 / タイム / 半出入エリア /
  トラック / バス / チェックイン / 積み下ろし / 待機1 / 待機2 / 開始 / 終了 / 備考
- 番号の無い行は進行の行（開場・休憩など）。「タイム」列が尺（分）。
- 文字が重なって崩れた行は fixes.json で直す（取り込み時に警告を出す）。
- 出力に団体名などを含むため、公開リポジトリには置かない（seed/private/ は .gitignore 済み）。
"""
import argparse
import hashlib
import json
import re
import sys
import unicodedata

import pdfplumber


def nfkc(s):
    return unicodedata.normalize('NFKC', s or '').replace('\n', ' ').strip()


def hm_to_min(s):
    m = re.match(r'^(\d{1,2}):(\d{2})$', s or '')
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


# 進行の行の既定（仮）。吸収枠=遅れを吸う休憩など。下限は分
SEGMENT_RULES = [
    (r'開場\s*客入り', dict(fixed=True)),
    (r'決勝ラウンド\s*開場', dict(fixed=True)),
    (r'^休憩・予選結果発表', dict(absorb=True, min=10)),
    (r'^客席入替', dict(absorb=True, min=20)),
    (r'^休憩', dict(absorb=True, min=5)),
]


def segment_props(title, duration):
    for pat, props in SEGMENT_RULES:
        if re.search(pat, title):
            out = dict(props)
            if 'min' in out:
                out['min'] = min(out['min'], duration)
            return out
    return {}


def parse(pdf_path, dates, fixes):
    days = []
    teams = []
    warnings = []
    with pdfplumber.open(pdf_path) as pdf:
        for pi, page in enumerate(pdf.pages):
            date = dates[pi] if pi < len(dates) else f'day{pi + 1}'
            md = date[5:].replace('-', '') if len(date) == 10 else date
            text = nfkc(page.extract_text() or '')
            lm = re.search(r'(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\S+の部)', text)
            label_part = lm.group(4) if lm else ''
            tables = page.extract_tables()
            if not tables:
                warnings.append(f'p{pi + 1}: 表が見つかりません')
                continue
            rows = []
            for raw in tables[0]:
                c = [nfkc(x) for x in raw]
                if len(c) < 16 or c[0] == 'no.' or (not any(c[1:]) and c[0] in ('', '2026')):
                    continue
                if c[0] and not re.match(r'^\d+$', c[0]):
                    # 進行の行（タイトルが no. 列に入る）
                    title = c[0]
                    dur = int(c[5]) if c[5].isdigit() else 0
                    start, end = c[13], c[14]
                    inner = None
                    im = re.search(r'(MC.*?\d{1,2}:\d{2}-?)$', title)
                    if im:
                        inner = im.group(1)
                        title = title[: im.start()].strip(' /')
                    props = segment_props(title, dur)
                    rows.append(dict(
                        kind='break' if title.startswith('休憩') else 'segment',
                        title=title, duration=dur, plannedStart=start, plannedEnd=end,
                        fixedStart=start if props.get('fixed') else None,
                        absorb=bool(props.get('absorb')), minDuration=props.get('min'),
                        innerNote=inner,
                    ))
                    continue
                if not c[0]:
                    continue
                no = int(c[0])
                fx = fixes.get(f'{date}#{no}', {})
                name = fx.get('name', c[3])
                # 団体キーは「日＋団体名」から決める（PDFの番号や並びが変わっても同じ団体に同じキー）
                # 団体名の表記を直すと別の団体扱いになるので、そのときは fixes.json の keyFrom に旧名を書く
                key = f"{md}-{stable_id(fx.get('keyFrom', name))}"
                members = fx.get('members', c[4])
                perf = fx.get('perf', c[5])
                area = fx.get('area', c[6])
                is_slot = name.startswith('ファイナリスト枠')
                if not str(perf).isdigit() or (members and not str(members).isdigit()):
                    warnings.append(f'{date} no.{no}: 人数/タイムが読めません（{name} / {members} / {perf}）→ fixes.json で直してください')
                elif not members and not is_slot:
                    warnings.append(f'{date} no.{no}: 人数が空欄です（元のPDFも空欄）: {name}')
                note = c[15]
                logistics = dict(checkin=c[9], unload=c[10], wait1=c[11], wait2=c[12])
                is_finalist = name.startswith('ファイナリスト枠')
                row = dict(
                    no=str(no), duration=int(perf) if str(perf).isdigit() else 0,
                    plannedStart=c[13], plannedEnd=c[14], note=note or None,
                    logistics=logistics if any(logistics.values()) else None,
                )
                if is_finalist:
                    sm = re.search(r'(\d+)', name)
                    row.update(kind='finalist', title=f'{c[1]} {name}', slotGroup=c[1], slotIndex=int(sm.group(1)) if sm else no)
                else:
                    row.update(kind='team', title=name, teamKey=key)
                    teams.append(dict(
                        key=key, dayId=f'd{pi + 1}', name=name,
                        members=int(members) if str(members).isdigit() else None,
                        perfMin=int(perf) if str(perf).isdigit() else None,
                        area=area or None, truck=c[7] or None, bus=c[8] or None,
                        cat1=c[1] or None, cat2=c[2] or None, note=note or None,
                        finalistEligible=not re.search(r'予選ラウンドのみ|審査対象外', note or '') and c[1] not in ('エキシビジョン', 'ゲスト'),
                    ))
                rows.append(row)
            # 行ID・並び。IDは「何行目か」ではなく中身から決める
            # （改訂版PDFで行が増減しても、各部門のキュー・原稿・送出表・本番記録が別の行に付かないように）
            seen = {}
            for i, r in enumerate(rows):
                if r['kind'] == 'team':
                    base = f"t-{r['teamKey']}"
                elif r['kind'] == 'finalist':
                    base = f"f-{stable_id(r['slotGroup'])}-{r['slotIndex']}"
                else:
                    base = f"s-{stable_id(r['title'])}"
                seen[base] = seen.get(base, 0) + 1
                r['id'] = f'd{pi + 1}-{base}' + (f'-{seen[base]}' if seen[base] > 1 else '')
                r['sort'] = i + 1
            if rows and not rows[0].get('fixedStart'):
                rows[0]['fixedStart'] = rows[0]['plannedStart']
            days.append(dict(
                id=f'd{pi + 1}', date=date, sort=pi + 1,
                label=f'{int(date[5:7])}/{int(date[8:10])} {label_part}'.strip() if len(date) == 10 else label_part,
                startTime=rows[0]['plannedStart'] if rows else '11:00', rows=rows,
            ))
    return days, teams, warnings


def stable_id(text):
    """表記ゆれ（空白・全角半角）に強い短いID"""
    norm = re.sub(r'\s+', '', nfkc(text or '')).lower()
    return hashlib.sha1(norm.encode('utf-8')).hexdigest()[:8]


def verify_times(days):
    """取り込んだ尺と固定時刻で計算した開始が、PDFの開始と合うかを確かめる（ずれは警告）"""
    out = []
    for d in days:
        cur = hm_to_min(d['startTime'])
        for r in d['rows']:
            fs = hm_to_min(r.get('fixedStart') or '')
            if fs is not None:
                cur = max(cur, fs)
            ps = hm_to_min(r.get('plannedStart') or '')
            if ps is not None and ps != cur:
                out.append(f"{d['id']} {r['title']}: 計算 {cur // 60}:{cur % 60:02d} / PDF {r['plannedStart']}")
                cur = ps  # 以降はPDFに合わせて続ける
            cur += r['duration']
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pdf')
    ap.add_argument('--event-id', required=True)
    ap.add_argument('--title', required=True)
    ap.add_argument('--venue', default='')
    ap.add_argument('--dates', required=True, help='カンマ区切り。PDFのページ順')
    ap.add_argument('--fixes', help='崩れた行の手直し JSON {"2027-01-11#1": {"name":..,"members":21,"perf":11,"area":"A"}}')
    ap.add_argument('--mc', help='司会原稿の型 JSON（mc_templates.json）')
    ap.add_argument('--source', default='')
    ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    fixes = json.load(open(a.fixes, encoding='utf-8')) if a.fixes else {}
    days, teams, warnings = parse(a.pdf, a.dates.split(','), fixes)
    warnings += verify_times(days)
    bundle = dict(source=a.source or a.pdf, event=dict(id=a.event_id, title=a.title, venue=a.venue), days=days, teams=teams)
    if a.mc:
        sys.path.insert(0, __file__.rsplit('/', 1)[0])
        from mc_apply import apply_templates, build_snippets
        conf = json.load(open(a.mc, encoding='utf-8'))
        apply_templates(bundle, conf)
        bundle['snippets'] = build_snippets(conf)
    json.dump(bundle, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    n = sum(len(d['rows']) for d in days)
    print(f'{len(days)}日 / {n}行 / {len(teams)}団体 → {a.out}')
    for w in warnings:
        print('警告:', w)


if __name__ == '__main__':
    main()
