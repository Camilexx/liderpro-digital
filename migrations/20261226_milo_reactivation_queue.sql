-- ============================================================================
-- MIGRATION: 20261226_milo_reactivation_queue.sql
-- OPERATION: #LIDERPRO-MILO-FLOW-AUDIT-AND-PROGRESSIVE-REACTIVATION
-- SILO: LíderPro Pedernales (Neon Postgres · Serverless-Safe Idempotent DDL)
-- ============================================================================
-- Invariants:
--   1. Strictly additive & idempotent (0 destructive changes to existing tables).
--   2. Unique constraint (conversation_id, touch_step) prevents duplicate touches.
--   3. Composite index (status, scheduled_for_utc) powers fast FOR UPDATE SKIP LOCKED
--      batch claiming in Vercel Cron serverless workers.
--   4. Grants read-only SELECT visibility to nexus_readonly role if present.
-- ============================================================================

CREATE TABLE IF NOT EXISTS milo_reactivation_queue (
  id BIGSERIAL PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_name TEXT,
  touch_step SMALLINT NOT NULL CHECK (touch_step BETWEEN 1 AND 4),
  intent_stage TEXT NOT NULL,
  intent_score SMALLINT NOT NULL DEFAULT 0 CHECK (intent_score BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'SHADOW_PREVIEW',
  dispatch_mode TEXT NOT NULL DEFAULT 'SHADOW_PREVIEW',
  payload_type TEXT NOT NULL CHECK (payload_type IN ('interactive', 'template')),
  template_name TEXT,
  preview_body TEXT NOT NULL,
  wa_payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  context_snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_inbound_at_utc TIMESTAMPTZ NOT NULL,
  scheduled_for_utc TIMESTAMPTZ NOT NULL,
  window_deadline_utc TIMESTAMPTZ NOT NULL,
  cooldown_until_utc TIMESTAMPTZ,
  claimed_at_utc TIMESTAMPTZ,
  dispatched_at_utc TIMESTAMPTZ,
  cancelled_at_utc TIMESTAMPTZ,
  cancel_reason TEXT,
  last_error TEXT,
  wa_http_status INTEGER,
  created_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at_utc TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_milo_reactivation_conv_touch UNIQUE (conversation_id, touch_step)
);

CREATE INDEX IF NOT EXISTS idx_milo_reactivation_status_sched
  ON milo_reactivation_queue (status, scheduled_for_utc ASC);

CREATE INDEX IF NOT EXISTS idx_milo_reactivation_conv_status
  ON milo_reactivation_queue (conversation_id, status);

CREATE INDEX IF NOT EXISTS idx_milo_reactivation_paid_tpl_daily
  ON milo_reactivation_queue (dispatched_at_utc DESC)
  WHERE payload_type = 'template' AND status = 'DISPATCHED';

CREATE INDEX IF NOT EXISTS idx_milo_reactivation_cooldown
  ON milo_reactivation_queue (conversation_id, cooldown_until_utc DESC)
  WHERE cooldown_until_utc IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_readonly') THEN
    EXECUTE 'GRANT SELECT ON TABLE milo_reactivation_queue TO nexus_readonly';
  END IF;
END
$$;
