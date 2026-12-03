import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Pool, type PoolConfig } from "pg";
import { OFFICIAL_BANK_ACCOUNT } from "@/data/businessConfig";
import { META_CONFIG } from "@/data/metaConfig";
import {
  AFTER_HOURS_DISPATCH_PHRASE,
  HUMAN_TAKEOVER_DEFAULT_MS,
  isPedernalesLocalCity,
  isWithinSameDayDispatchWindowEC,
  sanitizeMiloLogisticsText,
} from "@/lib/miloLogisticsPolicy";
import {
  buildEscalationInlineKeyboard,
  buildWarmEcuadorianGreeting,
  formatVerifiedEscalationAlert,
  formatVerifiedEscalationAlertHtml,
  resolveEscalationPaymentBadge,
  sanitizeCustomerName,
  type DeliveryModality,
  type EscalationContextSnapshot,
  type TranscriptMessageSnippet,
} from "@/lib/miloB2bCloser";

export { buildEscalationInlineKeyboard };
import type { MiloHumanizerState, SalesCloseStatus } from "@/lib/miloHumanizerV2";

export type { SalesCloseStatus };

export type CustomerType = "particular" | "camaronera" | "taller";
export type ChannelType = "whatsapp" | "demo_web" | "instagram" | "messenger";
export type QaFlag = "good" | "fix";
export type OrderStatus =
  | "pending_dispatch"
  | "awaiting_payment"
  | "payment_pending_verification"
  | "ready_for_dispatch"
  | "dispatched"
  | "completed"
  | "cancelled";
export type PaymentStatus =
  | "not_applicable"
  | "awaiting_receipt"
  | "pending_verification"
  | "verified"
  | "rejected";
export type SalesStage = "descubrimiento" | "cotizacion" | "objecion" | "cierre" | "pedido_confirmado";
export type FunnelStage = "chat_iniciado" | "producto_cotizado" | "objecion" | "pedido_confirmado";
export type EscalationUrgency = "alta" | "media" | "baja";

export interface AdAttribution {
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  adHeadline?: string | null;
  adBody?: string | null;
  adSourceUrl?: string | null;
}

export interface CartItem {
  sku: string;
  name: string;
  brand?: string;
  presentation?: string;
  unitPriceIva: number;
  qty: number;
  subCategory?: string;
  isBattery?: boolean;
  batteryTradeIn?: boolean | null;
  listPriceIva?: number;
  priceWithTradeIn?: number;
  priceWithoutTradeIn?: number;
}

export interface CommercialState {
  cartItems: CartItem[];
  discussedCategories: string[];
  batteryTradeIn: boolean | null;
  salesStage: SalesStage;
  lastSuggestedItems: CartItem[];
  lastRecommendedSkus?: string[];
  escalationContext?: EscalationContextSnapshot | null;
  humanizerState?: MiloHumanizerState | null;
  updatedAt?: string;
}

export interface HumanEscalationRecord {
  sessionId: string;
  customerName: string | null;
  activeVehicle: VehicleProfile | null;
  city: string | null;
  customerType: CustomerType;
  reason: string;
  summary: string | null;
  urgency: EscalationUrgency;
  escalatedAt: string;
}

export interface VehicleSpecCacheEntry {
  cacheKey: string;
  vehicleLabel: string;
  queryText: string;
  specSummary: string;
  sourceLabel: string | null;
  createdAt: string;
}

export interface VehicleProfile {
  make?: string;
  model?: string;
  year?: number;
  engine?: string;
  fuel?: "diésel" | "gasolina" | "moto" | "híbrido";
  batteryGroup?: string;
  unmappedLabel?: string;
}

export interface QuotedOptionSnapshot {
  label: string;
  items: Array<{
    sku: string;
    name: string;
    brand?: string;
    presentation?: string;
    unitPriceIva: number;
    listPriceIva?: number;
    isBattery?: boolean;
    batteryBrand?: "ecuador" | "bosch";
    priceWithTradeIn?: number;
    priceWithoutTradeIn?: number;
    discountPctWithTradeIn?: number;
    discountPctWithoutTradeIn?: number;
  }>;
  totalUsd: number;
  hasBattery?: boolean;
  totalWithTradeInUsd?: number;
  totalWithoutTradeInUsd?: number;
  includesMannolGift: boolean;
  includesFreeBatteryInstallPedernales: boolean;
}

export interface LastQuoteSnapshot {
  intentTag: string;
  options: QuotedOptionSnapshot[];
  selectedOptionIndex?: number | null;
  batteryTradeIn?: boolean | null;
  updatedAt: string;
}

export interface CustomerRecord {
  phoneOrSession: string;
  name: string | null;
  activeVehicle: VehicleProfile | null;
  city: string | null;
  customerType: CustomerType;
  lastQuote: LastQuoteSnapshot | null;
  commercialState: CommercialState | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  adHeadline?: string | null;
  funnelStage?: FunnelStage;
  lastFollowupAt?: string | null;
  followupCount?: number;
  needsHuman?: boolean;
  escalationReason?: string | null;
  escalationSummary?: string | null;
  escalationUrgency?: EscalationUrgency | null;
  escalatedAt?: string | null;
  humanTakeoverUntil?: string | null;
  salesCloseStatus?: SalesCloseStatus;
  closedPaidUsd?: number;
  closedPaidAt?: string | null;
  lastInboundNonce?: number;
  lastInboundAt?: string | null;
  lastClaimedNonce?: number;
  lastRepliedMessageId?: number;
  updatedAt: string;
}

export interface StoredMessageRecord {
  id: number;
  sessionId: string;
  channel: ChannelType;
  role: "user" | "assistant";
  content: string;
  skusUsed: string[];
  quotedTotalUsd: number | null;
  latencyMs: number | null;
  intentTag: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  qaFlag: QaFlag | null;
  qaNote: string | null;
  createdAt: string;
}

export interface OrderRecord {
  id: number;
  sessionId: string;
  customerName: string | null;
  phone: string | null;
  vehicle: VehicleProfile | null;
  itemsJson: Array<{
    sku: string;
    name: string;
    unitPriceIva: number;
    qty?: number;
  }>;
  totalUsd: number;
  deliveryAddress: string | null;
  paymentMethod: string | null;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  receiptMediaId: string | null;
  receiptReference: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  receiptReceivedAt: string | null;
  paymentVerifiedAt: string | null;
  dispatchNotifiedAt: string | null;
  createdAt: string;
}

export interface UpsertCustomerInput {
  phoneOrSession: string;
  name?: string | null;
  activeVehicle?: VehicleProfile | null;
  city?: string | null;
  customerType?: CustomerType;
  lastQuote?: LastQuoteSnapshot | null;
  commercialState?: CommercialState | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  adHeadline?: string | null;
  funnelStage?: FunnelStage;
}

export interface InsertMessageInput {
  sessionId: string;
  channel: ChannelType;
  role: "user" | "assistant";
  content: string;
  skusUsed?: string[];
  quotedTotalUsd?: number | null;
  latencyMs?: number | null;
  intentTag?: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  qaFlag?: QaFlag | null;
  qaNote?: string | null;
}

export interface InsertOrderInput {
  sessionId: string;
  customerName: string | null;
  phone: string | null;
  vehicle: VehicleProfile | null;
  itemsJson: Array<{
    sku: string;
    name: string;
    unitPriceIva: number;
    qty?: number;
  }>;
  totalUsd: number;
  deliveryAddress: string | null;
  paymentMethod: string | null;
  status?: OrderStatus;
  paymentStatus?: PaymentStatus;
  receiptMediaId?: string | null;
  receiptReference?: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
}

export interface OutOfStockRankItem {
  term: string;
  count: number;
  sampleMessages: string[];
}

export interface FlaggedFailureItem {
  messageId: number;
  sessionId: string;
  channel: ChannelType;
  userPrompt: string | null;
  hermesReply: string;
  qaNote: string | null;
  intentTag: string | null;
  createdAt: string;
}

export interface WeeklyAuditReport {
  auditId: number | null;
  storageMode: "postgres" | "local_fallback";
  periodStart: string;
  periodEnd: string;
  daysAnalyzed: number;
  totalChats: number;
  totalMessages: number;
  channelsBreakdown: Record<string, number>;
  intentsBreakdown: Record<string, number>;
  avgLatencyMs: number | null;
  outOfStockRanking: OutOfStockRankItem[];
  flaggedFailures: FlaggedFailureItem[];
  unmappedVehicles: Array<{ vehicle: string; count: number }>;
  recommendations: string[];
}

export interface AdminChatTurnItem {
  messageId: number;
  sessionId: string;
  channel: ChannelType;
  customerName: string | null;
  activeVehicle: VehicleProfile | null;
  city: string | null;
  userPrompt: string | null;
  hermesReply: string;
  skusUsed: string[];
  quotedTotalUsd: number | null;
  latencyMs: number | null;
  intentTag: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  funnelStage?: FunnelStage;
  qaFlag: QaFlag | null;
  qaNote: string | null;
  createdAt: string;
}

export interface AdminDashboardSnapshot {
  storageMode: "postgres" | "local_fallback";
  orders: OrderRecord[];
  escalations: HumanEscalationRecord[];
  chatTurns: AdminChatTurnItem[];
  audit: WeeklyAuditReport;
}

interface FallbackStoreData {
  nextMessageId: number;
  nextAuditId: number;
  nextOrderId: number;
  customers: Record<string, CustomerRecord>;
  messages: StoredMessageRecord[];
  orders: OrderRecord[];
  vehicleSpecCache?: Record<string, VehicleSpecCacheEntry>;
  conversionEvents?: Array<{
    id: number;
    sessionId: string;
    eventName: FunnelStage | "QualifiedLead" | "Purchase";
    adId: string | null;
    adTag: string | null;
    ctwaClid: string | null;
    valueUsd: number | null;
    skusUsed: string[];
    metaCapiSent?: boolean;
    createdAt: string;
  }>;
  weeklyAudits: Array<{
    id: number;
    periodStart: string;
    periodEnd: string;
    totalChats: number;
    report: WeeklyAuditReport;
    createdAt: string;
  }>;
  scheduledFollowups?: ScheduledFollowupRow[];
}

interface HermesDbGlobals {
  __hermesPgPool?: Pool | null;
  __hermesPgUrl?: string;
  __hermesSchemaPromise?: Promise<void> | null;
  __hermesFallbackStore?: FallbackStoreData;
}

const g = globalThis as unknown as HermesDbGlobals;
const FALLBACK_FILE_PATH = path.join(os.tmpdir(), "liderpro-hermes-db.json");

function resolveDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL_POOLED ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    ""
  ).trim();
}

export function getDbStorageMode(): "postgres" | "local_fallback" {
  return resolveDatabaseUrl() ? "postgres" : "local_fallback";
}

function loadFallbackStore(): FallbackStoreData {
  if (g.__hermesFallbackStore) return g.__hermesFallbackStore;

  const empty: FallbackStoreData = {
    nextMessageId: 1,
    nextAuditId: 1,
    nextOrderId: 1,
    customers: {},
    messages: [],
    orders: [],
    weeklyAudits: [],
  };

  try {
    if (fs.existsSync(FALLBACK_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_FILE_PATH, "utf8")) as Partial<FallbackStoreData>;
      g.__hermesFallbackStore = {
        nextMessageId: Number(parsed.nextMessageId || 1),
        nextAuditId: Number(parsed.nextAuditId || 1),
        nextOrderId: Number(parsed.nextOrderId || 1),
        customers: parsed.customers || {},
        messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-4000) : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders.slice(-500) : [],
        weeklyAudits: Array.isArray(parsed.weeklyAudits) ? parsed.weeklyAudits.slice(-50) : [],
        scheduledFollowups: Array.isArray(parsed.scheduledFollowups) ? parsed.scheduledFollowups.slice(-500) : [],
      };
      return g.__hermesFallbackStore;
    }
  } catch {
    // Inicia store limpio en memoria si el temporal está corrupto
  }

  g.__hermesFallbackStore = empty;
  return empty;
}

