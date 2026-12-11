# MarchinZ QUEZ（キューズ）（仮称）

舞台監督・進行表アプリ。2026マーチング祭 横浜FINAL（横浜BUNTAI, 2027/1/9–11）向け。
Cloudflare Workers + D1 + Durable Objects。

## できること（v0.1.0）
- 進行台本: 行 × 部門（MC/照明/音響/映像・ビジョン/配信/フロア/客入り/備考）。尺から時刻を自動計算、固定時刻と警告、吸収枠（休憩などが縮んで遅れを吸う）
- タイムテーブルPDFの取り込み（`tools/import_timetable.py`）。ファイナリスト枠は予選結果で団体を差す
- 司会原稿: 行ごとのブロック、差し込み（`{{team.name}}` 等）、次回原稿→承認→本採用、履歴と巻き戻し、全体表示・1冊出力、プロンプター（左右反転）
- 本番: GO/取り消し、いま・次・残り・遅れ・終演見込み、配信/客入り状況、ビジョン送出。全端末に即時同期（切れても手元の時計で動く）
- 送出表（ビジョン）、部門別PDF（印刷→PDF保存）、通知（画面＋メールまとめ送信）
- 権限: 人ごとに「グループ（いくつでも）＋個別の権限」。画面「権限」で人×権限・グループ×権限の表を見られる（印刷可）
  - オーナー: `OWNER_EMAILS` で決める（リポジトリに書かない）。すべてでき、管理人を決められるのはオーナーだけ
  - 管理人: 人とグループの権限を付け外しできる（自分自身・オーナー・管理人の付け外しは不可）
  - 取り込み・書き出し（スケジュール更新）は `upload` 権限。グループ「データ更新」に入っている
  - 変更はすべて履歴（perm_audit）に残る。停止すると開いている画面も即座に切れる
  - 外部限定リンク（列を1つだけ・期限つき・取り消し可）は従来どおり
- 会場ブリッジAPI（ATEM/Companion）… `bridge/README.md`

## 見せない仕組み
画面のファイル以外（台本・原稿・団体情報・PDF・API）はすべてログイン必須。
Googleログイン → メンバー表にあるメールだけ通す（毎回確認するので、停止するとすぐ切れる）。
**団体の内部データ（取り込みJSON・原稿の型）はこのリポジトリ（公開）に入れない**。`seed/private/` は .gitignore 済み。

## ローカルで試す
```bash
npm install
printf 'SESSION_SECRET=%s\nDEV_LOGIN=1\nOWNER_EMAILS=director@example.test\n' "$(openssl rand -hex 32)" > .dev.vars
npm run db:local
npm run dev            # http://localhost:8787/auth/dev?email=director@example.test
npm test
```
管理 → 取り込み で `seed/private/*.json` を入れる。

## 本番に出すとき（優さんの承認後）
1. `wrangler d1 create quez` → `wrangler.jsonc` の `database_id` を差し替え
2. `wrangler secret put SESSION_SECRET` / `BRIDGE_TOKEN` / `MAIL_WEBHOOK_URL` / `MAIL_WEBHOOK_SECRET`
3. `GOOGLE_CLIENT_ID`・`OWNER_EMAILS` を設定、`DEV_LOGIN` は "0" のまま
4. `wrangler d1 migrations apply quez --remote` → `wrangler deploy`
メール通知は EYEZ の Apps Script 中継に `messageType: 'quez_digest'` の受け口を足す必要あり（未対応）。

## 過去アーカイブ（Mac で実行・提案段階）
`tools/archive/`: `fetch.sh`（yt-dlp は ~/.ai-runtime/venvs/videofetch）→ `transcribe.py`（faster-whisper）→ `frames.sh`（場面転換の静止画と一覧）
