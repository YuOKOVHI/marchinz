-- QUEZ v0.2: 部門キュー・行・送出表・団体の変更履歴（削除の復元にも使う）
CREATE TABLE IF NOT EXISTS edit_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,        -- cell / row / vision / team / finalists / restore
  key TEXT NOT NULL,         -- cell は「行ID|部門」、それ以外はID
  day_id TEXT,
  before TEXT,               -- 変更前（JSON。新規は NULL）
  after TEXT,                -- 変更後（JSON。削除は NULL）
  by TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS edit_history_key ON edit_history(kind, key, id);
CREATE INDEX IF NOT EXISTS edit_history_day ON edit_history(day_id, kind, id);