function persistFallbackStore(store: FallbackStoreData): void {
  try {
    const tmp = `${FALLBACK_FILE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store), "utf8");
    fs.renameSync(tmp, FALLBACK_FILE_PATH);
  } catch {
    // Mantiene estado en memoria cálida si disco no permite escritura
  }
}

async function getPool(): Promise<Pool | null> {
  const connStr = resolveDatabaseUrl();
  if (!connStr) return null;

  if (!g.__hermesPgPool || g.__hermesPgUrl !== connStr) {
    const isLocal = /localhost|127\.0\.0\.1/i.test(connStr);
    const config: PoolConfig = {
      connectionString: connStr,
      max: 3,
      idleTimeoutMillis: 20000,
      connectionTimeoutMillis: 4500,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    };
    g.__hermesPgPool = new Pool(config);
    g.__hermesPgUrl = connStr;
    g.__hermesSchemaPromise = null;
  }

  if (!g.__hermesSchemaPromise) {
    const pool = g.__hermesPgPool;
    g.__hermesSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS customers (
          phone_or_session TEXT PRIMARY KEY,
          name TEXT,
          active_vehicle JSONB,
          city TEXT,
          customer_type TEXT NOT NULL DEFAULT 'particular',
          last_quote JSONB,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_quote JSONB;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS commercial_state JSONB;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS needs_human BOOLEAN NOT NULL DEFAULT FALSE;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS escalation_reason TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS escalation_summary TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS escalation_urgency TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS escalated_at TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS human_takeover_until TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS ad_id TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS ad_tag TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS ad_headline TEXT;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS funnel_stage TEXT NOT NULL DEFAULT 'chat_iniciado';
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_followup_at TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS followup_count INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS sales_close_status TEXT NOT NULL DEFAULT 'OPEN';
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS closed_paid_usd NUMERIC(10, 2) NOT NULL DEFAULT 0;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS closed_paid_at TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_inbound_nonce BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_inbound_at TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_claimed_nonce BIGINT NOT NULL DEFAULT 0;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_replied_message_id BIGINT NOT NULL DEFAULT 0;

        CREATE INDEX IF NOT EXISTS idx_hermes_customers_needs_human
          ON customers (needs_human, escalated_at DESC) WHERE needs_human = TRUE;

        CREATE TABLE IF NOT EXISTS vehicle_spec_cache (
          cache_key TEXT PRIMARY KEY,
          vehicle_label TEXT NOT NULL,
          query_text TEXT NOT NULL,
          spec_summary TEXT NOT NULL,
          source_label TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS webhook_dedup (
          dedup_key TEXT PRIMARY KEY,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_hermes_webhook_dedup_created
          ON webhook_dedup (created_at);

        CREATE TABLE IF NOT EXISTS messages (
          id BIGSERIAL PRIMARY KEY,
          session_id TEXT NOT NULL,
          channel TEXT NOT NULL,
          role TEXT NOT NULL,
          content TEXT NOT NULL,
          skus_used JSONB NOT NULL DEFAULT '[]'::jsonb,
          quoted_total_usd NUMERIC(10, 2),
          latency_ms INTEGER,
          intent_tag TEXT,
          qa_flag TEXT,
          qa_note TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_hermes_messages_session_created
          ON messages (session_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_hermes_messages_created_at
          ON messages (created_at DESC);
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS ad_id TEXT;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS ad_tag TEXT;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

        CREATE INDEX IF NOT EXISTS idx_hermes_messages_qa_flag
          ON messages (qa_flag) WHERE qa_flag IS NOT NULL;

        CREATE TABLE IF NOT EXISTS orders (
          id BIGSERIAL PRIMARY KEY,
          session_id TEXT NOT NULL,
          customer_name TEXT,
          phone TEXT,
          vehicle JSONB,
          items_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          total_usd NUMERIC(10, 2) NOT NULL DEFAULT 0,
          delivery_address TEXT,
          payment_method TEXT,
          status TEXT NOT NULL DEFAULT 'pending_dispatch',
          payment_status TEXT NOT NULL DEFAULT 'not_applicable',
          receipt_media_id TEXT,
          receipt_reference TEXT,
          receipt_received_at TIMESTAMPTZ,
          payment_verified_at TIMESTAMPTZ,
          dispatch_notified_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'not_applicable';
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS receipt_media_id TEXT;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS receipt_reference TEXT;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS receipt_received_at TIMESTAMPTZ;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_verified_at TIMESTAMPTZ;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS dispatch_notified_at TIMESTAMPTZ;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS ad_id TEXT;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS ad_tag TEXT;
        ALTER TABLE orders ADD COLUMN IF NOT EXISTS ctwa_clid TEXT;

        CREATE TABLE IF NOT EXISTS conversion_events (
          id BIGSERIAL PRIMARY KEY,
          session_id TEXT NOT NULL,
          event_name TEXT NOT NULL,
          ad_id TEXT,
          ad_tag TEXT,
          ctwa_clid TEXT,
          value_usd NUMERIC(10, 2),
          skus_json JSONB NOT NULL DEFAULT '[]'::jsonb,
          meta_capi_sent BOOLEAN NOT NULL DEFAULT FALSE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_hermes_conv_events_ad_event
          ON conversion_events (ad_id, event_name, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_hermes_conv_events_session
          ON conversion_events (session_id, created_at DESC);

        CREATE INDEX IF NOT EXISTS idx_hermes_orders_status_created
          ON orders (status, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_hermes_orders_payment_status
          ON orders (payment_status, created_at DESC);

        CREATE TABLE IF NOT EXISTS weekly_audits (
          id BIGSERIAL PRIMARY KEY,
          period_start TIMESTAMPTZ NOT NULL,
          period_end TIMESTAMPTZ NOT NULL,
          total_chats INTEGER NOT NULL DEFAULT 0,
          total_messages INTEGER NOT NULL DEFAULT 0,
          out_of_stock_products JSONB NOT NULL DEFAULT '[]'::jsonb,
          flagged_failures JSONB NOT NULL DEFAULT '[]'::jsonb,
          recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
          summary JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS scheduled_followups (
          id BIGSERIAL PRIMARY KEY,
          phone_or_session TEXT NOT NULL,
          customer_phone TEXT NOT NULL,
          customer_name TEXT,
          vehicle_label TEXT,
          service_type TEXT NOT NULL DEFAULT 'mantenimiento_general',
          source_message TEXT NOT NULL,
          matched_phrase TEXT NOT NULL,
          target_date DATE NOT NULL,
          reminder_date DATE NOT NULL,
          estimated_value_usd NUMERIC(10,2) NOT NULL DEFAULT 55.00,
          last_inbound_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          status TEXT NOT NULL DEFAULT 'PENDING',
          dispatch_channel TEXT,
          dispatched_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT uq_scheduled_followups_dedup UNIQUE (phone_or_session, target_date, service_type)
        );
        CREATE INDEX IF NOT EXISTS idx_scheduled_followups_due
          ON scheduled_followups (status, reminder_date);
        ALTER TABLE scheduled_followups ADD COLUMN IF NOT EXISTS due_at TIMESTAMPTZ;
        CREATE INDEX IF NOT EXISTS idx_scheduled_followups_due_at
          ON scheduled_followups (status, due_at);
      `);
    })().catch((err) => {
      g.__hermesSchemaPromise = null;
      throw err;
    });
  }

  await g.__hermesSchemaPromise;
  return g.__hermesPgPool;
}

function mapPgCustomerRow(row: Record<string, unknown>): CustomerRecord {
  const rawUrg = String(row.escalation_urgency || "").toLowerCase();
  const escalationUrgency: EscalationUrgency | null =
    rawUrg === "alta" || rawUrg === "media" || rawUrg === "baja" ? rawUrg : null;
  const rawClose = String(row.sales_close_status || "OPEN").toUpperCase();
  const salesCloseStatus: SalesCloseStatus =
    rawClose === "CLOSED_PAID" || rawClose === "ESCALATED_UNCONFIRMED" ? rawClose : "OPEN";
  return {
    phoneOrSession: String(row.phone_or_session || ""),
    name: typeof row.name === "string" ? row.name : null,
    activeVehicle: (row.active_vehicle as VehicleProfile | null) ?? null,
    city: typeof row.city === "string" ? row.city : null,
    customerType: (row.customer_type as CustomerType) || "particular",
    lastQuote: (row.last_quote as LastQuoteSnapshot | null) ?? null,
    commercialState: (row.commercial_state as CommercialState | null) ?? null,
    adId: typeof row.ad_id === "string" ? row.ad_id : null,
    adTag: typeof row.ad_tag === "string" ? row.ad_tag : null,
    ctwaClid: typeof row.ctwa_clid === "string" ? row.ctwa_clid : null,
    adHeadline: typeof row.ad_headline === "string" ? row.ad_headline : null,
    funnelStage: (typeof row.funnel_stage === "string" ? row.funnel_stage : "chat_iniciado") as FunnelStage,
    lastFollowupAt: row.last_followup_at ? new Date(String(row.last_followup_at)).toISOString() : null,
    followupCount: row.followup_count !== null && row.followup_count !== undefined ? Number(row.followup_count) : 0,
    needsHuman: Boolean(row.needs_human),
    escalationReason: typeof row.escalation_reason === "string" ? row.escalation_reason : null,
    escalationSummary: typeof row.escalation_summary === "string" ? row.escalation_summary : null,
    escalationUrgency,
    escalatedAt: row.escalated_at ? new Date(String(row.escalated_at)).toISOString() : null,
    humanTakeoverUntil: row.human_takeover_until ? new Date(String(row.human_takeover_until)).toISOString() : null,
    salesCloseStatus,
    closedPaidUsd: row.closed_paid_usd !== null && row.closed_paid_usd !== undefined ? Number(row.closed_paid_usd) : 0,
    closedPaidAt: row.closed_paid_at ? new Date(String(row.closed_paid_at)).toISOString() : null,
    lastInboundNonce:
      row.last_inbound_nonce !== null && row.last_inbound_nonce !== undefined
        ? Number(row.last_inbound_nonce)
        : 0,
    lastInboundAt: row.last_inbound_at ? new Date(String(row.last_inbound_at)).toISOString() : null,
    lastClaimedNonce:
      row.last_claimed_nonce !== null && row.last_claimed_nonce !== undefined
        ? Number(row.last_claimed_nonce)
        : 0,
    lastRepliedMessageId:
      row.last_replied_message_id !== null && row.last_replied_message_id !== undefined
        ? Number(row.last_replied_message_id)
        : 0,
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : new Date().toISOString(),
  };
}

function mapPgMessageRow(row: Record<string, unknown>): StoredMessageRecord {
  const rawSkus = Array.isArray(row.skus_used) ? row.skus_used.map(String) : [];
  return {
    id: Number(row.id),
    sessionId: String(row.session_id || ""),
    channel: (row.channel as ChannelType) || "demo_web",
    role: row.role === "assistant" ? "assistant" : "user",
    content: String(row.content || ""),
    skusUsed: rawSkus,
    quotedTotalUsd:
      row.quoted_total_usd !== null && row.quoted_total_usd !== undefined
        ? Number(row.quoted_total_usd)
        : null,
    latencyMs:
      row.latency_ms !== null && row.latency_ms !== undefined ? Number(row.latency_ms) : null,
    intentTag: typeof row.intent_tag === "string" ? row.intent_tag : null,
    adId: typeof row.ad_id === "string" ? row.ad_id : null,
    adTag: typeof row.ad_tag === "string" ? row.ad_tag : null,
    ctwaClid: typeof row.ctwa_clid === "string" ? row.ctwa_clid : null,
    qaFlag: row.qa_flag === "good" || row.qa_flag === "fix" ? row.qa_flag : null,
    qaNote: typeof row.qa_note === "string" ? row.qa_note : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
  };
}

const ORDER_SELECT_COLS = `id, session_id, customer_name, phone, vehicle, items_json,
  total_usd, delivery_address, payment_method, status,
  payment_status, receipt_media_id, receipt_reference,
  ad_id, ad_tag, ctwa_clid,
  receipt_received_at, payment_verified_at, dispatch_notified_at, created_at`;

function mapPgOrderRow(row: Record<string, unknown>): OrderRecord {
  const rawItems = Array.isArray(row.items_json)
    ? (row.items_json as OrderRecord["itemsJson"])
    : [];
  const rawStatus = String(row.status || "pending_dispatch");
  const validStatuses: OrderStatus[] = [
    "pending_dispatch",
    "awaiting_payment",
    "payment_pending_verification",
    "ready_for_dispatch",
    "dispatched",
    "completed",
    "cancelled",
  ];
  const status: OrderStatus = validStatuses.includes(rawStatus as OrderStatus)
    ? (rawStatus as OrderStatus)
    : "pending_dispatch";

  const rawPayStatus = String(row.payment_status || "not_applicable");
  const validPayStatuses: PaymentStatus[] = [
    "not_applicable",
    "awaiting_receipt",
    "pending_verification",
    "verified",
    "rejected",
  ];
  const paymentStatus: PaymentStatus = validPayStatuses.includes(rawPayStatus as PaymentStatus)
    ? (rawPayStatus as PaymentStatus)
    : "not_applicable";

  return {
    id: Number(row.id),
    sessionId: String(row.session_id || ""),
    customerName: typeof row.customer_name === "string" ? row.customer_name : null,
    phone: typeof row.phone === "string" ? row.phone : null,
    vehicle: (row.vehicle as VehicleProfile | null) ?? null,
    itemsJson: rawItems,
    totalUsd: Number(row.total_usd || 0),
    deliveryAddress: typeof row.delivery_address === "string" ? row.delivery_address : null,
    paymentMethod: typeof row.payment_method === "string" ? row.payment_method : null,
    status,
    paymentStatus,
    receiptMediaId: typeof row.receipt_media_id === "string" ? row.receipt_media_id : null,
    receiptReference: typeof row.receipt_reference === "string" ? row.receipt_reference : null,
    adId: typeof row.ad_id === "string" ? row.ad_id : null,
    adTag: typeof row.ad_tag === "string" ? row.ad_tag : null,
    ctwaClid: typeof row.ctwa_clid === "string" ? row.ctwa_clid : null,
    receiptReceivedAt: row.receipt_received_at ? new Date(String(row.receipt_received_at)).toISOString() : null,
    paymentVerifiedAt: row.payment_verified_at ? new Date(String(row.payment_verified_at)).toISOString() : null,
    dispatchNotifiedAt: row.dispatch_notified_at ? new Date(String(row.dispatch_notified_at)).toISOString() : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
  };
}

export interface TelegramAlertOptions {
  parseMode?: "Markdown" | "HTML";
  replyMarkup?: Record<string, unknown>;
}

export async function sendTelegramAlert(text: string, opts?: TelegramAlertOptions): Promise<boolean> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId || !text.trim()) return false;

  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: text.slice(0, 3950),
      parse_mode: opts?.parseMode || "Markdown",
      disable_web_page_preview: true,
    };
    if (opts?.replyMarkup) {
      payload.reply_markup = opts.replyMarkup;
    }
    const resp = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

export async function sendTelegramMediaAlert(params: {
  buffer: Buffer;
  mimeType: string;
  filename: string;
  captionHtml: string;
  replyMarkup?: Record<string, unknown>;
}): Promise<boolean> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) return false;

  const isImage = /^image\/(jpeg|jpg|png|webp)$/i.test(params.mimeType || "");
  const tryUpload = async (method: "sendPhoto" | "sendDocument", fieldName: "photo" | "document"): Promise<boolean> => {
    try {
      const form = new FormData();
      form.append("chat_id", chatId);
      const blob = new Blob([new Uint8Array(params.buffer)], {
        type: params.mimeType || "application/octet-stream",
      });
      form.append(fieldName, blob, params.filename || (isImage ? "comprobante.jpg" : "comprobante.pdf"));
      form.append("caption", params.captionHtml.slice(0, 1000));
      form.append("parse_mode", "HTML");
      if (params.replyMarkup) {
        form.append("reply_markup", JSON.stringify(params.replyMarkup));
      }
      const resp = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(10000),
      });
      return resp.ok;
    } catch {
      return false;
    }
  };

  if (isImage) {
    if (await tryUpload("sendPhoto", "photo")) return true;
  }
  if (await tryUpload("sendDocument", "document")) return true;

  return sendTelegramAlert(params.captionHtml, {
    parseMode: "HTML",
    replyMarkup: params.replyMarkup,
  });
}

