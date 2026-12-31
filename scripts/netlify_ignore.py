#!/usr/bin/env python3
"""Netlify ignore: 0=更新データだけなので公開不要、1=通常ビルド。"""
from __future__ import annotations

import fnmatch
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
DATA_FILES = {
    'data.json', 'data.inline.js', 'fetch_meta.json', 'digest.inline.js',
    'marchinz-notes.inline.js', 'youtube-list/YouTubeリスト.csv',
    'youtube-list/youtube-list.inline.js', 'pov_ledger.json',
    'pov_channel_watchlist.txt', 'pov_channel_cursors.json',
    'schedule/events.json',
}
CACHE_KEY = re.compile(rb'(data\.inline\.js\?v=)data-[0-9a-f]{12}(?=["\'])')


def git(*args: str) -> bytes:
    return subprocess.check_output(['git', *args], cwd=ROOT, stderr=subprocess.DEVNULL)


def main() -> int:
    try:
        base = os.environ.get('CACHED_COMMIT_REF', '')
        head = os.environ.get('COMMIT_REF', '')
        if not base or not head:
            raise ValueError('比較するコミットが未設定')
        # Git引数として渡すのは検証済みのcommit hashだけにする。
        base = git('rev-parse', '--verify', '--end-of-options', base + '^{commit}').decode().strip()
        head = git('rev-parse', '--verify', '--end-of-options', head + '^{commit}').decode().strip()
        # ビルドのキャッシュが無いと、Netlify は両方に同じコミットを渡す。そのまま比べると必ず「差分なし」になり、
        # 本体の変更まで公開されない(2027-01-01: v2.50.0 の公開がこれで止まった)。1つ前のコミットと比べる。
        # 1つ前が取れない時は例外になり、通常ビルドへ進む
        if base == head:
            base = git('rev-parse', '--verify', '--end-of-options', head + '^1').decode().strip()
        fields = git('diff', '--name-status', '-z', '--no-renames', base, head).split(b'\0')
        for index in range(0, len(fields) - 1, 2):
            status, name = fields[index:index + 2]
            name = name.decode('utf-8')
            # 新設/削除も通常ビルドへ。消えた供給ファイルを見逃さない。
            if status != b'M':
                print(f'BUILD: {name} ({status.decode()})')
                return 1
            if name in DATA_FILES or fnmatch.fnmatchcase(name, '大会動画リスト_*.csv'):
                continue
            if name in ('index.html', 'app.js'):
                old = git('show', base + ':' + name)
                new = git('show', head + ':' + name)
                old_normal, old_count = CACHE_KEY.subn(rb'\1<CACHE_KEY>', old)
                new_normal, new_count = CACHE_KEY.subn(rb'\1<CACHE_KEY>', new)
                if old_count == new_count == 1 and old_normal == new_normal:
                    continue
            print(f'BUILD: {name}')
            return 1
        print('SKIP: 自動取得データ・巡回記録・データキャッシュキーのみ')
        return 0
    except (ValueError, UnicodeError, subprocess.CalledProcessError) as error:
        print(f'BUILD: 比較不能のため通常ビルド ({type(error).__name__})')
        return 1


if __name__ == '__main__':
    sys.exit(main())
