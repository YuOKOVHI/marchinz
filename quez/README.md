# MarchinZ QUEZ（キューズ）（仮称）

舞台監督・進行表アプリ。2026マーチング祭 横浜FINAL（横浜BUNTAI, 2027/1/9–11）向け。
Cloudflare Workers + D1 + Durable Objects。

## できること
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

## 同期・オフライン・バックアップ（v0.1.5〜）
- **正本は D1**。端末は台本一式を localStorage に保存し、変わった分だけ Durable Object（日ごとの部屋）から WebSocket で受け取る
  - 変更には部屋ごとの通し番号（drev）を振り、直近500件を部屋に保存。再接続のときは「持っている番号」を送り、足りない分だけ受け取る
  - 足りない・古すぎるときだけ台本一式を読み直す（`stale`）。定期的に読みに来る処理は無い（通知も WebSocket で届く）
- **オフラインの書き込み**: キュー・行・団体・MC原稿は、送れなければ IndexedDB に貯めて「未送信」と表示。つながったら自動で送る
  - 他の人が先に変えていたら「要確認」になり、自分の入力を残したまま「自分の内容で上書き／いまの内容にする」を選ぶ
  - GO はオンラインのときだけ（二重進行を防ぐため）
- **履歴と復元**: 部門キュー・行・送出表・団体の変更は `edit_history` に残る。消した行・送出は 管理 →「消した行・送出を戻す」
- **バックアップ**: 毎時17分、変更があれば全体をJSONで R2（`BACKUP`）へ。30日で削除。管理画面から手動保存・ダウンロード・復元（復元の前に今の状態を自動保存）
- **負荷の模擬**（開発時だけ `/api/dev/meter` で数える）: 120台・10時間で Workerリクエスト約4千・D1読み込み約13万行・書き込み約3千行（無料枠の3〜4%）

## 取り込みと時間（v0.1.7〜）
- タイムテーブルPDFの取り込みは、先に「どの行の開始時刻・尺がどう変わるか」を見せ、**時間もPDFに合わせる／時間は今のまま** を毎回選ぶ（API は `POST /api/import/preview`、本番の取り込みは `POST /api/import?times=apply|keep`。times が無いと断る）
- 人が直した行の時間は、どちらを選んでも変えない

## テンプレ（v0.1.6〜）
- 進行台本のマス・司会原稿の編集画面に「テンプレ」の道具: **プルダウン**（定型をまるごと「置き換える／カーソル位置に足す」）、**ことばボタン**（短い言葉を1押しで足す）、**差し込みボタン**（`{{team.name}}` など）、「この内容をテンプレに保存」
- メニュー「テンプレ」: 司会原稿・部門ごとの一覧、作る・直す・消す、**行にまとめて入れる**（団体の行／ファイナリスト枠／空の行 などで選び、空のマスだけ・後ろに足す・置き換え）。司会原稿は承認待ちとして入る
- 作る・入れるのは、その列（原稿）を書ける人だけ。変更は履歴に残り、他の端末へすぐ届く
- 団体に **ショウタイトル・ショウの説明**（`{{team.show_title}}` `{{team.show_desc}}`）。団体画面で直す
- 取り込みJSONの `snippets` で初期テンプレを入れる（`tools/refresh_mc.py` が司会原稿の型 `mc_templates.json` から作る）。人が直したテンプレは取り込みで上書きしない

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
4. `wrangler r2 bucket create quez-backup`（自動バックアップの保存先）
5. `wrangler d1 migrations apply quez --remote` → `wrangler deploy`
メール通知は EYEZ の Apps Script 中継に `messageType: 'quez_digest'` の受け口を足す必要あり（未対応）。

## 過去アーカイブ（Mac で実行・提案段階）
`tools/archive/`: `fetch.sh`（yt-dlp は ~/.ai-runtime/venvs/videofetch）→ `transcribe.py`（faster-whisper）→ `frames.sh`（場面転換の静止画と一覧）