export async function getCustomer(phoneOrSession: string): Promise<CustomerRecord | null> {
  const key = phoneOrSession.trim();
  if (!key) return null;

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT phone_or_session, name, active_vehicle, city, customer_type, last_quote, commercial_state,
                ad_id, ad_tag, ctwa_clid, ad_headline, funnel_stage, last_followup_at, followup_count,
                needs_human, escalation_reason, escalation_summary, escalation_urgency, escalated_at,
                human_takeover_until, sales_close_status, closed_paid_usd, closed_paid_at,
                last_inbound_nonce, last_inbound_at, last_claimed_nonce, last_replied_message_id, updated_at
         FROM customers WHERE phone_or_session = $1 LIMIT 1`,
        [key]
      );
      if (rows.length > 0) return mapPgCustomerRow(rows[0]);
      return null;
    }
  } catch (err) {
    console.warn("[HermesDB] getCustomer fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  return store.customers[key] || null;
}

export async function upsertCustomer(input: UpsertCustomerInput): Promise<CustomerRecord> {
  const key = input.phoneOrSession.trim();
  const nowIso = new Date().toISOString();

  try {
    const pool = await getPool();
    if (pool) {
      const existing = await getCustomer(key);
      const nextName = input.name !== undefined ? input.name : existing?.name ?? null;
      const nextVehicle = input.activeVehicle !== undefined ? input.activeVehicle : existing?.activeVehicle ?? null;
      const nextCity = input.city !== undefined ? input.city : existing?.city ?? null;
      const nextType: CustomerType = input.customerType || existing?.customerType || "particular";
      const clearLastQuote = input.lastQuote === null;
      const nextLastQuote = input.lastQuote !== undefined ? input.lastQuote : existing?.lastQuote ?? null;
      const nextCommercialState =
        input.commercialState !== undefined ? input.commercialState : existing?.commercialState ?? null;
      const nextAdId = input.adId !== undefined ? input.adId : existing?.adId ?? null;
      const nextAdTag = input.adTag !== undefined ? input.adTag : existing?.adTag ?? null;
      const nextCtwaClid = input.ctwaClid !== undefined ? input.ctwaClid : existing?.ctwaClid ?? null;
      const nextAdHeadline = input.adHeadline !== undefined ? input.adHeadline : existing?.adHeadline ?? null;
      const nextFunnelStage: FunnelStage = input.funnelStage || existing?.funnelStage || "chat_iniciado";

      const { rows } = await pool.query<Record<string, unknown>>(
        `INSERT INTO customers (
           phone_or_session, name, active_vehicle, city, customer_type, last_quote, commercial_state,
           ad_id, ad_tag, ctwa_clid, ad_headline, funnel_stage, updated_at
         )
         VALUES ($1, $2, $3::jsonb, $4, $5, $6::jsonb, $7::jsonb, $9, $10, $11, $12, $13, NOW())
         ON CONFLICT (phone_or_session) DO UPDATE SET
           name = COALESCE(EXCLUDED.name, customers.name),
           active_vehicle = COALESCE(EXCLUDED.active_vehicle, customers.active_vehicle),
           city = COALESCE(EXCLUDED.city, customers.city),
           customer_type = COALESCE(EXCLUDED.customer_type, customers.customer_type),
           last_quote = CASE WHEN $8 THEN NULL ELSE COALESCE(EXCLUDED.last_quote, customers.last_quote) END,
           commercial_state = COALESCE(EXCLUDED.commercial_state, customers.commercial_state),
           ad_id = COALESCE(EXCLUDED.ad_id, customers.ad_id),
           ad_tag = COALESCE(EXCLUDED.ad_tag, customers.ad_tag),
           ctwa_clid = COALESCE(EXCLUDED.ctwa_clid, customers.ctwa_clid),
           ad_headline = COALESCE(EXCLUDED.ad_headline, customers.ad_headline),
           funnel_stage = COALESCE(EXCLUDED.funnel_stage, customers.funnel_stage),
           updated_at = NOW()
         RETURNING phone_or_session, name, active_vehicle, city, customer_type, last_quote, commercial_state,
                   needs_human, escalation_reason, escalation_summary, escalation_urgency, escalated_at, human_takeover_until,
                   sales_close_status, closed_paid_usd, closed_paid_at,
                   ad_id, ad_tag, ctwa_clid, ad_headline, funnel_stage, last_followup_at, followup_count, updated_at`,
        [
          key,
          nextName,
          nextVehicle ? JSON.stringify(nextVehicle) : null,
          nextCity,
          nextType,
          nextLastQuote ? JSON.stringify(nextLastQuote) : null,
          nextCommercialState ? JSON.stringify(nextCommercialState) : null,
          clearLastQuote,
          nextAdId,
          nextAdTag,
          nextCtwaClid,
          nextAdHeadline,
          nextFunnelStage,
        ]
      );
      if (rows.length > 0) return mapPgCustomerRow(rows[0]);
    }
  } catch (err) {
    console.warn("[HermesDB] upsertCustomer fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const prev = store.customers[key];
  const record: CustomerRecord = {
    phoneOrSession: key,
    name: input.name !== undefined ? input.name : prev?.name ?? null,
    activeVehicle: input.activeVehicle !== undefined ? input.activeVehicle : prev?.activeVehicle ?? null,
    city: input.city !== undefined ? input.city : prev?.city ?? null,
    customerType: input.customerType || prev?.customerType || "particular",
    lastQuote: input.lastQuote !== undefined ? input.lastQuote : prev?.lastQuote ?? null,
    commercialState: input.commercialState !== undefined ? input.commercialState : prev?.commercialState ?? null,
    needsHuman: prev?.needsHuman ?? false,
    escalationReason: prev?.escalationReason ?? null,
    escalationSummary: prev?.escalationSummary ?? null,
    escalationUrgency: prev?.escalationUrgency ?? null,
    escalatedAt: prev?.escalatedAt ?? null,
    humanTakeoverUntil: prev?.humanTakeoverUntil ?? null,
    salesCloseStatus: prev?.salesCloseStatus ?? "OPEN",
    closedPaidUsd: prev?.closedPaidUsd ?? 0,
    closedPaidAt: prev?.closedPaidAt ?? null,
    adId: input.adId !== undefined ? input.adId : prev?.adId ?? null,
    adTag: input.adTag !== undefined ? input.adTag : prev?.adTag ?? null,
    ctwaClid: input.ctwaClid !== undefined ? input.ctwaClid : prev?.ctwaClid ?? null,
    adHeadline: input.adHeadline !== undefined ? input.adHeadline : prev?.adHeadline ?? null,
    funnelStage: input.funnelStage || prev?.funnelStage || "chat_iniciado",
    lastFollowupAt: prev?.lastFollowupAt ?? null,
    followupCount: prev?.followupCount ?? 0,
    lastInboundNonce: prev?.lastInboundNonce ?? 0,
    lastInboundAt: prev?.lastInboundAt ?? null,
    lastClaimedNonce: prev?.lastClaimedNonce ?? 0,
    lastRepliedMessageId: prev?.lastRepliedMessageId ?? 0,
    updatedAt: nowIso,
  };
  store.customers[key] = record;
  persistFallbackStore(store);
  return record;
}

export async function getRecentMessages(sessionId: string, limit = 30): Promise<StoredMessageRecord[]> {
  const key = sessionId.trim();
  if (!key) return [];

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT id, session_id, channel, role, content, skus_used, quoted_total_usd,
                latency_ms, intent_tag, ad_id, ad_tag, ctwa_clid, qa_flag, qa_note, created_at
         FROM messages
         WHERE session_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT $2`,
        [key, limit]
      );
      return rows.map(mapPgMessageRow).reverse();
    }
  } catch (err) {
    console.warn("[HermesDB] getRecentMessages fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  return store.messages.filter((m) => m.sessionId === key).slice(-limit);
}

export async function insertMessage(input: InsertMessageInput): Promise<StoredMessageRecord> {
  const skus = Array.isArray(input.skusUsed) ? input.skusUsed : [];
  const total =
    typeof input.quotedTotalUsd === "number" && Number.isFinite(input.quotedTotalUsd)
      ? Number(input.quotedTotalUsd.toFixed(2))
      : null;
  const latency =
    typeof input.latencyMs === "number" && Number.isFinite(input.latencyMs)
      ? Math.max(0, Math.round(input.latencyMs))
      : null;

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `INSERT INTO messages (
           session_id, channel, role, content, skus_used, quoted_total_usd,
           latency_ms, intent_tag, ad_id, ad_tag, ctwa_clid, qa_flag, qa_note, created_at
         )
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
         RETURNING id, session_id, channel, role, content, skus_used, quoted_total_usd,
                   latency_ms, intent_tag, ad_id, ad_tag, ctwa_clid, qa_flag, qa_note, created_at`,
        [
          input.sessionId.trim(),
          input.channel,
          input.role,
          input.content,
          JSON.stringify(skus),
          total,
          latency,
          input.intentTag ?? null,
          input.adId ?? null,
          input.adTag ?? null,
          input.ctwaClid ?? null,
          input.qaFlag ?? null,
          input.qaNote ?? null,
        ]
      );
      if (rows.length > 0) return mapPgMessageRow(rows[0]);
    }
  } catch (err) {
    console.warn("[HermesDB] insertMessage fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const record: StoredMessageRecord = {
    id: store.nextMessageId++,
    sessionId: input.sessionId.trim(),
    channel: input.channel,
    role: input.role,
    content: input.content,
    skusUsed: skus,
    quotedTotalUsd: total,
    latencyMs: latency,
    intentTag: input.intentTag ?? null,
    adId: input.adId ?? null,
    adTag: input.adTag ?? null,
    ctwaClid: input.ctwaClid ?? null,
    qaFlag: input.qaFlag ?? null,
    qaNote: input.qaNote ?? null,
    createdAt: new Date().toISOString(),
  };
  store.messages.push(record);
  if (store.messages.length > 4000) {
    store.messages = store.messages.slice(-4000);
  }
  persistFallbackStore(store);
  return record;
}

export async function updateMessageQaFeedback(
  messageId: number,
  qaFlag: QaFlag,
  qaNote?: string | null
): Promise<{ ok: boolean; updated?: StoredMessageRecord }> {
  const cleanNote = qaNote ? qaNote.trim().slice(0, 500) : null;

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE messages
         SET qa_flag = $2, qa_note = COALESCE($3, qa_note)
         WHERE id = $1
         RETURNING id, session_id, channel, role, content, skus_used, quoted_total_usd,
                   latency_ms, intent_tag, qa_flag, qa_note, created_at`,
        [messageId, qaFlag, cleanNote]
      );
      if (rows.length > 0) {
        return { ok: true, updated: mapPgMessageRow(rows[0]) };
      }
      return { ok: false };
    }
  } catch (err) {
    console.warn("[HermesDB] updateMessageQaFeedback fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const found = store.messages.find((m) => m.id === messageId);
  if (!found) return { ok: false };
  found.qaFlag = qaFlag;
  if (cleanNote !== null) found.qaNote = cleanNote;
  persistFallbackStore(store);
  return { ok: true, updated: found };
}

export async function insertOrder(input: InsertOrderInput): Promise<{ order: OrderRecord; telegramSent: boolean }> {
  const total = Number(Number(input.totalUsd || 0).toFixed(2));
  const status: OrderStatus = input.status || "pending_dispatch";
  const paymentStatus: PaymentStatus = input.paymentStatus || "not_applicable";
  let savedOrder: OrderRecord | null = null;

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `INSERT INTO orders (
           session_id, customer_name, phone, vehicle, items_json,
           total_usd, delivery_address, payment_method, status,
           payment_status, receipt_media_id, receipt_reference,
           ad_id, ad_tag, ctwa_clid, created_at
         )
         VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
         RETURNING ${ORDER_SELECT_COLS}`,
        [
          input.sessionId.trim(),
          input.customerName,
          input.phone,
          input.vehicle ? JSON.stringify(input.vehicle) : null,
          JSON.stringify(input.itemsJson || []),
          total,
          input.deliveryAddress,
          input.paymentMethod,
          status,
          paymentStatus,
          input.receiptMediaId ?? null,
          input.receiptReference ?? null,
          input.adId ?? null,
          input.adTag ?? null,
          input.ctwaClid ?? null,
        ]
      );
      if (rows.length > 0) {
        savedOrder = mapPgOrderRow(rows[0]);
      }
    }
  } catch (err) {
    console.warn("[HermesDB] insertOrder fallback:", err instanceof Error ? err.message : String(err));
  }

  if (!savedOrder) {
    const store = loadFallbackStore();
    savedOrder = {
      id: store.nextOrderId++,
      sessionId: input.sessionId.trim(),
      customerName: input.customerName,
      phone: input.phone,
      vehicle: input.vehicle,
      itemsJson: input.itemsJson || [],
      totalUsd: total,
      deliveryAddress: input.deliveryAddress,
      paymentMethod: input.paymentMethod,
      status,
      paymentStatus,
      receiptMediaId: input.receiptMediaId ?? null,
      receiptReference: input.receiptReference ?? null,
      adId: input.adId ?? null,
      adTag: input.adTag ?? null,
      ctwaClid: input.ctwaClid ?? null,
      receiptReceivedAt: null,
      paymentVerifiedAt: null,
      dispatchNotifiedAt: null,
      createdAt: new Date().toISOString(),
    };
    store.orders.push(savedOrder);
    if (store.orders.length > 500) {
      store.orders = store.orders.slice(-500);
    }
    persistFallbackStore(store);
  }

  const vStr = savedOrder.vehicle
    ? [savedOrder.vehicle.make, savedOrder.vehicle.model, savedOrder.vehicle.year, savedOrder.vehicle.fuel]
        .filter(Boolean)
        .join(" ")
    : "No especificado";
  const itemsList = savedOrder.itemsJson.map((i) => `• ${i.name} ($${Number(i.unitPriceIva).toFixed(2)})`).join("\n");
  const headerTag =
    savedOrder.paymentStatus === "awaiting_receipt"
      ? `💳 *NUEVO PEDIDO MILO #${savedOrder.id} — ESPERANDO COMPROBANTE (NO DESPACHAR)*`
      : `🚨 *NUEVO PEDIDO MILO #${savedOrder.id} — DESPACHO INMEDIATO*`;
  const alertText =
    `${headerTag}\n` +
    `👤 *Cliente:* ${savedOrder.customerName || "Por confirmar"} (${savedOrder.phone || savedOrder.sessionId})\n` +
    `🚗 *Vehículo:* ${vStr}\n` +
    `📍 *Dirección:* ${savedOrder.deliveryAddress || "Por confirmar"}\n` +
    `💳 *Pago:* ${savedOrder.paymentMethod || "Por confirmar"} (${savedOrder.paymentStatus})\n` +
    `🛒 *Items:*\n${itemsList}\n` +
    `💵 *Total c/IVA:* *$${savedOrder.totalUsd.toFixed(2)}*`;

  const telegramSent = await sendTelegramAlert(alertText);
  return { order: savedOrder, telegramSent };
}

