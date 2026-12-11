-- MarchinZ QUEZ v0.1.6（2026-12-11）
-- 団体のショウタイトル・ショウの説明（司会原稿の差し込み用）と、進行台本のテンプレ（定型文）

ALTER TABLE teams ADD COLUMN show_title TEXT;
ALTER TABLE teams ADD COLUMN show_desc TEXT;

-- テンプレ: scope = 'MC'（司会原稿）または部門キー（LX SQ VIS STR FLOOR FOH NOTE）
-- kind = 'block'（まるごと入れる定型）| 'phrase'（カーソル位置に足す短い言葉）
CREATE TABLE snippets (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'block',
  label TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  sort REAL NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX snippets_scope ON snippets(scope, sort);
