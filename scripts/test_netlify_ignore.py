#!/usr/bin/env python3
"""Netlifyに設定したignoreコマンドを実Git差分で検証する。"""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
POLICY = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / 'scripts/netlify_ignore.py'
COMMAND = json.loads(next(line.split('=', 1)[1].strip() for line in
                         (ROOT / 'netlify.toml').read_text().splitlines()
                         if line.strip().startswith('ignore =')))
SEED = {
    'index.html': '<html data-mz-version="2.48.0"><script src="data.inline.js?v=data-111111111111"></script></html>',
    'app.js': 'const data = "data.inline.js?v=data-111111111111";\nconst code = 1;',
    'site-nav.js': 'const channels = [];',
    'youtube-list/youtube-channel-mylist.js': 'const mylist = [];',
    'youtube-list/YouTubeリスト.csv': 'seed',
    'youtube-list/youtube-list.inline.js': 'window.__YOUTUBE_LIST_ROWS = [];',
    'data.json': '{}', 'data.inline.js': 'window.__MARCHINZ_DATA = {};',
    'marchinz-notes.inline.js': 'window.__MARCHINZ_NOTES = [];',
    'digest.inline.js': 'window.__MARCHINZ_DIGEST = {};',
    'fetch_meta.json': '{}', 'pov_channel_cursors.json': '{}',
    'pov_ledger.json': '{}', 'pov_channel_watchlist.txt': 'seed',
    '大会動画リスト_POV.csv': 'seed', 'styles.css': 'body {}',
    'schedule/events.json': '{}',
    'netlify.toml': (ROOT / 'netlify.toml').read_text(),
    '.github/workflows/media-update-check.yml': (ROOT / '.github/workflows/media-update-check.yml').read_text(),
}


class IgnoreCommandTests(unittest.TestCase):
    def run_case(self, changes, expected, missing_refs=False, bad_ref=False, same_ref=False):
        with tempfile.TemporaryDirectory(prefix='mz-ignore-test-') as directory:
            root = Path(directory)
            def git(*args):
                return subprocess.check_output(['git', *args], cwd=root, stderr=subprocess.DEVNULL).decode().strip()
            for name, content in SEED.items():
                p = root / name; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(content)
            (root / 'scripts').mkdir()
            shutil.copyfile(POLICY, root / 'scripts/netlify_ignore.py')
            git('init', '-q'); git('config', 'user.name', 'Regression test'); git('config', 'user.email', 'test@example.invalid')
            git('add', '.'); git('commit', '-qm', 'baseline'); base = git('rev-parse', 'HEAD')
            for name, value in changes.items():
                p = root / name
                if value is None: p.unlink()
                else: p.parent.mkdir(parents=True, exist_ok=True); p.write_text(value)
            git('add', '.'); git('commit', '--allow-empty', '-qm', 'update'); head = git('rev-parse', 'HEAD')
            env = {k: v for k, v in os.environ.items() if k not in ('CACHED_COMMIT_REF', 'COMMIT_REF')}
            if not missing_refs: env.update(CACHED_COMMIT_REF='invalid-ref' if bad_ref else head if same_ref else base, COMMIT_REF=head)
            result = subprocess.run(COMMAND, shell=True, cwd=root, env=env, text=True, capture_output=True)
            self.assertEqual(result.returncode, expected, result.stdout + result.stderr)

    def test_skip_cursor_only(self): self.run_case({'pov_channel_cursors.json': '{"checked":"today"}'}, 0)
    def test_build_code_without_cache(self): self.run_case({'styles.css': 'body {color:red}'}, 1, same_ref=True)
    def test_skip_data_without_cache(self): self.run_case({'data.json': '{"new":1}'}, 0, same_ref=True)
    def test_skip_schedule_only(self): self.run_case({'schedule/events.json': '{"events":[1]}'}, 0)
    def test_build_schedule_with_page(self): self.run_case({'schedule/events.json': '{"events":[1]}', 'styles.css': 'body{color:red}'}, 1)
    def test_skip_no_diff(self): self.run_case({}, 0)
    def test_skip_pov_data_and_keys(self):
        self.run_case({'大会動画リスト_POV.csv': 'new video', 'data.json': '{"new":1}',
                      'data.inline.js': 'new payload', 'pov_ledger.json': 'new ledger',
                      **{n: SEED[n].replace('111111111111', '222222222222') for n in ('index.html', 'app.js')}}, 0)
    def test_skip_youtube_feed(self):
        self.run_case({'youtube-list/YouTubeリスト.csv': 'new counts',
                      'youtube-list/youtube-list.inline.js': 'new feed'}, 0)
    def test_skip_youtube_regeneration_keys(self):
        self.run_case({'data.json': 'new timestamp', 'data.inline.js': 'new timestamp',
                      'youtube-list/youtube-list.inline.js': 'new feed',
                      **{n: SEED[n].replace('111111111111', 'abcdef012345') for n in ('index.html', 'app.js')}}, 0)
    def test_skip_note_digest_and_metadata(self):
        self.run_case({n: 'new data' for n in ('marchinz-notes.inline.js', 'digest.inline.js', 'fetch_meta.json')}, 0)
    def test_skip_watchlist_only(self): self.run_case({'pov_channel_watchlist.txt': 'updated'}, 0)
    def test_build_app_logic_even_with_cache_key(self):
        self.run_case({'app.js': SEED['app.js'].replace('111111111111', '222222222222').replace('code = 1', 'code = 2')}, 1)
    def test_build_media_cover_and_issue_content(self):
        self.run_case({'index.html': SEED['index.html'] + '<article>New magazine cover</article>'}, 1)
    def test_build_channel_roster(self): self.run_case({'site-nav.js': 'const channels = ["new channel"];'}, 1)
    def test_build_youtube_ui(self): self.run_case({'youtube-list/youtube-channel-mylist.js': 'new UI code'}, 1)
    def test_build_style_with_feed(self): self.run_case({'styles.css': 'body {color:red}', 'digest.inline.js': 'new data'}, 1)
    def test_build_version_change(self): self.run_case({'index.html': SEED['index.html'].replace('2.48.0', '2.49.0')}, 1)
    def test_build_media_checker_change(self):
        self.run_case({'.github/workflows/media-update-check.yml': SEED['.github/workflows/media-update-check.yml'] + '\n# updated logic\n'}, 1)
    def test_build_deleted_feed(self): self.run_case({'data.inline.js': None}, 1)
    def test_build_new_file(self): self.run_case({'unknown.py': 'new feature'}, 1)
    def test_build_renamed_file(self): self.run_case({'app.js': None, 'renamed.js': SEED['app.js']}, 1)
    def test_build_on_missing_refs(self): self.run_case({}, 1, missing_refs=True)
    def test_build_on_bad_ref(self): self.run_case({}, 1, bad_ref=True)
    def test_build_changed_script_url(self):
        self.run_case({'index.html': SEED['index.html'].replace('data.inline.js?', 'different.inline.js?')}, 1)


if __name__ == '__main__':
    unittest.main(argv=[sys.argv[0]])