export async function listOrders(limit = 60): Promise<OrderRecord[]> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT ${ORDER_SELECT_COLS}
         FROM orders
         ORDER BY CASE
           WHEN payment_status = 'pending_verification' OR status = 'payment_pending_verification' THEN 0
           WHEN status IN ('pending_dispatch', 'ready_for_dispatch') THEN 1
           WHEN status = 'awaiting_payment' THEN 2
           ELSE 3
         END, created_at DESC, id DESC
         LIMIT $1`,
        [limit]
      );
      return rows.map(mapPgOrderRow);
    }
  } catch (err) {
    console.warn("[HermesDB] listOrders fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const rank = (o: OrderRecord) =>
    o.paymentStatus === "pending_verification" || o.status === "payment_pending_verification"
      ? 0
      : o.status === "pending_dispatch" || o.status === "ready_for_dispatch"
      ? 1
      : o.status === "awaiting_payment"
      ? 2
      : 3;
  return [...store.orders]
    .sort((a, b) => {
      const diff = rank(a) - rank(b);
      if (diff !== 0) return diff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, limit);
}

export async function getOrderById(orderId: number): Promise<OrderRecord | null> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT ${ORDER_SELECT_COLS} FROM orders WHERE id = $1 LIMIT 1`,
        [orderId]
      );
      return rows.length > 0 ? mapPgOrderRow(rows[0]) : null;
    }
  } catch (err) {
    console.warn("[HermesDB] getOrderById fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  return store.orders.find((o) => o.id === orderId) || null;
}

export async function getLatestOrderNeedingReceipt(sessionId: string): Promise<OrderRecord | null> {
  const key = sessionId.trim();
  if (!key) return null;
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT ${ORDER_SELECT_COLS}
         FROM orders
         WHERE session_id = $1
           AND payment_status IN ('awaiting_receipt', 'rejected')
           AND status NOT IN ('cancelled', 'completed')
         ORDER BY created_at DESC, id DESC
         LIMIT 1`,
        [key]
      );
      return rows.length > 0 ? mapPgOrderRow(rows[0]) : null;
    }
  } catch (err) {
    console.warn("[HermesDB] getLatestOrderNeedingReceipt fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const candidates = store.orders.filter(
    (o) =>
      o.sessionId === key &&
      (o.paymentStatus === "awaiting_receipt" || o.paymentStatus === "rejected") &&
      o.status !== "cancelled" &&
      o.status !== "completed"
  );
  return candidates.length > 0 ? candidates[candidates.length - 1] : null;
}

export async function markOrderReceiptPendingVerification(params: {
  orderId: number;
  mediaId?: string | null;
  reference?: string | null;
}): Promise<OrderRecord | null> {
  const cleanRef = (params.reference || "Comprobante recibido").trim().slice(0, 260);
  const cleanMedia = params.mediaId ? params.mediaId.trim().slice(0, 180) : null;
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET status = 'payment_pending_verification',
             payment_status = 'pending_verification',
             receipt_media_id = COALESCE($2, receipt_media_id),
             receipt_reference = $3,
             receipt_received_at = NOW()
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [params.orderId, cleanMedia, cleanRef]
      );
      return rows.length > 0 ? mapPgOrderRow(rows[0]) : null;
    }
  } catch (err) {
    console.warn("[HermesDB] markOrderReceiptPendingVerification fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const found = store.orders.find((o) => o.id === params.orderId);
  if (!found) return null;
  found.status = "payment_pending_verification";
  found.paymentStatus = "pending_verification";
  found.receiptMediaId = cleanMedia || found.receiptMediaId;
  found.receiptReference = cleanRef;
  found.receiptReceivedAt = new Date().toISOString();
  persistFallbackStore(store);
  return found;
}

export async function approveOrderPayment(orderId: number): Promise<OrderRecord | null> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET payment_status = 'verified',
             status = 'ready_for_dispatch',
             payment_verified_at = NOW(),
             dispatch_notified_at = NOW()
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [orderId]
      );
      return rows.length > 0 ? mapPgOrderRow(rows[0]) : null;
    }
  } catch (err) {
    console.warn("[HermesDB] approveOrderPayment fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const found = store.orders.find((o) => o.id === orderId);
  if (!found) return null;
  const now = new Date().toISOString();
  found.paymentStatus = "verified";
  found.status = "ready_for_dispatch";
  found.paymentVerifiedAt = now;
  found.dispatchNotifiedAt = now;
  persistFallbackStore(store);
  return found;
}

export async function rejectOrderPayment(orderId: number, reason?: string | null): Promise<OrderRecord | null> {
  const cleanNote = reason ? `Rechazado: ${reason.trim().slice(0, 220)}` : "Rechazado: comprobante incompleto o sin acreditación";
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET payment_status = 'rejected',
             status = 'awaiting_payment',
             receipt_reference = $2
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [orderId, cleanNote]
      );
      return rows.length > 0 ? mapPgOrderRow(rows[0]) : null;
    }
  } catch (err) {
    console.warn("[HermesDB] rejectOrderPayment fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const found = store.orders.find((o) => o.id === orderId);
  if (!found) return null;
  found.paymentStatus = "rejected";
  found.status = "awaiting_payment";
  found.receiptReference = cleanNote;
  persistFallbackStore(store);
  return found;
}

export async function updateOrderStatus(
  orderId: number,
  status: OrderStatus
): Promise<{ ok: boolean; order?: OrderRecord }> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET status = $2
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [orderId, status]
      );
      if (rows.length > 0) return { ok: true, order: mapPgOrderRow(rows[0]) };
      return { ok: false };
    }
  } catch (err) {
    console.warn("[HermesDB] updateOrderStatus fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const found = store.orders.find((o) => o.id === orderId);
  if (!found) return { ok: false };
  found.status = status;
  persistFallbackStore(store);
  return { ok: true, order: found };
}

export async function sendWhatsAppTextDirect(toPhone: string, text: string): Promise<boolean> {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || "").trim();
  const phoneId = META_CONFIG.phoneNumberId247;
  const cleanTo = (toPhone || "").replace(/[^\d]/g, "");
  if (!token || !phoneId || !cleanTo || !text.trim()) return false;

  try {
    const resp = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${phoneId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanTo,
        type: "text",
        text: { body: text.slice(0, 3900) },
      }),
      signal: AbortSignal.timeout(5000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Doble notificación simultánea (ADMIN_NOTIFY_PHONE + COUNTER_NOTIFY_PHONE + Telegram)
 * cuando llega un comprobante de transferencia pendiente por verificar.
 */
export async function notifyReceiptPendingVerification(order: OrderRecord): Promise<{
  adminWaSent: boolean;
  counterWaSent: boolean;
  telegramSent: boolean;
}> {
  const itemsList = order.itemsJson
    .map((i) => `• ${i.qty || 1}x ${i.name} ($${Number(i.unitPriceIva).toFixed(2)})`)
    .join("\n");
  const alertText =
    `⏳ *PENDIENTE POR VERIFICAR — NO CONFIRMADO*\n` +
    `🧾 *Pedido:* #${order.id}\n` +
    `👤 *Cliente:* ${order.customerName || "Por confirmar"} (${order.phone || order.sessionId})\n` +
    `💵 *Monto exacto c/IVA:* *$${order.totalUsd.toFixed(2)}*\n` +
    `🏦 *Cuenta destino:* ${OFFICIAL_BANK_ACCOUNT.bank} ${OFFICIAL_BANK_ACCOUNT.accountNumber} (${OFFICIAL_BANK_ACCOUNT.holderName})\n` +
    `📎 *Referencia / Archivo:* ${order.receiptReference || order.receiptMediaId || "Adjunto recibido"}\n` +
    `📍 *Entrega:* ${order.deliveryAddress || "Por confirmar"}\n` +
    `🛒 *Detalle:*\n${itemsList}\n\n` +
    `⚠️ Verificar acreditación real antes de autorizar despacho o retiro desde /admin-hermes.`;

  const adminPhone = (process.env.ADMIN_NOTIFY_PHONE || "").replace(/[^\d]/g, "");
  const counterPhone = (process.env.COUNTER_NOTIFY_PHONE || "").replace(/[^\d]/g, "");

  const [adminWaSent, counterWaSent, telegramSent] = await Promise.all([
    adminPhone ? sendWhatsAppTextDirect(adminPhone, alertText) : Promise.resolve(false),
    counterPhone && counterPhone !== adminPhone
      ? sendWhatsAppTextDirect(counterPhone, alertText)
      : Promise.resolve(false),
    sendTelegramAlert(alertText),
  ]);

  return { adminWaSent, counterWaSent, telegramSent };
}

export function buildApprovedDispatchMessage(order: OrderRecord): string {
  const addr = order.deliveryAddress || "Pedernales";
  const isPickup = /retiro\s+en\s+(bodega|tienda|local)/i.test(addr);
  const isNational = /env[ií]o\s+nacional|cooperativa|servientrega|tramaco/i.test(addr);
  const itemsText = order.itemsJson
    .map((i) => `• ${i.qty || 1}x ${i.name} — $${Number(i.unitPriceIva).toFixed(2)}`)
    .join("\n");

  const sameDayOk = isWithinSameDayDispatchWindowEC();
  const deliveryInstructions = isPickup
    ? `🏪 *Retiro autorizado en local:* Pedernales, Vía al Carmen (frente a la gasolinera).\n🕒 *Horario:* Lunes a Sábado de 08:00 a 18:00.\nSolo indica tu nombre (*${order.customerName || "titular"}*) y *Pedido #${order.id}* en mostrador.`
    : isNational
    ? `🚚 *Despacho nacional coordinado autorizado:* ${sanitizeMiloLogisticsText(addr)}.\n${sameDayOk ? "Nuestro equipo embala tu pedido hoy mismo y te comparte la foto de la guía de envío apenas salga." : `Nuestro equipo procede a ${AFTER_HOURS_DISPATCH_PHRASE}.`}`
    : `🚚 *Despacho a domicilio autorizado en Pedernales:* ${addr}.\n${sameDayOk ? "Nuestro equipo sale a coordinar la entrega contigo hoy mismo." : "Nuestro equipo deja tu pedido separado hoy en bodega y coordina la entrega en el primer turno hábil."}`;

  return (
    `✅ *¡Pago verificado! Pedido #${order.id} aprobado para despacho*\n\n` +
    `Hola${order.customerName ? ` ${order.customerName}` : ""}, confirmamos la acreditación de tu transferencia por *$${order.totalUsd.toFixed(2)}* con IVA.\n\n` +
    `📦 *Detalle:*\n${itemsText}\n\n` +
    `${deliveryInstructions}\n\n` +
    `Gracias por comprar en *LíderPro Pedernales* (factura electrónica SRI incluida).`
  );
}

export function buildRejectedPaymentMessage(order: OrderRecord, reason?: string | null): string {
  const detail = reason?.trim()
    ? `Motivo indicado por verificación: _${reason.trim()}_.`
    : "El comprobante enviado aún no refleja acreditación en nuestra cuenta de Banco Pichincha o está incompleto.";
  return (
    `⚠️ *Actualización de tu Pedido #${order.id} ($${order.totalUsd.toFixed(2)})*\n\n` +
    `${detail}\n\n` +
    `Por favor envíanos nuevamente la *captura completa del comprobante* (donde se vea fecha, monto, número de comprobante y titular *${OFFICIAL_BANK_ACCOUNT.holderName}* — Banco Pichincha *${OFFICIAL_BANK_ACCOUNT.accountNumber}*) para completar la verificación y liberar tu despacho o retiro.`
  );
}

const OUT_OF_STOCK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Líquido de Frenos DOT", regex: /\b(liquido\s+de\s+frenos?|dot\s*[345])\b/i },
  { label: "Llantas / Neumáticos", regex: /\b(llantas?|neumaticos?|cauchos?|rin(?:es)?\s*\d*|aros?)\b/i },
  { label: "Pastillas / Zapatas / Discos de Freno", regex: /\b(pastillas?|balatas?|zapatas?|discos?\s+de\s+freno|tambores?)\b/i },
  { label: "Parabrisas / Vidrios / Plumillas", regex: /\b(parabrisas?|vidrios?|plumillas?|limpiaparabrisas?)\b/i },
  { label: "Amortiguadores / Suspensión", regex: /\b(amortiguador(?:es)?|terminales?|rotulas?|bujes?|mesas?|suspension)\b/i },
  { label: "Bujías / Encendido", regex: /\b(bujias?|bobinas?|cables?\s+de\s+bujia)\b/i },
  { label: "Embrague / Kit de Clutch", regex: /\b(embrague|clutch|prensa|collarin)\b/i },
  { label: "Bandas / Correas", regex: /\b(bandas?|correas?\s+de\s+distribucion|tensores?)\b/i },
  { label: "Partes Eléctricas / Faros / Alternador", regex: /\b(alternador|arranque|focos?|faros?|retrovisor(?:es)?)\b/i },
];

function extractOutOfStockTerm(text: string): string {
  const norm = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  for (const pat of OUT_OF_STOCK_PATTERNS) {
    if (pat.regex.test(norm)) return pat.label;
  }
  return "Otro repuesto fuera de catálogo";
}

function buildAuditRecommendations(params: {
  totalChats: number;
  flaggedFailures: FlaggedFailureItem[];
  outOfStockRanking: OutOfStockRankItem[];
  unmappedVehicles: Array<{ vehicle: string; count: number }>;
  avgLatencyMs: number | null;
}): string[] {
  const recs: string[] = [];

  if (params.outOfStockRanking.length > 0) {
    const top = params.outOfStockRanking[0];
    recs.push(
      `Evaluar línea nueva o alianza local para "${top.term}" (${top.count} solicitud(es) sin stock esta semana).`
    );
  }

  if (params.unmappedVehicles.length > 0) {
    const names = params.unmappedVehicles.slice(0, 3).map((v) => v.vehicle).join(", ");
    recs.push(
      `Agregar al diccionario vehicular src/data/vehicles.ts los modelos consultados sin ficha exacta: ${names}.`
    );
  }

  if (params.flaggedFailures.length > 0) {
    const hasPriceComplaint = params.flaggedFailures.some((f) =>
      /precio|iva|total|caro|suma|redondeo|calculo/i.test(`${f.qaNote || ""} ${f.hermesReply}`)
    );
    const hasVehicleComplaint = params.flaggedFailures.some((f) =>
      /vehiculo|carro|olvido|modelo|bateria|aceite/i.test(`${f.qaNote || ""} ${f.userPrompt || ""}`)
    );
    if (hasPriceComplaint) {
      recs.push(
        "Revisar los casos marcados en [Corregir] con mención de precio/total y ajustar reglas de emparejamiento."
      );
    }
    if (hasVehicleComplaint) {
      recs.push(
        "Reforzar sinónimos vehiculares y grupos de amperaje en src/lib/hermesCatalog.ts."
      );
    }
    recs.push(
      `Auditar ${params.flaggedFailures.length} respuesta(s) marcada(s) con [⚠️ Corregir] y ajustar reglas si persiste el patrón.`
    );
  }

  if (params.avgLatencyMs !== null && params.avgLatencyMs > 3000) {
    recs.push(
      `Latencia promedio en ${params.avgLatencyMs} ms; revisar tiempo de respuesta del proveedor LLM.`
    );
  }

  if (recs.length === 0) {
    recs.push(
      params.totalChats === 0
        ? "Sin volumen suficiente en los últimos 7 días; esperar tráfico orgánico en WhatsApp."
        : "Operación estable esta semana: 0 fallos QA críticos registrados."
    );
  }

  return recs;
}

