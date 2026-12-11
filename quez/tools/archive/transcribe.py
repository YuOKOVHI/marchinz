#!/usr/bin/env python3
"""過去ライブ音声の文字起こし（提案。優さんの承認後にMacで実行）

- faster-whisper large-v3-turbo（精度優先）。重ければ --model small で下書き。
- 出力: 時刻つきテキスト（.tsv）。司会の話し始め〜終わりを拾い、原稿の型づくりに使う。
- 長い演奏部分は VAD（無音・音楽区間の除外）で飛ばす。
使い方: python3 transcribe.py 音声.m4a [--model large-v3-turbo]
"""
import argparse, pathlib
from faster_whisper import WhisperModel

ap = argparse.ArgumentParser()
ap.add_argument('audio')
ap.add_argument('--model', default='large-v3-turbo')
ap.add_argument('--device', default='auto')
a = ap.parse_args()
m = WhisperModel(a.model, device=a.device, compute_type='int8')
segs, info = m.transcribe(a.audio, language='ja', vad_filter=True,
                          vad_parameters={'min_silence_duration_ms': 800},
                          initial_prompt='マーチング祭 横浜FINAL 司会。団体名、部門、人数、演技、ファイナリスト、審査員。')
out = pathlib.Path(a.audio).with_suffix('.tsv')
with out.open('w', encoding='utf-8') as f:
    f.write('start\tend\ttext\n')
    for s in segs:
        hms = lambda t: f'{int(t//3600)}:{int(t%3600//60):02d}:{t%60:05.2f}'
        f.write(f'{hms(s.start)}\t{hms(s.end)}\t{s.text.strip()}\n')
print('書き出し:', out)
