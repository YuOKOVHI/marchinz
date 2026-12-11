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