async function loadMessagesAndCustomersSince(
  periodStart: Date
): Promise<{
  storageMode: "postgres" | "local_fallback";
  messages: StoredMessageRecord[];
  customers: CustomerRecord[];
}> {
  try {
    const pool = await getPool();
    if (pool) {
      const msgRes = await pool.query<Record<string, unknown>>(
        `SELECT id, session_id, channel, role, content, skus_used, quoted_total_usd,
                latency_ms, intent_tag, ad_id, ad_tag, ctwa_clid, qa_flag, qa_note, created_at
         FROM messages
         WHERE created_at >= $1
         ORDER BY created_at ASC, id ASC`,
        [periodStart.toISOString()]
      );
      const custRes = await pool.query<Record<string, unknown>>(
        `SELECT phone_or_session, name, active_vehicle, city, customer_type, last_quote, commercial_state,
                ad_id, ad_tag, ctwa_clid, ad_headline, funnel_stage, last_followup_at, followup_count,
                needs_human, escalation_reason, escalation_summary, escalation_urgency, escalated_at, updated_at
         FROM customers`
      );
      return {
        storageMode: "postgres",
        messages: msgRes.rows.map(mapPgMessageRow),
        customers: custRes.rows.map(mapPgCustomerRow),
      };
    }
  } catch (err) {
    console.warn("[HermesDB] loadMessagesAndCustomersSince fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const minTs = periodStart.getTime();
  return {
    storageMode: "local_fallback",
    messages: store.messages.filter((m) => new Date(m.createdAt).getTime() >= minTs),
    customers: Object.values(store.customers),
  };
}

function buildWeeklyAuditFromData(params: {
  storageMode: "postgres" | "local_fallback";
  messages: StoredMessageRecord[];
  customers: CustomerRecord[];
  periodStart: Date;
  periodEnd: Date;
  safeDays: number;
}): WeeklyAuditReport {
  const { storageMode, messages, customers, periodStart, periodEnd, safeDays } = params;
  const sessionSet = new Set<string>();
  const channelsBreakdown: Record<string, number> = {};
  const intentsBreakdown: Record<string, number> = {};
  const latencies: number[] = [];

  const lastUserBySession = new Map<string, string>();
  const flaggedFailures: FlaggedFailureItem[] = [];
  const oosBuckets = new Map<string, { count: number; samples: string[] }>();

  for (const m of messages) {
    sessionSet.add(m.sessionId);
    channelsBreakdown[m.channel] = (channelsBreakdown[m.channel] || 0) + 1;
    if (m.intentTag) {
      intentsBreakdown[m.intentTag] = (intentsBreakdown[m.intentTag] || 0) + 1;
    }
    if (m.role === "assistant" && typeof m.latencyMs === "number") {
      latencies.push(m.latencyMs);
    }

    if (m.role === "user") {
      lastUserBySession.set(m.sessionId, m.content);
      if (m.intentTag === "producto_sin_stock") {
        const term = extractOutOfStockTerm(m.content);
        const cur = oosBuckets.get(term) || { count: 0, samples: [] };
        cur.count += 1;
        if (cur.samples.length < 3 && !cur.samples.includes(m.content.slice(0, 120))) {
          cur.samples.push(m.content.slice(0, 120));
        }
        oosBuckets.set(term, cur);
      }
    } else if (m.role === "assistant" && m.qaFlag === "fix") {
      flaggedFailures.push({
        messageId: m.id,
        sessionId: m.sessionId,
        channel: m.channel,
        userPrompt: lastUserBySession.get(m.sessionId) || null,
        hermesReply: m.content,
        qaNote: m.qaNote,
        intentTag: m.intentTag,
        createdAt: m.createdAt,
      });
    }
  }

  const unmappedCounts = new Map<string, number>();
  const minTs = periodStart.getTime();
  for (const c of customers) {
    if (new Date(c.updatedAt).getTime() < minTs) continue;
    const unmapped = c.activeVehicle?.unmappedLabel?.trim();
    if (unmapped) {
      unmappedCounts.set(unmapped, (unmappedCounts.get(unmapped) || 0) + 1);
    }
  }

  const outOfStockRanking: OutOfStockRankItem[] = Array.from(oosBuckets.entries())
    .map(([term, data]) => ({ term, count: data.count, sampleMessages: data.samples }))
    .sort((a, b) => b.count - a.count);

  const unmappedVehicles = Array.from(unmappedCounts.entries())
    .map(([vehicle, count]) => ({ vehicle, count }))
    .sort((a, b) => b.count - a.count);

  const avgLatencyMs =
    latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null;

  const recommendations = buildAuditRecommendations({
    totalChats: sessionSet.size,
    flaggedFailures,
    outOfStockRanking,
    unmappedVehicles,
    avgLatencyMs,
  });

  return {
    auditId: null,
    storageMode,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    daysAnalyzed: safeDays,
    totalChats: sessionSet.size,
    totalMessages: messages.length,
    channelsBreakdown,
    intentsBreakdown,
    avgLatencyMs,
    outOfStockRanking,
    flaggedFailures,
    unmappedVehicles,
    recommendations,
  };
}

export async function generateAndSaveWeeklyAudit(
  days = 7,
  options: { notifyTelegram?: boolean } = {}
): Promise<{ report: WeeklyAuditReport; telegramSent: boolean }> {
  const safeDays = Math.max(1, Math.min(90, Math.round(days)));
  const periodEnd = new Date();
  const periodStart = new Date(periodEnd.getTime() - safeDays * 24 * 60 * 60 * 1000);

  const { storageMode, messages, customers } = await loadMessagesAndCustomersSince(periodStart);
  const report = buildWeeklyAuditFromData({
    storageMode,
    messages,
    customers,
    periodStart,
    periodEnd,
    safeDays,
  });

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<{ id: number }>(
        `INSERT INTO weekly_audits (
           period_start, period_end, total_chats, total_messages,
           out_of_stock_products, flagged_failures, recommendations, summary, created_at
         )
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, NOW())
         RETURNING id`,
        [
          report.periodStart,
          report.periodEnd,
          report.totalChats,
          report.totalMessages,
          JSON.stringify(report.outOfStockRanking),
          JSON.stringify(report.flaggedFailures),
          JSON.stringify(report.recommendations),
          JSON.stringify({
            channelsBreakdown: report.channelsBreakdown,
            intentsBreakdown: report.intentsBreakdown,
            avgLatencyMs: report.avgLatencyMs,
            unmappedVehicles: report.unmappedVehicles,
          }),
        ]
      );
      if (rows.length > 0) {
        report.auditId = Number(rows[0].id);
      }
    }
  } catch (err) {
    console.warn("[HermesDB] insert weekly_audits fallback:", err instanceof Error ? err.message : String(err));
  }

  if (report.auditId === null && report.storageMode === "local_fallback") {
    const store = loadFallbackStore();
    const auditId = store.nextAuditId++;
    report.auditId = auditId;
    store.weeklyAudits.push({
      id: auditId,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      totalChats: report.totalChats,
      report,
      createdAt: new Date().toISOString(),
    });
    if (store.weeklyAudits.length > 50) {
      store.weeklyAudits = store.weeklyAudits.slice(-50);
    }
    persistFallbackStore(store);
  }

  let telegramSent = false;
  if (options.notifyTelegram) {
    const topOos = report.outOfStockRanking
      .slice(0, 3)
      .map((o) => `• ${o.term}: ${o.count}`)
      .join("\n") || "• Ninguno";
    const tgText =
      `📊 *AUDITORÍA SEMANAL MILO (${safeDays} días)*\n` +
      `• *Chats activos:* ${report.totalChats} (${report.totalMessages} mensajes)\n` +
      `• *Alertas [⚠️ Corregir]:* ${report.flaggedFailures.length}\n` +
      `• *Latencia promedio:* ${report.avgLatencyMs ?? "N/D"} ms\n` +
      `• *Top sin stock:*\n${topOos}\n` +
      `• *Recomendación:* ${report.recommendations[0] || "Sin novedades"}`;
    telegramSent = await sendTelegramAlert(tgText);
  }

  return { report, telegramSent };
}

export async function getAdminDashboardSnapshot(params: {
  channel?: string;
  onlyFix?: boolean;
  days?: number;
} = {}): Promise<AdminDashboardSnapshot> {
  const safeDays = Math.max(1, Math.min(90, Math.round(params.days || 7)));
  const periodEnd = new Date();
  const periodStart = new Date(periodEnd.getTime() - safeDays * 24 * 60 * 60 * 1000);

  const [{ storageMode, messages, customers }, orders] = await Promise.all([
    loadMessagesAndCustomersSince(periodStart),
    listOrders(60),
  ]);

  const customerByKey = new Map<string, CustomerRecord>();
  for (const c of customers) customerByKey.set(c.phoneOrSession, c);

  const audit = buildWeeklyAuditFromData({
    storageMode,
    messages,
    customers,
    periodStart,
    periodEnd,
    safeDays,
  });

  const lastUserBySession = new Map<string, string>();
  const turns: AdminChatTurnItem[] = [];

  for (const m of messages) {
    if (m.role === "user") {
      lastUserBySession.set(m.sessionId, m.content);
      continue;
    }
    const cust = customerByKey.get(m.sessionId);
    turns.push({
      messageId: m.id,
      sessionId: m.sessionId,
      channel: m.channel,
      customerName: cust?.name ?? null,
      activeVehicle: cust?.activeVehicle ?? null,
      city: cust?.city ?? null,
      userPrompt: lastUserBySession.get(m.sessionId) || null,
      hermesReply: m.content,
      skusUsed: m.skusUsed,
      quotedTotalUsd: m.quotedTotalUsd,
      latencyMs: m.latencyMs,
      intentTag: m.intentTag,
      adId: m.adId ?? cust?.adId ?? null,
      adTag: m.adTag ?? cust?.adTag ?? null,
      ctwaClid: m.ctwaClid ?? cust?.ctwaClid ?? null,
      funnelStage: cust?.funnelStage,
      qaFlag: m.qaFlag,
      qaNote: m.qaNote,
      createdAt: m.createdAt,
    });
  }

  const chFilter = (params.channel || "all").toLowerCase();
  const filteredTurns = turns
    .filter((t) => (chFilter === "all" ? true : t.channel === chFilter))
    .filter((t) => (params.onlyFix ? t.qaFlag === "fix" : true))
    .reverse()
    .slice(0, 120);

  const escalations: HumanEscalationRecord[] = customers
    .filter((c) => Boolean(c.needsHuman))
    .map((c) => ({
      sessionId: c.phoneOrSession,
      customerName: c.name,
      activeVehicle: c.activeVehicle,
      city: c.city,
      customerType: c.customerType,
      reason: c.escalationReason || "Escalamiento solicitado",
      summary: c.escalationSummary || null,
      urgency: c.escalationUrgency || "alta",
      escalatedAt: c.escalatedAt || c.updatedAt,
    }))
    .sort((a, b) => new Date(b.escalatedAt).getTime() - new Date(a.escalatedAt).getTime());

  return {
    storageMode,
    orders,
    escalations,
    chatTurns: filteredTurns,
    audit,
  };
}

const escalationAlertDebounce = new Map<string, { reasonKey: string; sentAtMs: number }>();
const ESCALATION_DEBOUNCE_MS = 30 * 60 * 1000;

function extractWaDigitsFromSession(phoneOrSession: string, customerPhone?: string | null): string {
  const raw = (customerPhone || "").trim() || phoneOrSession.replace(/^wa:/i, "").trim();
  const digits = raw.replace(/[^\d]/g, "");
  return digits.length >= 9 ? digits : "";
}

function maskWaDigitsForLog(digits: string, fallbackKey: string): string {
  if (digits.length >= 6) {
    return `wa:${digits.slice(0, 4)}*****${digits.slice(-3)}`;
  }
  if (fallbackKey.startsWith("wa:") && fallbackKey.length > 8) {
    return `wa:${fallbackKey.slice(3, 7)}*****${fallbackKey.slice(-3)}`;
  }
  return fallbackKey;
}

