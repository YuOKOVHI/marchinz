-- MarchinZ QUEZ 初期スキーマ（2026-12-11）
-- 方針: 1マス（行×部門）ごとに version を持ち、全体を上書き保存しない。

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  venue TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE days (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  date TEXT NOT NULL,            -- 2027-01-09
  label TEXT NOT NULL,           -- 1/9(土) 小学校の部・横浜市バンド発表会
  sort INTEGER NOT NULL DEFAULT 0,
  start_time TEXT NOT NULL DEFAULT '11:00'
);

CREATE TABLE rows (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL REFERENCES days(id),
  sort REAL NOT NULL,
  kind TEXT NOT NULL,            -- segment | team | finalist | break
  title TEXT NOT NULL DEFAULT '',
  duration_min INTEGER NOT NULL DEFAULT 0,
  fixed_start TEXT,              -- 'HH:MM' 固定時刻（アンカー）。NULL=前から続く
  absorb INTEGER NOT NULL DEFAULT 0,   -- 1=吸収枠（遅れを吸って縮む）
  min_duration INTEGER,          -- 吸収枠の下限（分）
  team_key TEXT,                 -- 団体の行
  slot_group TEXT,               -- ファイナリスト枠のグループ（例: Jr.MB / 小中）
  slot_index INTEGER,            -- 枠の番号
  inner_note TEXT,               -- 行の中の時刻など（例: MCジャッジ紹介等 15:30-）
  logistics TEXT,                -- JSON {checkin,unload,wait1,wait2} 取り込み時の元の時刻
  source_no TEXT,                -- タイムテーブルの no.
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX rows_day ON rows(day_id, sort);

CREATE TABLE cells (
  row_id TEXT NOT NULL REFERENCES rows(id),
  dept TEXT NOT NULL,            -- MC LX SQ VIS STR FLOOR FOH NOTE
  body TEXT NOT NULL DEFAULT '',
  cues TEXT,                     -- JSON [{no:'LX12', stage:'warn|standby|go', text}]
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT,
  PRIMARY KEY (row_id, dept)
);

CREATE TABLE teams (
  key TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  day_id TEXT,
  name TEXT NOT NULL,
  kana TEXT,
  members INTEGER,
  perf_min INTEGER,
  area TEXT,
  truck TEXT,
  bus TEXT,
  cat1 TEXT,
  cat2 TEXT,
  song TEXT,
  director TEXT,
  eyez_no TEXT,
  finalist_eligible INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT
);

CREATE TABLE finalists (
  day_id TEXT NOT NULL,
  slot_group TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  team_key TEXT,
  set_by TEXT,
  set_at TEXT,
  PRIMARY KEY (day_id, slot_group, slot_index)
);

CREATE TABLE mc_blocks (
  row_id TEXT PRIMARY KEY,
  adopted TEXT NOT NULL DEFAULT '',
  adopted_version INTEGER NOT NULL DEFAULT 0,
  draft TEXT,
  draft_by TEXT,
  draft_at TEXT,
  updated_at TEXT
);

CREATE TABLE mc_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  row_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  kind TEXT NOT NULL,            -- adopt | draft | revert | reject
  text TEXT NOT NULL,
  by TEXT,
  at TEXT NOT NULL,
  note TEXT
);
CREATE INDEX mc_history_row ON mc_history(row_id, id);

CREATE TABLE members (
  email TEXT PRIMARY KEY,        -- 前後空白を除き小文字化
  name TEXT,
  role TEXT NOT NULL,            -- director | dept | approver | mc | viewer
  dept TEXT,                     -- role=dept のとき担当列
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE guest_links (
  token_hash TEXT PRIMARY KEY,
  scope TEXT NOT NULL,           -- 部門（例: LX）
  label TEXT,
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,            -- cell | mc_draft | mc_adopt | finalist | import | live
  title TEXT NOT NULL,
  body TEXT,
  day_id TEXT,
  row_id TEXT,
  dept TEXT,
  actor TEXT,
  mailed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notif_prefs (
  email TEXT PRIMARY KEY,
  kinds TEXT NOT NULL DEFAULT '["mc_draft","mc_adopt","finalist"]',  -- メールで受け取る種類
  depts TEXT NOT NULL DEFAULT '[]',
  digest_min INTEGER NOT NULL DEFAULT 30,
  last_mailed_id INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE notif_reads (
  email TEXT PRIMARY KEY,
  last_seen_id INTEGER NOT NULL DEFAULT 0
);

-- 本番の記録（GO・ATEM・Stream Deck）。id は送り手が付けた送信ID（重複除外の鍵）
CREATE TABLE live_events (
  id TEXT PRIMARY KEY,
  day_id TEXT NOT NULL,
  at_ms INTEGER NOT NULL,
  source TEXT NOT NULL,          -- app | bridge-atem | bridge-companion
  type TEXT NOT NULL,
  row_id TEXT,
  payload TEXT,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX live_events_day ON live_events(day_id, at_ms);

-- 送出表（ビジョン）。画像は当面URLかメモ。Penpotで作る画像の差し込み先
CREATE TABLE vision_items (
  id TEXT PRIMARY KEY,
  row_id TEXT NOT NULL,
  sort REAL NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'graphic',  -- graphic | camera | video | still
  label TEXT NOT NULL,
  image_ref TEXT,
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT
);
