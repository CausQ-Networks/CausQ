-- Combined D1 schema for causq-prospecting.
-- Safe to run once on an empty database.
-- Source migrations, in order:
--   0001_init.sql

-- >>> 0001_init.sql
-- CausQ prospecting pipeline. Every business record is scoped by workspace_id
-- so the same schema can later serve multiple tenants.

CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  website_url TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS icps (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  source_url TEXT,
  what_we_sell TEXT,
  industries TEXT,
  company_size TEXT,
  roles TEXT,
  regions TEXT,
  pains TEXT,
  buying_signals TEXT,
  value_props TEXT,
  raw_json TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_icps_workspace ON icps(workspace_id);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT NOT NULL,
  auto_send INTEGER NOT NULL DEFAULT 0,
  daily_cap INTEGER NOT NULL DEFAULT 40,
  booking_url TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_campaigns_workspace ON campaigns(workspace_id);

CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  name TEXT,
  domain TEXT,
  industry TEXT,
  size TEXT,
  location TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_companies_workspace ON companies(workspace_id);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  company_id TEXT,
  campaign_id TEXT,
  name TEXT NOT NULL,
  email TEXT,
  title TEXT,
  linkedin_url TEXT,
  location TEXT,
  stage TEXT NOT NULL DEFAULT 'signal',
  score INTEGER,
  score_reason TEXT,
  unsubscribed INTEGER NOT NULL DEFAULT 0,
  unsubscribe_token TEXT NOT NULL,
  source TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_leads_workspace ON leads(workspace_id);
CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(workspace_id, stage);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(workspace_id, email);
CREATE INDEX IF NOT EXISTS idx_leads_unsub ON leads(unsubscribe_token);

CREATE TABLE IF NOT EXISTS signals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  type TEXT NOT NULL,
  detail TEXT,
  observed_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
  FOREIGN KEY (lead_id) REFERENCES leads(id)
);
CREATE INDEX IF NOT EXISTS idx_signals_lead ON signals(workspace_id, lead_id);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  campaign_id TEXT,
  channel TEXT NOT NULL,
  kind TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL,
  sent_at TEXT,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
  FOREIGN KEY (lead_id) REFERENCES leads(id)
);
CREATE INDEX IF NOT EXISTS idx_messages_queue ON messages(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_messages_lead ON messages(workspace_id, lead_id);

CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  lead_id TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'email',
  body TEXT NOT NULL,
  received_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id),
  FOREIGN KEY (lead_id) REFERENCES leads(id)
);
CREATE INDEX IF NOT EXISTS idx_replies_workspace ON replies(workspace_id, received_at);

CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  lead_id TEXT,
  cal_uid TEXT,
  title TEXT,
  start_at TEXT NOT NULL,
  end_at TEXT,
  attendee_email TEXT,
  attendee_name TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_meetings_week ON meetings(workspace_id, start_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_meetings_cal_uid ON meetings(workspace_id, cal_uid);

CREATE TABLE IF NOT EXISTS send_log (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  lead_id TEXT,
  message_id TEXT,
  day TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id)
);
CREATE INDEX IF NOT EXISTS idx_send_log_day ON send_log(workspace_id, day);

CREATE TABLE IF NOT EXISTS suppressions (
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  reason TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (workspace_id, email)
);

CREATE TABLE IF NOT EXISTS settings (
  workspace_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  PRIMARY KEY (workspace_id, key)
);
