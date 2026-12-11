# QUEZ 会場ブリッジ（第3段階・未実装の設計メモ）

会場の Mac で動かす小さな常駐プログラム。**ATEM を操作しない（読むだけ）**のが既定。

- ATEM の PGM/PVW 切替を `atem-connection` で読み取り → JSONL に追記（本番中に回線が切れても手元に残る）→ まとめて `POST /api/bridge/events/:day` へ送る（送信IDで二重登録を防ぐ）
- `GET /api/bridge/state/:day` で「いま・次・残り・遅れ」を取り、Bitfocus Companion のカスタム変数に流す → Stream Deck に表示
- Stream Deck のボタン → `POST /api/bridge/command/:day`
  - `mark`（印）, `standby`, `delay` … 記録だけ
  - `next`（次へGO）は **サーバ側 `BRIDGE_ALLOW_GO=1` のときだけ有効（既定オフ）**
- ATEM マクロ等の操作は手動GOのみ・既定オフ。本番中に自動で切り替えない
- 認証: `Authorization: Bearer <BRIDGE_TOKEN>`（Cloudflare の secret。ここには書かない）