export async function flagCustomerHumanEscalation(input: {
  phoneOrSession: string;
  reason: string;
  summary: string;
  urgency: EscalationUrgency;
  customerName?: string | null;
  customerPhone?: string | null;
  city?: string | null;
  adTag?: string | null;
  adId?: string | null;
  quotedTotalUsd?: number | null;
  vehicleLabel?: string | null;
  quotedSummary?: string | null;
  confirmedByClient?: string | null;
  missingFieldsAsked?: string | null;
  actionNeeded?: string | null;
  howToHandle?: string | null;
  suggestedReply?: string | null;
  paymentStatusLabel?: string | null;
  modalidadEntrega?: DeliveryModality | null;
  comprobanteRecibido?: boolean | null;
  recentMessages?: TranscriptMessageSnippet[] | null;
  sendLiveAlerts?: boolean;
  isUpdate?: boolean;
  forceRefresh?: boolean;
}): Promise<{
  ok: boolean;
  adminWaSent: boolean;
  telegramSent: boolean;
  debounced: boolean;
  alertPreviewMasked: string;
}> {
  const key = input.phoneOrSession.trim();
  if (!key) {
    return { ok: false, adminWaSent: false, telegramSent: false, debounced: false, alertPreviewMasked: "" };
  }
  const safeCustomerName = sanitizeCustomerName(input.customerName);
  const safeReason = input.reason.trim().slice(0, 260) || "Atención de asesor humano";
  const safeSummary = input.summary.trim().slice(0, 600);
  const safeUrgency: EscalationUrgency =
    input.urgency === "alta" || input.urgency === "media" || input.urgency === "baja"
      ? input.urgency
      : "alta";
  const reasonKey = safeReason.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 60);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const allowLiveAlerts = input.sendLiveAlerts !== false;
  const forceRefresh = Boolean(input.forceRefresh);

  let debounced = false;
  const memPrev = escalationAlertDebounce.get(key);
  if (!forceRefresh && memPrev && memPrev.reasonKey === reasonKey && nowMs - memPrev.sentAtMs < ESCALATION_DEBOUNCE_MS) {
    debounced = true;
  }

  if (allowLiveAlerts) {
    try {
      const pool = await getPool();
      if (pool) {
        if (!debounced && !forceRefresh) {
          const prevRes = await pool.query<{ escalation_reason: string | null; escalated_at: string | null }>(
            `SELECT escalation_reason, escalated_at FROM customers WHERE phone_or_session = $1 LIMIT 1`,
            [key]
          );
          const prevRow = prevRes.rows[0];
          if (prevRow?.escalated_at && prevRow.escalation_reason) {
            const prevReasonKey = prevRow.escalation_reason.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 60);
            const ageMs = nowMs - new Date(prevRow.escalated_at).getTime();
            if (prevReasonKey === reasonKey && ageMs >= 0 && ageMs < ESCALATION_DEBOUNCE_MS) {
              debounced = true;
            }
          }
        }

        await pool.query(
          `INSERT INTO customers (
             phone_or_session, name, city, needs_human, escalation_reason,
             escalation_summary, escalation_urgency, escalated_at, sales_close_status, updated_at
           )
           VALUES ($1, $2, $3, TRUE, $4, $5, $6, NOW(), 'ESCALATED_UNCONFIRMED', NOW())
           ON CONFLICT (phone_or_session) DO UPDATE SET
             name = COALESCE(EXCLUDED.name, customers.name),
             city = COALESCE(EXCLUDED.city, customers.city),
             needs_human = TRUE,
             escalation_reason = EXCLUDED.escalation_reason,
             escalation_summary = EXCLUDED.escalation_summary,
             escalation_urgency = EXCLUDED.escalation_urgency,
             escalated_at = NOW(),
             sales_close_status = CASE
               WHEN customers.sales_close_status = 'CLOSED_PAID' THEN 'CLOSED_PAID'
               ELSE 'ESCALATED_UNCONFIRMED'
             END,
             updated_at = NOW()`,
          [key, safeCustomerName, input.city ?? null, safeReason, safeSummary, safeUrgency]
        );
      } else {
        const store = loadFallbackStore();
        const prev = store.customers[key];
        store.customers[key] = {
          phoneOrSession: key,
          name: safeCustomerName ?? sanitizeCustomerName(prev?.name) ?? null,
          activeVehicle: prev?.activeVehicle ?? null,
          city: input.city ?? prev?.city ?? null,
          customerType: prev?.customerType ?? "particular",
          lastQuote: prev?.lastQuote ?? null,
          commercialState: prev?.commercialState ?? null,
          needsHuman: true,
          escalationReason: safeReason,
          escalationSummary: safeSummary,
          escalationUrgency: safeUrgency,
          escalatedAt: nowIso,
          updatedAt: nowIso,
        };
        persistFallbackStore(store);
      }
    } catch (err) {
      console.warn("[HermesDB] flagCustomerHumanEscalation fallback:", err instanceof Error ? err.message : String(err));
    }
  }

  const digits = extractWaDigitsFromSession(key, input.customerPhone);
  const maskedPhone = maskWaDigitsForLog(digits, key);
  const clientContactPrivate = digits ? `https://wa.me/${digits}` : key;
  const isPedernalesLocal = isPedernalesLocalCity(input.city);
  const quotedLine = [input.vehicleLabel, input.quotedSummary || safeSummary].filter(Boolean).join(" | ");
  const confirmedBlock =
    input.confirmedByClient?.trim() || `• ${quotedLine || "Consulta en curso"}`;
  const missingBlock =
    input.missingFieldsAsked?.trim() ||
    input.actionNeeded?.trim() ||
    (isPedernalesLocal
      ? "Modalidad en Pedernales (¿Retiro en local con efectivo/tarjeta/transferencia o Entrega a domicilio con pago previo?) · Comprobante de pago"
      : "Comprobante de transferencia (obligatorio antes de despachar y emitir guía)");
  const suggestedLine = sanitizeMiloLogisticsText(
    input.suggestedReply?.trim() ||
      (isPedernalesLocal
        ? `${buildWarmEcuadorianGreeting(safeCustomerName)}, soy el asesor de LíderPro Pedernales. ¿Prefieres retirar en nuestro local (Vía al Carmen, frente a la gasolinera; aceptamos efectivo, tarjeta o transferencia) o entrega a domicilio en Pedernales (previo pago por transferencia)?`
        : `${buildWarmEcuadorianGreeting(safeCustomerName)}, soy el asesor de LíderPro Pedernales. Ya revisé tu consulta completa para confirmarte el detalle y coordinar tu transferencia antes del despacho.`),
    new Date(),
    { isPedernalesLocal }
  );

  let recentMessages: TranscriptMessageSnippet[] = Array.isArray(input.recentMessages)
    ? input.recentMessages
    : [];
  if (recentMessages.length === 0) {
    try {
      const dbMsgs = await getRecentMessages(key, 6);
      recentMessages = dbMsgs.map((m) => ({
        role: m.role,
        content: m.content,
        createdAt: m.createdAt,
        intentTag: m.intentTag,
      }));
    } catch {
      recentMessages = [];
    }
  }

  const modalidadEntrega: DeliveryModality =
    input.modalidadEntrega || (isPedernalesLocal ? "PENDIENTE" : "ENVIO_NACIONAL");
  const paymentBadge = input.paymentStatusLabel
    ? input.paymentStatusLabel
    : resolveEscalationPaymentBadge({
        comprobanteRecibido: Boolean(input.comprobanteRecibido),
        modalidadEntrega,
      }).label;

  const buildAlertBody = (contactRef: string): string =>
    formatVerifiedEscalationAlert({
      urgency: safeUrgency,
      customerName: safeCustomerName,
      contactRef,
      city: input.city,
      adTag: input.adTag,
      reason: safeReason,
      confirmedByClient: confirmedBlock,
      missingFieldsAsked: missingBlock,
      suggestedReply: suggestedLine,
      isUpdate: input.isUpdate,
      paymentStatusLabel: paymentBadge,
      modalidadEntrega,
      recentMessages,
    });

  const telegramHtmlBody = formatVerifiedEscalationAlertHtml({
    urgency: safeUrgency,
    customerName: safeCustomerName,
    phoneDigits: digits || null,
    contactRef: clientContactPrivate,
    city: input.city,
    adTag: input.adTag,
    adId: input.adId ?? null,
    reason: safeReason,
    confirmedByClient: confirmedBlock,
    missingFieldsAsked: missingBlock,
    suggestedReply: suggestedLine,
    isUpdate: input.isUpdate,
    paymentStatusLabel: paymentBadge,
    modalidadEntrega,
    comprobanteRecibido: Boolean(input.comprobanteRecibido),
    quotedTotalUsd: input.quotedTotalUsd ?? null,
    recentMessages,
  });

  const privateAlertText = buildAlertBody(clientContactPrivate);
  const alertPreviewMasked = buildAlertBody(maskedPhone);

  let adminWaSent = false;
  let telegramSent = false;
  if (allowLiveAlerts && !debounced) {
    escalationAlertDebounce.set(key, { reasonKey, sentAtMs: nowMs });
    const adminPhone = (process.env.ADMIN_NOTIFY_PHONE || "").replace(/[^\d]/g, "");
    const inlineKeyboard = buildEscalationInlineKeyboard(digits);
    const [waOk, tgOk] = await Promise.all([
      adminPhone ? sendWhatsAppTextDirect(adminPhone, privateAlertText) : Promise.resolve(false),
      sendTelegramAlert(telegramHtmlBody, {
        parseMode: "HTML",
        replyMarkup: inlineKeyboard,
      }),
    ]);
    adminWaSent = waOk;
    telegramSent = tgOk;
  }

  return { ok: true, adminWaSent, telegramSent, debounced, alertPreviewMasked };
}

export async function setCustomerHumanTakeover(
  phoneOrSession: string,
  durationMs: number = HUMAN_TAKEOVER_DEFAULT_MS
): Promise<{ ok: boolean; humanTakeoverUntil: string }> {
  const key = phoneOrSession.trim();
  const safeMs = Math.max(60_000, Math.min(24 * 60 * 60 * 1000, Number(durationMs) || HUMAN_TAKEOVER_DEFAULT_MS));
  const untilIso = new Date(Date.now() + safeMs).toISOString();
  const nowIso = new Date().toISOString();
  if (!key) return { ok: false, humanTakeoverUntil: untilIso };

  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `INSERT INTO customers (phone_or_session, needs_human, human_takeover_until, updated_at)
         VALUES ($1, TRUE, $2::timestamptz, NOW())
         ON CONFLICT (phone_or_session) DO UPDATE SET
           needs_human = TRUE,
           human_takeover_until = $2::timestamptz,
           commercial_state = jsonb_set(
             COALESCE(customers.commercial_state, '{}'::jsonb),
             '{escalationContext,lastHumanInterventionAt}',
             to_jsonb($3::text),
             true
           ),
           updated_at = NOW()`,
        [key, untilIso, nowIso]
      );
      return { ok: true, humanTakeoverUntil: untilIso };
    }
  } catch (err) {
    console.warn("[HermesDB] setCustomerHumanTakeover fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (store.customers[key]) {
    store.customers[key].needsHuman = true;
    store.customers[key].humanTakeoverUntil = untilIso;
    store.customers[key].updatedAt = nowIso;
    persistFallbackStore(store);
    return { ok: true, humanTakeoverUntil: untilIso };
  }
  return { ok: false, humanTakeoverUntil: untilIso };
}

export async function resolveCustomerHumanEscalation(phoneOrSession: string): Promise<{ ok: boolean }> {
  const key = phoneOrSession.trim();
  if (!key) return { ok: false };

  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query(
        `UPDATE customers
         SET needs_human = FALSE,
             escalation_reason = NULL,
             escalation_summary = NULL,
             escalation_urgency = NULL,
             escalated_at = NULL,
             human_takeover_until = NULL,
             commercial_state = CASE
               WHEN commercial_state ? 'escalationContext' THEN
                 commercial_state #- '{escalationContext,lastHumanInterventionAt}'
               ELSE commercial_state
             END,
             updated_at = NOW()
         WHERE phone_or_session = $1`,
        [key]
      );
      return { ok: (res.rowCount ?? 0) > 0 };
    }
  } catch (err) {
    console.warn("[HermesDB] resolveCustomerHumanEscalation fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (store.customers[key]) {
    store.customers[key].needsHuman = false;
    store.customers[key].escalationReason = null;
    store.customers[key].escalationSummary = null;
    store.customers[key].escalationUrgency = null;
    store.customers[key].escalatedAt = null;
    store.customers[key].humanTakeoverUntil = null;
    persistFallbackStore(store);
    return { ok: true };
  }
  return { ok: false };
}

/**
 * Transición autorizada explícita: `ESCALATED_UNCONFIRMED` (o `OPEN`) → `CLOSED_PAID`.
 * Ningún pedido o cotización se contabiliza como cobrado sin pasar por esta confirmación humana explícita.
 */
export async function confirmCustomerClosePaid(input: {
  sessionId: string;
  confirmedUsd: number;
  operatorNote?: string | null;
}): Promise<{ ok: boolean; customer: CustomerRecord | null }> {
  const key = input.sessionId.trim();
  const amount = Number(input.confirmedUsd);
  if (!key || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, customer: null };
  }
  const rounded = Number(amount.toFixed(2));
  const nowIso = new Date().toISOString();

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE customers
         SET sales_close_status = 'CLOSED_PAID',
             closed_paid_usd = $2,
             closed_paid_at = NOW(),
             funnel_stage = 'pedido_confirmado',
             needs_human = FALSE,
             updated_at = NOW()
         WHERE phone_or_session = $1
         RETURNING phone_or_session, name, active_vehicle, city, customer_type, last_quote, commercial_state,
                   ad_id, ad_tag, ctwa_clid, ad_headline, funnel_stage, last_followup_at, followup_count,
                   needs_human, escalation_reason, escalation_summary, escalation_urgency, escalated_at,
                   sales_close_status, closed_paid_usd, closed_paid_at, updated_at`,
        [key, rounded]
      );
      if (rows.length > 0) {
        return { ok: true, customer: mapPgCustomerRow(rows[0]) };
      }
      return { ok: false, customer: null };
    }
  } catch (err) {
    console.warn("[HermesDB] confirmCustomerClosePaid fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const found = store.customers[key];
  if (!found) return { ok: false, customer: null };
  found.salesCloseStatus = "CLOSED_PAID";
  found.closedPaidUsd = rounded;
  found.closedPaidAt = nowIso;
  found.funnelStage = "pedido_confirmado";
  found.needsHuman = false;
  found.updatedAt = nowIso;
  persistFallbackStore(store);
  return { ok: true, customer: found };
}

export async function getCachedVehicleSpec(cacheKey: string): Promise<VehicleSpecCacheEntry | null> {
  const key = cacheKey.trim().toLowerCase().slice(0, 180);
  if (!key) return null;
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT cache_key, vehicle_label, query_text, spec_summary, source_label, created_at
         FROM vehicle_spec_cache
         WHERE cache_key = $1
         LIMIT 1`,
        [key]
      );
      if (rows.length > 0) {
        const r = rows[0];
        return {
          cacheKey: String(r.cache_key),
          vehicleLabel: String(r.vehicle_label),
          queryText: String(r.query_text),
          specSummary: String(r.spec_summary),
          sourceLabel: typeof r.source_label === "string" ? r.source_label : null,
          createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : new Date().toISOString(),
        };
      }
      return null;
    }
  } catch {
    // fallback below
  }
  const store = loadFallbackStore();
  return store.vehicleSpecCache?.[key] || null;
}

export async function setCachedVehicleSpec(entry: {
  cacheKey: string;
  vehicleLabel: string;
  queryText: string;
  specSummary: string;
  sourceLabel?: string | null;
}): Promise<void> {
  const key = entry.cacheKey.trim().toLowerCase().slice(0, 180);
  if (!key || !entry.specSummary.trim()) return;
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `INSERT INTO vehicle_spec_cache (cache_key, vehicle_label, query_text, spec_summary, source_label, created_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (cache_key) DO UPDATE SET
           spec_summary = EXCLUDED.spec_summary,
           source_label = EXCLUDED.source_label,
           created_at = NOW()`,
        [key, entry.vehicleLabel.slice(0, 120), entry.queryText.slice(0, 160), entry.specSummary.slice(0, 900), entry.sourceLabel ?? null]
      );
      return;
    }
  } catch {
    // fallback below
  }
  const store = loadFallbackStore();
  if (!store.vehicleSpecCache) store.vehicleSpecCache = {};
  store.vehicleSpecCache[key] = {
    cacheKey: key,
    vehicleLabel: entry.vehicleLabel,
    queryText: entry.queryText,
    specSummary: entry.specSummary,
    sourceLabel: entry.sourceLabel ?? null,
    createdAt: new Date().toISOString(),
  };
  persistFallbackStore(store);
}

const warmWebhookDedup = new Set<string>();

/**
 * Reclama de forma atómica un ID de mensaje de Meta (idempotencia en memoria + Neon Postgres)
 * para evitar dobles respuestas ante reintentos o ráfagas de entrega.
 * Devuelve true solo la primera vez que se observa `dedupKey`.
 */
export async function claimWebhookMessageId(dedupKey: string): Promise<boolean> {
  const key = (dedupKey || "").trim().slice(0, 180);
  if (!key) return true;

  if (warmWebhookDedup.has(key)) return false;
  warmWebhookDedup.add(key);
  if (warmWebhookDedup.size > 2500) {
    const first = warmWebhookDedup.values().next().value;
    if (first) warmWebhookDedup.delete(first);
  }

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<{ dedup_key: string }>(
        `INSERT INTO webhook_dedup (dedup_key, created_at)
         VALUES ($1, NOW())
         ON CONFLICT (dedup_key) DO NOTHING
         RETURNING dedup_key`,
        [key]
      );
      if (Math.random() < 0.02) {
        void pool.query(`DELETE FROM webhook_dedup WHERE created_at < NOW() - INTERVAL '7 days'`).catch(() => {});
      }
      return rows.length > 0;
    }
  } catch {
    // Si Postgres no responde, la deduplicación en memoria cálida sigue protegiendo esta instancia
  }

  return true;
}

export interface ConversionEventInput {
  sessionId: string;
  eventName: FunnelStage | "QualifiedLead" | "Purchase";
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  valueUsd?: number | null;
  skusUsed?: string[];
  metaCapiSent?: boolean;
}

export interface PendingFollowupItem {
  sessionId: string;
  customerName: string | null;
  activeVehicle: VehicleProfile | null;
  adTag: string | null;
  adId: string | null;
  funnelStage: FunnelStage;
  quotedTotalUsd: number | null;
  updatedAt: string;
}

