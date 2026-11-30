# 自動更新で本番公開を浪費しない設定（2026-11-30）

本人の依頼: 巡回記録だけの本番公開を止め、YouTube・メディアも確認する。

`netlify.toml` の `build.ignore` は `python3 scripts/netlify_ignore.py` を実行する。
Netlifyの規約どおり exit 0 は公開省略、exit 1 は通常ビルド。

- POV: 巡回カーソル・台帳・正本CSV・生成データだけなら公開を省略する。
- YouTube: リストCSV/inline、note、ダイジェスト、生成データだけなら公開を省略する。CSV同期に伴う `index.html` / `app.js` の `data.inline.js?v=data-…` 変更も、同じ1箇所のキャッシュキー以外が完全一致する場合だけ省略する。
- データの取得は既存の `marchinz-data-refresh.js` がGitHub mainから行い、更新イベントを通知する。本番公開を省略してもこの経路は維持する。通信失敗時は同梱データを保持する。
- メディア新刊チェックは、元からIssue通知のみ・リポジトリ内容への書込なし。Netlify公開を起動しない。この動作を維持する。
- 新しい雑誌表紙などのHTML変更、YouTubeの画面コード、アプリ処理、CSS、設定の変更は通常ビルド。`youtube-list/` 全体を無条件で除外しない。
- ファイルの新設/削除/改名、比較用commitが無い・読めない場合も通常ビルド。省略による公開漏れを防ぐ。

## 検証

- `python3 scripts/test_netlify_ignore.py`: Netlifyに設定されたコマンドを一時Gitリポジトリの本物のcommit差分へ実行する20ケース。
- `node scripts/test_daily_feed_refresh.cjs`: 大会動画・YouTube・note・digestの非同期取得→更新イベント、および全通信失敗時の同梱データ保持。
- 上記は通常のGitHubデータ整合CIに組み込み済みの候補。巡回カーソル除外を消す、HTML/JSを丸ごと除外する、更新イベントを消す変異で各検査のFAILを確認。
- 実事故のbbca5a70/6dabcfe0のPOV差分と、883a7c2のYouTube実更新差分も、修正後は公開省略になることを確認。
- `python3 scripts/check_video_regressions.py` でも2026大会60演技の保持を確認。

## 反映

今回の修正はローカル検証まで。本番連携するGitHub mainへのpushは、その回の本人承認後にまとめて1回行う。Netlifyのクレジット枠を増やす契約操作は別途本人が判断する。
