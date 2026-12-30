-- Milo V3.5 Counter Bridge, Delivery Audit (value.statuses[]), Pickup Codes & Anti-Ghosting
-- Idempotent additive migration for Neon PostgreSQL (also auto-applied in hermesDb.ts ensureSchema).

CREATE TABLE IF NOT EXISTS notification_delivery_logs (
  id BIGSERIAL PRIMARY KEY,
  wamid TEXT,
  channel TEXT NOT NULL,
  recipient_role TEXT,
  recipient_phone_last4 TEXT,
  session_id TEXT,
  template_name TEXT,
  status TEXT NOT NULL,
  meta_error_code INTEGER,
  meta_error_title TEXT,
  raw_meta_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notification_delivery_logs_wamid
  ON notification_delivery_logs (wamid)
  WHERE wamid IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_notification_delivery_logs_status_created
  ON notification_delivery_logs (status, created_at DESC);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS attended_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS attended_by TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS counter_sla_taken_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_pickup_code
  ON orders (pickup_code)
  WHERE pickup_code IS NOT NULL;

ALTER TABLE customers ADD COLUMN IF NOT EXISTS human_takeover_last_client_msg_at TIMESTAMPTZ;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_human_reply_at TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_readonly') THEN
    EXECUTE 'GRANT SELECT ON TABLE notification_delivery_logs TO nexus_readonly';
  END IF;
END
$$;
