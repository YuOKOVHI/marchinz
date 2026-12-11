-- 再取り込みで人の編集を守るための印
-- origin: 'import'＝取り込みで作った行 / 'manual'＝人が足した行
-- import_missing: 最新の取り込みデータに無くなった行（消さずに印だけ）
ALTER TABLE rows ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE rows ADD COLUMN import_missing INTEGER NOT NULL DEFAULT 0;
UPDATE rows SET origin = 'import' WHERE source_no IS NOT NULL OR updated_by = 'import';
