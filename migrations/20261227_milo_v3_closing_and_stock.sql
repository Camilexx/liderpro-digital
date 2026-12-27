-- ============================================================================
-- MIGRATION: 20261227_milo_v3_closing_and_stock.sql
-- OPERATION: #LIDERPRO-MILO-V3-AUTONOMOUS-VISION-AND-CLOSER
-- SILO: LíderPro Pedernales (Neon Postgres · Serverless-Safe Idempotent DDL)
-- ============================================================================
-- Invariants:
--   1. Strictly additive & idempotent (0 destructive changes to existing tables).
--   2. inventory_stock tracks live Pedernales warehouse availability (0 -FE active).
--   3. payment_receipts enforces UNIQUE(lower(bank_origin), lower(reference_number))
--      to block receipt double-spend fraud.
--   4. orders extended with structured checkout_state & SRI billing columns.
--   5. inbound_burst_media buffers multi-photo/PDF/audio bursts inside PG debounce.
--   6. Grants read-only SELECT visibility to nexus_readonly role if present.
-- ============================================================================

CREATE TABLE IF NOT EXISTS inventory_stock (
  sku TEXT PRIMARY KEY,
  excel_code TEXT,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  min_alert_qty INTEGER NOT NULL DEFAULT 2,
  status TEXT NOT NULL DEFAULT 'IN_STOCK'
    CHECK (status IN ('IN_STOCK', 'LOW_STOCK', 'OUT_OF_STOCK', 'RETIRED')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL DEFAULT 'seed_sync',
  source TEXT NOT NULL DEFAULT 'catalog_seed'
);
CREATE INDEX IF NOT EXISTS idx_inventory_stock_status ON inventory_stock (status);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS checkout_state TEXT NOT NULL DEFAULT 'ORDER_DRAFT';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fulfillment_mode TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS battery_trade_in BOOLEAN;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sri_id_type TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sri_id_number TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sri_legal_name TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS sri_email TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_city TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS shipping_reference TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pickup_eta_slot TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_reserved_until TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_orders_session_state ON orders (session_id, checkout_state, created_at DESC);

CREATE TABLE IF NOT EXISTS payment_receipts (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT REFERENCES orders(id),
  session_id TEXT NOT NULL,
  media_id TEXT,
  mime_type TEXT,
  bank_origin TEXT,
  destination_acct_last4 TEXT,
  amount_usd NUMERIC(10, 2),
  reference_number TEXT,
  tx_datetime_raw TEXT,
  ocr_confidence NUMERIC(4, 3),
  antifraud_checks_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  antifraud_score SMALLINT NOT NULL DEFAULT 0,
  verification_status TEXT NOT NULL DEFAULT 'PENDING_CAJA'
    CHECK (verification_status IN ('PENDING_CAJA', 'APPROVED', 'REJECTED', 'DUPLICATE_BLOCKED')),
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_receipt_bank_ref
  ON payment_receipts (lower(bank_origin), lower(reference_number))
  WHERE bank_origin IS NOT NULL AND reference_number IS NOT NULL AND verification_status <> 'REJECTED';
CREATE INDEX IF NOT EXISTS idx_payment_receipts_order
  ON payment_receipts (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS inbound_burst_media (
  id BIGSERIAL PRIMARY KEY,
  session_id TEXT NOT NULL,
  burst_nonce BIGINT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('image', 'document', 'audio')),
  media_id TEXT NOT NULL,
  mime_type TEXT,
  filename TEXT,
  caption TEXT,
  transcript_text TEXT,
  consumed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inbound_burst_media_session
  ON inbound_burst_media (session_id, consumed, created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_readonly') THEN
    EXECUTE 'GRANT SELECT ON TABLE inventory_stock, payment_receipts, inbound_burst_media TO nexus_readonly';
  END IF;
END
$$;
