-- 権限をグループ＋個別で持つ（2026-12-11 優さん指示「人ごとに編集権限を付与」「管理人権限」「権限を付与するグループを選ぶ」「データをアップロードできる権限」「権限は可視化」）
CREATE TABLE perm_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#5f6b78',
  perms TEXT NOT NULL DEFAULT '[]',   -- JSON 配列（perms.js の key）
  sort INTEGER NOT NULL DEFAULT 0,
  builtin INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT, updated_at TEXT
);
CREATE TABLE member_groups (
  email TEXT NOT NULL,
  group_id TEXT NOT NULL,
  PRIMARY KEY (email, group_id)
);
CREATE INDEX idx_member_groups_group ON member_groups(group_id);
ALTER TABLE members ADD COLUMN extra_perms TEXT NOT NULL DEFAULT '[]';
ALTER TABLE members ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE members ADD COLUMN updated_by TEXT;
ALTER TABLE members ADD COLUMN updated_at TEXT;

-- 権限の変更履歴（誰が・いつ・誰の何を変えたか）
CREATE TABLE perm_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  target TEXT NOT NULL,       -- メール or group:<id>
  action TEXT NOT NULL,       -- member.set / member.stop / group.set / group.delete
  before TEXT, after TEXT
);

INSERT INTO perm_groups (id,name,color,perms,sort,builtin) VALUES
 ('g_director','舞台監督','#0f2138','["view","cell:MC","cell:LX","cell:SQ","cell:VIS","cell:STR","cell:FLOOR","cell:FOH","cell:NOTE","mc:approve","rows","teams","finalists","vision","live:go","status:stream","status:audience","upload"]',10,1),
 ('g_mc','MC','#6d3fc0','["view","cell:MC"]',20,1),
 ('g_lx','照明','#a35f00','["view","cell:LX"]',30,1),
 ('g_sq','音響','#157a40','["view","cell:SQ"]',40,1),
 ('g_vis','映像・ビジョン','#1f63c9','["view","cell:VIS","vision"]',50,1),
 ('g_str','配信','#c62f3a','["view","cell:STR","status:stream"]',60,1),
 ('g_floor','フロア・舞台','#8a5a2b','["view","cell:FLOOR"]',70,1),
 ('g_foh','客入り・客席','#0a7070','["view","cell:FOH","status:audience"]',80,1),
 ('g_approver','承認者','#6d3fc0','["view","mc:approve"]',90,1),
 ('g_data','データ更新','#34506f','["view","upload"]',100,1),
 ('g_viewer','閲覧のみ','#5f6b78','["view"]',110,1),
 ('g_admin','管理人','#b3261e','["view","admin"]',120,1);

-- 旧しくみ（role/dept）からの引っ越し
INSERT OR IGNORE INTO member_groups (email, group_id)
  SELECT email, CASE role
    WHEN 'director' THEN 'g_director'
    WHEN 'approver' THEN 'g_approver'
    WHEN 'mc' THEN 'g_mc'
    WHEN 'viewer' THEN 'g_viewer'
    WHEN 'dept' THEN CASE dept WHEN 'MC' THEN 'g_mc' WHEN 'LX' THEN 'g_lx' WHEN 'SQ' THEN 'g_sq' WHEN 'VIS' THEN 'g_vis'
      WHEN 'STR' THEN 'g_str' WHEN 'FLOOR' THEN 'g_floor' WHEN 'FOH' THEN 'g_foh' ELSE 'g_viewer' END
    ELSE 'g_viewer' END
  FROM members;