export async function recordConversionEvent(input: ConversionEventInput): Promise<void> {
  const cleanSession = input.sessionId.trim();
  if (!cleanSession) return;
  const val =
    typeof input.valueUsd === "number" && Number.isFinite(input.valueUsd)
      ? Number(input.valueUsd.toFixed(2))
      : null;
  const skus = Array.isArray(input.skusUsed) ? input.skusUsed.slice(0, 12) : [];

  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `INSERT INTO conversion_events (
           session_id, event_name, ad_id, ad_tag, ctwa_clid, value_usd, skus_json, meta_capi_sent, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, NOW())`,
        [
          cleanSession,
          input.eventName,
          input.adId ?? null,
          input.adTag ?? null,
          input.ctwaClid ?? null,
          val,
          JSON.stringify(skus),
          Boolean(input.metaCapiSent),
        ]
      );
      return;
    }
  } catch (err) {
    console.warn("[HermesDB] recordConversionEvent fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (!store.conversionEvents) store.conversionEvents = [];
  store.conversionEvents.push({
    id: store.conversionEvents.length + 1,
    sessionId: cleanSession,
    eventName: input.eventName,
    adId: input.adId ?? null,
    adTag: input.adTag ?? null,
    ctwaClid: input.ctwaClid ?? null,
    valueUsd: val,
    skusUsed: skus,
    createdAt: new Date().toISOString(),
  });
  if (store.conversionEvents.length > 2000) {
    store.conversionEvents = store.conversionEvents.slice(-2000);
  }
  persistFallbackStore(store);
}

export async function listPending24hFollowups(
  minAgeMinutes = 120,
  maxAgeHours = 20
): Promise<PendingFollowupItem[]> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `SELECT c.phone_or_session, c.name, c.active_vehicle, c.ad_tag, c.ad_id, c.funnel_stage,
                c.commercial_state, c.updated_at
         FROM customers c
         WHERE c.phone_or_session LIKE 'wa:%'
           AND c.funnel_stage IN ('producto_cotizado', 'objecion')
           AND COALESCE(c.followup_count, 0) = 0
           AND c.updated_at <= NOW() - ($1::text || ' minutes')::interval
           AND c.updated_at >= NOW() - ($2::text || ' hours')::interval
           AND NOT EXISTS (
             SELECT 1 FROM orders o
             WHERE o.session_id = c.phone_or_session AND o.status <> 'cancelled'
           )
         ORDER BY c.updated_at DESC
         LIMIT 50`,
        [String(minAgeMinutes), String(maxAgeHours)]
      );
      return rows.map((r) => {
        const cs = (r.commercial_state as CommercialState | null) ?? null;
        const cartTotal = cs?.cartItems?.length
          ? Number(cs.cartItems.reduce((acc, i) => acc + i.unitPriceIva * (i.qty || 1), 0).toFixed(2))
          : null;
        return {
          sessionId: String(r.phone_or_session || ""),
          customerName: typeof r.name === "string" ? r.name : null,
          activeVehicle: (r.active_vehicle as VehicleProfile | null) ?? null,
          adTag: typeof r.ad_tag === "string" ? r.ad_tag : null,
          adId: typeof r.ad_id === "string" ? r.ad_id : null,
          funnelStage: (typeof r.funnel_stage === "string" ? r.funnel_stage : "producto_cotizado") as FunnelStage,
          quotedTotalUsd: cartTotal,
          updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        };
      });
    }
  } catch (err) {
    console.warn("[HermesDB] listPending24hFollowups fallback:", err instanceof Error ? err.message : String(err));
  }
  return [];
}

/**
 * Ventana atómica de agrupación de ráfagas de WhatsApp en Postgres (3.0s).
 * Elimina cualquier dependencia de RAM local entre invocaciones Serverless paralelas.
 */
export const PG_DEBOUNCE_WINDOW_MS = 3000;

export interface RegisterInboundBurstInput {
  sessionId: string;
  channel: ChannelType;
  content: string;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
}

export interface RegisterInboundBurstResult {
  messageId: number;
  nonce: number;
  lastInboundAt: string;
  storageMode: "postgres" | "local_fallback";
}

export interface ClaimInboundBurstResult {
  won: boolean;
  status: "winner" | "superseded";
  expectedNonce: number;
  currentNonce: number;
  consolidatedText: string | null;
  burstMessageIds: number[];
  messageCount: number;
  storageMode: "postgres" | "local_fallback";
}

/**
 * Fase 1 del Debouncer Atómico en Postgres:
 * Persiste de inmediato el mensaje entrante en `messages` e incrementa atómicamente
 * `customers.last_inbound_nonce` + `customers.last_inbound_at` dentro de una transacción.
 */
export async function registerInboundBurstMessage(
  input: RegisterInboundBurstInput
): Promise<RegisterInboundBurstResult> {
  const key = input.sessionId.trim();
  const cleanContent = input.content.trim();
  const nowIso = new Date().toISOString();

  try {
    const pool = await getPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const msgRes = await client.query<{ id: string | number }>(
          `INSERT INTO messages (
             session_id, channel, role, content, skus_used, intent_tag, ad_id, ad_tag, ctwa_clid, created_at
           )
           VALUES ($1, $2, 'user', $3, '[]'::jsonb, 'inbound_burst', $4, $5, $6, NOW())
           RETURNING id`,
          [
            key,
            input.channel,
            cleanContent,
            input.adId ?? null,
            input.adTag ?? null,
            input.ctwaClid ?? null,
          ]
        );
        const messageId = Number(msgRes.rows[0]?.id || 0);

        const custRes = await client.query<{
          last_inbound_nonce: string | number;
          last_inbound_at: string | Date;
        }>(
          `INSERT INTO customers (
             phone_or_session, last_inbound_nonce, last_inbound_at, ad_id, ad_tag, ctwa_clid, updated_at
           )
           VALUES ($1, 1, NOW(), $2, $3, $4, NOW())
           ON CONFLICT (phone_or_session) DO UPDATE SET
             last_inbound_nonce = COALESCE(customers.last_inbound_nonce, 0) + 1,
             last_inbound_at = NOW(),
             ad_id = COALESCE(EXCLUDED.ad_id, customers.ad_id),
             ad_tag = COALESCE(EXCLUDED.ad_tag, customers.ad_tag),
             ctwa_clid = COALESCE(EXCLUDED.ctwa_clid, customers.ctwa_clid),
             updated_at = NOW()
           RETURNING last_inbound_nonce, last_inbound_at`,
          [key, input.adId ?? null, input.adTag ?? null, input.ctwaClid ?? null]
        );
        await client.query("COMMIT");

        const nonce = Number(custRes.rows[0]?.last_inbound_nonce || 1);
        const lastInboundAt = custRes.rows[0]?.last_inbound_at
          ? new Date(String(custRes.rows[0].last_inbound_at)).toISOString()
          : nowIso;
        return { messageId, nonce, lastInboundAt, storageMode: "postgres" };
      } catch (txErr) {
        await client.query("ROLLBACK").catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
    }
  } catch (err) {
    console.warn(
      "[HermesDB] registerInboundBurstMessage fallback:",
      err instanceof Error ? err.message : String(err)
    );
  }

  const store = loadFallbackStore();
  const messageId = store.nextMessageId++;
  store.messages.push({
    id: messageId,
    sessionId: key,
    channel: input.channel,
    role: "user",
    content: cleanContent,
    skusUsed: [],
    quotedTotalUsd: null,
    latencyMs: null,
    intentTag: "inbound_burst",
    adId: input.adId ?? null,
    adTag: input.adTag ?? null,
    ctwaClid: input.ctwaClid ?? null,
    qaFlag: null,
    qaNote: null,
    createdAt: nowIso,
  });
  if (store.messages.length > 4000) {
    store.messages = store.messages.slice(-4000);
  }

  const prev = store.customers[key];
  const nextNonce = (prev?.lastInboundNonce ?? 0) + 1;
  store.customers[key] = {
    phoneOrSession: key,
    name: prev?.name ?? null,
    activeVehicle: prev?.activeVehicle ?? null,
    city: prev?.city ?? null,
    customerType: prev?.customerType ?? "particular",
    lastQuote: prev?.lastQuote ?? null,
    commercialState: prev?.commercialState ?? null,
    adId: input.adId ?? prev?.adId ?? null,
    adTag: input.adTag ?? prev?.adTag ?? null,
    ctwaClid: input.ctwaClid ?? prev?.ctwaClid ?? null,
    adHeadline: prev?.adHeadline ?? null,
    funnelStage: prev?.funnelStage ?? "chat_iniciado",
    lastFollowupAt: prev?.lastFollowupAt ?? null,
    followupCount: prev?.followupCount ?? 0,
    needsHuman: prev?.needsHuman ?? false,
    escalationReason: prev?.escalationReason ?? null,
    escalationSummary: prev?.escalationSummary ?? null,
    escalationUrgency: prev?.escalationUrgency ?? null,
    escalatedAt: prev?.escalatedAt ?? null,
    salesCloseStatus: prev?.salesCloseStatus ?? "OPEN",
    closedPaidUsd: prev?.closedPaidUsd ?? 0,
    closedPaidAt: prev?.closedPaidAt ?? null,
    lastInboundNonce: nextNonce,
    lastInboundAt: nowIso,
    lastClaimedNonce: prev?.lastClaimedNonce ?? 0,
    lastRepliedMessageId: prev?.lastRepliedMessageId ?? 0,
    updatedAt: nowIso,
  };
  persistFallbackStore(store);

  return { messageId, nonce: nextNonce, lastInboundAt: nowIso, storageMode: "local_fallback" };
}

/**
 * Fase 2 del Debouncer Atómico en Postgres:
 * Tras la espera corta (`2.0s–2.2s`), bloquea la fila del cliente con `FOR UPDATE` y verifica
 * si `last_inbound_nonce` sigue siendo `expectedNonce` y no ha sido reclamado aún.
 *  - Si otro request más reciente incrementó el nonce -> devuelve `status: "superseded"` (won=false).
 *  - Si sigue siendo el ganador -> consolida todos los mensajes entrantes no respondidos de la ráfaga
 *    y marca `last_claimed_nonce` + `last_replied_message_id` atómicamente.
 */
export async function claimInboundBurstIfWinner(
  sessionId: string,
  expectedNonce: number
): Promise<ClaimInboundBurstResult> {
  const key = sessionId.trim();

  try {
    const pool = await getPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const custRes = await client.query<{
          last_inbound_nonce: string | number;
          last_claimed_nonce: string | number;
          last_replied_message_id: string | number;
        }>(
          `SELECT last_inbound_nonce, last_claimed_nonce, last_replied_message_id
           FROM customers
           WHERE phone_or_session = $1
           FOR UPDATE`,
          [key]
        );

        const row = custRes.rows[0];
        const currentNonce = Number(row?.last_inbound_nonce || 0);
        const claimedNonce = Number(row?.last_claimed_nonce || 0);
        const lastRepliedId = Number(row?.last_replied_message_id || 0);

        if (!row || currentNonce !== expectedNonce || claimedNonce >= expectedNonce) {
          await client.query("COMMIT");
          return {
            won: false,
            status: "superseded",
            expectedNonce,
            currentNonce,
            consolidatedText: null,
            burstMessageIds: [],
            messageCount: 0,
            storageMode: "postgres",
          };
        }

        const msgRes = await client.query<{ id: string | number; content: string }>(
          `SELECT id, content
           FROM messages
           WHERE session_id = $1
             AND role = 'user'
             AND id > GREATEST(
               $2::bigint,
               COALESCE(
                 (SELECT MAX(id) FROM messages WHERE session_id = $1 AND role = 'assistant'),
                 0
               )
             )
             AND created_at >= NOW() - INTERVAL '3 minutes'
           ORDER BY id ASC`,
          [key, lastRepliedId]
        );

        let burstRows = msgRes.rows;
        if (burstRows.length === 0) {
          const fallbackLatest = await client.query<{ id: string | number; content: string }>(
            `SELECT id, content
             FROM messages
             WHERE session_id = $1 AND role = 'user'
             ORDER BY id DESC
             LIMIT 1`,
            [key]
          );
          burstRows = fallbackLatest.rows;
        }

        const burstMessageIds = burstRows.map((r) => Number(r.id));
        const maxMsgId =
          burstMessageIds.length > 0 ? Math.max(lastRepliedId, ...burstMessageIds) : lastRepliedId;
        const consolidatedText = burstRows
          .map((r) => String(r.content || "").trim())
          .filter(Boolean)
          .join("\n")
          .trim();

        await client.query(
          `UPDATE customers
           SET last_claimed_nonce = $2,
               last_replied_message_id = GREATEST(COALESCE(last_replied_message_id, 0), $3),
               updated_at = NOW()
           WHERE phone_or_session = $1`,
          [key, expectedNonce, maxMsgId]
        );
        await client.query("COMMIT");

        return {
          won: Boolean(consolidatedText),
          status: consolidatedText ? "winner" : "superseded",
          expectedNonce,
          currentNonce,
          consolidatedText: consolidatedText || null,
          burstMessageIds,
          messageCount: burstMessageIds.length,
          storageMode: "postgres",
        };
      } catch (txErr) {
        await client.query("ROLLBACK").catch(() => {});
        throw txErr;
      } finally {
        client.release();
      }
    }
  } catch (err) {
    console.warn(
      "[HermesDB] claimInboundBurstIfWinner fallback:",
      err instanceof Error ? err.message : String(err)
    );
  }

  const store = loadFallbackStore();
  const cust = store.customers[key];
  const currentNonce = cust?.lastInboundNonce ?? 0;
  const claimedNonce = cust?.lastClaimedNonce ?? 0;
  const lastRepliedId = cust?.lastRepliedMessageId ?? 0;

  if (!cust || currentNonce !== expectedNonce || claimedNonce >= expectedNonce) {
    return {
      won: false,
      status: "superseded",
      expectedNonce,
      currentNonce,
      consolidatedText: null,
      burstMessageIds: [],
      messageCount: 0,
      storageMode: "local_fallback",
    };
  }

  const maxAssistantId = store.messages
    .filter((m) => m.sessionId === key && m.role === "assistant")
    .reduce((acc, m) => Math.max(acc, m.id), 0);
  const cutoffId = Math.max(lastRepliedId, maxAssistantId);
  const cutoffTs = Date.now() - 3 * 60 * 1000;

  let burstMsgs = store.messages.filter(
    (m) =>
      m.sessionId === key &&
      m.role === "user" &&
      m.id > cutoffId &&
      new Date(m.createdAt).getTime() >= cutoffTs
  );
  if (burstMsgs.length === 0) {
    const latest = store.messages.filter((m) => m.sessionId === key && m.role === "user").slice(-1);
    burstMsgs = latest;
  }

  const burstMessageIds = burstMsgs.map((m) => m.id);
  const maxMsgId =
    burstMessageIds.length > 0 ? Math.max(lastRepliedId, ...burstMessageIds) : lastRepliedId;
  const consolidatedText = burstMsgs
    .map((m) => m.content.trim())
    .filter(Boolean)
    .join("\n")
    .trim();

  cust.lastClaimedNonce = expectedNonce;
  cust.lastRepliedMessageId = Math.max(cust.lastRepliedMessageId ?? 0, maxMsgId);
  cust.updatedAt = new Date().toISOString();
  persistFallbackStore(store);

  return {
    won: Boolean(consolidatedText),
    status: consolidatedText ? "winner" : "superseded",
    expectedNonce,
    currentNonce,
    consolidatedText: consolidatedText || null,
    burstMessageIds,
    messageCount: burstMessageIds.length,
    storageMode: "local_fallback",
  };
}

/**
 * Verifica antes de enviar a WhatsApp si el nonce de ráfaga sigue siendo el más reciente.
 * Evita respuestas duplicadas cuando llega otro mensaje del cliente mientras el LLM estaba pensando.
 */
