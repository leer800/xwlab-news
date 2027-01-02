-- 热点互助池 D1 初始化（2027-01-02 规格第 5 节）
CREATE TABLE IF NOT EXISTS codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pool_slug TEXT NOT NULL,
  code TEXT NOT NULL,
  code_normalized TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  claim_count INTEGER NOT NULL DEFAULT 0,
  valid_votes INTEGER NOT NULL DEFAULT 0,
  invalid_votes INTEGER NOT NULL DEFAULT 0,
  consecutive_invalid INTEGER NOT NULL DEFAULT 0,
  submitter_hash TEXT,
  last_claimed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE(pool_slug, code_normalized)
);
CREATE INDEX IF NOT EXISTS idx_codes_fresh ON codes(pool_slug, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_codes_reliable ON codes(pool_slug, status, valid_votes DESC, last_claimed_at ASC);
CREATE INDEX IF NOT EXISTS idx_codes_backlog ON codes(pool_slug, status, last_claimed_at ASC, created_at ASC);
