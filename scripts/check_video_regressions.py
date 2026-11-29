#!/usr/bin/env python3
"""日次更新と公開前に、2026大会の保持・配信元判定・古い更新の拒否を検証。"""
from pathlib import Path
import hashlib
import json
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]


def verify(root: Path) -> None:
    payload = json.loads((root / 'data.json').read_text())
    inline = (root / 'data.inline.js').read_text()
    assert json.loads(inline.removeprefix('window.__MARCHINZ_DATA = ')) == payload, 'JSON / inline mismatch'
    assert payload.get('データ生成日時'), 'Data revision missing'
    rows = payload['rows']
    manifest = json.loads((root / 'docs/import_3events_2026-11-28.json').read_text())
    expected_count = 0
    for source in manifest['sources']:
        video_id = parse_qs(urlparse(source['source_url']).query)['v'][0]
        for chapter in source['chapters']:
            expected_count += 1
            matching = [r for r in rows if
                        parse_qs(urlparse(r['URL']).query).get('v') == [video_id]
                        and parse_qs(urlparse(r['URL']).query).get('t') == [str(chapter['start_time']) + 's']]
            assert len(matching) == 1, f'Missing / duplicate performance: {video_id} at {chapter["start_time"]}'
            assert matching[0]['団体ID'] == chapter['org_id'], f'Team link changed: {chapter["team_name"]}'
    key = 'data-' + hashlib.sha256((root / 'data.inline.js').read_bytes()).hexdigest()[:12]
    for name in ('index.html', 'app.js'):
        keys = re.findall(r'data\.inline\.js\?v=([^"\']+)', (root / name).read_text())
        assert keys == [key], f'Stale cache reference: {name}'
    for script in ('test_matsuri_source_filter.cjs', 'test_data_refresh.cjs'):
        subprocess.run(['node', str(root / 'scripts' / script)], check=True)
    print(f'PASS: {expected_count} imported performances and team links; JSON / inline / cache keys match', flush=True)


def main() -> None:
    verify(ROOT)
    # 日次botと同じCSV→派生生成を隔離コピーで実行し、再生成後も消えないことを測る。
    with tempfile.TemporaryDirectory(prefix='marchinz-daily-regression-') as directory:
        copy = Path(directory)
        for name in ('sync_csv_to_json.py', 'fetch_meta.json', 'index.html', 'app.js',
                     'data.json', 'data.inline.js', 'marchinz-data-refresh.js',
                     'docs/import_3events_2026-11-28.json',
                     'scripts/test_matsuri_source_filter.cjs', 'scripts/test_data_refresh.cjs'):
            dest = copy / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / name, dest)
        for csv in ROOT.glob('大会動画リスト_*.csv'):
            shutil.copyfile(csv, copy / csv.name)
        subprocess.run([sys.executable, str(copy / 'sync_csv_to_json.py')], check=True)
        verify(copy)
    print('PASS: daily CSV regeneration preserves all imported performances', flush=True)


if __name__ == '__main__':
    main()
