"""取り込み済みの台本JSONに、司会原稿の型・テンプレ・ショウタイトル/説明のサンプルを当て直す

  python3 tools/refresh_mc.py seed/private/yokohama2026_v3.json seed/private/mc_templates.json -o seed/private/yokohama2026_v4.json

- 団体名はタイムテーブルのまま（{{team.name}} で差し込む）
- ショウタイトル・説明は、空の団体にだけ「（サンプル）」付きの仮の文を入れる（取り込み側も、DBに値がある団体は上書きしない）
"""
import argparse
import json
import sys

sys.path.insert(0, __file__.rsplit('/', 1)[0])
from mc_apply import apply_templates, build_snippets  # noqa: E402


def sample_show(t):
    n = t.get('members')
    who = f'{n}名' if n else '（人数）名'
    return ('（サンプル）ショウタイトル',
            f'（サンプル）皆さん、こんにちは。{t["name"]}です。私たちは{who}で活動しています。'
            '今回のショーのテーマは「（テーマ）」です。（ショーの見どころ・込めた思い）。'
            'どうぞ最後までお楽しみください。【団体から届いた紹介文に差し替える】')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('bundle')
    ap.add_argument('mc')
    ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    b = json.load(open(a.bundle, encoding='utf-8'))
    conf = json.load(open(a.mc, encoding='utf-8'))
    old_vision = b.get('vision', [])
    b['vision'] = []
    apply_templates(b, conf)
    seen = {v['id'] for v in b['vision']}
    b['vision'] += [v for v in old_vision if v['id'] not in seen]
    b['snippets'] = build_snippets(conf)
    n = 0
    for t in b['teams']:
        if not t.get('showTitle') and not t.get('showDesc'):
            t['showTitle'], t['showDesc'] = sample_show(t)
            n += 1
    b['source'] = (b.get('source') or '') + ' + 司会原稿v1（2025予選の字幕から型）'
    json.dump(b, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    rows = sum(len(d['rows']) for d in b['days'])
    mc = sum(1 for d in b['days'] for r in d['rows'] if r.get('mc'))
    print(f'{rows}行 / 原稿{mc} / テンプレ{len(b["snippets"])} / サンプル文{n}団体 → {a.out}')


if __name__ == '__main__':
    main()
