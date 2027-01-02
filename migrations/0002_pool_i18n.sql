-- 阶段三：码池元数据多语言（非破坏性）
-- 现状：池配置在 worker POOLS 对象（含 i18n 四语种子），D1 只有 codes/pool_idemp 表，无 pools 表。
-- 本脚本为未来 pools 表预留：建表时带 i18n_json；已存在表则手动执行 ALTER（SQLite 不支持 ADD COLUMN IF NOT EXISTS，重复执行会报错，属预期）。
CREATE TABLE IF NOT EXISTS pools (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tagline TEXT,
  status TEXT NOT NULL DEFAULT 'paused',
  is_demo INTEGER NOT NULL DEFAULT 0,
  i18n_json TEXT DEFAULT NULL
);
-- 若 pools 表已存在且缺列，取消下一行注释单独执行：
-- ALTER TABLE pools ADD COLUMN i18n_json TEXT DEFAULT NULL;
