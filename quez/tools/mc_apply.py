"""司会原稿の型（mc_templates.json）を、取り込んだ行に当てはめる

mc_templates.json の形:
{
  "templates": { "<型の名前>": { "mc": "原稿（{{team.name}} などの差し込み可）", "cells": {"LX": "...", "VIS": "..."} } },
  "rules": [ { "match": {"kind": "team", "cat1": "エキシビジョン", "title": "正規表現"}, "use": "<型の名前>" } ]
}
rules は上から順に見て、最初に合ったものを使う。
"""
import re


def _match(rule, row, team):
    m = rule.get('match', {})
    if 'kind' in m and row.get('kind') != m['kind']:
        return False
    if 'title' in m and not re.search(m['title'], row.get('title') or ''):
        return False
    if 'cat1' in m:
        cat1 = (team or {}).get('cat1') or row.get('slotGroup') or ''
        if not re.search(m['cat1'], cat1):
            return False
    if 'first_of_kind' in m:
        if bool(row.get('_first_of_kind')) != bool(m['first_of_kind']):
            return False
    return True


def apply_templates(bundle, conf):
    teams = {t['key']: t for t in bundle.get('teams', [])}
    tpl = conf.get('templates', {})
    rules = conf.get('rules', [])
    for d in bundle['days']:
        seen = set()
        for r in d['rows']:
            # その日の最初の団体（予選のトップバッター／決勝のトップ）
            r['_first_of_kind'] = r.get('kind') in ('team', 'finalist') and r.get('kind') not in seen
            seen.add(r.get('kind'))
            team = teams.get(r.get('teamKey'))
            for rule in rules:
                if _match(rule, r, team):
                    t = tpl.get(rule['use'])
                    if t:
                        if t.get('mc'):
                            r['mc'] = t['mc']
                        if t.get('cells'):
                            r['cells'] = dict(t['cells'])
                        if t.get('vision'):
                            # 送出表の仮の枠（画像は Penpot で作成／過去アーカイブのスクショを後で差す）
                            bundle.setdefault('vision', [])
                            for k, v in enumerate(t['vision'], 1):
                                bundle['vision'].append({'id': f"v-{r['id']}-{k}", 'rowId': r['id'], 'sort': k,
                                                         'kind': v.get('kind', 'graphic'), 'label': v['label'],
                                                         'imageRef': v.get('imageRef'), 'note': v.get('note')})
                        r['mcTemplate'] = rule['use']
                    break
            r.pop('_first_of_kind', None)
    return bundle


# 型の名前（プルダウンに出す日本語名）
TEMPLATE_LABELS = {
    'doors': '開場・客入れ', 'opening': '開演・撮影案内・ジャッジ紹介', 'team_first': '団体（1団体目）', 'team': '団体（2団体目以降）',
    'presentation': '発表会の団体', 'exhibition': 'エキシビジョン', 'guest': 'ゲスト', 'finalist_first': '決勝（1団体目）',
    'finalist': '決勝（2団体目以降）', 'break': '休憩', 'prelim_result': '予選結果発表', 'seat_change': '客席入れ替え',
    'final_open': '決勝ラウンド開場', 'retreat': 'リトリート・表彰式', 'floor': 'フロア交流タイム', 'winners': 'ウイナーズショウ', 'closing': '終演',
}
# 部門の列で使う短い言葉（ボタン）。キュー番号の書き方に合わせる
DEPT_PHRASES = {
    'LX': ['スタンバイ', 'GO', '客電UP', '客電DOWN', 'フロア全明', '暗転'],
    'SQ': ['スタンバイ', 'GO', '司会マイクON', '司会マイクOFF', 'BGM IN', 'BGM OUT'],
    'VIS': ['スタンバイ', 'GO', '団体名テロップ「{{team.name}}」', 'ショウタイトル「{{team.show_title}}」', 'カメラ'],
    'STR': ['目次：{{team.name}}', '休憩画面', '配信開始', '配信終了'],
    'FLOOR': ['待機2へ', 'フロア入場', '退場', '次団体を待機2へ'],
    'FOH': ['客席扉オープン', '客席扉クローズ', '客出し'],
}


def build_snippets(conf):
    """mc_templates.json から、画面のテンプレ（プルダウン・ボタン）を作る。id は固定（取り込み直しても重ならない）"""
    out = []
    tpl = conf.get('templates', {})
    for i, (name, t) in enumerate(tpl.items(), 1):
        label = TEMPLATE_LABELS.get(name, name)
        if t.get('mc'):
            out.append({'id': f'imp-script-{name}', 'scope': 'SCRIPT', 'kind': 'block', 'label': label, 'body': t['mc'], 'sort': i})
        for dept, text in (t.get('cells') or {}).items():
            out.append({'id': f'imp-{dept}-{name}', 'scope': dept, 'kind': 'block', 'label': label, 'body': text, 'sort': i})
    for k, x in enumerate(conf.get('snippets_extra', []), 1):
        out.append({'id': f'imp-x-{k}', 'scope': x['scope'], 'kind': x.get('kind', 'block'), 'label': x['label'], 'body': x['body'], 'sort': 100 + k})
    for dept, words in DEPT_PHRASES.items():
        for k, w in enumerate(words, 1):
            out.append({'id': f'imp-{dept}-p{k}', 'scope': dept, 'kind': 'phrase', 'label': w.replace('{{team.name}}', '団体名').replace('{{team.show_title}}', 'ショウ'), 'body': w, 'sort': 200 + k})
    return out
