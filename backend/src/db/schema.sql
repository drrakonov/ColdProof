PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS founders (
  id TEXT PRIMARY KEY,
  company_name TEXT NOT NULL,
  domain TEXT NOT NULL,
  city TEXT NOT NULL,
  remote_friendly INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL,
  sector_tags TEXT NOT NULL,      -- JSON string[]
  tech_stack TEXT NOT NULL,       -- JSON string[]
  founder_name TEXT NOT NULL,
  role TEXT NOT NULL,
  education TEXT NOT NULL,        -- JSON string[]
  past_companies TEXT NOT NULL,   -- JSON string[]
  bio TEXT NOT NULL,
  recent_hook TEXT NOT NULL,
  linkedin_url TEXT NOT NULL,
  candidate_emails TEXT NOT NULL DEFAULT '[]', -- JSON string[]
  predicted_email TEXT NOT NULL DEFAULT '',
  mx_verified INTEGER NOT NULL DEFAULT 0,
  email_provider TEXT NOT NULL DEFAULT 'Unverified',
  mx_records TEXT NOT NULL DEFAULT '[]',       -- JSON string[]
  verified_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_founders_city ON founders(city);
CREATE INDEX IF NOT EXISTS idx_founders_stage ON founders(stage);
CREATE INDEX IF NOT EXISTS idx_founders_mx_verified ON founders(mx_verified);

CREATE TABLE IF NOT EXISTS user_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  test_email TEXT NOT NULL,
  education TEXT NOT NULL DEFAULT '[]',          -- JSON string[]
  past_companies TEXT NOT NULL DEFAULT '[]',     -- JSON string[]
  skills TEXT NOT NULL DEFAULT '[]',             -- JSON string[]
  projects TEXT NOT NULL DEFAULT '[]',           -- JSON string[]
  interests TEXT NOT NULL DEFAULT '[]',          -- JSON string[]
  target_roles TEXT NOT NULL DEFAULT '[]',       -- JSON string[]
  preferred_locations TEXT NOT NULL DEFAULT '[]',-- JSON string[]
  target_sectors TEXT NOT NULL DEFAULT '[]',     -- JSON string[]
  preferred_stages TEXT NOT NULL DEFAULT '[]',   -- JSON string[]
  raw_resume_excerpt TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outreach_items (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL,
  founder_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Draft', 'Test Sent', 'Replied', 'Follow-Up')),
  notes TEXT NOT NULL DEFAULT '',
  grounded_facts TEXT NOT NULL DEFAULT '[]',     -- JSON string[]
  test_sent_to TEXT,
  last_sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (founder_id) REFERENCES founders(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_outreach_profile_updated ON outreach_items(profile_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_outreach_founder ON outreach_items(founder_id);