export async function isInboundNonceStillCurrent(
  sessionId: string,
  expectedNonce: number
): Promise<boolean> {
  const key = sessionId.trim();
  if (!key || !Number.isFinite(expectedNonce) || expectedNonce <= 0) return true;
  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query<{ last_inbound_nonce: string | number | null }>(
        `SELECT last_inbound_nonce FROM customers WHERE phone_or_session = $1 LIMIT 1`,
        [key]
      );
      if (res.rows.length === 0) return true;
      const current = Number(res.rows[0].last_inbound_nonce || 0);
      return current <= expectedNonce;
    }
  } catch {
    return true;
  }
  const store = loadFallbackStore();
  const current = store.customers[key]?.lastInboundNonce ?? expectedNonce;
  return current <= expectedNonce;
}

/**
 * Resuelve el número WhatsApp del staff operativo (Gene o Mostrador Pedernales) sin exponer secretos.
 */
export function resolveStaffWhatsAppPhone(target: "gene" | "mostrador"): string {
  const raw =
    target === "gene"
      ? process.env.LIDERPRO_GENE_WHATSAPP || process.env.GENE_NOTIFY_PHONE || ""
      : process.env.LIDERPRO_MOSTRADOR_WHATSAPP || process.env.COUNTER_NOTIFY_PHONE || "";
  return raw.replace(/[^\d]/g, "");
}

/**
 * Resuelve la ventana de debounce en ms (`3000ms` por defecto; rango seguro `2800–4500ms`).
 */
export function resolvePgDebounceWindowMs(): number {
  const raw = Number(process.env.MILO_PG_DEBOUNCE_MS || PG_DEBOUNCE_WINDOW_MS);
  if (!Number.isFinite(raw) || raw < 0) return PG_DEBOUNCE_WINDOW_MS;
  return Math.min(4500, Math.max(2800, Math.round(raw)));
}

export interface UpsertScheduledFollowupInput {
  phoneOrSession: string;
  customerPhone: string;
  customerName?: string | null;
  vehicleLabel?: string | null;
  serviceType: string;
  sourceMessage: string;
  matchedPhrase: string;
  targetDate: string;
  reminderDate: string;
  estimatedValueUsd: number;
  lastInboundAt?: string;
  dueAt?: string | null;
}

export interface ScheduledFollowupRow {
  id: number;
  phoneOrSession: string;
  customerPhone: string;
  customerName: string | null;
  vehicleLabel: string | null;
  serviceType: string;
  sourceMessage: string;
  matchedPhrase: string;
  targetDate: string;
  reminderDate: string;
  estimatedValueUsd: number;
  lastInboundAt: string;
  dueAt?: string | null;
  status: string;
  dispatchChannel: string | null;
}

export async function upsertScheduledFollowup(
  input: UpsertScheduledFollowupInput
): Promise<{ saved: boolean; id: number | null; storageMode: "postgres" | "local_fallback" | "noop" }> {
  const isQuote18h = input.serviceType === "seguimiento_cotizacion_18h";
  const lastInIso = input.lastInboundAt || new Date().toISOString();
  const computedDueAtIso =
    input.dueAt ??
    (isQuote18h ? new Date(Date.parse(lastInIso) + 18 * 3600000).toISOString() : null);

  try {
    const pool = await getPool();
    if (pool) {
      if (isQuote18h) {
        // Regla estricta #165-B: 1 único seguimiento cortés por lead cotizado (jamás re-agendar si ya se despachó 1 vez)
        const prev = await pool.query<{ id: string | number; status: string }>(
          `SELECT id, status FROM scheduled_followups
            WHERE phone_or_session = $1 AND service_type = 'seguimiento_cotizacion_18h'
            ORDER BY id DESC LIMIT 5`,
          [input.phoneOrSession]
        );
        const alreadySent = prev.rows.find((r) =>
          ["SENT_WHATSAPP", "SENT_TEMPLATE", "DISPATCHED_TELEGRAM_1CLICK", "EXPIRED_23H_WINDOW"].includes(
            String(r.status || "").toUpperCase()
          )
        );
        if (alreadySent) {
          return { saved: false, id: Number(alreadySent.id), storageMode: "postgres" };
        }
        const pendingExisting = prev.rows.find((r) => String(r.status || "").toUpperCase() === "PENDING");
        if (pendingExisting) {
          await pool.query(
            `UPDATE scheduled_followups
                SET customer_name = COALESCE($2, customer_name),
                    vehicle_label = COALESCE($3, vehicle_label),
                    source_message = $4,
                    matched_phrase = $5,
                    target_date = $6::date,
                    reminder_date = $7::date,
                    estimated_value_usd = GREATEST(estimated_value_usd, $8),
                    last_inbound_at = $9::timestamptz,
                    due_at = $10::timestamptz,
                    updated_at = NOW()
              WHERE id = $1`,
            [
              Number(pendingExisting.id),
              input.customerName ?? null,
              input.vehicleLabel ?? null,
              input.sourceMessage.slice(0, 480),
              input.matchedPhrase.slice(0, 120),
              input.targetDate,
              input.reminderDate,
              Number(input.estimatedValueUsd.toFixed(2)),
              lastInIso,
              computedDueAtIso,
            ]
          );
          return { saved: true, id: Number(pendingExisting.id), storageMode: "postgres" };
        }
      }

      const res = await pool.query<{ id: string | number }>(
        `INSERT INTO scheduled_followups (
           phone_or_session, customer_phone, customer_name, vehicle_label,
           service_type, source_message, matched_phrase, target_date, reminder_date,
           estimated_value_usd, last_inbound_at, due_at, status, updated_at
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,COALESCE($11::timestamptz, NOW()),$12::timestamptz,'PENDING',NOW())
         ON CONFLICT (phone_or_session, target_date, service_type)
         DO UPDATE SET
           customer_name = COALESCE(EXCLUDED.customer_name, scheduled_followups.customer_name),
           vehicle_label = COALESCE(EXCLUDED.vehicle_label, scheduled_followups.vehicle_label),
           source_message = EXCLUDED.source_message,
           estimated_value_usd = GREATEST(scheduled_followups.estimated_value_usd, EXCLUDED.estimated_value_usd),
           last_inbound_at = EXCLUDED.last_inbound_at,
           due_at = COALESCE(EXCLUDED.due_at, scheduled_followups.due_at),
           updated_at = NOW()
         RETURNING id`,
        [
          input.phoneOrSession,
          input.customerPhone,
          input.customerName ?? null,
          input.vehicleLabel ?? null,
          input.serviceType,
          input.sourceMessage.slice(0, 480),
          input.matchedPhrase.slice(0, 120),
          input.targetDate,
          input.reminderDate,
          Number(input.estimatedValueUsd.toFixed(2)),
          lastInIso,
          computedDueAtIso,
        ]
      );
      return { saved: true, id: res.rows[0] ? Number(res.rows[0].id) : null, storageMode: "postgres" };
    }
  } catch (err) {
    console.warn("[HermesDB] upsertScheduledFollowup fallback:", err instanceof Error ? err.message : String(err));
  }

  // Fallback local determinista (JSON / memoria para pruebas y contingencia)
  const store = loadFallbackStore();
  if (!store.scheduledFollowups) store.scheduledFollowups = [];
  if (isQuote18h) {
    const sent = store.scheduledFollowups.find(
      (r) =>
        r.phoneOrSession === input.phoneOrSession &&
        r.serviceType === "seguimiento_cotizacion_18h" &&
        ["SENT_WHATSAPP", "SENT_TEMPLATE", "DISPATCHED_TELEGRAM_1CLICK", "EXPIRED_23H_WINDOW"].includes(r.status)
    );
    if (sent) {
      return { saved: false, id: sent.id, storageMode: "local_fallback" };
    }
    const pending = store.scheduledFollowups.find(
      (r) =>
        r.phoneOrSession === input.phoneOrSession &&
        r.serviceType === "seguimiento_cotizacion_18h" &&
        r.status === "PENDING"
    );
    if (pending) {
      pending.customerName = input.customerName ?? pending.customerName;
      pending.vehicleLabel = input.vehicleLabel ?? pending.vehicleLabel;
      pending.sourceMessage = input.sourceMessage.slice(0, 480);
      pending.matchedPhrase = input.matchedPhrase.slice(0, 120);
      pending.targetDate = input.targetDate;
      pending.reminderDate = input.reminderDate;
      pending.estimatedValueUsd = Math.max(pending.estimatedValueUsd, Number(input.estimatedValueUsd.toFixed(2)));
      pending.lastInboundAt = lastInIso;
      pending.dueAt = computedDueAtIso;
      persistFallbackStore(store);
      return { saved: true, id: pending.id, storageMode: "local_fallback" };
    }
  } else {
    const dup = store.scheduledFollowups.find(
      (r) =>
        r.phoneOrSession === input.phoneOrSession &&
        r.targetDate === input.targetDate &&
        r.serviceType === input.serviceType
    );
    if (dup) {
      dup.lastInboundAt = lastInIso;
      dup.estimatedValueUsd = Math.max(dup.estimatedValueUsd, Number(input.estimatedValueUsd.toFixed(2)));
      persistFallbackStore(store);
      return { saved: true, id: dup.id, storageMode: "local_fallback" };
    }
  }

  const nextId = (store.scheduledFollowups.reduce((m, r) => Math.max(m, r.id), 0) || 0) + 1;
  store.scheduledFollowups.push({
    id: nextId,
    phoneOrSession: input.phoneOrSession,
    customerPhone: input.customerPhone,
    customerName: input.customerName ?? null,
    vehicleLabel: input.vehicleLabel ?? null,
    serviceType: input.serviceType,
    sourceMessage: input.sourceMessage.slice(0, 480),
    matchedPhrase: input.matchedPhrase.slice(0, 120),
    targetDate: input.targetDate,
    reminderDate: input.reminderDate,
    estimatedValueUsd: Number(input.estimatedValueUsd.toFixed(2)),
    lastInboundAt: lastInIso,
    dueAt: computedDueAtIso,
    status: "PENDING",
    dispatchChannel: null,
  });
  persistFallbackStore(store);
  return { saved: true, id: nextId, storageMode: "local_fallback" };
}

export async function cancelPendingQuoteFollowups(phoneOrSession: string): Promise<void> {
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `UPDATE scheduled_followups
            SET status = 'CANCELLED_CONVERTED', updated_at = NOW()
          WHERE phone_or_session = $1
            AND service_type = 'seguimiento_cotizacion_18h'
            AND status = 'PENDING'`,
        [phoneOrSession]
      );
      return;
    }
  } catch (err) {
    console.warn("[HermesDB] cancelPendingQuoteFollowups fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  for (const r of store.scheduledFollowups || []) {
    if (r.phoneOrSession === phoneOrSession && r.serviceType === "seguimiento_cotizacion_18h" && r.status === "PENDING") {
      r.status = "CANCELLED_CONVERTED";
    }
  }
  persistFallbackStore(store);
}

export async function listDueScheduledFollowups(asOfIso?: string): Promise<ScheduledFollowupRow[]> {
  const refNow = asOfIso ? new Date(asOfIso) : new Date();
  const refTsIso = Number.isFinite(refNow.getTime()) ? refNow.toISOString() : new Date().toISOString();
  const refDateOnly = asOfIso && /^\d{4}-\d{2}-\d{2}/.test(asOfIso) ? asOfIso.slice(0, 10) : null;

  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query<Record<string, unknown>>(
        `SELECT s.id, s.phone_or_session, s.customer_phone, s.customer_name, s.vehicle_label,
                s.service_type, s.source_message, s.matched_phrase,
                to_char(s.target_date, 'YYYY-MM-DD') AS target_date,
                to_char(s.reminder_date, 'YYYY-MM-DD') AS reminder_date,
                s.estimated_value_usd, s.last_inbound_at, s.due_at, s.status, s.dispatch_channel
           FROM scheduled_followups s
          WHERE s.status = 'PENDING'
            AND (
              (s.service_type = 'seguimiento_cotizacion_18h'
                AND COALESCE(s.due_at, s.last_inbound_at + INTERVAL '18 hours') <= $1::timestamptz
                AND NOT EXISTS (
                  SELECT 1 FROM orders o
                  WHERE o.session_id = s.phone_or_session AND o.status <> 'cancelled'
                ))
              OR
              (s.service_type <> 'seguimiento_cotizacion_18h'
                AND s.reminder_date <= COALESCE($2::date, (NOW() AT TIME ZONE 'America/Guayaquil')::date))
            )
          ORDER BY COALESCE(s.due_at, s.reminder_date::timestamptz) ASC, s.id ASC
          LIMIT 60`,
        [refTsIso, refDateOnly]
      );
      return res.rows.map((r) => ({
        id: Number(r.id),
        phoneOrSession: String(r.phone_or_session || ""),
        customerPhone: String(r.customer_phone || ""),
        customerName: typeof r.customer_name === "string" ? r.customer_name : null,
        vehicleLabel: typeof r.vehicle_label === "string" ? r.vehicle_label : null,
        serviceType: String(r.service_type || "mantenimiento_general"),
        sourceMessage: String(r.source_message || ""),
        matchedPhrase: String(r.matched_phrase || ""),
        targetDate: String(r.target_date || ""),
        reminderDate: String(r.reminder_date || ""),
        estimatedValueUsd: Number(r.estimated_value_usd || 0),
        lastInboundAt: r.last_inbound_at ? new Date(String(r.last_inbound_at)).toISOString() : new Date(0).toISOString(),
        dueAt: r.due_at ? new Date(String(r.due_at)).toISOString() : null,
        status: String(r.status || "PENDING"),
        dispatchChannel: typeof r.dispatch_channel === "string" ? r.dispatch_channel : null,
      }));
    }
  } catch (err) {
    console.warn("[HermesDB] listDueScheduledFollowups fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const refMs = Date.parse(refTsIso);
  const todayEc =
    refDateOnly ||
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Guayaquil",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(refMs));

  return (store.scheduledFollowups || []).filter((r) => {
    if (r.status !== "PENDING") return false;
    if (r.serviceType === "seguimiento_cotizacion_18h") {
      const hasOrder = (store.orders || []).some(
        (o) => o.sessionId === r.phoneOrSession && o.status !== "cancelled"
      );
      if (hasOrder) return false;
      const dueMs = r.dueAt ? Date.parse(r.dueAt) : Date.parse(r.lastInboundAt) + 18 * 3600000;
      return Number.isFinite(dueMs) && dueMs <= refMs;
    }
    return r.reminderDate <= todayEc;
  });
}

export async function markScheduledFollowupDispatched(
  id: number,
  status: "SENT_WHATSAPP" | "SENT_TEMPLATE" | "DISPATCHED_TELEGRAM_1CLICK" | "EXPIRED_23H_WINDOW" | "CANCELLED_CONVERTED",
  channel: string
): Promise<void> {
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `UPDATE scheduled_followups
            SET status = $2, dispatch_channel = $3, dispatched_at = NOW(), updated_at = NOW()
          WHERE id = $1`,
        [id, status, channel]
      );
      return;
    }
  } catch (err) {
    console.warn("[HermesDB] markScheduledFollowupDispatched fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const found = (store.scheduledFollowups || []).find((r) => r.id === id);
  if (found) {
    found.status = status;
    found.dispatchChannel = channel;
    persistFallbackStore(store);
  }
}
