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
  escapeTelegramHtml,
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
import type { PersistedMediaAnalysis } from "@/lib/miloVisionEngine";
import type { CheckoutDraftState, CheckoutStateV3, FulfillmentModeV3, SriIdType } from "@/lib/miloCheckoutMachine";
import {
  buildCatalogSeedRows,
  deriveStockStatus,
  fetchFreshStockBySkusDirect,
  getStockMapCached60s,
  invalidateInventoryStockCache,
  type InventoryStockDbAdapter,
  type InventoryStockRow,
  type InventoryStockStatus,
} from "@/lib/inventoryStockCache";
import { evaluateWarmQuoteAlertEligibility } from "@/lib/escalationGuard";
import {
  buildLifecycleEventId,
  isCapiDryRun,
  sendLifecycleCapiEvent,
  type CapiEnv,
  type CapiSendResult,
} from "@/lib/metaCapi";
import {
  buildApprovedTemplatePayload,
  buildProgressiveReactivationPlan,
  buildTouch2InteractivePayload,
  classifyConversationForReactivation,
  compareReactivationRowsForClaim,
  computeShadowToPendingPromotion,
  computeTouch2ScheduleUtc,
  DEFAULT_MAX_PAID_TEMPLATES_PER_DAY,
  EC_DAYTIME_END_MINUTES,
  evaluateTouch2MinGapFromTouch1,
  getGuayaquilTimeParts,
  isGuayaquilQuietHours,
  makeGuayaquilDateUtc,
  MIN_TOUCH3_TO_TOUCH4_GAP_MS,
  redactCustomerNameInPreview,
  verifyTouchImmediatelyBeforeSend,
  type ActiveReactivationStage,
  type ConversationClassificationInput,
  type ConversationClassificationResult,
  type ReactivationDispatchMode,
  type ReactivationIntentStage,
  type ReactivationPayloadType,
  type ReactivationQueueStatus,
  type ReactivationTouchStep,
} from "@/lib/miloReactivationEngine";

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
  lastMediaAnalysis?: PersistedMediaAnalysis | null;
  checkoutDraft?: CheckoutDraftState | null;
  unmappedDiagnosticAttempts?: number;
  preOrderType?: "PRESENCIAL_RESERVATION" | "NATIONAL_DISPATCH_READY" | null;
  reactivationState?: {
    optedOutAt?: string | null;
    optedOutPhrase?: string | null;
    cooldownUntil?: string | null;
    lastStage?: ReactivationIntentStage;
    lastScore?: number;
    lastEvaluatedAt?: string;
  } | null;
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
  humanTakeoverLastClientMsgAt?: string | null;
  lastHumanReplyAt?: string | null;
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
  pickupCode?: string | null;
  attendedAt?: string | null;
  attendedBy?: string | null;
  counterSlaTakenAt?: string | null;
  createdAt: string;
}

export interface NotificationDeliveryLogRecord {
  id: number;
  wamid: string | null;
  channel: string;
  recipientRole: string | null;
  recipientPhoneLast4: string | null;
  sessionId: string | null;
  templateName: string | null;
  status: string;
  metaErrorCode: number | null;
  metaErrorTitle: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MostradorLeadRow {
  sessionId: string;
  orderId: number | null;
  pickupCode: string;
  customerName: string | null;
  phoneDigits: string;
  phoneDisplay: string;
  waMeUrl: string;
  city: string | null;
  vehicleLabel: string | null;
  itemSummary: string;
  quotedTotalUsd: number | null;
  boardStatus: "RETIRO_LOCAL" | "PENDIENTE_MOSTRADOR" | "ATENDIDO" | "VENDIDO";
  isLocalPickup: boolean;
  lastClientMessage: string | null;
  updatedAt: string;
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
  reactivationQueue?: MiloReactivationQueueRow[];
  paymentReceipts?: PaymentReceiptRecordV3[];
  inboundBurstMedia?: InboundBurstMediaRecord[];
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
        reactivationQueue: Array.isArray(parsed.reactivationQueue) ? parsed.reactivationQueue.slice(-1000) : [],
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

        -- === MILO V3.0 ADDITIVE SCHEMA (Stock Bodega + Cierre Autónomo SRI + Antifraude + Burst Media) ===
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

        -- === MILO V3.5 ADDITIVE SCHEMA (Delivery Audit + Pickup Codes + Anti-Ghosting) ===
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
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS manual_cohort_shield_until TIMESTAMPTZ;
        ALTER TABLE customers ADD COLUMN IF NOT EXISTS manual_cohort_shield_reason TEXT;

        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexus_readonly') THEN
            EXECUTE 'GRANT SELECT ON TABLE inventory_stock, payment_receipts, inbound_burst_media, notification_delivery_logs TO nexus_readonly';
          END IF;
        END
        $$;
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
    humanTakeoverLastClientMsgAt: row.human_takeover_last_client_msg_at
      ? new Date(String(row.human_takeover_last_client_msg_at)).toISOString()
      : null,
    lastHumanReplyAt: row.last_human_reply_at
      ? new Date(String(row.last_human_reply_at)).toISOString()
      : null,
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
  receipt_received_at, payment_verified_at, dispatch_notified_at,
  pickup_code, attended_at, attended_by, counter_sla_taken_at, created_at`;

export function formatPickupCode(orderId: number): string {
  return `LP-${String(Math.max(1, Math.floor(orderId))).padStart(4, "0")}`;
}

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
    pickupCode:
      typeof row.pickup_code === "string" && row.pickup_code.trim()
        ? row.pickup_code.trim()
        : formatPickupCode(Number(row.id)),
    attendedAt: row.attended_at ? new Date(String(row.attended_at)).toISOString() : null,
    attendedBy: typeof row.attended_by === "string" ? row.attended_by : null,
    counterSlaTakenAt: row.counter_sla_taken_at ? new Date(String(row.counter_sla_taken_at)).toISOString() : null,
    createdAt: row.created_at ? new Date(String(row.created_at)).toISOString() : new Date().toISOString(),
  };
}

export interface TelegramAlertOptions {
  parseMode?: "Markdown" | "HTML";
  replyMarkup?: Record<string, unknown>;
}

export interface TelegramAlertDetailedResult {
  ok: boolean;
  httpStatus: number;
  error?: string | null;
}

async function sendTelegramMessageToChatId(
  chatId: string,
  text: string,
  opts?: TelegramAlertOptions
): Promise<TelegramAlertDetailedResult> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || process.env.JARVIS_TELEGRAM_BOT_TOKEN || "").trim();
  const cleanChatId = (chatId || "").trim();
  if (!token || !cleanChatId || !text.trim()) {
    return { ok: false, httpStatus: 0, error: "missing_telegram_credentials" };
  }

  try {
    const payload: Record<string, unknown> = {
      chat_id: cleanChatId,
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
      signal: AbortSignal.timeout(4500),
    });
    return { ok: resp.ok, httpStatus: resp.status, error: resp.ok ? null : `http_${resp.status}` };
  } catch (err) {
    return { ok: false, httpStatus: 0, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function sendTelegramAlertDetailed(
  text: string,
  opts?: TelegramAlertOptions
): Promise<TelegramAlertDetailedResult> {
  const chatId = (process.env.TELEGRAM_CHAT_ID || process.env.JARVIS_TELEGRAM_CHAT_ID || "6693046113").trim();
  return sendTelegramMessageToChatId(chatId, text, opts);
}

/**
 * Envía ficha limpia de mostrador al grupo operativo compartido (`TELEGRAM_OPERATIONS_GROUP_ID`, ej. CEO + Gene + Titi + Mostrador)
 * si está configurado y es distinto de `TELEGRAM_CHAT_ID`.
 */
export async function sendTelegramOperationsGroupAlert(
  htmlText: string,
  opts?: TelegramAlertOptions
): Promise<TelegramAlertDetailedResult> {
  const opsGroupId = (process.env.TELEGRAM_OPERATIONS_GROUP_ID || "").trim();
  const ceoChatId = (process.env.TELEGRAM_CHAT_ID || process.env.JARVIS_TELEGRAM_CHAT_ID || "6693046113").trim();
  if (!opsGroupId || opsGroupId === ceoChatId) {
    return { ok: false, httpStatus: 0, error: "operations_group_not_configured" };
  }
  return sendTelegramMessageToChatId(opsGroupId, htmlText, {
    parseMode: opts?.parseMode || "HTML",
    replyMarkup: opts?.replyMarkup,
  });
}

export async function sendTelegramAlert(text: string, opts?: TelegramAlertOptions): Promise<boolean> {
  const res = await sendTelegramAlertDetailed(text, opts);
  return res.ok;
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
  await cancelPendingReactivationTouches(
    savedOrder.sessionId,
    savedOrder.receiptMediaId ? "PAYMENT_RECEIPT_UNDER_REVIEW" : "ORDER_COMPLETED"
  );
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
      if (rows.length > 0) {
        const mapped = mapPgOrderRow(rows[0]);
        await cancelPendingReactivationTouches(mapped.sessionId, "PAYMENT_RECEIPT_UNDER_REVIEW");
        return mapped;
      }
      return null;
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
  await cancelPendingReactivationTouches(found.sessionId, "PAYMENT_RECEIPT_UNDER_REVIEW");
  return found;
}

export async function approveOrderPayment(orderId: number, verifiedBy = "caja_1click"): Promise<OrderRecord | null> {
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET payment_status = 'verified',
             status = 'ready_for_dispatch',
             checkout_state = 'READY_FOR_DISPATCH_OR_PICKUP',
             payment_verified_at = NOW(),
             dispatch_notified_at = NOW(),
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [orderId]
      );
      if (rows.length > 0) {
        const order = mapPgOrderRow(rows[0]);
        await pool
          .query(
            `UPDATE payment_receipts
                SET verification_status = 'APPROVED',
                    verified_by = $2,
                    verified_at = NOW()
              WHERE order_id = $1 AND verification_status = 'PENDING_CAJA'`,
            [orderId, verifiedBy]
          )
          .catch(() => {});
        await deductInventoryStockForOrder(order.itemsJson).catch(() => {});
        return order;
      }
      return null;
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
  for (const r of store.paymentReceipts || []) {
    if (r.orderId === orderId && r.verificationStatus === "PENDING_CAJA") {
      r.verificationStatus = "APPROVED";
      r.verifiedBy = verifiedBy;
      r.verifiedAt = now;
    }
  }
  persistFallbackStore(store);
  return found;
}

export async function rejectOrderPayment(orderId: number, reason?: string | null, verifiedBy = "caja_1click"): Promise<OrderRecord | null> {
  const cleanNote = reason ? `Rechazado: ${reason.trim().slice(0, 220)}` : "Rechazado: comprobante incompleto o sin acreditación";
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE orders
         SET payment_status = 'rejected',
             status = 'awaiting_payment',
             checkout_state = 'PAYMENT_PENDING',
             receipt_reference = $2,
             updated_at = NOW()
         WHERE id = $1
         RETURNING ${ORDER_SELECT_COLS}`,
        [orderId, cleanNote]
      );
      if (rows.length > 0) {
        await pool
          .query(
            `UPDATE payment_receipts
                SET verification_status = 'REJECTED',
                    verified_by = $2,
                    verified_at = NOW()
              WHERE order_id = $1 AND verification_status = 'PENDING_CAJA'`,
            [orderId, verifiedBy]
          )
          .catch(() => {});
        return mapPgOrderRow(rows[0]);
      }
      return null;
    }
  } catch (err) {
    console.warn("[HermesDB] rejectOrderPayment fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const found = store.orders.find((o) => o.id === orderId);
  if (!found) return null;
  const now = new Date().toISOString();
  found.paymentStatus = "rejected";
  found.status = "awaiting_payment";
  found.receiptReference = cleanNote;
  for (const r of store.paymentReceipts || []) {
    if (r.orderId === orderId && r.verificationStatus === "PENDING_CAJA") {
      r.verificationStatus = "REJECTED";
      r.verifiedBy = verifiedBy;
      r.verifiedAt = now;
    }
  }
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

export type StaffRecipientRole = "GN" | "Mostrador" | "Personal";

export interface StaffEscalationRecipient {
  role: StaffRecipientRole;
  phone: string;
}

export interface StaffDeliveryAttempt {
  role: StaffRecipientRole;
  phoneMasked: string;
  ok: boolean;
  httpStatus: number;
  mode:
    | "text"
    | "template_direct_window_closed"
    | "template_fallback_131047"
    | "skipped_unconfigured"
    | "failed";
  metaErrorCode: number | null;
  wamid?: string | null;
  templateName?: string | null;
  elapsedMs: number;
}

export interface EscalationDeliveryAudit {
  elapsedMs: number;
  recipients: StaffDeliveryAttempt[];
  telegram: TelegramAlertDetailedResult;
  operationsGroup?: TelegramAlertDetailedResult;
}

function maskStaffPhone(digits: string): string {
  if (digits.length <= 4) return "****";
  return `${digits.slice(0, 3)}***${digits.slice(-4)}`;
}

/** Verifica en Postgres si el teléfono staff destino envió un mensaje entrante dentro de las últimas `hours` horas (default 23h). */
export async function hasStaffInboundWithinHours(
  phoneDigits: string,
  hours = 23
): Promise<boolean> {
  const clean = (phoneDigits || "").replace(/[^\d]/g, "");
  if (!clean) return false;
  const safeHours = Math.max(1, Math.min(24, Math.floor(hours)));
  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<{ ok: number }>(
        `SELECT 1 AS ok
           FROM messages
          WHERE role = 'user'
            AND session_id = $1
            AND created_at >= NOW() - ($2::text || ' hours')::interval
          LIMIT 1`,
        [`wa:${clean}`, String(safeHours)]
      );
      return rows.length > 0;
    }
  } catch (err) {
    console.warn("[HermesDB] hasStaffInboundWithinHours fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const cutoffMs = Date.now() - safeHours * 3600_000;
  return store.messages.some(
    (m) =>
      m.role === "user" &&
      m.sessionId === `wa:${clean}` &&
      Date.parse(m.createdAt) >= cutoffMs
  );
}

const fallbackDeliveryLogs: NotificationDeliveryLogRecord[] = [];

export async function logNotificationDelivery(input: {
  wamid?: string | null;
  channel: string;
  recipientRole?: string | null;
  recipientPhoneLast4?: string | null;
  sessionId?: string | null;
  templateName?: string | null;
  status: string;
  metaErrorCode?: number | null;
  metaErrorTitle?: string | null;
  rawMeta?: unknown;
}): Promise<void> {
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `INSERT INTO notification_delivery_logs (
           wamid, channel, recipient_role, recipient_phone_last4,
           session_id, template_name, status, meta_error_code,
           meta_error_title, raw_meta_json, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, NOW(), NOW())`,
        [
          input.wamid ?? null,
          input.channel,
          input.recipientRole ?? null,
          input.recipientPhoneLast4 ?? null,
          input.sessionId ?? null,
          input.templateName ?? null,
          input.status,
          input.metaErrorCode ?? null,
          input.metaErrorTitle ?? null,
          JSON.stringify(input.rawMeta ?? {}),
        ]
      );
      return;
    }
  } catch (err) {
    console.warn("[HermesDB] logNotificationDelivery fallback:", err instanceof Error ? err.message : String(err));
  }
  const nowIso = new Date().toISOString();
  fallbackDeliveryLogs.push({
    id: fallbackDeliveryLogs.length + 1,
    wamid: input.wamid ?? null,
    channel: input.channel,
    recipientRole: input.recipientRole ?? null,
    recipientPhoneLast4: input.recipientPhoneLast4 ?? null,
    sessionId: input.sessionId ?? null,
    templateName: input.templateName ?? null,
    status: input.status,
    metaErrorCode: input.metaErrorCode ?? null,
    metaErrorTitle: input.metaErrorTitle ?? null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

export async function updateNotificationDeliveryStatusByWamid(params: {
  wamid: string;
  status: string;
  recipientId?: string | null;
  metaErrorCode?: number | null;
  metaErrorTitle?: string | null;
  rawMeta?: unknown;
}): Promise<{
  found: boolean;
  isStaffAlert: boolean;
  recipientRole: string | null;
  recipientPhoneLast4: string | null;
  sessionId: string | null;
  templateName: string | null;
}> {
  const cleanWamid = (params.wamid || "").trim();
  const cleanRecipientDigits = (params.recipientId || "").replace(/[^\d]/g, "");
  const staffPhones = resolveEscalationStaffRecipients()
    .map((r) => r.phone)
    .filter(Boolean);
  const recipientMatchesStaff = Boolean(
    cleanRecipientDigits && staffPhones.some((p) => p.endsWith(cleanRecipientDigits.slice(-9)))
  );
  const inferredLast4 = cleanRecipientDigits ? cleanRecipientDigits.slice(-4) : null;

  try {
    const pool = await getPool();
    if (pool && cleanWamid) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `UPDATE notification_delivery_logs
            SET status = $2,
                meta_error_code = COALESCE($3, meta_error_code),
                meta_error_title = COALESCE($4, meta_error_title),
                raw_meta_json = COALESCE(raw_meta_json, '{}'::jsonb) || $5::jsonb,
                updated_at = NOW()
          WHERE wamid = $1
          RETURNING channel, recipient_role, recipient_phone_last4, session_id, template_name`,
        [
          cleanWamid,
          params.status,
          params.metaErrorCode ?? null,
          params.metaErrorTitle ?? null,
          JSON.stringify({ webhook_status: params.rawMeta ?? {} }),
        ]
      );
      if (rows.length > 0) {
        const r = rows[0];
        const ch = String(r.channel || "");
        return {
          found: true,
          isStaffAlert: ch.startsWith("whatsapp_staff") || recipientMatchesStaff,
          recipientRole: typeof r.recipient_role === "string" ? r.recipient_role : null,
          recipientPhoneLast4: typeof r.recipient_phone_last4 === "string" ? r.recipient_phone_last4 : inferredLast4,
          sessionId: typeof r.session_id === "string" ? r.session_id : null,
          templateName: typeof r.template_name === "string" ? r.template_name : null,
        };
      }
      // Si no existía fila previa (ej. envío de cliente o envío previo al deploy V3.5), registrar igual para auditoría
      await logNotificationDelivery({
        wamid: cleanWamid,
        channel: recipientMatchesStaff ? "whatsapp_staff_webhook" : "whatsapp_outbound_status",
        recipientRole: recipientMatchesStaff ? "Mostrador/Staff" : null,
        recipientPhoneLast4: inferredLast4,
        sessionId: cleanRecipientDigits ? `wa:${cleanRecipientDigits}` : null,
        status: params.status,
        metaErrorCode: params.metaErrorCode ?? null,
        metaErrorTitle: params.metaErrorTitle ?? null,
        rawMeta: params.rawMeta,
      });
      return {
        found: false,
        isStaffAlert: recipientMatchesStaff,
        recipientRole: recipientMatchesStaff ? "Mostrador/Staff" : null,
        recipientPhoneLast4: inferredLast4,
        sessionId: cleanRecipientDigits ? `wa:${cleanRecipientDigits}` : null,
        templateName: null,
      };
    }
  } catch (err) {
    console.warn("[HermesDB] updateNotificationDeliveryStatusByWamid fallback:", err instanceof Error ? err.message : String(err));
  }

  const found = fallbackDeliveryLogs.find((x) => x.wamid === cleanWamid);
  if (found) {
    found.status = params.status;
    found.metaErrorCode = params.metaErrorCode ?? found.metaErrorCode;
    found.metaErrorTitle = params.metaErrorTitle ?? found.metaErrorTitle;
    found.updatedAt = new Date().toISOString();
    return {
      found: true,
      isStaffAlert: found.channel.startsWith("whatsapp_staff") || recipientMatchesStaff,
      recipientRole: found.recipientRole,
      recipientPhoneLast4: found.recipientPhoneLast4 || inferredLast4,
      sessionId: found.sessionId,
      templateName: found.templateName,
    };
  }
  await logNotificationDelivery({
    wamid: cleanWamid || null,
    channel: recipientMatchesStaff ? "whatsapp_staff_webhook" : "whatsapp_outbound_status",
    recipientRole: recipientMatchesStaff ? "Mostrador/Staff" : null,
    recipientPhoneLast4: inferredLast4,
    sessionId: cleanRecipientDigits ? `wa:${cleanRecipientDigits}` : null,
    status: params.status,
    metaErrorCode: params.metaErrorCode ?? null,
    metaErrorTitle: params.metaErrorTitle ?? null,
    rawMeta: params.rawMeta,
  });
  return {
    found: false,
    isStaffAlert: recipientMatchesStaff,
    recipientRole: recipientMatchesStaff ? "Mostrador/Staff" : null,
    recipientPhoneLast4: inferredLast4,
    sessionId: cleanRecipientDigits ? `wa:${cleanRecipientDigits}` : null,
    templateName: null,
  };
}

export function getFallbackDeliveryLogsForTests(): NotificationDeliveryLogRecord[] {
  return [...fallbackDeliveryLogs];
}

/** Resuelve los 3 destinatarios operativos de escalamiento en paralelo (GN, Mostrador y Personal del Director). */
export function resolveEscalationStaffRecipients(): StaffEscalationRecipient[] {
  const rawList: Array<{ role: StaffRecipientRole; phone: string }> = [
    {
      role: "GN",
      phone: (process.env.LIDERPRO_GENE_WHATSAPP || process.env.GENE_NOTIFY_PHONE || "").replace(/[^\d]/g, ""),
    },
    {
      role: "Mostrador",
      phone: (process.env.LIDERPRO_MOSTRADOR_WHATSAPP || process.env.COUNTER_NOTIFY_PHONE || "").replace(/[^\d]/g, ""),
    },
    {
      role: "Personal",
      phone: (process.env.DIRECTOR_NOTIFY_PHONE || process.env.ADMIN_NOTIFY_PHONE || "").replace(/[^\d]/g, ""),
    },
  ];
  return rawList;
}

export function sanitizeWhatsAppTemplateParam(raw: unknown): string {
  const cleaned = String(raw ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return cleaned || "-";
}

/**
 * Envía alerta WhatsApp a un número interno (V3.5 — Cero Agujero Negro 131047):
 *  1. Verifica en Postgres si el staff envió mensaje entrante en las últimas 23h.
 *  2. Si la ventana 24h NO está abierta, envía DIRECTAMENTE `type: "template"` (`liderpro_alerta_mostrador_v1`,
 *     con fallback automático a `comprobante_pendiente_verificar` si Meta aún está aprobando la nueva plantilla).
 *  3. Timeout elevado a `4500ms` (vs `1600ms` previo) y auditoría real del `wamid` en `notification_delivery_logs`.
 */
export async function sendWhatsAppStaffNotificationWith131047Fallback(
  recipient: StaffEscalationRecipient,
  text: string,
  templateParams: [string, string, string],
  opts?: {
    sessionId?: string | null;
    windowOpenOverride?: boolean | null;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<StaffDeliveryAttempt> {
  const t0 = Date.now();
  const cleanTo = (recipient.phone || "").replace(/[^\d]/g, "");
  const phoneMasked = maskStaffPhone(cleanTo);
  const phoneLast4 = cleanTo.slice(-4) || null;
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || "").trim();
  const phoneId = META_CONFIG.phoneNumberId247;
  const fetchFn = opts?.fetchImpl || fetch;
  const timeoutMs = Math.max(1500, Number(opts?.timeoutMs ?? 4500));

  if (!cleanTo || !token || !phoneId || !text.trim()) {
    return {
      role: recipient.role,
      phoneMasked,
      ok: false,
      httpStatus: 0,
      mode: "skipped_unconfigured",
      metaErrorCode: null,
      wamid: null,
      templateName: null,
      elapsedMs: Date.now() - t0,
    };
  }

  const endpoint = `https://graph.facebook.com/${META_CONFIG.graphVersion}/${phoneId}/messages`;
  const primaryTplName = (process.env.WHATSAPP_STAFF_ALERT_TEMPLATE || "liderpro_alerta_mostrador_v1").trim();
  const tplLang = (process.env.WHATSAPP_STAFF_ALERT_LANG || "es").trim();

  const sendTemplate = async (
    tplName: string,
    paramsList: string[]
  ): Promise<{ ok: boolean; status: number; wamid: string | null; metaCode: number | null; errTitle: string | null }> => {
    const tplResp = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanTo,
        type: "template",
        template: {
          name: tplName,
          language: { code: tplLang },
          components: [
            {
              type: "body",
              parameters: paramsList.map((p) => ({
                type: "text",
                text: sanitizeWhatsAppTemplateParam(p),
              })),
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    let wamid: string | null = null;
    let metaCode: number | null = null;
    let errTitle: string | null = null;
    try {
      const parsed = (await tplResp.json()) as {
        messages?: Array<{ id?: string }>;
        error?: { code?: number; error_subcode?: number; message?: string; title?: string };
      };
      wamid = parsed?.messages?.[0]?.id || null;
      metaCode = Number(parsed?.error?.code ?? parsed?.error?.error_subcode ?? 0) || null;
      errTitle = parsed?.error?.title || parsed?.error?.message?.slice(0, 140) || null;
    } catch {
      // keep nulls
    }
    return { ok: tplResp.ok, status: tplResp.status, wamid, metaCode, errTitle };
  };

  const dispatchTemplateWithApprovedBackup = async (
    modeLabel: "template_direct_window_closed" | "template_fallback_131047",
    priorMetaCode: number | null
  ): Promise<StaffDeliveryAttempt> => {
    const clean3 = templateParams.map((p) => sanitizeWhatsAppTemplateParam(p));
    let tplRes = await sendTemplate(primaryTplName, clean3);
    let usedTpl = primaryTplName;

    // Si `liderpro_alerta_mostrador_v1` aún está en revisión de Meta (ej. 132001/132015), caer a plantilla APPROVED `comprobante_pendiente_verificar` (4 params)
    if (!tplRes.ok && primaryTplName !== "comprobante_pendiente_verificar") {
      const backup4 = [
        clean3[0] || "Cliente LíderPro",
        clean3[1] || "Lead caliente mostrador",
        clean3[2] || "Revisar /mostrador",
        "Atención inmediata Vía al Carmen",
      ];
      const backupRes = await sendTemplate("comprobante_pendiente_verificar", backup4);
      if (backupRes.ok) {
        tplRes = backupRes;
        usedTpl = "comprobante_pendiente_verificar";
      }
    }

    await logNotificationDelivery({
      wamid: tplRes.wamid,
      channel: "whatsapp_staff_template",
      recipientRole: recipient.role,
      recipientPhoneLast4: phoneLast4,
      sessionId: opts?.sessionId ?? null,
      templateName: usedTpl,
      status: tplRes.ok ? "sent" : "failed",
      metaErrorCode: tplRes.metaCode ?? priorMetaCode,
      metaErrorTitle: tplRes.errTitle,
      rawMeta: { mode: modeLabel, httpStatus: tplRes.status },
    });

    return {
      role: recipient.role,
      phoneMasked,
      ok: tplRes.ok,
      httpStatus: tplRes.status,
      mode: tplRes.ok ? modeLabel : "failed",
      metaErrorCode: tplRes.metaCode ?? priorMetaCode,
      wamid: tplRes.wamid,
      templateName: usedTpl,
      elapsedMs: Date.now() - t0,
    };
  };

  try {
    const windowOpen =
      typeof opts?.windowOpenOverride === "boolean"
        ? opts.windowOpenOverride
        : await hasStaffInboundWithinHours(cleanTo, 23);

    // 1. Si el staff NO ha escrito en las últimas 23h -> plantilla UTILITY directa (0 intentos ciegos de texto libre!)
    if (!windowOpen) {
      return await dispatchTemplateWithApprovedBackup("template_direct_window_closed", null);
    }

    // 2. Ventana 23h abierta -> enviar texto libre enriquecido (con fallback a plantilla si Meta responde 131047/131026/470)
    const resp = await fetchFn(endpoint, {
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
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (resp.ok) {
      let wamid: string | null = null;
      try {
        const okBody = (await resp.json()) as { messages?: Array<{ id?: string }> };
        wamid = okBody?.messages?.[0]?.id || null;
      } catch {
        wamid = null;
      }
      await logNotificationDelivery({
        wamid,
        channel: "whatsapp_staff_text",
        recipientRole: recipient.role,
        recipientPhoneLast4: phoneLast4,
        sessionId: opts?.sessionId ?? null,
        templateName: null,
        status: "sent",
        metaErrorCode: null,
        metaErrorTitle: null,
        rawMeta: { mode: "text", httpStatus: resp.status },
      });
      return {
        role: recipient.role,
        phoneMasked,
        ok: true,
        httpStatus: resp.status,
        mode: "text",
        metaErrorCode: null,
        wamid,
        templateName: null,
        elapsedMs: Date.now() - t0,
      };
    }

    let metaCode: number | null = null;
    let errTitle: string | null = null;
    try {
      const errBody = (await resp.json()) as { error?: { code?: number; error_subcode?: number; message?: string; title?: string } };
      metaCode = Number(errBody?.error?.code ?? errBody?.error?.error_subcode ?? 0) || null;
      errTitle = errBody?.error?.title || errBody?.error?.message?.slice(0, 140) || null;
    } catch {
      metaCode = null;
    }

    const isWindowClosed = metaCode === 131047 || metaCode === 131026 || metaCode === 470;
    if (isWindowClosed) {
      return await dispatchTemplateWithApprovedBackup("template_fallback_131047", metaCode);
    }

    await logNotificationDelivery({
      wamid: null,
      channel: "whatsapp_staff_text",
      recipientRole: recipient.role,
      recipientPhoneLast4: phoneLast4,
      sessionId: opts?.sessionId ?? null,
      templateName: null,
      status: "failed",
      metaErrorCode: metaCode,
      metaErrorTitle: errTitle,
      rawMeta: { mode: "failed", httpStatus: resp.status },
    });

    return {
      role: recipient.role,
      phoneMasked,
      ok: false,
      httpStatus: resp.status,
      mode: "failed",
      metaErrorCode: metaCode,
      wamid: null,
      templateName: null,
      elapsedMs: Date.now() - t0,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await logNotificationDelivery({
      wamid: null,
      channel: "whatsapp_staff_text",
      recipientRole: recipient.role,
      recipientPhoneLast4: phoneLast4,
      sessionId: opts?.sessionId ?? null,
      templateName: null,
      status: "failed",
      metaErrorCode: null,
      metaErrorTitle: msg.slice(0, 140),
      rawMeta: { exception: msg.slice(0, 180) },
    });
    return {
      role: recipient.role,
      phoneMasked,
      ok: false,
      httpStatus: 0,
      mode: "failed",
      metaErrorCode: null,
      wamid: null,
      templateName: null,
      elapsedMs: Date.now() - t0,
    };
  }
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
  const counterPhone = (process.env.LIDERPRO_MOSTRADOR_WHATSAPP || process.env.COUNTER_NOTIFY_PHONE || "").replace(/[^\d]/g, "");
  const tplParams: [string, string, string] = [
    `${order.customerName || "Cliente"} (${order.phone || order.sessionId})`.slice(0, 160),
    `Comprobante Pedido #${order.pickupCode || formatPickupCode(order.id)} · $${order.totalUsd.toFixed(2)} c/IVA`,
    `${order.deliveryAddress || "Por confirmar"} · Verificar acreditación`,
  ];

  const [adminWaRes, counterWaRes, telegramSent] = await Promise.all([
    adminPhone
      ? sendWhatsAppStaffNotificationWith131047Fallback(
          { role: "Personal", phone: adminPhone },
          alertText,
          tplParams,
          { sessionId: order.sessionId }
        )
      : Promise.resolve({ ok: false }),
    counterPhone && counterPhone !== adminPhone
      ? sendWhatsAppStaffNotificationWith131047Fallback(
          { role: "Mostrador", phone: counterPhone },
          alertText,
          tplParams,
          { sessionId: order.sessionId }
        )
      : Promise.resolve({ ok: false }),
    sendTelegramAlert(alertText),
  ]);

  await sendTelegramOperationsGroupAlert(
    `⏳ <b>COMPROBANTE PENDIENTE #${escapeTelegramHtml(order.pickupCode || formatPickupCode(order.id))}</b>\n` +
      `👤 ${escapeTelegramHtml(order.customerName || "Cliente")} | $${order.totalUsd.toFixed(2)} c/IVA\n` +
      `📍 ${escapeTelegramHtml(order.deliveryAddress || "Por confirmar")}`
  ).catch(() => {});

  return { adminWaSent: adminWaRes.ok, counterWaSent: counterWaRes.ok, telegramSent };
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
  pickupCode?: string | null;
}): Promise<{
  ok: boolean;
  adminWaSent: boolean;
  telegramSent: boolean;
  debounced: boolean;
  alertPreviewMasked: string;
  deliveryAudit?: EscalationDeliveryAudit;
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

  const directWaLink = digits ? `https://wa.me/${digits}` : "sin_numero_wa";
  const executiveHeader =
    `⚡ *LEAD CALIENTE LÍDERPRO*\n` +
    `📲 *1-Toque WhatsApp Cliente:* ${directWaLink}\n` +
    `🚗 *Vehículo:* ${input.vehicleLabel || "Por confirmar"}\n` +
    `🔋 *SKU HP / Cotización:* ${input.quotedSummary || safeSummary.slice(0, 140)}\n` +
    `——————————————\n`;
  const privateAlertText = `${executiveHeader}${buildAlertBody(clientContactPrivate)}`;
  const alertPreviewMasked = buildAlertBody(maskedPhone);

  let adminWaSent = false;
  let telegramSent = false;
  let deliveryAudit: EscalationDeliveryAudit | undefined;

  if (allowLiveAlerts && !debounced) {
    escalationAlertDebounce.set(key, { reasonKey, sentAtMs: nowMs });
    const dispatchStart = Date.now();
    const staffRecipients = resolveEscalationStaffRecipients();
    const inlineKeyboard = buildEscalationInlineKeyboard(digits);
    const codeLabel = input.pickupCode ? ` · Código ${input.pickupCode}` : "";
    const tplParams: [string, string, string] = [
      `${safeCustomerName || "Cliente"} (${digits ? `+${digits}` : "sin_numero"})`.slice(0, 160),
      `${input.vehicleLabel ? `${input.vehicleLabel} · ` : ""}${input.quotedSummary || safeReason}`.slice(0, 160),
      `${input.city || "Pedernales"}${codeLabel} · ${safeReason}`.slice(0, 160),
    ];

    const opsGroupHtml =
      `⚡ <b>ATENCIÓN MOSTRADOR LÍDERPRO${input.pickupCode ? ` · ${escapeTelegramHtml(input.pickupCode)}` : ""}</b>\n` +
      `👤 <b>Cliente:</b> ${escapeTelegramHtml(safeCustomerName || "Cliente WhatsApp")} (${escapeTelegramHtml(input.city || "Pedernales")})\n` +
      `🚗 <b>Vehículo / Detalle:</b> ${escapeTelegramHtml(input.vehicleLabel || "Por confirmar")} · ${escapeTelegramHtml((input.quotedSummary || safeReason).slice(0, 220))}\n` +
      `💵 <b>Cotizado:</b> ${typeof input.quotedTotalUsd === "number" && input.quotedTotalUsd > 0 ? `$${input.quotedTotalUsd.toFixed(2)} c/IVA` : "Confirmar en mostrador"}\n` +
      `📲 <a href="${escapeTelegramHtml(directWaLink)}">Abrir WhatsApp directo con cliente</a>`;

    const [waSettled, tgSettled, opsGroupSettled] = await Promise.all([
      Promise.allSettled(
        staffRecipients.map((r) =>
          sendWhatsAppStaffNotificationWith131047Fallback(r, privateAlertText, tplParams, {
            sessionId: key,
          })
        )
      ),
      sendTelegramAlertDetailed(telegramHtmlBody, {
        parseMode: "HTML",
        replyMarkup: inlineKeyboard,
      }).catch((err): TelegramAlertDetailedResult => ({
        ok: false,
        httpStatus: 0,
        error: err instanceof Error ? err.message : String(err),
      })),
      sendTelegramOperationsGroupAlert(opsGroupHtml, {
        parseMode: "HTML",
      }).catch((err): TelegramAlertDetailedResult => ({
        ok: false,
        httpStatus: 0,
        error: err instanceof Error ? err.message : String(err),
      })),
    ]);

    const recipientResults: StaffDeliveryAttempt[] = staffRecipients.map((r, idx) => {
      const s = waSettled[idx];
      if (s && s.status === "fulfilled") return s.value;
      return {
        role: r.role,
        phoneMasked: maskStaffPhone(r.phone),
        ok: false,
        httpStatus: 0,
        mode: "failed",
        metaErrorCode: null,
        elapsedMs: Date.now() - dispatchStart,
      };
    });

    const tgResult: TelegramAlertDetailedResult = tgSettled;

    adminWaSent = recipientResults.some((r) => r.ok);
    telegramSent = tgResult.ok;
    deliveryAudit = {
      elapsedMs: Date.now() - dispatchStart,
      recipients: recipientResults,
      telegram: tgResult,
      operationsGroup: opsGroupSettled,
    };

    console.info(
      "[HermesDB] escalation_3number_dispatch",
      JSON.stringify({
        elapsedMs: deliveryAudit.elapsedMs,
        telegramStatus: tgResult.httpStatus,
        recipients: recipientResults.map((r) => ({
          role: r.role,
          httpStatus: r.httpStatus,
          mode: r.mode,
          metaErrorCode: r.metaErrorCode,
        })),
      })
    );
  }

  await cancelPendingReactivationTouches(key, "ESCALATED_TO_HUMAN");
  return { ok: true, adminWaSent, telegramSent, debounced, alertPreviewMasked, deliveryAudit };
}

/**
 * Toma humana temporal desde Telegram (V3.0 Anti-Zombie):
 * - Desacopla `human_takeover_until` (TTL duro de 90 min por defecto) de `needs_human` (JAMÁS escribe `needs_human = TRUE`).
 * - Pasa toques pendientes a `PAUSED_HUMAN_TAKEOVER` de forma reversible (no cancela definitivamente).
 */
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
         VALUES ($1, FALSE, $2::timestamptz, NOW())
         ON CONFLICT (phone_or_session) DO UPDATE SET
           human_takeover_until = $2::timestamptz,
           last_human_reply_at = NOW(),
           human_takeover_last_client_msg_at = NULL,
           commercial_state = jsonb_set(
             COALESCE(customers.commercial_state, '{}'::jsonb),
             '{escalationContext,lastHumanInterventionAt}',
             to_jsonb($3::text),
             true
           ),
           updated_at = NOW()`,
        [key, untilIso, nowIso]
      );
      await pausePendingReactivationTouches(key, "PAUSED_HUMAN_TAKEOVER");
      return { ok: true, humanTakeoverUntil: untilIso };
    }
  } catch (err) {
    console.warn("[HermesDB] setCustomerHumanTakeover fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (store.customers[key]) {
    store.customers[key].humanTakeoverUntil = untilIso;
    store.customers[key].updatedAt = nowIso;
    persistFallbackStore(store);
    await pausePendingReactivationTouches(key, "PAUSED_HUMAN_TAKEOVER");
    return { ok: true, humanTakeoverUntil: untilIso };
  }
  return { ok: false, humanTakeoverUntil: untilIso };
}

export async function resolveCustomerHumanEscalation(phoneOrSession: string): Promise<{ ok: boolean; resumedTouches?: number }> {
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
      const resumedTouches = await resumePausedReactivationTouches(key);
      return { ok: (res.rowCount ?? 0) > 0, resumedTouches };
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
    const resumedTouches = await resumePausedReactivationTouches(key);
    return { ok: true, resumedTouches };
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
        await cancelPendingReactivationTouches(key, "ORDER_COMPLETED");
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
  await cancelPendingReactivationTouches(key, "ORDER_COMPLETED");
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
            AND NOT EXISTS (
              SELECT 1 FROM customers c
              WHERE c.phone_or_session = s.phone_or_session
                AND (
                  c.sales_close_status = 'CLOSED_PAID'
                  OR (c.manual_cohort_shield_until IS NOT NULL AND c.manual_cohort_shield_until > $1::timestamptz)
                )
            )
            AND NOT (
              s.service_type = 'seguimiento_cotizacion_18h'
              AND EXISTS (
                SELECT 1 FROM milo_reactivation_queue q
                WHERE q.conversation_id = s.phone_or_session
                  AND q.status IN ('PENDING', 'PROCESSING', 'DISPATCHED', 'COOLDOWN_30D')
                  AND COALESCE(q.dispatched_at_utc, q.scheduled_for_utc) >= s.last_inbound_at
              )
            )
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
    const cust = store.customers[r.phoneOrSession];
    if (cust?.salesCloseStatus === "CLOSED_PAID") return false;
    const shieldIso = (cust as { manualCohortShieldUntil?: string | null } | undefined)?.manualCohortShieldUntil;
    if (shieldIso && Date.parse(shieldIso) > refMs) return false;
    if (r.serviceType === "seguimiento_cotizacion_18h") {
      const hasOrder = (store.orders || []).some(
        (o) => o.sessionId === r.phoneOrSession && o.status !== "cancelled"
      );
      if (hasOrder) return false;
      const hasReactivationTouch = (store.reactivationQueue || []).some(
        (q) =>
          q.conversationId === r.phoneOrSession &&
          ["PENDING", "PROCESSING", "DISPATCHED", "COOLDOWN_30D"].includes(q.status) &&
          Date.parse(q.dispatchedAtUtc || q.scheduledForUtc) >= Date.parse(r.lastInboundAt)
      );
      if (hasReactivationTouch) return false;
      const dueMs = r.dueAt ? Date.parse(r.dueAt) : Date.parse(r.lastInboundAt) + 18 * 3600000;
      return Number.isFinite(dueMs) && dueMs <= refMs;
    }
    return r.reminderDate <= todayEc;
  });
}

export async function markScheduledFollowupDispatched(
  id: number,
  status:
    | "SENT_WHATSAPP"
    | "SENT_TEMPLATE"
    | "DISPATCHED_TELEGRAM_1CLICK"
    | "EXPIRED_23H_WINDOW"
    | "EXPIRED_STALE"
    | "CANCELLED_CONVERTED",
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

/**
 * Expira filas `PENDING` en `scheduled_followups` con antigüedad > `maxAgeHours` (default 72h)
 * como `EXPIRED_STALE` para impedir spam a prospectos antiguos de inicios de mes.
 */
export async function expireStalePendingFollowups(
  maxAgeHours = 72,
  now: Date = new Date(),
  dryRun = false
): Promise<number> {
  const safeHours = Math.max(24, Math.min(720, Math.floor(maxAgeHours)));
  const cutoffIso = new Date(now.getTime() - safeHours * 3600_000).toISOString();
  try {
    const pool = await getPool();
    if (pool) {
      if (dryRun) {
        const res = await pool.query<{ cnt: string }>(
          `SELECT COUNT(*)::text AS cnt
             FROM scheduled_followups
            WHERE status = 'PENDING'
              AND COALESCE(last_inbound_at, created_at) < $1::timestamptz`,
          [cutoffIso]
        );
        return Number(res.rows[0]?.cnt || 0);
      }
      const res = await pool.query(
        `UPDATE scheduled_followups
            SET status = 'EXPIRED_STALE',
                dispatch_channel = 'AUTO_EXPIRED_STALE_72H',
                updated_at = NOW()
          WHERE status = 'PENDING'
            AND COALESCE(last_inbound_at, created_at) < $1::timestamptz`,
        [cutoffIso]
      );
      return res.rowCount ?? 0;
    }
  } catch (err) {
    console.warn("[HermesDB] expireStalePendingFollowups fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  const cutoffMs = Date.parse(cutoffIso);
  let count = 0;
  for (const r of store.scheduledFollowups || []) {
    if (r.status === "PENDING" && Date.parse(r.lastInboundAt) < cutoffMs) {
      count += 1;
      if (!dryRun) {
        r.status = "EXPIRED_STALE";
        r.dispatchChannel = "AUTO_EXPIRED_STALE_72H";
      }
    }
  }
  if (!dryRun && count > 0) persistFallbackStore(store);
  return count;
}

export async function scrubScheduledFollowupsByIds(
  items: Array<{ id: number; status?: "CANCELLED" | "EXPIRED_STALE"; reason: string }>
): Promise<{ updatedCount: number; remainingPending: Array<{ id: number; phoneOrSession: string; customerName: string | null; vehicleLabel: string | null; estimatedValueUsd: number; lastInboundAt: string }> }> {
  let updatedCount = 0;
  try {
    const pool = await getPool();
    if (pool) {
      for (const item of items) {
        const idNum = Math.floor(Number(item.id));
        if (!Number.isFinite(idNum) || idNum <= 0) continue;
        const targetStatus = item.status === "EXPIRED_STALE" ? "EXPIRED_STALE" : "CANCELLED";
        const reasonClean = String(item.reason || "MANUAL_SCRUB_V35").slice(0, 120);
        const res = await pool.query(
          `UPDATE scheduled_followups
              SET status = $2,
                  dispatch_channel = $3,
                  updated_at = NOW()
            WHERE id = $1 AND status = 'PENDING'`,
          [idNum, targetStatus, reasonClean]
        );
        updatedCount += res.rowCount ?? 0;
      }
      const rem = await pool.query<Record<string, unknown>>(
        `SELECT id, phone_or_session, customer_name, vehicle_label, estimated_value_usd, last_inbound_at
           FROM scheduled_followups
          WHERE status = 'PENDING'
          ORDER BY last_inbound_at DESC`
      );
      return {
        updatedCount,
        remainingPending: rem.rows.map((r) => ({
          id: Number(r.id),
          phoneOrSession: String(r.phone_or_session || ""),
          customerName: typeof r.customer_name === "string" ? r.customer_name : null,
          vehicleLabel: typeof r.vehicle_label === "string" ? r.vehicle_label : null,
          estimatedValueUsd: Number(r.estimated_value_usd || 0),
          lastInboundAt: r.last_inbound_at ? new Date(String(r.last_inbound_at)).toISOString() : "",
        })),
      };
    }
  } catch (err) {
    console.warn("[HermesDB] scrubScheduledFollowupsByIds error:", err instanceof Error ? err.message : String(err));
  }
  return { updatedCount, remainingPending: [] };
}

/**
 * Registra el timestamp del primer mensaje del cliente sin respuesta durante `human_takeover`
 * (sin sobreescribir si ya existe un timestamp más antiguo posterior a la última respuesta humana).
 */
export async function recordClientMessageDuringTakeover(
  phoneOrSession: string,
  now: Date = new Date()
): Promise<void> {
  const key = phoneOrSession.trim();
  if (!key) return;
  const nowIso = now.toISOString();
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `UPDATE customers
            SET human_takeover_last_client_msg_at = COALESCE(human_takeover_last_client_msg_at, $2::timestamptz),
                updated_at = NOW()
          WHERE phone_or_session = $1`,
        [key, nowIso]
      );
      return;
    }
  } catch (err) {
    console.warn("[HermesDB] recordClientMessageDuringTakeover fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  if (store.customers[key] && !store.customers[key].humanTakeoverLastClientMsgAt) {
    store.customers[key].humanTakeoverLastClientMsgAt = nowIso;
    persistFallbackStore(store);
  }
}

/**
 * Registra SLA cuando un miembro del mostrador pulsa el Quick-Reply `"Tomar cliente"` en WhatsApp:
 * - Abre automáticamente la ventana gratuita de 24h (al guardarse su mensaje `user` en `messages`).
 * - Marca `counter_sla_taken_at` en el pedido/escalación más reciente pendiente y devuelve datos del último lead caliente.
 */
export async function recordStaffQuickReplyTakeover(
  staffPhoneDigits: string
): Promise<{
  latestLead: {
    sessionId: string;
    customerName: string | null;
    phoneDigits: string;
    waMeUrl: string;
    pickupCode: string;
    summary: string;
    quotedTotalUsd: number | null;
  } | null;
}> {
  const _staffLast4 = (staffPhoneDigits || "").replace(/[^\d]/g, "").slice(-4);
  try {
    const pool = await getPool();
    if (pool) {
      await pool.query(
        `UPDATE orders
            SET counter_sla_taken_at = COALESCE(counter_sla_taken_at, NOW()),
                attended_by = COALESCE(attended_by, $1),
                updated_at = NOW()
          WHERE id = (
            SELECT id FROM orders
             WHERE status IN ('pending_dispatch', 'awaiting_payment', 'payment_pending_verification')
               AND counter_sla_taken_at IS NULL
             ORDER BY created_at DESC
             LIMIT 1
          )`,
        [_staffLast4 ? `wa_staff_${_staffLast4}` : "wa_staff"]
      );
    }
  } catch (err) {
    console.warn("[HermesDB] recordStaffQuickReplyTakeover update error:", err instanceof Error ? err.message : String(err));
  }
  const leads = await listMostradorLeads(7);
  const top = leads.find((l) => l.boardStatus !== "VENDIDO" && l.boardStatus !== "ATENDIDO") || leads[0] || null;
  if (!top) return { latestLead: null };
  return {
    latestLead: {
      sessionId: top.sessionId,
      customerName: top.customerName,
      phoneDigits: top.phoneDigits,
      waMeUrl: top.waMeUrl,
      pickupCode: top.pickupCode,
      summary: top.itemSummary,
      quotedTotalUsd: top.quotedTotalUsd,
    },
  };
}

function formatEcPhoneDisplay(digits: string): string {
  const clean = (digits || "").replace(/[^\d]/g, "");
  if (clean.startsWith("593") && clean.length === 12) {
    const local = `0${clean.slice(3)}`;
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  return clean ? `+${clean}` : "Sin número";
}

/**
 * Lista los leads calientes, retiros en tienda y órdenes de los últimos `days` días para `/mostrador`.
 * Excluye números internos de staff/pruebas y spam extranjero no ecuatoriano.
 */
export async function listMostradorLeads(days = 7): Promise<MostradorLeadRow[]> {
  const safeDays = Math.max(1, Math.min(30, Math.floor(days)));
  const internalPhones = new Set(
    [
      process.env.LIDERPRO_MOSTRADOR_WHATSAPP,
      process.env.COUNTER_NOTIFY_PHONE,
      process.env.LIDERPRO_GENE_WHATSAPP,
      process.env.GENE_NOTIFY_PHONE,
      process.env.DIRECTOR_NOTIFY_PHONE,
      process.env.ADMIN_NOTIFY_PHONE,
      "593983893231",
      "593967489002",
    ]
      .map((p) => String(p || "").replace(/[^\d]/g, ""))
      .filter(Boolean)
  );

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `WITH recent_orders AS (
           SELECT DISTINCT ON (session_id)
             id AS order_id, session_id, customer_name, phone, vehicle, items_json,
             total_usd, delivery_address, status AS order_status,
             pickup_code, attended_at, fulfillment_mode, created_at AS order_created_at
           FROM orders
           WHERE created_at >= NOW() - ($1::text || ' days')::interval
             AND status <> 'cancelled'
           ORDER BY session_id, created_at DESC
         ),
         last_user_msg AS (
           SELECT DISTINCT ON (session_id)
             session_id, content AS last_msg, created_at AS last_msg_at
           FROM messages
           WHERE role = 'user'
             AND created_at >= NOW() - ($1::text || ' days')::interval
           ORDER BY session_id, created_at DESC
         ),
         last_quote_msg AS (
           SELECT DISTINCT ON (session_id)
             session_id, quoted_total_usd, skus_used
           FROM messages
           WHERE role = 'assistant'
             AND quoted_total_usd IS NOT NULL
             AND quoted_total_usd > 0
             AND created_at >= NOW() - ($1::text || ' days')::interval
           ORDER BY session_id, created_at DESC
         )
         SELECT
           c.phone_or_session AS session_id,
           COALESCE(ro.customer_name, c.name) AS customer_name,
           c.city,
           COALESCE(ro.vehicle, c.active_vehicle) AS vehicle,
           c.needs_human,
           c.escalation_reason,
           c.escalation_summary,
           c.sales_close_status,
           c.closed_paid_usd,
           c.funnel_stage,
           c.updated_at,
           ro.order_id,
           ro.pickup_code,
           ro.items_json,
           ro.total_usd AS order_total_usd,
           ro.delivery_address,
           ro.order_status,
           ro.attended_at,
           ro.fulfillment_mode,
           lum.last_msg,
           lqm.quoted_total_usd AS msg_quoted_total_usd,
           lqm.skus_used AS msg_skus_used
         FROM customers c
         LEFT JOIN recent_orders ro ON ro.session_id = c.phone_or_session
         LEFT JOIN last_user_msg lum ON lum.session_id = c.phone_or_session
         LEFT JOIN last_quote_msg lqm ON lqm.session_id = c.phone_or_session
         WHERE c.phone_or_session LIKE 'wa:593%'
           AND GREATEST(c.updated_at, COALESCE(ro.order_created_at, c.updated_at), COALESCE(lum.last_msg_at, c.updated_at))
               >= NOW() - ($1::text || ' days')::interval
           AND (
             ro.order_id IS NOT NULL
             OR c.needs_human = TRUE
             OR c.sales_close_status IN ('ESCALATED_UNCONFIRMED', 'CLOSED_PAID')
             OR c.funnel_stage IN ('pedido_confirmado', 'producto_cotizado')
             OR lqm.quoted_total_usd IS NOT NULL
           )
         ORDER BY
           CASE WHEN ro.attended_at IS NULL AND c.sales_close_status <> 'CLOSED_PAID' THEN 0 ELSE 1 END,
           CASE WHEN ro.fulfillment_mode LIKE 'PICKUP%' OR c.escalation_reason ILIKE '%RETIRO%' OR c.needs_human = TRUE THEN 0 ELSE 1 END,
           GREATEST(c.updated_at, COALESCE(ro.order_created_at, c.updated_at), COALESCE(lum.last_msg_at, c.updated_at)) DESC
         LIMIT 50`,
        [String(safeDays)]
      );

      const out: MostradorLeadRow[] = [];
      for (const r of rows) {
        const sid = String(r.session_id || "");
        const digits = sid.replace(/^wa:/i, "").replace(/[^\d]/g, "");
        if (!digits || internalPhones.has(digits)) continue;

        const orderId = r.order_id ? Number(r.order_id) : null;
        const pickupCode =
          typeof r.pickup_code === "string" && r.pickup_code.trim()
            ? r.pickup_code.trim()
            : orderId
            ? formatPickupCode(orderId)
            : `LP-${digits.slice(-4)}`;

        const veh = (r.vehicle as VehicleProfile | null) ?? null;
        const vehicleLabel = veh
          ? [veh.make, veh.model, veh.year ? String(veh.year) : "", veh.fuel].filter(Boolean).join(" ").trim() ||
            veh.unmappedLabel ||
            null
          : null;

        const orderItems = Array.isArray(r.items_json)
          ? (r.items_json as Array<{ name?: string; sku?: string; qty?: number }>)
          : [];
        const skusFromMsg = Array.isArray(r.msg_skus_used) ? r.msg_skus_used.map(String) : [];
        const itemSummary =
          orderItems.length > 0
            ? orderItems.map((i) => `${i.qty || 1}x ${i.name || i.sku}`).join(" + ")
            : typeof r.escalation_summary === "string" && r.escalation_summary.trim()
            ? r.escalation_summary.trim().slice(0, 180)
            : typeof r.escalation_reason === "string" && r.escalation_reason.trim()
            ? r.escalation_reason.trim().slice(0, 180)
            : skusFromMsg.length > 0
            ? `Cotización SKUs: ${skusFromMsg.slice(0, 3).join(", ")}`
            : "Consulta activa en WhatsApp";

        const orderTotal = r.order_total_usd !== null && r.order_total_usd !== undefined ? Number(r.order_total_usd) : null;
        const msgTotal =
          r.msg_quoted_total_usd !== null && r.msg_quoted_total_usd !== undefined
            ? Number(r.msg_quoted_total_usd)
            : null;
        const closedUsd = r.closed_paid_usd !== null && r.closed_paid_usd !== undefined ? Number(r.closed_paid_usd) : 0;
        const quotedTotalUsd = orderTotal && orderTotal > 0 ? orderTotal : msgTotal && msgTotal > 0 ? msgTotal : closedUsd > 0 ? closedUsd : null;

        const orderStatus = String(r.order_status || "");
        const closeStatus = String(r.sales_close_status || "OPEN");
        const isLocalPickup =
          String(r.fulfillment_mode || "").startsWith("PICKUP") ||
          /retiro|local|mostrador/i.test(`${String(r.delivery_address || "")} ${String(r.escalation_reason || "")}`);

        let boardStatus: MostradorLeadRow["boardStatus"] = isLocalPickup
          ? "RETIRO_LOCAL"
          : "PENDIENTE_MOSTRADOR";
        if (closeStatus === "CLOSED_PAID" || orderStatus === "completed") {
          boardStatus = "VENDIDO";
        } else if (r.attended_at) {
          boardStatus = "ATENDIDO";
        }

        const prefill = encodeURIComponent(
          `Hola${typeof r.customer_name === "string" && r.customer_name.trim() ? ` ${r.customer_name.trim()}` : ""}, te escribimos desde Mostrador LíderPro Pedernales (Vía al Carmen) por tu consulta ${pickupCode}.`
        );
        out.push({
          sessionId: sid,
          orderId,
          pickupCode,
          customerName: typeof r.customer_name === "string" ? r.customer_name : null,
          phoneDigits: digits,
          phoneDisplay: formatEcPhoneDisplay(digits),
          waMeUrl: `https://wa.me/${digits}?text=${prefill}`,
          city: typeof r.city === "string" ? r.city : null,
          vehicleLabel,
          itemSummary,
          quotedTotalUsd,
          boardStatus,
          isLocalPickup,
          lastClientMessage: typeof r.last_msg === "string" ? r.last_msg.slice(0, 140) : null,
          updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        });
      }
      return out;
    }
  } catch (err) {
    console.warn("[HermesDB] listMostradorLeads fallback:", err instanceof Error ? err.message : String(err));
  }
  return [];
}

export interface MostradorCapiPurchaseReport extends CapiSendResult {
  duplicateSkipped: boolean;
  metaCapiSent: boolean;
  hasCtwaClid: boolean;
}

export async function markMostradorLeadAttended(params: {
  sessionId: string | null;
  orderId: number | null;
  action: "attended" | "sold";
  soldUsd: number | null;
  operator: string;
  saleTimestampSec?: number | null;
  silentTelegram?: boolean;
  env?: CapiEnv;
  fetchImpl?: typeof fetch;
}): Promise<{
  updatedOrder: boolean;
  updatedCustomer: boolean;
  capiPurchase?: MostradorCapiPurchaseReport | null;
}> {
  let updatedOrder = false;
  let updatedCustomer = false;
  const safeUsd =
    typeof params.soldUsd === "number" && Number.isFinite(params.soldUsd) && params.soldUsd > 0
      ? Number(params.soldUsd.toFixed(2))
      : null;

  let resolvedSessionId = (params.sessionId || "").trim() || null;
  const resolvedOrderId =
    typeof params.orderId === "number" && Number.isFinite(params.orderId) && params.orderId > 0
      ? params.orderId
      : null;
  let resolvedPhoneDigits = resolvedSessionId?.startsWith("wa:")
    ? resolvedSessionId.slice(3).replace(/\D/g, "")
    : (resolvedSessionId || "").replace(/\D/g, "");
  let resolvedCtwaClid: string | null = null;
  let resolvedAdId: string | null = null;
  let resolvedAdTag: string | null = null;
  let resolvedCity: string | null = null;
  let resolvedSkus: string[] = [];
  let effectiveSoldUsd: number | null = safeUsd;

  try {
    const pool = await getPool();
    if (pool) {
      if (resolvedOrderId) {
        const ordRes = await pool.query<Record<string, unknown>>(
          `UPDATE orders
              SET status = CASE WHEN $2 = 'sold' THEN 'completed' ELSE status END,
                  attended_at = NOW(),
                  attended_by = $3,
                  total_usd = COALESCE($4, total_usd),
                  updated_at = NOW()
            WHERE id = $1
            RETURNING id, session_id, phone, total_usd, items_json, shipping_city, ctwa_clid, ad_id, ad_tag`,
          [resolvedOrderId, params.action, params.operator, safeUsd]
        );
        updatedOrder = (ordRes.rowCount ?? 0) > 0;
        const ordRow = ordRes.rows[0];
        if (ordRow) {
          if (!resolvedSessionId && typeof ordRow.session_id === "string" && ordRow.session_id.trim()) {
            resolvedSessionId = ordRow.session_id.trim();
          }
          if (!resolvedPhoneDigits && typeof ordRow.phone === "string") {
            resolvedPhoneDigits = ordRow.phone.replace(/\D/g, "");
          }
          if (typeof ordRow.ctwa_clid === "string" && ordRow.ctwa_clid.trim()) {
            resolvedCtwaClid = ordRow.ctwa_clid.trim();
          }
          if (typeof ordRow.ad_id === "string" && ordRow.ad_id.trim()) {
            resolvedAdId = ordRow.ad_id.trim();
          }
          if (typeof ordRow.ad_tag === "string" && ordRow.ad_tag.trim()) {
            resolvedAdTag = ordRow.ad_tag.trim();
          }
          if (typeof ordRow.shipping_city === "string" && ordRow.shipping_city.trim()) {
            resolvedCity = ordRow.shipping_city.trim();
          }
          if (effectiveSoldUsd === null && ordRow.total_usd !== null && Number(ordRow.total_usd) > 0) {
            effectiveSoldUsd = Number(Number(ordRow.total_usd).toFixed(2));
          }
          if (Array.isArray(ordRow.items_json)) {
            resolvedSkus = (ordRow.items_json as Array<{ sku?: string }>)
              .map((i) => String(i?.sku || "").trim())
              .filter(Boolean);
          }
        }
      }

      if (resolvedSessionId) {
        if (!resolvedPhoneDigits && resolvedSessionId.startsWith("wa:")) {
          resolvedPhoneDigits = resolvedSessionId.slice(3).replace(/\D/g, "");
        }
        const custRes = await pool.query<Record<string, unknown>>(
          `UPDATE customers
              SET needs_human = FALSE,
                  sales_close_status = CASE WHEN $2 = 'sold' THEN 'CLOSED_PAID' ELSE sales_close_status END,
                  closed_paid_usd = CASE WHEN $2 = 'sold' AND $3 IS NOT NULL THEN $3 ELSE closed_paid_usd END,
                  closed_paid_at = CASE WHEN $2 = 'sold' THEN NOW() ELSE closed_paid_at END,
                  last_human_reply_at = NOW(),
                  human_takeover_last_client_msg_at = NULL,
                  updated_at = NOW()
            WHERE phone_or_session = $1
            RETURNING ctwa_clid, ad_id, ad_tag, city, commercial_state, last_quote`,
          [resolvedSessionId, params.action, effectiveSoldUsd]
        );
        updatedCustomer = (custRes.rowCount ?? 0) > 0;
        const custRow = custRes.rows[0];
        if (custRow) {
          if (!resolvedCtwaClid && typeof custRow.ctwa_clid === "string" && custRow.ctwa_clid.trim()) {
            resolvedCtwaClid = custRow.ctwa_clid.trim();
          }
          if (!resolvedAdId && typeof custRow.ad_id === "string" && custRow.ad_id.trim()) {
            resolvedAdId = custRow.ad_id.trim();
          }
          if (!resolvedAdTag && typeof custRow.ad_tag === "string" && custRow.ad_tag.trim()) {
            resolvedAdTag = custRow.ad_tag.trim();
          }
          if (!resolvedCity && typeof custRow.city === "string" && custRow.city.trim()) {
            resolvedCity = custRow.city.trim();
          }
          if (resolvedSkus.length === 0) {
            const cs = (custRow.commercial_state as CommercialState | null) ?? null;
            const cartSkus = (cs?.cartItems || []).map((c) => c.sku).filter(Boolean);
            const hSkus = (cs?.humanizerState?.quoted_skus || []).filter(Boolean);
            resolvedSkus = Array.from(new Set([...cartSkus, ...hSkus])).slice(0, 10);
          }
        }

        // Si ctwa_clid aún no estaba en customers, rescatarlo del primer mensaje inbound con ctwa_clid
        if (!resolvedCtwaClid) {
          const msgCtwaRes = await pool
            .query<{ ctwa_clid: string | null; ad_id: string | null; ad_tag: string | null }>(
              `SELECT ctwa_clid, ad_id, ad_tag
                 FROM messages
                WHERE session_id = $1
                  AND ctwa_clid IS NOT NULL
                  AND ctwa_clid <> ''
                ORDER BY created_at DESC
                LIMIT 1`,
              [resolvedSessionId]
            )
            .catch(() => ({ rows: [] }));
          const mRow = msgCtwaRes.rows[0];
          if (mRow?.ctwa_clid) {
            resolvedCtwaClid = mRow.ctwa_clid.trim();
            if (!resolvedAdId && mRow.ad_id) resolvedAdId = mRow.ad_id.trim();
            if (!resolvedAdTag && mRow.ad_tag) resolvedAdTag = mRow.ad_tag.trim();
          }
        }

        await cancelPendingReactivationTouches(resolvedSessionId, "MOSTRADOR_ATTENDED_CLOSED").catch(() => {});
        if (params.action === "sold") {
          await pool
            .query(
              `UPDATE scheduled_followups
                  SET status = 'CANCELLED_CONVERTED',
                      dispatch_channel = 'MOSTRADOR_SOLD_CLOSED',
                      dispatched_at = NOW(),
                      updated_at = NOW()
                WHERE phone_or_session = $1
                  AND status = 'PENDING'`,
              [resolvedSessionId]
            )
            .catch(() => {});
        }
      }
    } else {
      // Fallback store local (usado en tests unitarios deterministas sin Postgres)
      const store = loadFallbackStore();
      if (resolvedOrderId) {
        const ord = (store.orders || []).find((o) => o.id === resolvedOrderId);
        if (ord) {
          if (params.action === "sold") ord.status = "completed";
          if (safeUsd !== null) ord.totalUsd = safeUsd;
          updatedOrder = true;
          if (!resolvedSessionId && ord.sessionId) resolvedSessionId = ord.sessionId;
          if (!resolvedPhoneDigits && ord.phone) resolvedPhoneDigits = ord.phone.replace(/\D/g, "");
          if (!resolvedCtwaClid && ord.ctwaClid) resolvedCtwaClid = ord.ctwaClid;
          if (!resolvedAdId && ord.adId) resolvedAdId = ord.adId;
          if (!resolvedAdTag && ord.adTag) resolvedAdTag = ord.adTag;
          if (effectiveSoldUsd === null && ord.totalUsd > 0) effectiveSoldUsd = ord.totalUsd;
          if (resolvedSkus.length === 0) {
            resolvedSkus = (ord.itemsJson || []).map((i) => i.sku).filter(Boolean);
          }
        }
      }
      if (resolvedSessionId) {
        if (!resolvedPhoneDigits && resolvedSessionId.startsWith("wa:")) {
          resolvedPhoneDigits = resolvedSessionId.slice(3).replace(/\D/g, "");
        }
        const cust = store.customers[resolvedSessionId];
        if (cust) {
          cust.needsHuman = false;
          if (params.action === "sold") {
            cust.salesCloseStatus = "CLOSED_PAID";
            if (effectiveSoldUsd !== null) cust.closedPaidUsd = effectiveSoldUsd;
            cust.closedPaidAt = new Date().toISOString();
          }
          cust.updatedAt = new Date().toISOString();
          updatedCustomer = true;
          if (!resolvedCtwaClid && cust.ctwaClid) resolvedCtwaClid = cust.ctwaClid;
          if (!resolvedAdId && cust.adId) resolvedAdId = cust.adId;
          if (!resolvedAdTag && cust.adTag) resolvedAdTag = cust.adTag;
          if (!resolvedCity && cust.city) resolvedCity = cust.city;
          if (resolvedSkus.length === 0) {
            resolvedSkus = (cust.commercialState?.cartItems || []).map((c) => c.sku).filter(Boolean);
          }
        }
        persistFallbackStore(store);
        await cancelPendingReactivationTouches(resolvedSessionId, "MOSTRADOR_ATTENDED_CLOSED").catch(() => {});
      }
    }
  } catch (err) {
    console.warn("[HermesDB] markMostradorLeadAttended error:", err instanceof Error ? err.message : String(err));
  }

  let capiPurchase: MostradorCapiPurchaseReport | null = null;

  if (params.action === "sold" && effectiveSoldUsd !== null && effectiveSoldUsd > 0) {
    const capiEnv = params.env ?? process.env;
    const nowSec =
      typeof params.saleTimestampSec === "number" && Number.isFinite(params.saleTimestampSec) && params.saleTimestampSec > 0
        ? Math.floor(params.saleTimestampSec)
        : Math.floor(Date.now() / 1000);
    const expectedEventId = buildLifecycleEventId(
      {
        from: resolvedPhoneDigits,
        phone: resolvedPhoneDigits,
        timestamp: nowSec,
        eventName: "Purchase",
        valueUsd: effectiveSoldUsd,
        currency: "USD",
        ctwaClid: resolvedCtwaClid,
        orderId: resolvedOrderId,
      },
      nowSec
    );

    let alreadyDispatched = false;
    try {
      const pool = await getPool();
      if (pool) {
        const dupRes = await pool.query<{ id: string | number }>(
          `SELECT id
             FROM notification_delivery_logs
            WHERE channel = 'meta_capi_purchase'
              AND wamid = $1
              AND status IN ('sent', 'dry_run')
            LIMIT 1`,
          [expectedEventId]
        );
        if ((dupRes.rowCount ?? 0) > 0) {
          alreadyDispatched = true;
        } else if (resolvedSessionId) {
          const dupConv = await pool.query<{ id: string | number }>(
            `SELECT id
               FROM conversion_events
              WHERE session_id = $1
                AND event_name = 'Purchase'
                AND meta_capi_sent = TRUE
                AND COALESCE(value_usd, 0) = $2
                AND created_at >= NOW() - INTERVAL '24 hours'
              LIMIT 1`,
            [resolvedSessionId, effectiveSoldUsd]
          );
          if ((dupConv.rowCount ?? 0) > 0) {
            alreadyDispatched = true;
          }
        }
      } else {
        alreadyDispatched = fallbackDeliveryLogs.some(
          (l) =>
            l.channel === "meta_capi_purchase" &&
            l.wamid === expectedEventId &&
            (l.status === "sent" || l.status === "dry_run")
        );
      }
    } catch (dupErr) {
      console.warn("[HermesDB] markMostradorLeadAttended idempotency check:", dupErr instanceof Error ? dupErr.message : String(dupErr));
    }

    if (alreadyDispatched) {
      capiPurchase = {
        ok: true,
        dryRun: isCapiDryRun(capiEnv),
        duplicateSkipped: true,
        metaCapiSent: true,
        hasCtwaClid: Boolean(resolvedCtwaClid),
        eventId: expectedEventId,
        eventName: "Purchase",
        graphVersion: (capiEnv.META_GRAPH_VERSION || "v26.0").trim(),
      };
      return { updatedOrder, updatedCustomer, capiPurchase };
    }

    const capiRes = await sendLifecycleCapiEvent(
      {
        from: resolvedPhoneDigits,
        phone: resolvedPhoneDigits,
        timestamp: nowSec,
        eventName: "Purchase",
        valueUsd: effectiveSoldUsd,
        currency: "USD",
        city: resolvedCity,
        skus: resolvedSkus,
        ctwaClid: resolvedCtwaClid,
        adId: resolvedAdId,
        orderId: resolvedOrderId,
        closeStatus: "CLOSED_PAID",
      },
      capiEnv,
      params.fetchImpl ?? fetch,
      nowSec
    );

    const metaCapiSent = Boolean(capiRes.ok && !capiRes.dryRun);
    const convSession = resolvedSessionId || (resolvedPhoneDigits ? `wa:${resolvedPhoneDigits}` : "");
    if (convSession) {
      await recordConversionEvent({
        sessionId: convSession,
        eventName: "Purchase",
        adId: resolvedAdId,
        adTag: resolvedAdTag,
        ctwaClid: resolvedCtwaClid,
        valueUsd: effectiveSoldUsd,
        skusUsed: resolvedSkus,
        metaCapiSent,
      });
      if (metaCapiSent) {
        try {
          const pool = await getPool();
          if (pool) {
            await pool.query(
              `UPDATE conversion_events
                  SET meta_capi_sent = TRUE,
                      ctwa_clid = COALESCE(ctwa_clid, $2)
                WHERE session_id = $1
                  AND event_name = 'Purchase'
                  AND meta_capi_sent = FALSE`,
              [convSession, resolvedCtwaClid]
            );
          }
        } catch (updErr) {
          console.warn("[HermesDB] conversion_events meta_capi_sent update:", updErr instanceof Error ? updErr.message : String(updErr));
        }
      }
    }

    await logNotificationDelivery({
      wamid: capiRes.eventId,
      channel: "meta_capi_purchase",
      recipientRole: "meta_conversions_api",
      recipientPhoneLast4: resolvedPhoneDigits ? resolvedPhoneDigits.slice(-4) : null,
      sessionId: convSession || null,
      templateName: "Purchase",
      status: capiRes.ok ? (capiRes.dryRun ? "dry_run" : "sent") : capiRes.skipped ? "skipped" : "failed",
      metaErrorCode: !capiRes.ok && typeof capiRes.status === "number" ? capiRes.status : null,
      metaErrorTitle: capiRes.error || capiRes.skipped || null,
      rawMeta: {
        eventId: capiRes.eventId,
        eventName: "Purchase",
        graphVersion: capiRes.graphVersion,
        httpStatus: capiRes.status ?? null,
        fbtraceId: capiRes.fbtraceId ?? null,
        eventsReceived: capiRes.eventsReceived ?? null,
        dryRun: capiRes.dryRun,
        valueUsd: effectiveSoldUsd,
        currency: "USD",
        hasCtwaClid: Boolean(resolvedCtwaClid),
        adId: resolvedAdId,
        adTag: resolvedAdTag,
        orderId: resolvedOrderId,
        operator: params.operator,
        rawResponse: capiRes.rawResponse ?? null,
      },
    });

    capiPurchase = {
      ...capiRes,
      duplicateSkipped: false,
      metaCapiSent,
      hasCtwaClid: Boolean(resolvedCtwaClid),
    };
  }

  if (!params.silentTelegram) {
    const label = params.action === "sold" ? "✅ VENDIDO EN CAJA MOSTRADOR" : "✅ ATENDIDO POR MOSTRADOR";
    const usdTxt = effectiveSoldUsd ? ` · $${effectiveSoldUsd.toFixed(2)} c/IVA` : "";
    const capiLine =
      capiPurchase !== null
        ? `\n📡 <b>Meta CAPI Purchase:</b> <code>${escapeTelegramHtml(
            capiPurchase.metaCapiSent
              ? `SENT (${capiPurchase.fbtraceId || capiPurchase.eventId})`
              : capiPurchase.dryRun
              ? `DRY_RUN (${capiPurchase.eventId})`
              : `ERR (${capiPurchase.error || capiPurchase.skipped || "failed"})`
          )}</code> · CTWA: ${capiPurchase.hasCtwaClid ? "✅" : "orgánico"}`
        : "";
    const msgHtml =
      `${label}${usdTxt}\n` +
      `🧾 <b>Sesión/Orden:</b> <code>${escapeTelegramHtml(resolvedSessionId || `#${resolvedOrderId}`)}</code>\n` +
      `👤 <b>Operador:</b> ${escapeTelegramHtml(params.operator)}${capiLine}`;
    await Promise.all([
      sendTelegramAlert(msgHtml, { parseMode: "HTML" }).catch(() => false),
      sendTelegramOperationsGroupAlert(msgHtml, { parseMode: "HTML" }).catch(() => ({ ok: false })),
    ]);
  }

  return { updatedOrder, updatedCustomer, capiPurchase };
}

export interface ForeignB2bSpamVerdict {
  isSpam: boolean;
  reason: string | null;
}

/**
 * Filtro anti-spam para proveedores B2B extranjeros (ej. prefijos +86 u otros fuera de Ecuador +593)
 * que envían pitches comerciales en inglés ofreciendo repuestos/fábrica/catálogo/MOQ.
 * Nunca bloquea números ecuatorianos (+593).
 */
export function isForeignB2bSupplierSpam(params: {
  phone: string;
  text: string;
}): ForeignB2bSpamVerdict {
  const digits = (params.phone || "").replace(/\D/g, "");
  const text = (params.text || "").trim();
  if (!digits || digits.length < 10 || digits.startsWith("593")) {
    return { isSpam: false, reason: null };
  }

  const hasSpanishBuyerIntent =
    /\b(bater[ií]a|aceite|lubricante|filtro|refrigerante|pedernales|ecuador|cotizar|precio|cu[aá]nto|env[ií]o|camioneta|veh[ií]culo|carro|moto|factura|sri|necesito|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches)\b/i.test(
      text
    );

  const hasEnglishSupplierPitch =
    /\b(auto\s+parts?\s+supplier|spare\s+parts?\s+supplier|parts?\s+supplier|\bsupplier\b|\bmanufacturer\b|\boem\s+factory\b|\bfactory\b|\bmoq\b|wholesale\s+price|price\s+list|export(?:er|ing)?\s+auto|catalogue?|we\s+are\s+(?:a|an)\s+.{0,45}supplier|please\s+feel\s+free\s+to\s+contact|hope\s+we\s+can\s+be\s+friends|if\s+you\s+have\s+any\s+demand|noticed\s+you\s+are\s+on\s+market)\b/i.test(
      text
    );

  if (hasEnglishSupplierPitch && !hasSpanishBuyerIntent) {
    return { isSpam: true, reason: "foreign_b2b_supplier_pitch" };
  }

  // Prefijo China (+86) escribiendo saludos/pitches en inglés sin intención de compra en español
  if (
    digits.startsWith("86") &&
    !hasSpanishBuyerIntent &&
    /\b(hi|hello|dear|nice\s+to\s+meet|wechat|whatsapp|parts|factory|supplier|catalog)\b/i.test(text)
  ) {
    return { isSpam: true, reason: "cn_prefix_english_outreach" };
  }

  return { isSpam: false, reason: null };
}

export interface WarmQuoteStaffAlertInput {
  sessionId: string;
  customerPhone: string;
  customerName?: string | null;
  city?: string | null;
  adTag?: string | null;
  vehicleLabel?: string | null;
  hasVehicleYear?: boolean;
  turnCount?: number;
  modalityConfirmed?: boolean;
  intentTag?: string;
  escalatedToHuman?: boolean;
  orderCreated?: boolean;
  matchedSkus: string[];
  quotedTotalUsd?: number | null;
  lastUserMessage?: string | null;
  sendLiveAlerts?: boolean;
}

export interface WarmQuoteStaffAlertResult {
  sent: boolean;
  deduped: boolean;
  skippedReason: string | null;
  waSent: boolean;
  telegramSent: boolean;
  previewText?: string;
}

/**
 * Alerta ejecutiva concisa de Prospecto Caliente Cotizado (máximo 1 alerta por sesión vía webhook_dedup).
 * Notifica a Mostrador + espejo Telegram con link wa.me clicable SIN mutear a Milo.
 */
export async function dispatchWarmQuoteStaffAlert(
  input: WarmQuoteStaffAlertInput
): Promise<WarmQuoteStaffAlertResult> {
  const digits = (input.customerPhone || "").replace(/\D/g, "");
  if (!/^593\d{8,10}$/.test(digits)) {
    return {
      sent: false,
      deduped: false,
      skippedReason: "non_ecuador_phone",
      waSent: false,
      telegramSent: false,
    };
  }

  const cleanSkus = Array.from(
    new Set(
      (input.matchedSkus || [])
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !/^0\d{3,4}-?FE(?:[A-Z0-9-]*)$/i.test(s))
    )
  ).slice(0, 4);

  const hasVehicle = Boolean(input.vehicleLabel && input.vehicleLabel.trim().length > 1);
  const inferredYear = Boolean(input.hasVehicleYear) || /\b(19[89]\d|20[0-2]\d)\b/.test(input.vehicleLabel || "");
  const inferredModality =
    typeof input.modalityConfirmed === "boolean"
      ? input.modalityConfirmed
      : Boolean(input.city && input.city.trim().length > 1);
  const eligibility = evaluateWarmQuoteAlertEligibility({
    turnCount: typeof input.turnCount === "number" ? input.turnCount : 1,
    customerPhone: input.customerPhone,
    hasVehicleMakeOrModel: hasVehicle,
    hasVehicleYear: inferredYear,
    modalityConfirmed: inferredModality,
    quotedTotalUsd: input.quotedTotalUsd ?? null,
    matchedSkusCount: cleanSkus.length,
    escalatedToHuman: Boolean(input.escalatedToHuman),
    orderCreated: Boolean(input.orderCreated),
    intentTag: input.intentTag || "general",
  });
  if (!eligibility.eligible) {
    return {
      sent: false,
      deduped: false,
      skippedReason: eligibility.reason,
      waSent: false,
      telegramSent: false,
    };
  }

  const hasQuoteValue = typeof input.quotedTotalUsd === "number" && Number.isFinite(input.quotedTotalUsd) && input.quotedTotalUsd > 0;

  const dedupKey = `warm_quote_v1:${input.sessionId}`;
  const claimed = await claimWebhookMessageId(dedupKey);
  if (!claimed) {
    return {
      sent: false,
      deduped: true,
      skippedReason: "already_notified_session",
      waSent: false,
      telegramSent: false,
    };
  }

  const safeName = sanitizeCustomerName(input.customerName ?? null) || "Cliente WhatsApp";
  const cityLabel = input.city?.trim() || "Por confirmar";
  const adTagUpper = (input.adTag || "").trim().toUpperCase();
  const isNationalOrigin =
    /^AD-B/.test(adTagUpper) ||
    Boolean(input.city && !isPedernalesLocalCity(input.city));
  const originBadge = isNationalOrigin
    ? `[AD-B Nacional${adTagUpper ? ` · ${adTagUpper}` : ""}]`
    : `[Local Pedernales${adTagUpper ? ` · ${adTagUpper}` : ""}]`;
  const directWaLink = `https://wa.me/${digits}`;
  const vehLabel = input.vehicleLabel?.trim() || "Por confirmar";
  const skuSummary = cleanSkus.length > 0 ? cleanSkus.join(" + ") : "Cotización catálogo";
  const totalTxt = hasQuoteValue ? `$${Number(input.quotedTotalUsd).toFixed(2)} c/IVA` : "Precio cotizado";
  const snippet = (input.lastUserMessage || "").replace(/\s+/g, " ").trim().slice(0, 120);

  const waText =
    `🔥 *PROSPECTO CALIENTE COTIZADO (CIERRE ASISTIDO)*\n` +
    `👤 *Cliente:* ${safeName}\n` +
    `📍 *Origen:* ${originBadge} · *Ciudad:* ${cityLabel}\n` +
    `📲 *1-Toque WhatsApp:* ${directWaLink}\n` +
    `🚗 *Vehículo:* ${vehLabel}\n` +
    `🧾 *Cotizado:* ${skuSummary} (${totalTxt})\n` +
    (snippet ? `💬 *Mensaje:* "${snippet}"\n` : "") +
    `ℹ️ _Milo sigue activo. Si no cierra en 15 min, escribir o llamar para cerrar._`;

  const tgHtml =
    `🔥 <b>PROSPECTO CALIENTE COTIZADO (CIERRE ASISTIDO)</b>\n` +
    `👤 <b>Cliente:</b> ${escapeTelegramHtml(safeName)} | <code>${escapeTelegramHtml(digits)}</code>\n` +
    `📍 <b>Origen:</b> ${escapeTelegramHtml(originBadge)} · <b>Ciudad:</b> ${escapeTelegramHtml(cityLabel)}\n` +
    `📲 <b>1-Toque WhatsApp:</b> <a href="${directWaLink}">${directWaLink}</a>\n` +
    `🚗 <b>Vehículo:</b> ${escapeTelegramHtml(vehLabel)}\n` +
    `🧾 <b>Cotizado:</b> <code>${escapeTelegramHtml(skuSummary)}</code> (${escapeTelegramHtml(totalTxt)})\n` +
    (snippet ? `💬 <b>Mensaje:</b> "${escapeTelegramHtml(snippet)}"\n` : "") +
    `<i>Milo sigue activo en el hilo. Si no cierra en 15 min, contactar directo para asegurar la venta.</i>`;

  if (input.sendLiveAlerts === false) {
    return {
      sent: false,
      deduped: false,
      skippedReason: "dry_run",
      waSent: false,
      telegramSent: false,
      previewText: waText,
    };
  }

  const allStaff = resolveEscalationStaffRecipients();
  const mostradorTargets = allStaff.filter((r) => r.role === "Mostrador" && r.phone);
  const targets = mostradorTargets.length > 0 ? mostradorTargets : allStaff.filter((r) => r.role === "GN" && r.phone);

  const tplParams: [string, string, string] = [
    `${safeName} (${directWaLink})`,
    `${vehLabel} | ${skuSummary} (${totalTxt})`.slice(0, 160),
    `${originBadge} — ${cityLabel}`.slice(0, 160),
  ];

  const [waSettled, tgRes] = await Promise.all([
    Promise.allSettled(
      targets.map((r) => sendWhatsAppStaffNotificationWith131047Fallback(r, waText, tplParams))
    ),
    sendTelegramAlertDetailed(tgHtml, {
      parseMode: "HTML",
      replyMarkup: buildEscalationInlineKeyboard(digits),
    }).catch((err): TelegramAlertDetailedResult => ({
      ok: false,
      httpStatus: 0,
      error: err instanceof Error ? err.message : String(err),
    })),
  ]);

  const waSent = waSettled.some((s) => s.status === "fulfilled" && s.value.ok);
  const telegramSent = tgRes.ok;

  console.info(
    "[HermesDB] warm_quote_staff_alert",
    JSON.stringify({
      sessionSuffix: digits.slice(-4),
      originBadge,
      cityLabel,
      waSent,
      telegramSent,
      skus: cleanSkus,
    })
  );

  return {
    sent: waSent || telegramSent,
    deduped: false,
    skippedReason: null,
    waSent,
    telegramSent,
    previewText: waText,
  };
}

// ============================================================================
// MOTOR DE REACTIVACIÓN PROGRESIVA DE MILO V1.0 — COLA PERSISTENTE SERVERLESS
// ============================================================================

export interface MiloReactivationQueueRow {
  id: number;
  conversationId: string;
  customerPhone: string;
  customerName: string | null;
  touchStep: ReactivationTouchStep;
  intentStage: ActiveReactivationStage;
  intentScore: number;
  status: ReactivationQueueStatus;
  dispatchMode: ReactivationDispatchMode;
  payloadType: ReactivationPayloadType;
  templateName: string | null;
  previewBody: string;
  waPayloadJson: Record<string, unknown>;
  contextSnapshotJson: Record<string, unknown>;
  lastInboundAtUtc: string;
  scheduledForUtc: string;
  windowDeadlineUtc: string;
  cooldownUntilUtc: string | null;
  claimedAtUtc: string | null;
  dispatchedAtUtc: string | null;
  cancelledAtUtc: string | null;
  cancelReason: string | null;
  lastError: string | null;
  waHttpStatus: number | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export function isReactivationLiveDispatchEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.REACTIVATION_LIVE_DISPATCH || "false").trim().toLowerCase() === "true";
}

export function resolveMaxPaidTemplatesPerDay(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number.parseInt((env.MAX_PAID_TEMPLATES_PER_DAY || "").trim(), 10);
  if (Number.isFinite(raw) && raw >= 0 && raw <= 100) {
    return raw;
  }
  return DEFAULT_MAX_PAID_TEMPLATES_PER_DAY;
}

export function isCustomerReactivationTemplateApproved(env: NodeJS.ProcessEnv = process.env): boolean {
  const tpl = (env.MILO_REACTIVATION_TEMPLATE_NAME || "").trim();
  const approvedFlag = (env.MILO_REACTIVATION_TEMPLATE_APPROVED || "false").trim().toLowerCase() === "true";
  return Boolean(tpl && approvedFlag && tpl.toLowerCase() !== "comprobante_pendiente_verificar");
}

function mapPgReactivationRow(r: Record<string, unknown>): MiloReactivationQueueRow {
  return {
    id: Number(r.id),
    conversationId: String(r.conversation_id || ""),
    customerPhone: String(r.customer_phone || ""),
    customerName: typeof r.customer_name === "string" ? r.customer_name : null,
    touchStep: (Number(r.touch_step) || 1) as ReactivationTouchStep,
    intentStage:
      String(r.intent_stage) === "HOT_CHECKOUT_STALLED" ? "HOT_CHECKOUT_STALLED" : "WARM_PRODUCT_INTEREST",
    intentScore: Number(r.intent_score || 0),
    status: String(r.status || "SHADOW_PREVIEW") as ReactivationQueueStatus,
    dispatchMode: String(r.dispatch_mode) === "LIVE" ? "LIVE" : "SHADOW_PREVIEW",
    payloadType: String(r.payload_type) === "template" ? "template" : "interactive",
    templateName: typeof r.template_name === "string" ? r.template_name : null,
    previewBody: String(r.preview_body || ""),
    waPayloadJson: (r.wa_payload_json as Record<string, unknown>) || {},
    contextSnapshotJson: (r.context_snapshot_json as Record<string, unknown>) || {},
    lastInboundAtUtc: r.last_inbound_at_utc ? new Date(String(r.last_inbound_at_utc)).toISOString() : new Date(0).toISOString(),
    scheduledForUtc: r.scheduled_for_utc ? new Date(String(r.scheduled_for_utc)).toISOString() : new Date(0).toISOString(),
    windowDeadlineUtc: r.window_deadline_utc ? new Date(String(r.window_deadline_utc)).toISOString() : new Date(0).toISOString(),
    cooldownUntilUtc: r.cooldown_until_utc ? new Date(String(r.cooldown_until_utc)).toISOString() : null,
    claimedAtUtc: r.claimed_at_utc ? new Date(String(r.claimed_at_utc)).toISOString() : null,
    dispatchedAtUtc: r.dispatched_at_utc ? new Date(String(r.dispatched_at_utc)).toISOString() : null,
    cancelledAtUtc: r.cancelled_at_utc ? new Date(String(r.cancelled_at_utc)).toISOString() : null,
    cancelReason: typeof r.cancel_reason === "string" ? r.cancel_reason : null,
    lastError: typeof r.last_error === "string" ? r.last_error : null,
    waHttpStatus: r.wa_http_status !== null && r.wa_http_status !== undefined ? Number(r.wa_http_status) : null,
    createdAtUtc: r.created_at_utc ? new Date(String(r.created_at_utc)).toISOString() : new Date().toISOString(),
    updatedAtUtc: r.updated_at_utc ? new Date(String(r.updated_at_utc)).toISOString() : new Date().toISOString(),
  };
}

function formatVehicleProfileSimple(v: VehicleProfile | null | undefined): string | null {
  if (!v) return null;
  if (v.unmappedLabel && v.unmappedLabel.trim()) return v.unmappedLabel.trim();
  const parts = [v.make, v.model, v.year ? String(v.year) : null].filter(Boolean);
  return parts.length > 0 ? parts.join(" ").trim() : null;
}

export async function cancelPendingReactivationTouches(
  conversationId: string,
  cancelReason: string
): Promise<number> {
  const conv = (conversationId || "").trim();
  if (!conv) return 0;
  const reason = (cancelReason || "CANCELLED_BY_EVENT").trim().slice(0, 180);

  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = 'CANCELLED_BY_EVENT',
                cancelled_at_utc = NOW(),
                cancel_reason = $2,
                updated_at_utc = NOW()
          WHERE conversation_id = $1
            AND status IN ('SHADOW_PREVIEW', 'PENDING', 'PROCESSING')`,
        [conv, reason]
      );
      return res.rowCount ?? 0;
    }
  } catch (err) {
    console.error(
      "[HermesDB] cancelPendingReactivationTouches error:",
      err instanceof Error ? err.message : String(err)
    );
  }

  const store = loadFallbackStore();
  let cancelled = 0;
  const nowIso = new Date().toISOString();
  for (const row of store.reactivationQueue || []) {
    if (
      row.conversationId === conv &&
      (row.status === "SHADOW_PREVIEW" || row.status === "PENDING" || row.status === "PROCESSING")
    ) {
      row.status = "CANCELLED_BY_EVENT";
      row.cancelledAtUtc = nowIso;
      row.cancelReason = reason;
      row.updatedAtUtc = nowIso;
      cancelled += 1;
    }
  }
  if (cancelled > 0) persistFallbackStore(store);
  return cancelled;
}

export async function recordCustomerLopdpOptOut(
  conversationId: string,
  matchedPhrase: string
): Promise<void> {
  const conv = (conversationId || "").trim();
  if (!conv) return;
  const nowIso = new Date().toISOString();
  const safePhrase = (matchedPhrase || "user_opt_out").trim().slice(0, 80);

  await Promise.all([
    cancelPendingReactivationTouches(conv, `OPTED_OUT_LOPDP:${safePhrase}`),
    cancelPendingQuoteFollowups(conv),
  ]);

  const existing = await getCustomer(conv);
  const prevState: CommercialState = existing?.commercialState ?? {
    cartItems: [],
    discussedCategories: [],
    batteryTradeIn: null,
    salesStage: "descubrimiento",
    lastSuggestedItems: [],
  };
  const nextState: CommercialState = {
    ...prevState,
    reactivationState: {
      ...(prevState.reactivationState ?? {}),
      optedOutAt: nowIso,
      optedOutPhrase: safePhrase,
      lastStage: "OPTED_OUT_LOPDP",
      lastScore: 0,
      lastEvaluatedAt: nowIso,
    },
    updatedAt: nowIso,
  };

  await upsertCustomer({
    phoneOrSession: conv,
    name: existing?.name ?? null,
    activeVehicle: existing?.activeVehicle ?? null,
    city: existing?.city ?? null,
    customerType: existing?.customerType ?? "particular",
    lastQuote: existing?.lastQuote ?? null,
    commercialState: nextState,
    adId: existing?.adId ?? null,
    adTag: existing?.adTag ?? null,
    ctwaClid: existing?.ctwaClid ?? null,
    adHeadline: existing?.adHeadline ?? null,
    funnelStage: existing?.funnelStage ?? "chat_iniciado",
  });
}

async function loadConversationContextForReactivation(
  conversationId: string,
  now: Date
): Promise<{
  customer: CustomerRecord | null;
  classificationInput: ConversationClassificationInput | null;
  latestUserMessageAtIso: string | null;
  latestUserMessageText: string | null;
}> {
  const conv = conversationId.trim();
  if (!conv.startsWith("wa:")) {
    return { customer: null, classificationInput: null, latestUserMessageAtIso: null, latestUserMessageText: null };
  }
  const phoneDigits = conv.slice(3).replace(/\D/g, "");
  if (!phoneDigits) {
    return { customer: null, classificationInput: null, latestUserMessageAtIso: null, latestUserMessageText: null };
  }

  let customer: CustomerRecord | null = null;
  let messages: StoredMessageRecord[] = [];
  let orders: OrderRecord[] = [];
  let activeCooldownIso: string | null = null;

  const pool = await getPool();
  if (pool) {
    const [custRes, msgRes, ordRes, cdRes] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT * FROM customers WHERE phone_or_session = $1 LIMIT 1`,
        [conv]
      ),
      pool.query<Record<string, unknown>>(
        `SELECT id, session_id, channel, role, content, skus_used, quoted_total_usd,
                latency_ms, intent_tag, ad_id, ad_tag, ctwa_clid, qa_flag, qa_note, created_at
           FROM messages
          WHERE session_id = $1
          ORDER BY created_at DESC, id DESC
          LIMIT 24`,
        [conv]
      ),
      pool.query<Record<string, unknown>>(
        `SELECT ${ORDER_SELECT_COLS} FROM orders WHERE session_id = $1 ORDER BY created_at DESC LIMIT 10`,
        [conv]
      ),
      pool.query<{ cooldown_until_utc: string | null }>(
        `SELECT cooldown_until_utc
           FROM milo_reactivation_queue
          WHERE conversation_id = $1
            AND status = 'COOLDOWN_30D'
            AND cooldown_until_utc > $2::timestamptz
          ORDER BY cooldown_until_utc DESC
          LIMIT 1`,
        [conv, now.toISOString()]
      ),
    ]);
    customer = custRes.rows[0] ? mapPgCustomerRow(custRes.rows[0]) : null;
    messages = msgRes.rows.map(mapPgMessageRow).reverse();
    orders = ordRes.rows.map(mapPgOrderRow);
    if (cdRes.rows[0]?.cooldown_until_utc) {
      activeCooldownIso = new Date(String(cdRes.rows[0].cooldown_until_utc)).toISOString();
    }
    const rawShieldUntil = custRes.rows[0]?.manual_cohort_shield_until;
    if (rawShieldUntil) {
      const shieldIso = new Date(String(rawShieldUntil)).toISOString();
      if (
        Date.parse(shieldIso) > now.getTime() &&
        (!activeCooldownIso || Date.parse(shieldIso) > Date.parse(activeCooldownIso))
      ) {
        activeCooldownIso = shieldIso;
      }
    }
  } else {
    const store = loadFallbackStore();
    customer = store.customers[conv] ?? null;
    messages = store.messages.filter((m) => m.sessionId === conv).slice(-24);
    orders = store.orders.filter((o) => o.sessionId === conv).slice(-10);
    const cdRow = (store.reactivationQueue || []).find(
      (r) =>
        r.conversationId === conv &&
        r.status === "COOLDOWN_30D" &&
        r.cooldownUntilUtc &&
        Date.parse(r.cooldownUntilUtc) > now.getTime()
    );
    activeCooldownIso = cdRow?.cooldownUntilUtc ?? null;
    const fbShieldIso = (customer as { manualCohortShieldUntil?: string | null } | null)?.manualCohortShieldUntil;
    if (
      fbShieldIso &&
      Date.parse(fbShieldIso) > now.getTime() &&
      (!activeCooldownIso || Date.parse(fbShieldIso) > Date.parse(activeCooldownIso))
    ) {
      activeCooldownIso = fbShieldIso;
    }
  }

  const userMsgs = messages.filter((m) => m.role === "user");
  const assistantMsgs = messages.filter((m) => m.role === "assistant");
  const lastUser = userMsgs.length > 0 ? userMsgs[userMsgs.length - 1] : null;
  const lastInboundAtIso =
    customer?.lastInboundAt ||
    lastUser?.createdAt ||
    customer?.updatedAt ||
    null;

  if (!lastInboundAtIso) {
    return { customer, classificationInput: null, latestUserMessageAtIso: null, latestUserMessageText: null };
  }

  const latestQuotedMsg = [...assistantMsgs]
    .reverse()
    .find((m) => (typeof m.quotedTotalUsd === "number" && m.quotedTotalUsd > 0) || m.skusUsed.length > 0);

  const cartItems = customer?.commercialState?.cartItems ?? [];
  const selectedOptIdx = customer?.lastQuote?.selectedOptionIndex;
  const selectedQuoteOpt =
    typeof selectedOptIdx === "number" && customer?.lastQuote?.options?.[selectedOptIdx]
      ? customer.lastQuote.options[selectedOptIdx]
      : customer?.lastQuote?.options?.length === 1
      ? customer.lastQuote.options[0]
      : null;

  const cartSummary =
    cartItems.length > 0
      ? cartItems.map((c) => `${c.qty || 1}x ${c.name}`).join(" + ")
      : selectedQuoteOpt?.items?.length
      ? selectedQuoteOpt.items.map((i) => i.name).join(" + ")
      : null;

  const structuredQuoteTotalUsd =
    cartItems.length > 0
      ? cartItems.reduce((acc, c) => acc + Number(c.unitPriceIva || 0) * Number(c.qty || 1), 0)
      : selectedQuoteOpt?.totalUsd ??
        customer?.commercialState?.escalationContext?.confirmedSubtotalUsd ??
        null;

  const structuredQuoteSkus =
    cartItems.length > 0
      ? cartItems.map((c) => c.sku).filter(Boolean)
      : selectedQuoteOpt?.items?.map((i) => i.sku).filter(Boolean) ?? [];

  const quotedTotalUsd =
    latestQuotedMsg?.quotedTotalUsd ??
    structuredQuoteTotalUsd ??
    null;

  const quotedSkus = Array.from(
    new Set([
      ...(latestQuotedMsg?.skusUsed ?? []),
      ...structuredQuoteSkus,
    ])
  ).filter(Boolean);

  const activeVeh = customer?.activeVehicle ?? null;
  const hasMappedVehicleMakeModel = Boolean(activeVeh?.make && activeVeh?.model);
  const hasQualifiedVehicleYear = Boolean(
    activeVeh?.year && Number(activeVeh.year) >= 1980 && Number(activeVeh.year) <= 2028
  );

  const classificationInput: ConversationClassificationInput = {
    conversationId: conv,
    customerPhone: phoneDigits,
    customerName: customer?.name ?? null,
    city: customer?.city ?? null,
    adTag: customer?.adTag ?? messages.find((m) => m.adTag)?.adTag ?? null,
    vehicleLabel: formatVehicleProfileSimple(activeVeh),
    hasMappedVehicleMakeModel,
    hasQualifiedVehicleYear,
    funnelStage: customer?.funnelStage ?? null,
    salesStage: customer?.commercialState?.salesStage ?? null,
    salesCloseStatus: customer?.salesCloseStatus ?? null,
    closedPaidUsd: customer?.closedPaidUsd ?? null,
    needsHuman: Boolean(customer?.needsHuman),
    humanTakeoverUntil: customer?.humanTakeoverUntil ?? null,
    preOrderType: customer?.commercialState?.preOrderType ?? null,
    awaitingPaymentOrder: Boolean(customer?.commercialState?.humanizerState?.awaiting_payment_order),
    comprobanteRecibido: Boolean(customer?.commercialState?.escalationContext?.comprobanteRecibido),
    visionCategory: customer?.commercialState?.lastMediaAnalysis?.category ?? null,
    lastMediaAnalysis: customer?.commercialState?.lastMediaAnalysis
      ? {
          category: customer.commercialState.lastMediaAnalysis.category,
          summary: customer.commercialState.lastMediaAnalysis.summary,
          matchedSkus: customer.commercialState.lastMediaAnalysis.matchedSkus,
          quotedTotalUsd: customer.commercialState.lastMediaAnalysis.quotedTotalUsd,
        }
      : null,
    quotedProductSummary: cartSummary,
    structuredQuoteTotalUsd: typeof structuredQuoteTotalUsd === "number" ? structuredQuoteTotalUsd : null,
    structuredQuoteSkus,
    quotedSkus,
    quotedTotalUsd: typeof quotedTotalUsd === "number" ? quotedTotalUsd : null,
    lastInboundAtIso,
    optedOutAtIso: customer?.commercialState?.reactivationState?.optedOutAt ?? null,
    cooldownUntilIso: activeCooldownIso ?? customer?.commercialState?.reactivationState?.cooldownUntil ?? null,
    messages: messages.map((m) => ({
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
      skusUsed: m.skusUsed,
      quotedTotalUsd: m.quotedTotalUsd,
      intentTag: m.intentTag,
    })),
    orders: orders.map((o) => ({
      id: o.id,
      status: o.status,
      paymentStatus: o.paymentStatus,
      receiptMediaId: o.receiptMediaId,
      totalUsd: o.totalUsd,
    })),
    now,
  };

  return {
    customer,
    classificationInput,
    latestUserMessageAtIso: lastUser?.createdAt ?? null,
    latestUserMessageText: lastUser?.content ?? null,
  };
}

export async function syncConversationReactivationQueue(
  conversationId: string,
  options: { now?: Date; env?: NodeJS.ProcessEnv } = {}
): Promise<{
  conversationId: string;
  classification: ConversationClassificationResult | null;
  enqueuedSteps: number[];
  cancelledCount: number;
  dispatchMode: ReactivationDispatchMode;
}> {
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const liveEnabled = isReactivationLiveDispatchEnabled(env);
  const templateApprovedInWaba = isCustomerReactivationTemplateApproved(env);
  const dispatchMode: ReactivationDispatchMode = liveEnabled ? "LIVE" : "SHADOW_PREVIEW";

  const ctx = await loadConversationContextForReactivation(conversationId, now);
  if (!ctx.classificationInput) {
    return {
      conversationId,
      classification: null,
      enqueuedSteps: [],
      cancelledCount: 0,
      dispatchMode,
    };
  }

  const classification = classifyConversationForReactivation(ctx.classificationInput);
  if (!classification.eligibleForReactivation || classification.isTerminalCancel) {
    const cancelledCount = await cancelPendingReactivationTouches(
      conversationId,
      `${classification.intentStage}:${classification.reason}`
    );
    return {
      conversationId,
      classification,
      enqueuedSteps: [],
      cancelledCount,
      dispatchMode,
    };
  }

  const rollingStats = await getRolling24hReactivationStats(conversationId, now);
  const touch3State = await getTouch3DispatchStateForConversation(conversationId);
  const planned = buildProgressiveReactivationPlan({
    input: ctx.classificationInput,
    classification,
    env,
    now,
    dispatchedCountLast24h: rollingStats.dispatchedCountLast24h,
    lastDispatchedAtIso: rollingStats.lastDispatchedAtIso,
    existingTouch1AnchorIso: rollingStats.touch1AnchorIso,
  });

  const enqueuedSteps: number[] = [];
  const pool = await getPool();

  if (pool) {
    for (const touch of planned) {
      const isT4WaitingT3 = touch.touchStep === 4 && touch3State.status !== "DISPATCHED";
      const isTemplateHold =
        (touch.payloadType === "template" && !templateApprovedInWaba) || isT4WaitingT3;
      const rowStatus: ReactivationQueueStatus =
        liveEnabled && !isTemplateHold ? "PENDING" : "SHADOW_PREVIEW";
      const rowDispatchMode: ReactivationDispatchMode =
        liveEnabled && !isTemplateHold ? "LIVE" : "SHADOW_PREVIEW";
      const res = await pool.query<{ touch_step: number }>(
        `INSERT INTO milo_reactivation_queue (
           conversation_id, customer_phone, customer_name, touch_step,
           intent_stage, intent_score, status, dispatch_mode,
           payload_type, template_name, preview_body,
           wa_payload_json, context_snapshot_json,
           last_inbound_at_utc, scheduled_for_utc, window_deadline_utc,
           cooldown_until_utc, created_at_utc, updated_at_utc
         )
         VALUES (
           $1, $2, $3, $4,
           $5, $6, $7, $8,
           $9, $10, $11,
           $12::jsonb, $13::jsonb,
           $14::timestamptz, $15::timestamptz, $16::timestamptz,
           $17::timestamptz, NOW(), NOW()
         )
         ON CONFLICT (conversation_id, touch_step) DO UPDATE SET
           customer_name = COALESCE(EXCLUDED.customer_name, milo_reactivation_queue.customer_name),
           intent_stage = EXCLUDED.intent_stage,
           intent_score = EXCLUDED.intent_score,
           status = EXCLUDED.status,
           dispatch_mode = EXCLUDED.dispatch_mode,
           payload_type = EXCLUDED.payload_type,
           template_name = EXCLUDED.template_name,
           preview_body = EXCLUDED.preview_body,
           wa_payload_json = EXCLUDED.wa_payload_json,
           context_snapshot_json = EXCLUDED.context_snapshot_json,
           last_inbound_at_utc = EXCLUDED.last_inbound_at_utc,
           scheduled_for_utc = EXCLUDED.scheduled_for_utc,
           window_deadline_utc = EXCLUDED.window_deadline_utc,
           cooldown_until_utc = EXCLUDED.cooldown_until_utc,
           cancelled_at_utc = NULL,
           cancel_reason = NULL,
           updated_at_utc = NOW()
         WHERE (
                 milo_reactivation_queue.status NOT IN ('DISPATCHED', 'COOLDOWN_30D', 'CANCELLED_BY_EVENT', 'EXPIRED_FREE_WINDOW')
                 OR (
                   milo_reactivation_queue.last_inbound_at_utc < EXCLUDED.last_inbound_at_utc
                   AND milo_reactivation_queue.status NOT IN ('DISPATCHED', 'COOLDOWN_30D')
                 )
               )
           AND NOT (
                 milo_reactivation_queue.touch_step = 1
                 AND milo_reactivation_queue.dispatched_at_utc IS NOT NULL
                 AND milo_reactivation_queue.dispatched_at_utc >= ($18::timestamptz - INTERVAL '24 hours')
               )
         RETURNING touch_step`,
        [
          touch.conversationId,
          touch.customerPhone,
          touch.customerName,
          touch.touchStep,
          touch.intentStage,
          touch.intentScore,
          rowStatus,
          rowDispatchMode,
          touch.payloadType,
          touch.templateName,
          touch.previewBody,
          JSON.stringify(touch.waPayload),
          JSON.stringify(touch.contextSnapshot),
          touch.lastInboundAtUtc,
          touch.scheduledForUtc,
          touch.windowDeadlineUtc,
          touch.cooldownUntilUtc,
          now.toISOString(),
        ]
      );
      if (res.rows.length > 0) {
        enqueuedSteps.push(Number(res.rows[0].touch_step));
      }
    }
  } else {
    const store = loadFallbackStore();
    if (!store.reactivationQueue) store.reactivationQueue = [];
    const nowIso = now.toISOString();
    for (const touch of planned) {
      const isT4WaitingT3 = touch.touchStep === 4 && touch3State.status !== "DISPATCHED";
      const isTemplateHold =
        (touch.payloadType === "template" && !templateApprovedInWaba) || isT4WaitingT3;
      const rowStatus: ReactivationQueueStatus =
        liveEnabled && !isTemplateHold ? "PENDING" : "SHADOW_PREVIEW";
      const rowDispatchMode: ReactivationDispatchMode =
        liveEnabled && !isTemplateHold ? "LIVE" : "SHADOW_PREVIEW";
      const existingIdx = store.reactivationQueue.findIndex(
        (r) => r.conversationId === touch.conversationId && r.touchStep === touch.touchStep
      );
      if (existingIdx >= 0) {
        const cur = store.reactivationQueue[existingIdx];
        const isNewerCycle = Date.parse(touch.lastInboundAtUtc) > Date.parse(cur.lastInboundAtUtc) + 1000;
        const t1SentLast24h =
          cur.touchStep === 1 &&
          Boolean(cur.dispatchedAtUtc) &&
          now.getTime() - Date.parse(cur.dispatchedAtUtc!) < 24 * 3600_000;
        if (t1SentLast24h) continue;
        if (
          (cur.status === "DISPATCHED" || cur.status === "COOLDOWN_30D") ||
          ((cur.status === "CANCELLED_BY_EVENT" || cur.status === "EXPIRED_FREE_WINDOW") && !isNewerCycle)
        ) {
          continue;
        }
        store.reactivationQueue[existingIdx] = {
          ...cur,
          customerName: touch.customerName ?? cur.customerName,
          intentStage: touch.intentStage,
          intentScore: touch.intentScore,
          status: rowStatus,
          dispatchMode: rowDispatchMode,
          payloadType: touch.payloadType,
          templateName: touch.templateName,
          previewBody: touch.previewBody,
          waPayloadJson: touch.waPayload,
          contextSnapshotJson: touch.contextSnapshot,
          lastInboundAtUtc: touch.lastInboundAtUtc,
          scheduledForUtc: touch.scheduledForUtc,
          windowDeadlineUtc: touch.windowDeadlineUtc,
          cooldownUntilUtc: touch.cooldownUntilUtc,
          cancelledAtUtc: null,
          cancelReason: null,
          updatedAtUtc: nowIso,
        };
        enqueuedSteps.push(touch.touchStep);
      } else {
        const nextId =
          (store.reactivationQueue.reduce((maxId, r) => Math.max(maxId, r.id), 0) || 0) + 1;
        store.reactivationQueue.push({
          id: nextId,
          conversationId: touch.conversationId,
          customerPhone: touch.customerPhone,
          customerName: touch.customerName,
          touchStep: touch.touchStep,
          intentStage: touch.intentStage,
          intentScore: touch.intentScore,
          status: rowStatus,
          dispatchMode: rowDispatchMode,
          payloadType: touch.payloadType,
          templateName: touch.templateName,
          previewBody: touch.previewBody,
          waPayloadJson: touch.waPayload,
          contextSnapshotJson: touch.contextSnapshot,
          lastInboundAtUtc: touch.lastInboundAtUtc,
          scheduledForUtc: touch.scheduledForUtc,
          windowDeadlineUtc: touch.windowDeadlineUtc,
          cooldownUntilUtc: touch.cooldownUntilUtc,
          claimedAtUtc: null,
          dispatchedAtUtc: null,
          cancelledAtUtc: null,
          cancelReason: null,
          lastError: null,
          waHttpStatus: null,
          createdAtUtc: nowIso,
          updatedAtUtc: nowIso,
        });
        enqueuedSteps.push(touch.touchStep);
      }
    }
    persistFallbackStore(store);
  }

  return {
    conversationId,
    classification,
    enqueuedSteps,
    cancelledCount: 0,
    dispatchMode,
  };
}

export interface ShadowPreviewItemRedacted {
  conversationMasked: string;
  touchStep: ReactivationTouchStep;
  intentStage: ActiveReactivationStage;
  intentScore: number;
  status: ReactivationQueueStatus;
  payloadType: ReactivationPayloadType;
  scheduledForUtc: string;
  lastInboundAtUtc: string;
  previewBodyRedacted: string;
  city: string | null;
  vehicleLabel: string | null;
  quotedTotalUsd: number | null;
}

export interface ShadowPreviewSeedReport {
  scannedConversations: number;
  eligibleConversations: number;
  warmCount: number;
  hotCount: number;
  coldOrVendorSkipped: number;
  terminalSkipped: number;
  enqueuedTouchesTotal: number;
  dispatchMode: ReactivationDispatchMode;
  samplePreviews: ShadowPreviewItemRedacted[];
}

function redactConversationId(conv: string): string {
  const digits = (conv || "").replace(/\D/g, "");
  return digits.length >= 4 ? `wa:****${digits.slice(-4)}` : "wa:****";
}

function redactPreviewBody(body: string): string {
  return redactCustomerNameInPreview(body);
}

/**
 * Promueve de forma segura las filas en `SHADOW_PREVIEW` a `PENDING` al habilitar envíos reales:
 * - Recalcula `scheduled_for_utc` vencidos a horario diurno EC (`America/Guayaquil`).
 * - Para toques interactivos (`1` y `2`), solo promueve si el nuevo `scheduled_for_utc` sigue
 *   estrictamente `< 23h 40m` desde `last_inbound_at_utc`; de lo contrario los expira (`EXPIRED_FREE_WINDOW`).
 */
export async function getRolling24hReactivationStats(
  conversationId: string,
  now: Date = new Date()
): Promise<{
  dispatchedCountLast24h: number;
  lastDispatchedAtIso: string | null;
  touch1AnchorIso: string | null;
}> {
  const sinceIso = new Date(now.getTime() - 24 * 3600_000).toISOString();
  const pool = await getPool();
  if (pool) {
    const [qRes, mRes, t1Res] = await Promise.all([
      pool.query<{ cnt: string | number; last_sent: string | Date | null }>(
        `SELECT COUNT(*)::int AS cnt, MAX(dispatched_at_utc) AS last_sent
           FROM milo_reactivation_queue
          WHERE conversation_id = $1
            AND dispatched_at_utc IS NOT NULL
            AND dispatched_at_utc >= $2::timestamptz`,
        [conversationId, sinceIso]
      ),
      pool.query<{ cnt: string | number; last_sent: string | Date | null }>(
        `SELECT COUNT(*)::int AS cnt, MAX(created_at) AS last_sent
           FROM messages
          WHERE session_id = $1
            AND role = 'assistant'
            AND intent_tag LIKE 'milo_reactivation_touch_%'
            AND created_at >= $2::timestamptz`,
        [conversationId, sinceIso]
      ),
      pool.query<{ anchor_utc: string | Date | null }>(
        `SELECT COALESCE(dispatched_at_utc, scheduled_for_utc) AS anchor_utc
           FROM milo_reactivation_queue
          WHERE conversation_id = $1
            AND touch_step = 1
            AND status IN ('DISPATCHED', 'PENDING', 'PROCESSING', 'SHADOW_PREVIEW')
          ORDER BY updated_at_utc DESC, id DESC
          LIMIT 1`,
        [conversationId]
      ),
    ]);

    const qCnt = Number(qRes.rows[0]?.cnt || 0);
    const mCnt = Number(mRes.rows[0]?.cnt || 0);
    const qLast = qRes.rows[0]?.last_sent;
    const mLast = mRes.rows[0]?.last_sent;
    const qLastIso = qLast ? (qLast instanceof Date ? qLast.toISOString() : String(qLast)) : null;
    const mLastIso = mLast ? (mLast instanceof Date ? mLast.toISOString() : String(mLast)) : null;
    const lastCandidates = [qLastIso, mLastIso].filter((x): x is string => Boolean(x));
    const lastDispatchedAtIso =
      lastCandidates.length > 0
        ? new Date(Math.max(...lastCandidates.map((x) => Date.parse(x)))).toISOString()
        : null;
    const t1Val = t1Res.rows[0]?.anchor_utc;
    const touch1AnchorIso = t1Val ? (t1Val instanceof Date ? t1Val.toISOString() : String(t1Val)) : null;
    return {
      dispatchedCountLast24h: Math.max(qCnt, mCnt),
      lastDispatchedAtIso,
      touch1AnchorIso,
    };
  }

  const store = loadFallbackStore();
  const minMs = Date.parse(sinceIso);
  const qRows = (store.reactivationQueue || []).filter(
    (r) => r.conversationId === conversationId && r.dispatchedAtUtc && Date.parse(r.dispatchedAtUtc) >= minMs
  );
  const mRows = (store.messages || []).filter(
    (m) =>
      m.sessionId === conversationId &&
      m.role === "assistant" &&
      String(m.intentTag || "").startsWith("milo_reactivation_touch_") &&
      Date.parse(m.createdAt) >= minMs
  );
  const lastMsCandidates = [
    ...qRows.map((r) => Date.parse(r.dispatchedAtUtc!)),
    ...mRows.map((m) => Date.parse(m.createdAt)),
  ].filter((ms) => Number.isFinite(ms));
  const t1Row = [...(store.reactivationQueue || [])]
    .filter(
      (r) =>
        r.conversationId === conversationId &&
        r.touchStep === 1 &&
        (r.status === "DISPATCHED" || r.status === "PENDING" || r.status === "PROCESSING" || r.status === "SHADOW_PREVIEW")
    )
    .sort((a, b) => Date.parse(b.updatedAtUtc) - Date.parse(a.updatedAtUtc))[0];

  return {
    dispatchedCountLast24h: Math.max(qRows.length, mRows.length),
    lastDispatchedAtIso: lastMsCandidates.length > 0 ? new Date(Math.max(...lastMsCandidates)).toISOString() : null,
    touch1AnchorIso: t1Row ? t1Row.dispatchedAtUtc || t1Row.scheduledForUtc : null,
  };
}

export async function getTouch3DispatchStateForConversation(
  conversationId: string
): Promise<{ status: ReactivationQueueStatus | null; dispatchedAtIso: string | null }> {
  const pool = await getPool();
  if (pool) {
    const res = await pool.query<{ status: string; dispatched_at_utc: string | Date | null }>(
      `SELECT status, dispatched_at_utc
         FROM milo_reactivation_queue
        WHERE conversation_id = $1
          AND touch_step = 3
        ORDER BY updated_at_utc DESC, id DESC
        LIMIT 1`,
      [conversationId]
    );
    const r = res.rows[0];
    if (!r) return { status: null, dispatchedAtIso: null };
    const sentVal = r.dispatched_at_utc;
    return {
      status: String(r.status) as ReactivationQueueStatus,
      dispatchedAtIso: sentVal ? (sentVal instanceof Date ? sentVal.toISOString() : String(sentVal)) : null,
    };
  }
  const store = loadFallbackStore();
  const row = [...(store.reactivationQueue || [])]
    .filter((r) => r.conversationId === conversationId && r.touchStep === 3)
    .sort((a, b) => Date.parse(b.updatedAtUtc) - Date.parse(a.updatedAtUtc))[0];
  return row
    ? { status: row.status, dispatchedAtIso: row.dispatchedAtUtc }
    : { status: null, dispatchedAtIso: null };
}

export async function getTouch1AnchorForConversation(
  conversationId: string
): Promise<string | null> {
  const pool = await getPool();
  if (pool) {
    const res = await pool.query<{ anchor_utc: string | Date | null }>(
      `SELECT COALESCE(dispatched_at_utc, scheduled_for_utc) AS anchor_utc
         FROM milo_reactivation_queue
        WHERE conversation_id = $1
          AND touch_step = 1
          AND status IN ('DISPATCHED', 'PENDING', 'PROCESSING', 'SHADOW_PREVIEW')
        ORDER BY updated_at_utc DESC, id DESC
        LIMIT 1`,
      [conversationId]
    );
    const val = res.rows[0]?.anchor_utc;
    if (!val) return null;
    return val instanceof Date ? val.toISOString() : String(val);
  }
  const store = loadFallbackStore();
  const row = [...(store.reactivationQueue || [])]
    .filter(
      (r) =>
        r.conversationId === conversationId &&
        r.touchStep === 1 &&
        (r.status === "DISPATCHED" || r.status === "PENDING" || r.status === "PROCESSING" || r.status === "SHADOW_PREVIEW")
    )
    .sort((a, b) => Date.parse(b.updatedAtUtc) - Date.parse(a.updatedAtUtc))[0];
  return row ? row.dispatchedAtUtc || row.scheduledForUtc : null;
}

/**
 * Reconcilia filas `touch_step = 2` activas (`PENDING` / `SHADOW_PREVIEW`) en Postgres:
 * 1. Aplica la regla dura anti-spam `MIN_GAP >= 6h` respecto al `dispatched_at_utc` (o `scheduled_for_utc`) de T1:
 *    - Si `T1 + 6h > window_deadline_utc`, transiciona T2 a `CANCELLED_BY_EVENT` (`min_gap_6h_window_conflict`).
 *    - Si `scheduled_for_utc < T1 + 6h` y cabe dentro de `<23h40m`, reprograma T2 a `T1 + 6h + 1m`.
 * 2. Regenera el copy y botones de T2 con V2.1 (si `verifiedTotalUsd == null`, elimina "mantener reservado el stock"
 *    y aplica cierre consultivo breve pidiendo año/motor con botón `🚗 Indicar año/motor`).
 */
export async function reconcilePendingTouch2Rows(
  options: { now?: Date } = {}
): Promise<{
  evaluatedCount: number;
  blockedRepeatT1Count: number;
  cancelledConflictCount: number;
  rescheduledMinGapCount: number;
  copyRefreshedCount: number;
  details: Array<{
    id: number;
    conversationMasked: string;
    touchStep: number;
    action: string;
    reason: string;
    scheduledForUtc: string;
    city: string | null;
    verifiedTotalUsd: number | null;
  }>;
}> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const pool = await getPool();
  let t1PendingRows: MiloReactivationQueueRow[] = [];
  let t2Rows: MiloReactivationQueueRow[] = [];

  if (pool) {
    const [r1, r2] = await Promise.all([
      pool.query<Record<string, unknown>>(
        `SELECT *
           FROM milo_reactivation_queue
          WHERE touch_step = 1
            AND status IN ('PENDING', 'SHADOW_PREVIEW')
          ORDER BY id ASC`
      ),
      pool.query<Record<string, unknown>>(
        `SELECT *
           FROM milo_reactivation_queue
          WHERE touch_step = 2
            AND status IN ('PENDING', 'SHADOW_PREVIEW')
          ORDER BY id ASC`
      ),
    ]);
    t1PendingRows = r1.rows.map(mapPgReactivationRow);
    t2Rows = r2.rows.map(mapPgReactivationRow);
  } else {
    const store = loadFallbackStore();
    t1PendingRows = (store.reactivationQueue || []).filter(
      (r) => r.touchStep === 1 && (r.status === "PENDING" || r.status === "SHADOW_PREVIEW")
    );
    t2Rows = (store.reactivationQueue || []).filter(
      (r) => r.touchStep === 2 && (r.status === "PENDING" || r.status === "SHADOW_PREVIEW")
    );
  }

  let blockedRepeatT1Count = 0;
  let cancelledConflictCount = 0;
  let rescheduledMinGapCount = 0;
  let copyRefreshedCount = 0;
  const details: Array<{
    id: number;
    conversationMasked: string;
    touchStep: number;
    action: string;
    reason: string;
    scheduledForUtc: string;
    city: string | null;
    verifiedTotalUsd: number | null;
  }> = [];

  // Paso 1 (Anti-Ping-Pong T1): si la conversación ya tuvo >= 1 toque despachado en últimas 24h,
  // restaurar a DISPATCHED (si ya tiene dispatched_at_utc) o cancelar T1 para no repetir saludo 60m después.
  for (const row of t1PendingRows) {
    const rolling = await getRolling24hReactivationStats(row.conversationId, now);
    if (rolling.dispatchedCountLast24h >= 1) {
      const nextStatus: ReactivationQueueStatus = row.dispatchedAtUtc ? "DISPATCHED" : "CANCELLED_BY_EVENT";
      const reason = "t1_blocked_already_dispatched_24h";
      if (pool) {
        await pool.query(
          `UPDATE milo_reactivation_queue
              SET status = $2,
                  cancelled_at_utc = CASE WHEN $2 = 'CANCELLED_BY_EVENT' THEN NOW() ELSE cancelled_at_utc END,
                  cancel_reason = $3,
                  updated_at_utc = NOW()
            WHERE id = $1`,
          [row.id, nextStatus, reason]
        );
      } else {
        const store = loadFallbackStore();
        const found = (store.reactivationQueue || []).find((r) => r.id === row.id);
        if (found) {
          found.status = nextStatus;
          if (nextStatus === "CANCELLED_BY_EVENT") found.cancelledAtUtc = nowIso;
          found.cancelReason = reason;
          found.updatedAtUtc = nowIso;
          persistFallbackStore(store);
        }
      }
      blockedRepeatT1Count += 1;
      details.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: 1,
        action: nextStatus,
        reason,
        scheduledForUtc: row.scheduledForUtc,
        city: typeof row.contextSnapshotJson?.city === "string" ? row.contextSnapshotJson.city : null,
        verifiedTotalUsd:
          typeof row.contextSnapshotJson?.quotedTotalUsd === "number"
            ? row.contextSnapshotJson.quotedTotalUsd
            : null,
      });
    }
  }

  for (const row of t2Rows) {
    const rolling = await getRolling24hReactivationStats(row.conversationId, now);
    const lastInDate = new Date(row.lastInboundAtUtc);
    const idealT2Iso = Number.isFinite(lastInDate.getTime())
      ? computeTouch2ScheduleUtc(lastInDate, row.conversationId).scheduledFor.toISOString()
      : row.scheduledForUtc;
    const baseSchedIso =
      Date.parse(idealT2Iso) > Date.parse(row.scheduledForUtc) ? idealT2Iso : row.scheduledForUtc;

    const anchorCandidates = [
      rolling.touch1AnchorIso ? Date.parse(rolling.touch1AnchorIso) : Number.NaN,
      rolling.lastDispatchedAtIso ? Date.parse(rolling.lastDispatchedAtIso) : Number.NaN,
      rolling.dispatchedCountLast24h >= 1 && Number.isFinite(lastInDate.getTime())
        ? lastInDate.getTime()
        : Number.NaN,
    ].filter((ms) => Number.isFinite(ms));
    const strictAnchorIso =
      anchorCandidates.length > 0 ? new Date(Math.max(...anchorCandidates)).toISOString() : null;

    const gapVerdict = evaluateTouch2MinGapFromTouch1({
      touch1AnchorIso: strictAnchorIso,
      touch2ScheduledForIso: baseSchedIso,
      windowDeadlineIso: row.windowDeadlineUtc,
      now,
    });

    if (gapVerdict.action === "CANCEL_BY_EVENT" || rolling.dispatchedCountLast24h >= 2) {
      const cancelReason =
        rolling.dispatchedCountLast24h >= 2 ? "rolling_24h_cap_2_reached" : gapVerdict.reason;
      if (pool) {
        await pool.query(
          `UPDATE milo_reactivation_queue
              SET status = 'CANCELLED_BY_EVENT',
                  cancelled_at_utc = NOW(),
                  cancel_reason = $2,
                  updated_at_utc = NOW()
            WHERE id = $1`,
          [row.id, cancelReason]
        );
      } else {
        const store = loadFallbackStore();
        const found = (store.reactivationQueue || []).find((r) => r.id === row.id);
        if (found) {
          found.status = "CANCELLED_BY_EVENT";
          found.cancelledAtUtc = nowIso;
          found.cancelReason = cancelReason;
          found.updatedAtUtc = nowIso;
          persistFallbackStore(store);
        }
      }
      cancelledConflictCount += 1;
      details.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: 2,
        action: "CANCELLED_BY_EVENT",
        reason: cancelReason,
        scheduledForUtc: row.scheduledForUtc,
        city: typeof row.contextSnapshotJson?.city === "string" ? row.contextSnapshotJson.city : null,
        verifiedTotalUsd:
          typeof row.contextSnapshotJson?.quotedTotalUsd === "number"
            ? row.contextSnapshotJson.quotedTotalUsd
            : null,
      });
      continue;
    }

    const effectiveSchedIso =
      gapVerdict.action === "DEFER_MIN_GAP_6H" && gapVerdict.nextScheduledForUtc
        ? gapVerdict.nextScheduledForUtc
        : baseSchedIso;
    if (gapVerdict.action === "DEFER_MIN_GAP_6H") {
      rescheduledMinGapCount += 1;
    }

    const freshCtx = await loadConversationContextForReactivation(row.conversationId, now);
    const freshClass = freshCtx.classificationInput
      ? classifyConversationForReactivation(freshCtx.classificationInput)
      : null;

    if (freshClass && freshClass.eligibleForReactivation && !freshClass.isTerminalCancel) {
      const freshCity = freshCtx.classificationInput?.city ?? null;
      const rebuilt = buildTouch2InteractivePayload({
        customerPhone: row.customerPhone,
        customerName: row.customerName,
        city: freshCity,
        vehicleLabel: freshCtx.classificationInput?.vehicleLabel ?? null,
        scheduledForUtc: new Date(effectiveSchedIso),
        classification: freshClass,
      });
      const updatedSnapshot = {
        ...(row.contextSnapshotJson || {}),
        city: freshCity,
        productFocusLabel: freshClass.productFocusLabel,
        quotedTotalUsd: freshClass.verifiedTotalUsd,
        quotedSkus: freshClass.verifiedSkus.slice(0, 6),
        needsVehicleOrSpecConfirmation: freshClass.needsVehicleOrSpecConfirmation,
        priceOmittedReason: freshClass.priceOmittedReason,
      };
      if (pool) {
        await pool.query(
          `UPDATE milo_reactivation_queue
              SET scheduled_for_utc = $2::timestamptz,
                  preview_body = $3,
                  wa_payload_json = $4::jsonb,
                  context_snapshot_json = $5::jsonb,
                  updated_at_utc = NOW()
            WHERE id = $1`,
          [
            row.id,
            effectiveSchedIso,
            rebuilt.previewBody,
            JSON.stringify(rebuilt.waPayload),
            JSON.stringify(updatedSnapshot),
          ]
        );
      } else {
        const store = loadFallbackStore();
        const found = (store.reactivationQueue || []).find((r) => r.id === row.id);
        if (found) {
          found.scheduledForUtc = effectiveSchedIso;
          found.previewBody = rebuilt.previewBody;
          found.waPayloadJson = rebuilt.waPayload;
          found.contextSnapshotJson = updatedSnapshot;
          found.updatedAtUtc = nowIso;
          persistFallbackStore(store);
        }
      }
      copyRefreshedCount += 1;
      details.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: 2,
        action: gapVerdict.action === "DEFER_MIN_GAP_6H" ? "RESCHEDULED_AND_REFRESHED" : "COPY_REFRESHED",
        reason: gapVerdict.reason,
        scheduledForUtc: effectiveSchedIso,
        city: freshCity,
        verifiedTotalUsd: freshClass.verifiedTotalUsd,
      });
    }
  }

  return {
    evaluatedCount: t1PendingRows.length + t2Rows.length,
    blockedRepeatT1Count,
    cancelledConflictCount,
    rescheduledMinGapCount,
    copyRefreshedCount,
    details,
  };
}

export async function getLatestReactivationContextForSession(
  conversationId: string
): Promise<{
  productFocusLabel: string | null;
  vehicleLabel: string | null;
  city: string | null;
  quotedTotalUsd: number | null;
} | null> {
  const pool = await getPool();
  let snap: Record<string, unknown> | null = null;
  if (pool) {
    const res = await pool.query<{ context_snapshot_json: Record<string, unknown> | null }>(
      `SELECT context_snapshot_json
         FROM milo_reactivation_queue
        WHERE conversation_id = $1
        ORDER BY updated_at_utc DESC, id DESC
        LIMIT 1`,
      [conversationId]
    );
    snap = res.rows[0]?.context_snapshot_json ?? null;
  } else {
    const store = loadFallbackStore();
    const row = [...(store.reactivationQueue || [])]
      .filter((r) => r.conversationId === conversationId)
      .sort((a, b) => Date.parse(b.updatedAtUtc) - Date.parse(a.updatedAtUtc) || b.id - a.id)[0];
    snap = row?.contextSnapshotJson ?? null;
  }
  if (!snap || typeof snap !== "object") return null;
  return {
    productFocusLabel: typeof snap.productFocusLabel === "string" ? snap.productFocusLabel : null,
    vehicleLabel: typeof snap.vehicleLabel === "string" ? snap.vehicleLabel : null,
    city: typeof snap.city === "string" ? snap.city : null,
    quotedTotalUsd: typeof snap.quotedTotalUsd === "number" ? snap.quotedTotalUsd : null,
  };
}

export async function promoteShadowPreviewToPending(
  options: { now?: Date; env?: NodeJS.ProcessEnv; advanceSameDayHotT3?: boolean } = {}
): Promise<{
  evaluatedCount: number;
  promotedToPendingCount: number;
  heldAwaitingTemplateApprovalCount: number;
  expiredFreeWindowCount: number;
  cancelledCount: number;
}> {
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const advanceSameDayHotT3 = Boolean(options.advanceSameDayHotT3);
  const templateApprovedInWaba = isCustomerReactivationTemplateApproved(env);
  const pool = await getPool();
  let shadowRows: MiloReactivationQueueRow[] = [];

  if (pool) {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT * FROM milo_reactivation_queue WHERE status = 'SHADOW_PREVIEW' ORDER BY id ASC`
    );
    shadowRows = res.rows.map(mapPgReactivationRow);
  } else {
    const store = loadFallbackStore();
    shadowRows = (store.reactivationQueue || []).filter((r) => r.status === "SHADOW_PREVIEW");
  }

  let promotedToPendingCount = 0;
  let heldAwaitingTemplateApprovalCount = 0;
  let expiredFreeWindowCount = 0;
  let cancelledCount = 0;

  for (const row of shadowRows) {
    const freshCtx = await loadConversationContextForReactivation(row.conversationId, now);
    const freshClass = freshCtx.classificationInput
      ? classifyConversationForReactivation(freshCtx.classificationInput)
      : null;

    if (!freshClass || freshClass.isTerminalCancel || !freshClass.eligibleForReactivation) {
      await cancelPendingReactivationTouches(
        row.conversationId,
        freshClass ? `${freshClass.intentStage}:${freshClass.reason}` : "missing_context_on_promotion"
      );
      cancelledCount += 1;
      continue;
    }

    // Mientras MILO_REACTIVATION_TEMPLATE_APPROVED=false, retener toques pagos (3 y 4) en SHADOW_PREVIEW
    // sin quemarlos ni enviarlos; únicamente los toques gratuitos <24h (1 y 2) pasan a PENDING.
    if ((row.payloadType === "template" || row.touchStep === 3 || row.touchStep === 4) && !templateApprovedInWaba) {
      heldAwaitingTemplateApprovalCount += 1;
      continue;
    }

    // Regla dura T4: bloquea promoción de touch_step=4 hasta que touch_step=3 cumpla DISPATCHED (+ >=96h antes de enviar)
    if (row.touchStep === 4) {
      const t3State = await getTouch3DispatchStateForConversation(row.conversationId);
      if (t3State.status !== "DISPATCHED" || !t3State.dispatchedAtIso) {
        heldAwaitingTemplateApprovalCount += 1;
        continue;
      }
    }

    const promo = computeShadowToPendingPromotion({
      conversationId: row.conversationId,
      touchStep: row.touchStep,
      payloadType: row.payloadType,
      lastInboundAtIso: row.lastInboundAtUtc,
      scheduledForIso: row.scheduledForUtc,
      now,
    });

    // En Go-Live T3 (horario diurno EC), permite adelantar a `now` toques T3 HOT programados para hoy mismo (o ya vencidos sin stagger futuro)
    let effectivePromoSched = promo.newScheduledForUtc;
    if (promo.newStatus === "PENDING" && row.touchStep === 3 && !isGuayaquilQuietHours(now)) {
      const nowEc = getGuayaquilTimeParts(now);
      const schedEc = getGuayaquilTimeParts(new Date(row.scheduledForUtc));
      const sameEcDay =
        schedEc.year === nowEc.year && schedEc.month === nowEc.month && schedEc.day === nowEc.day;
      const alreadyDue = Date.parse(row.scheduledForUtc) <= now.getTime();
      if (alreadyDue || (advanceSameDayHotT3 && row.intentStage === "HOT_CHECKOUT_STALLED" && sameEcDay)) {
        effectivePromoSched = now.toISOString();
      }
    }

    // Al promover T3/T4 a PENDING, regenera payload con el esquema verificado de WABA 1705632021012242 (cero #132000)
    let refreshedPreview = row.previewBody;
    let refreshedPayload = row.waPayloadJson;
    let refreshedTemplateName = row.templateName;
    if (promo.newStatus === "PENDING" && (row.touchStep === 3 || row.touchStep === 4)) {
      const tplEnvName =
        (row.touchStep === 4
          ? env.MILO_REACTIVATION_DAY7_TEMPLATE_NAME || env.MILO_REACTIVATION_TEMPLATE_NAME
          : env.MILO_REACTIVATION_TEMPLATE_NAME) || row.templateName || "milo_seguimiento_cotizacion_v1";
      const rebuiltTpl = buildApprovedTemplatePayload({
        customerPhone: row.customerPhone,
        customerName: freshCtx.customer?.name ?? row.customerName,
        touchStep: row.touchStep,
        templateName: tplEnvName,
        classification: freshClass,
      });
      refreshedPreview = rebuiltTpl.previewBody;
      refreshedPayload = rebuiltTpl.waPayload;
      refreshedTemplateName = rebuiltTpl.sanitizedTemplateName || tplEnvName;
    }

    if (pool) {
      await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = $2,
                dispatch_mode = CASE WHEN $2 = 'PENDING' THEN 'LIVE' ELSE dispatch_mode END,
                scheduled_for_utc = $3::timestamptz,
                cancel_reason = CASE WHEN $2 <> 'PENDING' THEN $4 ELSE NULL END,
                template_name = COALESCE($5, template_name),
                preview_body = $6,
                wa_payload_json = $7::jsonb,
                updated_at_utc = NOW()
          WHERE id = $1`,
        [
          row.id,
          promo.newStatus,
          effectivePromoSched,
          promo.reason,
          refreshedTemplateName,
          refreshedPreview,
          JSON.stringify(refreshedPayload),
        ]
      );
    } else {
      const store = loadFallbackStore();
      const found = (store.reactivationQueue || []).find((r) => r.id === row.id);
      if (found) {
        found.status = promo.newStatus;
        if (promo.newStatus === "PENDING") found.dispatchMode = "LIVE";
        found.scheduledForUtc = effectivePromoSched;
        if (promo.newStatus !== "PENDING") found.cancelReason = promo.reason;
        found.templateName = refreshedTemplateName;
        found.previewBody = refreshedPreview;
        found.waPayloadJson = refreshedPayload;
        found.updatedAtUtc = now.toISOString();
        persistFallbackStore(store);
      }
    }

    if (promo.newStatus === "PENDING") promotedToPendingCount += 1;
    else if (promo.newStatus === "EXPIRED_FREE_WINDOW") expiredFreeWindowCount += 1;
    else cancelledCount += 1;
  }

  return {
    evaluatedCount: shadowRows.length,
    promotedToPendingCount,
    heldAwaitingTemplateApprovalCount,
    expiredFreeWindowCount,
    cancelledCount,
  };
}

export async function purgeUndispatchedShadowPreviews(): Promise<number> {
  const pool = await getPool();
  if (pool) {
    const res = await pool.query(
      `DELETE FROM milo_reactivation_queue WHERE status = 'SHADOW_PREVIEW'`
    );
    return res.rowCount ?? 0;
  }
  const store = loadFallbackStore();
  const before = (store.reactivationQueue || []).length;
  store.reactivationQueue = (store.reactivationQueue || []).filter((r) => r.status !== "SHADOW_PREVIEW");
  persistFallbackStore(store);
  return before - store.reactivationQueue.length;
}

function normalizeEcSessionIdForShield(raw: string): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("wa:")) {
    const d = trimmed.slice(3).replace(/\D/g, "");
    if (!d) return null;
    return d.startsWith("09") && d.length === 10 ? `wa:593${d.slice(1)}` : `wa:${d}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("09") && digits.length === 10) return `wa:593${digits.slice(1)}`;
  if (digits.startsWith("9") && digits.length === 9) return `wa:593${digits}`;
  return `wa:${digits}`;
}

/**
 * Escudo administrativo anti-duplicados V3.6:
 * Blinda un lote de sesiones gestionadas manualmente en mostrador/Excel (`manual_cohort_shield_until`)
 * para que ningún cron (`milo-reactivation` cada 15m ni `maintenance-followups`) dispare ni re-siembre
 * mensajes automáticos sobre ellos, y sanea duplicados cruzados entre ambas colas.
 */
export async function shieldManualCohortAndScrubQueues(params: {
  sessionIds: string[];
  shieldDays?: number;
  reason?: string;
  now?: Date;
}): Promise<{
  normalizedSessionsCount: number;
  shieldedCustomersCount: number;
  cancelledReactivationRowsCount: number;
  cancelledFollowupRowsCount: number;
  crossQueueDedupFollowupsCount: number;
  shieldUntilIso: string;
}> {
  const now = params.now ?? new Date();
  const safeDays = Math.max(1, Math.min(180, Math.floor(params.shieldDays ?? 45)));
  const shieldUntilIso = new Date(now.getTime() + safeDays * 24 * 3600_000).toISOString();
  const reason = (params.reason || "MANUAL_EXCEL_MOSTRADOR_30DIC_77").trim().slice(0, 80);
  const normalized = Array.from(
    new Set((params.sessionIds || []).map(normalizeEcSessionIdForShield).filter((s): s is string => Boolean(s)))
  );

  const pool = await getPool();
  if (pool) {
    let shieldedCustomersCount = 0;
    let cancelledReactivationRowsCount = 0;
    let cancelledFollowupRowsCount = 0;

    if (normalized.length > 0) {
      const cRes = await pool.query(
        `UPDATE customers
            SET manual_cohort_shield_until = GREATEST(COALESCE(manual_cohort_shield_until, $2::timestamptz), $2::timestamptz),
                manual_cohort_shield_reason = $3,
                updated_at = NOW()
          WHERE phone_or_session = ANY($1::text[])`,
        [normalized, shieldUntilIso, reason]
      );
      shieldedCustomersCount = cRes.rowCount ?? 0;

      const rRes = await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = 'CANCELLED_BY_EVENT',
                cancelled_at_utc = NOW(),
                cancel_reason = $2,
                updated_at_utc = NOW()
          WHERE conversation_id = ANY($1::text[])
            AND status IN ('PENDING', 'SHADOW_PREVIEW', 'PROCESSING')`,
        [normalized, reason]
      );
      cancelledReactivationRowsCount = rRes.rowCount ?? 0;

      const fRes = await pool.query(
        `UPDATE scheduled_followups
            SET status = 'CANCELLED',
                dispatch_channel = $2,
                dispatched_at = NOW(),
                updated_at = NOW()
          WHERE phone_or_session = ANY($1::text[])
            AND status = 'PENDING'`,
        [normalized, reason]
      );
      cancelledFollowupRowsCount = fRes.rowCount ?? 0;
    }

    const dedupRes = await pool.query(
      `UPDATE scheduled_followups s
          SET status = 'CANCELLED',
              dispatch_channel = 'DEDUP_COVERED_BY_MILO_REACTIVATION_QUEUE',
              dispatched_at = NOW(),
              updated_at = NOW()
        WHERE s.status = 'PENDING'
          AND s.service_type = 'seguimiento_cotizacion_18h'
          AND EXISTS (
            SELECT 1 FROM milo_reactivation_queue q
            WHERE q.conversation_id = s.phone_or_session
              AND q.status IN ('PENDING', 'PROCESSING', 'DISPATCHED', 'COOLDOWN_30D')
              AND COALESCE(q.dispatched_at_utc, q.scheduled_for_utc) >= s.last_inbound_at
          )`
    );
    const crossQueueDedupFollowupsCount = dedupRes.rowCount ?? 0;

    return {
      normalizedSessionsCount: normalized.length,
      shieldedCustomersCount,
      cancelledReactivationRowsCount,
      cancelledFollowupRowsCount,
      crossQueueDedupFollowupsCount,
      shieldUntilIso,
    };
  }

  const store = loadFallbackStore();
  const normSet = new Set(normalized);
  let shieldedCustomersCount = 0;
  let cancelledReactivationRowsCount = 0;
  let cancelledFollowupRowsCount = 0;
  let crossQueueDedupFollowupsCount = 0;
  const nowIso = now.toISOString();

  for (const sid of normalized) {
    const cust = store.customers[sid] as (CustomerRecord & {
      manualCohortShieldUntil?: string | null;
      manualCohortShieldReason?: string | null;
    }) | undefined;
    if (cust) {
      cust.manualCohortShieldUntil = shieldUntilIso;
      cust.manualCohortShieldReason = reason;
      shieldedCustomersCount += 1;
    }
  }
  for (const row of store.reactivationQueue || []) {
    if (normSet.has(row.conversationId) && ["PENDING", "SHADOW_PREVIEW", "PROCESSING"].includes(row.status)) {
      row.status = "CANCELLED_BY_EVENT";
      row.cancelledAtUtc = nowIso;
      row.cancelReason = reason;
      row.updatedAtUtc = nowIso;
      cancelledReactivationRowsCount += 1;
    }
  }
  for (const f of store.scheduledFollowups || []) {
    if (f.status !== "PENDING") continue;
    if (normSet.has(f.phoneOrSession)) {
      f.status = "CANCELLED";
      f.dispatchChannel = reason;
      cancelledFollowupRowsCount += 1;
      continue;
    }
    if (
      f.serviceType === "seguimiento_cotizacion_18h" &&
      (store.reactivationQueue || []).some(
        (q) =>
          q.conversationId === f.phoneOrSession &&
          ["PENDING", "PROCESSING", "DISPATCHED", "COOLDOWN_30D"].includes(q.status) &&
          Date.parse(q.dispatchedAtUtc || q.scheduledForUtc) >= Date.parse(f.lastInboundAt)
      )
    ) {
      f.status = "CANCELLED";
      f.dispatchChannel = "DEDUP_COVERED_BY_MILO_REACTIVATION_QUEUE";
      crossQueueDedupFollowupsCount += 1;
    }
  }
  persistFallbackStore(store);

  return {
    normalizedSessionsCount: normalized.length,
    shieldedCustomersCount,
    cancelledReactivationRowsCount,
    cancelledFollowupRowsCount,
    crossQueueDedupFollowupsCount,
    shieldUntilIso,
  };
}

export function getFallbackNotificationDeliveryLogsForTests(): NotificationDeliveryLogRecord[] {
  return [...fallbackDeliveryLogs];
}

export function resetFallbackCapiAndQueuesForTests(): void {
  fallbackDeliveryLogs.length = 0;
  const store = loadFallbackStore();
  store.customers = {};
  store.orders = [];
  store.conversionEvents = [];
  store.reactivationQueue = [];
  store.scheduledFollowups = [];
  persistFallbackStore(store);
}

export async function seedRecentLeadsShadowPreview(
  options: {
    lookbackDays?: number;
    limitSessions?: number;
    now?: Date;
    env?: NodeJS.ProcessEnv;
  } = {}
): Promise<ShadowPreviewSeedReport> {
  const now = options.now ?? new Date();
  const env = options.env ?? process.env;
  const lookbackDays = Math.max(1, Math.min(30, options.lookbackDays ?? 14));
  const limitSessions = Math.max(1, Math.min(120, options.limitSessions ?? 50));
  const sinceIso = new Date(now.getTime() - lookbackDays * 24 * 3600_000).toISOString();
  const dispatchMode: ReactivationDispatchMode = isReactivationLiveDispatchEnabled(env)
    ? "LIVE"
    : "SHADOW_PREVIEW";

  let sessionIds: string[] = [];
  const pool = await getPool();
  if (pool) {
    const res = await pool.query<{ session_id: string }>(
      `SELECT session_id, MAX(created_at) AS last_msg_at
         FROM messages
        WHERE session_id LIKE 'wa:593%'
          AND role = 'user'
          AND created_at >= $1::timestamptz
        GROUP BY session_id
        ORDER BY MAX(created_at) DESC
        LIMIT $2`,
      [sinceIso, limitSessions]
    );
    sessionIds = res.rows.map((r) => String(r.session_id));
  } else {
    const store = loadFallbackStore();
    const seen = new Set<string>();
    for (const m of [...store.messages].reverse()) {
      if (m.role === "user" && m.sessionId.startsWith("wa:593") && m.createdAt >= sinceIso) {
        seen.add(m.sessionId);
        if (seen.size >= limitSessions) break;
      }
    }
    sessionIds = Array.from(seen);
  }

  let eligibleConversations = 0;
  let warmCount = 0;
  let hotCount = 0;
  let coldOrVendorSkipped = 0;
  let terminalSkipped = 0;
  let enqueuedTouchesTotal = 0;

  for (const sid of sessionIds) {
    const syncRes = await syncConversationReactivationQueue(sid, { now, env });
    const stage = syncRes.classification?.intentStage;
    if (stage === "WARM_PRODUCT_INTEREST") {
      eligibleConversations += 1;
      warmCount += 1;
      enqueuedTouchesTotal += syncRes.enqueuedSteps.length;
    } else if (stage === "HOT_CHECKOUT_STALLED") {
      eligibleConversations += 1;
      hotCount += 1;
      enqueuedTouchesTotal += syncRes.enqueuedSteps.length;
    } else if (stage === "COLD_BOUNCE" || !stage) {
      coldOrVendorSkipped += 1;
    } else {
      terminalSkipped += 1;
    }
  }

  const samplePreviews = await listReactivationQueueRedactedPreviews(10);

  return {
    scannedConversations: sessionIds.length,
    eligibleConversations,
    warmCount,
    hotCount,
    coldOrVendorSkipped,
    terminalSkipped,
    enqueuedTouchesTotal,
    dispatchMode,
    samplePreviews,
  };
}

export async function listReactivationQueueRedactedPreviews(
  limit = 10
): Promise<ShadowPreviewItemRedacted[]> {
  const safeLimit = Math.max(1, Math.min(30, limit));
  const pool = await getPool();
  let rows: MiloReactivationQueueRow[] = [];

  if (pool) {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT *
         FROM milo_reactivation_queue
        WHERE status IN ('SHADOW_PREVIEW', 'PENDING')
        ORDER BY touch_step ASC, intent_score DESC, scheduled_for_utc ASC
        LIMIT $1`,
      [safeLimit]
    );
    rows = res.rows.map(mapPgReactivationRow);
  } else {
    const store = loadFallbackStore();
    rows = [...(store.reactivationQueue || [])]
      .filter((r) => r.status === "SHADOW_PREVIEW" || r.status === "PENDING")
      .sort((a, b) => a.touchStep - b.touchStep || b.intentScore - a.intentScore)
      .slice(0, safeLimit);
  }

  return rows.map((r) => {
    const snap = r.contextSnapshotJson || {};
    return {
      conversationMasked: redactConversationId(r.conversationId),
      touchStep: r.touchStep,
      intentStage: r.intentStage,
      intentScore: r.intentScore,
      status: r.status,
      payloadType: r.payloadType,
      scheduledForUtc: r.scheduledForUtc,
      lastInboundAtUtc: r.lastInboundAtUtc,
      previewBodyRedacted: redactPreviewBody(r.previewBody),
      city: typeof snap.city === "string" ? snap.city : null,
      vehicleLabel: typeof snap.vehicleLabel === "string" ? snap.vehicleLabel : null,
      quotedTotalUsd: typeof snap.quotedTotalUsd === "number" ? snap.quotedTotalUsd : null,
    };
  });
}

async function countPaidTemplatesDispatchedTodayEc(now: Date): Promise<number> {
  const ec = getGuayaquilTimeParts(now);
  const startOfEcDayUtc = makeGuayaquilDateUtc(ec.year, ec.month, ec.day, 0, 0).toISOString();

  const pool = await getPool();
  if (pool) {
    const res = await pool.query<{ cnt: string | number }>(
      `SELECT COUNT(*)::int AS cnt
         FROM milo_reactivation_queue
        WHERE payload_type = 'template'
          AND status IN ('DISPATCHED', 'COOLDOWN_30D')
          AND dispatched_at_utc >= $1::timestamptz`,
      [startOfEcDayUtc]
    );
    return Number(res.rows[0]?.cnt || 0);
  }

  const store = loadFallbackStore();
  const minMs = Date.parse(startOfEcDayUtc);
  return (store.reactivationQueue || []).filter(
    (r) =>
      r.payloadType === "template" &&
      (r.status === "DISPATCHED" || r.status === "COOLDOWN_30D") &&
      r.dispatchedAtUtc &&
      Date.parse(r.dispatchedAtUtc) >= minMs
  ).length;
}

async function defaultSendWhatsAppGraphPayload(
  waPayload: Record<string, unknown>,
  env: NodeJS.ProcessEnv
): Promise<{ ok: boolean; status: number; errorText?: string }> {
  const token = (env.WHATSAPP_ACCESS_TOKEN || env.WHATSAPP_TOKEN || "").trim();
  const phoneId = (env.WHATSAPP_PHONE_NUMBER_ID || META_CONFIG.phoneNumberId247 || "").trim();
  if (!token || !phoneId) {
    return { ok: false, status: 0, errorText: "missing_wa_credentials" };
  }
  const resp = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(waPayload),
    signal: AbortSignal.timeout(10000),
  });
  if (!resp.ok) {
    const errText = (await resp.text().catch(() => "")).slice(0, 240);
    return { ok: false, status: resp.status, errorText: errText };
  }
  return { ok: true, status: resp.status };
}

export interface ReactivationWorkerBatchResult {
  liveDispatchEnabled: boolean;
  dispatchMode: ReactivationDispatchMode;
  claimedCount: number;
  dispatchedLiveCount: number;
  keptShadowPreviewCount: number;
  cancelledByEventCount: number;
  expiredFreeWindowCount: number;
  skippedNoTemplateCount: number;
  deferredCount: number;
  failedCount: number;
  paidTemplatesDispatchedToday: number;
  maxPaidTemplatesPerDay: number;
  processedItems: Array<{
    id: number;
    conversationMasked: string;
    touchStep: ReactivationTouchStep;
    action: string;
    reason: string;
    finalStatus: ReactivationQueueStatus;
  }>;
}

/**
 * Worker Serverless-Safe (`FOR UPDATE SKIP LOCKED`) + Re-verificación `1ms` pre-Graph API.
 */
export async function claimAndProcessReactivationBatch(
  options: {
    batchSize?: number;
    now?: Date;
    env?: NodeJS.ProcessEnv;
    sendGraphFn?: (
      waPayload: Record<string, unknown>,
      env: NodeJS.ProcessEnv
    ) => Promise<{ ok: boolean; status: number; errorText?: string }>;
  } = {}
): Promise<ReactivationWorkerBatchResult> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const env = options.env ?? process.env;
  const batchSize = Math.max(1, Math.min(25, options.batchSize ?? 12));
  const liveEnabled = isReactivationLiveDispatchEnabled(env);
  const dispatchMode: ReactivationDispatchMode = liveEnabled ? "LIVE" : "SHADOW_PREVIEW";
  const maxPaidTemplatesPerDay = resolveMaxPaidTemplatesPerDay(env);
  const templateApprovedInWaba = isCustomerReactivationTemplateApproved(env);
  const sendGraph = options.sendGraphFn ?? defaultSendWhatsAppGraphPayload;

  // Guardia Horaria Dura en Worker: aborta cualquier despacho en vivo durante Quiet Hours (20:30–08:30 EC)
  if (liveEnabled && isGuayaquilQuietHours(now)) {
    return {
      liveDispatchEnabled: liveEnabled,
      dispatchMode,
      claimedCount: 0,
      dispatchedLiveCount: 0,
      keptShadowPreviewCount: 0,
      cancelledByEventCount: 0,
      expiredFreeWindowCount: 0,
      skippedNoTemplateCount: 0,
      deferredCount: 0,
      failedCount: 0,
      paidTemplatesDispatchedToday: await countPaidTemplatesDispatchedTodayEc(now),
      maxPaidTemplatesPerDay,
      processedItems: [],
    };
  }

  let paidTemplatesToday = await countPaidTemplatesDispatchedTodayEc(now);
  let claimedRows: MiloReactivationQueueRow[] = [];

  const pool = await getPool();
  if (pool) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const targetStatuses = liveEnabled ? ["PENDING"] : ["SHADOW_PREVIEW", "PENDING"];
      const claimRes = await client.query<Record<string, unknown>>(
        `WITH due AS (
           SELECT q_in.id
             FROM milo_reactivation_queue q_in
            WHERE (
                    (q_in.status = ANY($1::text[]) AND q_in.scheduled_for_utc <= $2::timestamptz)
                    OR
                    (q_in.status = 'PROCESSING' AND q_in.claimed_at_utc < ($2::timestamptz - INTERVAL '5 minutes'))
                  )
              AND (
                    q_in.touch_step <> 4
                    OR EXISTS (
                      SELECT 1
                        FROM milo_reactivation_queue t3
                       WHERE t3.conversation_id = q_in.conversation_id
                         AND t3.touch_step = 3
                         AND t3.status = 'DISPATCHED'
                         AND t3.dispatched_at_utc IS NOT NULL
                         AND t3.dispatched_at_utc <= ($2::timestamptz - INTERVAL '96 hours')
                    )
                  )
            ORDER BY
              CASE WHEN touch_step IN (1, 2) THEN 0 ELSE 1 END ASC,
              CASE WHEN touch_step IN (3, 4) THEN intent_score ELSE 0 END DESC,
              CASE WHEN touch_step IN (3, 4) AND intent_stage = 'HOT_CHECKOUT_STALLED' THEN 0 ELSE 1 END ASC,
              intent_score DESC,
              scheduled_for_utc ASC,
              id ASC
            LIMIT $3
            FOR UPDATE SKIP LOCKED
         )
         UPDATE milo_reactivation_queue q
            SET status = CASE WHEN $4::boolean THEN 'PROCESSING' ELSE q.status END,
                claimed_at_utc = $2::timestamptz,
                updated_at_utc = NOW()
           FROM due
          WHERE q.id = due.id
          RETURNING q.*`,
        [targetStatuses, nowIso, batchSize, liveEnabled]
      );
      await client.query("COMMIT");
      // Re-ordenar tras RETURNING (Postgres UPDATE..FROM no preserva ORDER BY de la CTE)
      // para garantizar que toques pagos (3,4) consuman el tope diario en orden estricto intent_score DESC.
      claimedRows = claimRes.rows.map(mapPgReactivationRow).sort(compareReactivationRowsForClaim);
    } catch (txErr) {
      await client.query("ROLLBACK").catch(() => {});
      throw txErr;
    } finally {
      client.release();
    }
  } else {
    const store = loadFallbackStore();
    const due = (store.reactivationQueue || [])
      .filter((r) => {
        const isStatusEligible = liveEnabled
          ? r.status === "PENDING"
          : r.status === "PENDING" || r.status === "SHADOW_PREVIEW";
        const isClaimable =
          isStatusEligible &&
          Date.parse(r.scheduledForUtc) <= now.getTime();
        const isStaleProcessing =
          r.status === "PROCESSING" &&
          r.claimedAtUtc &&
          Date.parse(r.claimedAtUtc) < now.getTime() - 5 * 60_000;
        return isClaimable || Boolean(isStaleProcessing);
      })
      .sort(compareReactivationRowsForClaim)
      .slice(0, batchSize);

    for (const r of due) {
      if (liveEnabled) r.status = "PROCESSING";
      r.claimedAtUtc = nowIso;
      r.updatedAtUtc = nowIso;
    }
    if (due.length > 0) persistFallbackStore(store);
    claimedRows = due.map((r) => ({ ...r }));
  }

  const result: ReactivationWorkerBatchResult = {
    liveDispatchEnabled: liveEnabled,
    dispatchMode,
    claimedCount: claimedRows.length,
    dispatchedLiveCount: 0,
    keptShadowPreviewCount: 0,
    cancelledByEventCount: 0,
    expiredFreeWindowCount: 0,
    skippedNoTemplateCount: 0,
    deferredCount: 0,
    failedCount: 0,
    paidTemplatesDispatchedToday: paidTemplatesToday,
    maxPaidTemplatesPerDay,
    processedItems: [],
  };

  async function finalizeRow(
    rowId: number,
    updates: {
      status: ReactivationQueueStatus;
      scheduledForUtc?: string;
      dispatchedAtUtc?: string | null;
      cancelledAtUtc?: string | null;
      cancelReason?: string | null;
      lastError?: string | null;
      waHttpStatus?: number | null;
      dispatchMode?: ReactivationDispatchMode;
    }
  ): Promise<void> {
    if (pool) {
      await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = $2,
                scheduled_for_utc = COALESCE($3::timestamptz, scheduled_for_utc),
                dispatched_at_utc = COALESCE($4::timestamptz, dispatched_at_utc),
                cancelled_at_utc = COALESCE($5::timestamptz, cancelled_at_utc),
                cancel_reason = COALESCE($6, cancel_reason),
                last_error = $7,
                wa_http_status = COALESCE($8, wa_http_status),
                dispatch_mode = COALESCE($9, dispatch_mode),
                updated_at_utc = NOW()
          WHERE id = $1`,
        [
          rowId,
          updates.status,
          updates.scheduledForUtc ?? null,
          updates.dispatchedAtUtc ?? null,
          updates.cancelledAtUtc ?? null,
          updates.cancelReason ?? null,
          updates.lastError ?? null,
          updates.waHttpStatus ?? null,
          updates.dispatchMode ?? null,
        ]
      );
      return;
    }
    const store = loadFallbackStore();
    const found = (store.reactivationQueue || []).find((r) => r.id === rowId);
    if (found) {
      found.status = updates.status;
      if (updates.scheduledForUtc) found.scheduledForUtc = updates.scheduledForUtc;
      if (updates.dispatchedAtUtc !== undefined) found.dispatchedAtUtc = updates.dispatchedAtUtc;
      if (updates.cancelledAtUtc !== undefined) found.cancelledAtUtc = updates.cancelledAtUtc;
      if (updates.cancelReason !== undefined) found.cancelReason = updates.cancelReason;
      if (updates.lastError !== undefined) found.lastError = updates.lastError;
      if (updates.waHttpStatus !== undefined) found.waHttpStatus = updates.waHttpStatus;
      if (updates.dispatchMode) found.dispatchMode = updates.dispatchMode;
      found.updatedAtUtc = nowIso;
      persistFallbackStore(store);
    }
  }

  // Re-verificación fresca 1ms antes de enviar cada fila
  for (const row of claimedRows) {
    const freshCtx = await loadConversationContextForReactivation(row.conversationId, now);
    const freshClass: ConversationClassificationResult = freshCtx.classificationInput
      ? classifyConversationForReactivation(freshCtx.classificationInput)
      : {
          conversationId: row.conversationId,
          intentStage: "COLD_BOUNCE",
          intentScore: 0,
          eligibleForReactivation: false,
          isTerminalCancel: true,
          reason: "missing_conversation_context",
          detectedOptOutPhrase: null,
          inferredModality: "unconfirmed",
          productFocusLabel: "",
          verifiedTotalUsd: null,
          verifiedSkus: [],
          needsVehicleOrSpecConfirmation: true,
          priceOmittedReason: "missing_conversation_context",
          frictionHint: "vehicle_confirmation",
        };

    const rollingStats = await getRolling24hReactivationStats(row.conversationId, now);
    const touch3State =
      row.touchStep === 4 ? await getTouch3DispatchStateForConversation(row.conversationId) : null;

    const verdict = verifyTouchImmediatelyBeforeSend({
      touchStep: row.touchStep,
      payloadType: row.payloadType,
      templateName: row.templateName,
      queuedLastInboundAtIso: row.lastInboundAtUtc,
      currentCustomerLastInboundAtIso: freshCtx.customer?.lastInboundAt ?? null,
      touch1SentOrScheduledAtIso: rollingStats.touch1AnchorIso,
      touch3Status: touch3State?.status ?? null,
      touch3DispatchedAtIso: touch3State?.dispatchedAtIso ?? null,
      windowDeadlineIso: row.windowDeadlineUtc,
      dispatchedCountLast24h: rollingStats.dispatchedCountLast24h,
      lastDispatchedAtIso: rollingStats.lastDispatchedAtIso,
      latestUserMessageAtIso: freshCtx.latestUserMessageAtIso,
      latestUserMessageText: freshCtx.latestUserMessageText,
      classificationNow: freshClass,
      paidTemplatesDispatchedToday: paidTemplatesToday,
      maxPaidTemplatesPerDay,
      liveDispatchEnabled: liveEnabled,
      templateApprovedInWaba,
      now,
    });

    if (verdict.action === "CANCEL_BY_EVENT") {
      if (
        verdict.reason === "min_gap_6h_window_conflict" ||
        verdict.reason === "t1_blocked_already_dispatched_24h"
      ) {
        // Solo cancela la fila afectada (T1 repetido o T2 en conflicto 6h), preservando los demás pasos válidos
        const finalSt: ReactivationQueueStatus =
          verdict.reason === "t1_blocked_already_dispatched_24h" && row.dispatchedAtUtc
            ? "DISPATCHED"
            : "CANCELLED_BY_EVENT";
        await finalizeRow(row.id, {
          status: finalSt,
          cancelledAtUtc: finalSt === "CANCELLED_BY_EVENT" ? nowIso : null,
          cancelReason: verdict.reason,
        });
      } else {
        await cancelPendingReactivationTouches(row.conversationId, verdict.reason);
      }
      result.cancelledByEventCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: verdict.action,
        reason: verdict.reason,
        finalStatus: "CANCELLED_BY_EVENT",
      });
      continue;
    }

    if (verdict.action === "KEEP_SHADOW_PREVIEW") {
      await finalizeRow(row.id, {
        status: "SHADOW_PREVIEW",
        dispatchMode: "SHADOW_PREVIEW",
        lastError: null,
      });
      result.keptShadowPreviewCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: verdict.action,
        reason: verdict.reason,
        finalStatus: "SHADOW_PREVIEW",
      });
      continue;
    }

    if (verdict.action === "EXPIRE_FREE_WINDOW") {
      await finalizeRow(row.id, {
        status: "EXPIRED_FREE_WINDOW",
        cancelReason: verdict.reason,
      });
      result.expiredFreeWindowCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: verdict.action,
        reason: verdict.reason,
        finalStatus: "EXPIRED_FREE_WINDOW",
      });
      continue;
    }

    if (verdict.action === "SKIP_NO_APPROVED_TEMPLATE") {
      const nextStatus: ReactivationQueueStatus =
        row.touchStep === 4 ? "COOLDOWN_30D" : "SKIPPED_OUTSIDE_24H_NO_TEMPLATE";
      await finalizeRow(row.id, {
        status: nextStatus,
        cancelReason: verdict.reason,
      });
      result.skippedNoTemplateCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: verdict.action,
        reason: verdict.reason,
        finalStatus: nextStatus,
      });
      continue;
    }

    if (
      verdict.action === "DEFER_QUIET_HOURS" ||
      verdict.action === "DEFER_MIN_GAP_6H" ||
      verdict.action === "DEFER_TOUCH4_PREREQUISITE" ||
      verdict.action === "DEFER_FINOPS_DAILY_CAP"
    ) {
      await finalizeRow(row.id, {
        status: "PENDING",
        scheduledForUtc: verdict.nextScheduledForUtc,
        cancelReason: verdict.reason,
      });
      result.deferredCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: verdict.action,
        reason: verdict.reason,
        finalStatus: "PENDING",
      });
      continue;
    }

    // DISPATCH_LIVE: llamada real a WhatsApp Cloud API
    const sendRes = await sendGraph(row.waPayloadJson, env);
    if (sendRes.ok) {
      const finalStatus: ReactivationQueueStatus =
        row.touchStep === 4 ? "COOLDOWN_30D" : "DISPATCHED";
      await finalizeRow(row.id, {
        status: finalStatus,
        dispatchMode: "LIVE",
        dispatchedAtUtc: nowIso,
        waHttpStatus: sendRes.status,
        lastError: null,
      });
      if (row.payloadType === "template") {
        paidTemplatesToday += 1;
      }
      // Tras despachar T3, alinea T4 existente a >= T3_dispatched + 96h (fuera de Quiet Hours)
      if (row.touchStep === 3) {
        let minT4Date = new Date(now.getTime() + MIN_TOUCH3_TO_TOUCH4_GAP_MS);
        if (isGuayaquilQuietHours(minT4Date)) {
          const ecT4 = getGuayaquilTimeParts(minT4Date);
          const dayOffset = ecT4.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
          minT4Date = makeGuayaquilDateUtc(ecT4.year, ecT4.month, ecT4.day + dayOffset, 9, 15);
        }
        const minT4Iso = minT4Date.toISOString();
        if (pool) {
          await pool.query(
            `UPDATE milo_reactivation_queue
                SET scheduled_for_utc = GREATEST(scheduled_for_utc, $2::timestamptz),
                    updated_at_utc = NOW()
              WHERE conversation_id = $1
                AND touch_step = 4
                AND status IN ('SHADOW_PREVIEW', 'PENDING')`,
            [row.conversationId, minT4Iso]
          );
        }
      }
      await insertMessage({
        sessionId: row.conversationId,
        channel: "whatsapp",
        role: "assistant",
        content: row.previewBody,
        intentTag: `milo_reactivation_touch_${row.touchStep}`,
      });
      result.dispatchedLiveCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: "DISPATCH_LIVE",
        reason: "sent_ok",
        finalStatus,
      });
    } else {
      await finalizeRow(row.id, {
        status: "FAILED",
        dispatchMode: "LIVE",
        waHttpStatus: sendRes.status,
        lastError: sendRes.errorText || `http_${sendRes.status}`,
      });
      result.failedCount += 1;
      result.processedItems.push({
        id: row.id,
        conversationMasked: redactConversationId(row.conversationId),
        touchStep: row.touchStep,
        action: "DISPATCH_LIVE_FAILED",
        reason: sendRes.errorText || `http_${sendRes.status}`,
        finalStatus: "FAILED",
      });
    }
  }

  result.paidTemplatesDispatchedToday = paidTemplatesToday;
  return result;
}

export async function getReactivationQueueSummary(): Promise<{
  storageMode: "postgres" | "local_fallback";
  byStatusAndStep: Array<{ status: string; touchStep: number; intentStage: string; count: number }>;
}> {
  const pool = await getPool();
  if (pool) {
    const res = await pool.query<Record<string, unknown>>(
      `SELECT status, touch_step, intent_stage, COUNT(*)::int AS cnt
         FROM milo_reactivation_queue
        GROUP BY status, touch_step, intent_stage
        ORDER BY touch_step ASC, status ASC`
    );
    return {
      storageMode: "postgres",
      byStatusAndStep: res.rows.map((r) => ({
        status: String(r.status),
        touchStep: Number(r.touch_step),
        intentStage: String(r.intent_stage),
        count: Number(r.cnt),
      })),
    };
  }

  const store = loadFallbackStore();
  const map = new Map<string, { status: string; touchStep: number; intentStage: string; count: number }>();
  for (const r of store.reactivationQueue || []) {
    const key = `${r.status}:${r.touchStep}:${r.intentStage}`;
    const cur = map.get(key) || { status: r.status, touchStep: r.touchStep, intentStage: r.intentStage, count: 0 };
    cur.count += 1;
    map.set(key, cur);
  }
  return {
    storageMode: "local_fallback",
    byStatusAndStep: Array.from(map.values()),
  };
}

// ============================================================================
// MILO V3.0 — PAUSA REVERSIBLE, ZOMBIE CLEANUP, STOCK BODEGA, BURST MEDIA,
//             ÓRDENES ESTRUCTURADAS Y ANTIFRAUDE DE COMPROBANTES
// ============================================================================

export async function pausePendingReactivationTouches(
  conversationId: string,
  pauseReason = "PAUSED_HUMAN_TAKEOVER"
): Promise<number> {
  const conv = (conversationId || "").trim();
  if (!conv) return 0;
  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = 'PAUSED_HUMAN_TAKEOVER',
                cancel_reason = $2,
                updated_at_utc = NOW()
          WHERE conversation_id = $1
            AND status IN ('SHADOW_PREVIEW', 'PENDING')`,
        [conv, pauseReason]
      );
      return res.rowCount ?? 0;
    }
  } catch (err) {
    console.warn("[HermesDB] pausePendingReactivationTouches fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  let paused = 0;
  const nowIso = new Date().toISOString();
  for (const row of store.reactivationQueue || []) {
    if (row.conversationId === conv && (row.status === "SHADOW_PREVIEW" || row.status === "PENDING")) {
      row.status = "PAUSED_HUMAN_TAKEOVER";
      row.cancelReason = pauseReason;
      row.updatedAtUtc = nowIso;
      paused += 1;
    }
  }
  if (paused > 0) persistFallbackStore(store);
  return paused;
}

export async function resumePausedReactivationTouches(
  conversationId: string,
  now: Date = new Date()
): Promise<number> {
  const conv = (conversationId || "").trim();
  if (!conv) return 0;
  const liveEnabled = isReactivationLiveDispatchEnabled();
  const nextStatus: ReactivationQueueStatus = liveEnabled ? "PENDING" : "SHADOW_PREVIEW";
  const nowIso = now.toISOString();
  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query(
        `UPDATE milo_reactivation_queue
            SET status = CASE
                  WHEN payload_type = 'interactive' AND window_deadline_utc <= $3::timestamptz THEN 'EXPIRED_FREE_WINDOW'
                  ELSE $2
                END,
                cancel_reason = NULL,
                updated_at_utc = NOW()
          WHERE conversation_id = $1
            AND status = 'PAUSED_HUMAN_TAKEOVER'`,
        [conv, nextStatus, nowIso]
      );
      return res.rowCount ?? 0;
    }
  } catch (err) {
    console.warn("[HermesDB] resumePausedReactivationTouches fallback:", err instanceof Error ? err.message : String(err));
  }
  const store = loadFallbackStore();
  let resumed = 0;
  for (const row of store.reactivationQueue || []) {
    if (row.conversationId === conv && row.status === "PAUSED_HUMAN_TAKEOVER") {
      const expiredInteractive =
        row.payloadType === "interactive" && Date.parse(row.windowDeadlineUtc) <= now.getTime();
      row.status = expiredInteractive ? "EXPIRED_FREE_WINDOW" : nextStatus;
      row.cancelReason = null;
      row.updatedAtUtc = nowIso;
      resumed += 1;
    }
  }
  if (resumed > 0) persistFallbackStore(store);
  return resumed;
}

export interface ZombieLockCleanupResult {
  cleanedCount: number;
  sessions: Array<{
    maskedSession: string;
    city: string | null;
    reason: string | null;
    escalatedAt: string | null;
    humanTakeoverUntil: string | null;
  }>;
}

/**
 * Limpia `needs_human = TRUE` zombi en sesiones cuya pausa (`human_takeover_until < NOW()`)
 * o escalación (`escalated_at < NOW() - 12h`) ya venció, SIN disparar mensajes masivos automáticos.
 */
export async function cleanupExpiredZombieLocks(now: Date = new Date()): Promise<ZombieLockCleanupResult> {
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString();
  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query<{
        phone_or_session: string;
        city: string | null;
        escalation_reason: string | null;
        escalated_at: string | Date | null;
        human_takeover_until: string | Date | null;
      }>(
        `UPDATE customers
            SET needs_human = FALSE,
                human_takeover_until = CASE
                  WHEN human_takeover_until IS NOT NULL AND human_takeover_until < $1::timestamptz THEN NULL
                  ELSE human_takeover_until
                END,
                updated_at = NOW()
          WHERE needs_human = TRUE
            AND (
              (human_takeover_until IS NOT NULL AND human_takeover_until < $1::timestamptz)
              OR (escalated_at IS NOT NULL AND escalated_at < $2::timestamptz)
              OR (escalated_at IS NULL AND human_takeover_until IS NULL)
            )
          RETURNING phone_or_session, city, escalation_reason, escalated_at, human_takeover_until`,
        [nowIso, cutoffIso]
      );
      const sessions = res.rows.map((r) => ({
        maskedSession: redactConversationId(r.phone_or_session),
        city: r.city,
        reason: r.escalation_reason,
        escalatedAt: r.escalated_at ? new Date(String(r.escalated_at)).toISOString() : null,
        humanTakeoverUntil: r.human_takeover_until ? new Date(String(r.human_takeover_until)).toISOString() : null,
      }));
      console.info("[HermesDB] cleanupExpiredZombieLocks_summary", JSON.stringify({ cleanedCount: sessions.length, sessions }));
      return { cleanedCount: sessions.length, sessions };
    }
  } catch (err) {
    console.warn("[HermesDB] cleanupExpiredZombieLocks fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const sessions: ZombieLockCleanupResult["sessions"] = [];
  for (const cust of Object.values(store.customers)) {
    if (!cust.needsHuman) continue;
    const tkMs = cust.humanTakeoverUntil ? Date.parse(cust.humanTakeoverUntil) : Number.NaN;
    const escMs = cust.escalatedAt ? Date.parse(cust.escalatedAt) : Number.NaN;
    const expiredTk = Number.isFinite(tkMs) && tkMs < now.getTime();
    const expiredEsc = Number.isFinite(escMs) && escMs < now.getTime() - 12 * 3600_000;
    const orphan = !Number.isFinite(tkMs) && !Number.isFinite(escMs);
    if (expiredTk || expiredEsc || orphan) {
      sessions.push({
        maskedSession: redactConversationId(cust.phoneOrSession),
        city: cust.city,
        reason: cust.escalationReason ?? null,
        escalatedAt: cust.escalatedAt ?? null,
        humanTakeoverUntil: cust.humanTakeoverUntil ?? null,
      });
      cust.needsHuman = false;
      if (expiredTk) cust.humanTakeoverUntil = null;
      cust.updatedAt = nowIso;
    }
  }
  if (sessions.length > 0) persistFallbackStore(store);
  console.info("[HermesDB] cleanupExpiredZombieLocks_summary", JSON.stringify({ cleanedCount: sessions.length, sessions }));
  return { cleanedCount: sessions.length, sessions };
}

export function getPgInventoryStockAdapter(): InventoryStockDbAdapter | null {
  if (!resolveDatabaseUrl()) return null;
  return {
    async fetchAll(): Promise<InventoryStockRow[]> {
      const pool = await getPool();
      if (!pool) return [];
      const res = await pool.query<Record<string, unknown>>(
        `SELECT sku, excel_code, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source
           FROM inventory_stock`
      );
      return res.rows.map((r) => ({
        sku: String(r.sku || "").toUpperCase(),
        excelCode: typeof r.excel_code === "string" ? r.excel_code : null,
        stockQty: Number(r.stock_qty || 0),
        reservedQty: Number(r.reserved_qty || 0),
        minAlertQty: Number(r.min_alert_qty ?? 2),
        status: String(r.status || "IN_STOCK") as InventoryStockStatus,
        updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        updatedBy: String(r.updated_by || "seed_sync"),
        source: String(r.source || "catalog_seed"),
      }));
    },
    async fetchBySkus(skus: string[]): Promise<InventoryStockRow[]> {
      const pool = await getPool();
      const normalized = Array.from(
        new Set((skus || []).map((s) => (s || "").trim().toUpperCase()).filter(Boolean))
      );
      if (!pool || normalized.length === 0) return [];
      const res = await pool.query<Record<string, unknown>>(
        `SELECT sku, excel_code, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source
           FROM inventory_stock
          WHERE sku = ANY($1::text[])`,
        [normalized]
      );
      return res.rows.map((r) => ({
        sku: String(r.sku || "").toUpperCase(),
        excelCode: typeof r.excel_code === "string" ? r.excel_code : null,
        stockQty: Number(r.stock_qty || 0),
        reservedQty: Number(r.reserved_qty || 0),
        minAlertQty: Number(r.min_alert_qty ?? 2),
        status: String(r.status || "IN_STOCK") as InventoryStockStatus,
        updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        updatedBy: String(r.updated_by || "seed_sync"),
        source: String(r.source || "catalog_seed"),
      }));
    },
    async releaseExpiredReservations(now?: Date): Promise<number> {
      return releaseExpiredInventoryReservations(now ?? new Date());
    },
    async upsertMany(rows): Promise<number> {
      const pool = await getPool();
      if (!pool || rows.length === 0) return 0;
      let count = 0;
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const r of rows) {
          await client.query(
            `INSERT INTO inventory_stock (sku, excel_code, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source)
             VALUES ($1, $2, $3, $4, $5, $6, NOW(), $7, $8)
             ON CONFLICT (sku) DO UPDATE SET
               excel_code = COALESCE(EXCLUDED.excel_code, inventory_stock.excel_code),
               stock_qty = EXCLUDED.stock_qty,
               status = EXCLUDED.status,
               updated_at = NOW(),
               updated_by = EXCLUDED.updated_by,
               source = EXCLUDED.source`,
            [
              r.sku.toUpperCase(),
              r.excelCode ?? null,
              Math.max(0, Math.floor(r.stockQty)),
              Math.max(0, Math.floor(r.reservedQty ?? 0)),
              Math.max(0, Math.floor(r.minAlertQty ?? 2)),
              r.status,
              r.updatedBy,
              r.source,
            ]
          );
          count += 1;
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      invalidateInventoryStockCache();
      return count;
    },
    async updateSingle(params): Promise<InventoryStockRow | null> {
      const pool = await getPool();
      if (!pool) return null;
      const sku = params.sku.toUpperCase();
      const res = await pool.query<Record<string, unknown>>(
        `INSERT INTO inventory_stock (sku, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source)
         VALUES ($1, $2, 0, 2, $3, NOW(), $4, $5)
         ON CONFLICT (sku) DO UPDATE SET
           stock_qty = $2,
           status = $3,
           updated_at = NOW(),
           updated_by = $4,
           source = $5
         RETURNING sku, excel_code, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source`,
        [sku, Math.max(0, Math.floor(params.stockQty)), params.status, params.updatedBy, params.source]
      );
      invalidateInventoryStockCache();
      const r = res.rows[0];
      if (!r) return null;
      return {
        sku: String(r.sku).toUpperCase(),
        excelCode: typeof r.excel_code === "string" ? r.excel_code : null,
        stockQty: Number(r.stock_qty || 0),
        reservedQty: Number(r.reserved_qty || 0),
        minAlertQty: Number(r.min_alert_qty ?? 2),
        status: String(r.status) as InventoryStockStatus,
        updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : new Date().toISOString(),
        updatedBy: String(r.updated_by || params.updatedBy),
        source: String(r.source || params.source),
      };
    },
  };
}

export async function getLiveInventoryStockMap60s(forceRefresh = false): Promise<Map<string, InventoryStockRow>> {
  return getStockMapCached60s(getPgInventoryStockAdapter(), { forceRefresh });
}

export async function getLiveInventoryStockDirectForCheckout(skus: string[]): Promise<{
  stockMap: Map<string, InventoryStockRow>;
  releasedExpiredCount: number;
  bypassedRamCache: boolean;
}> {
  return fetchFreshStockBySkusDirect(skus, getPgInventoryStockAdapter(), { releaseExpired: true });
}

export async function seedInventoryStockFromCatalog(updatedBy = "milo_v3_seed"): Promise<{
  seededCount: number;
  activeInStockCount: number;
  retiredCount: number;
}> {
  const rows = buildCatalogSeedRows();
  const activeInStockCount = rows.filter((r) => r.status === "IN_STOCK").length;
  const retiredCount = rows.filter((r) => r.status === "RETIRED").length;
  const adapter = getPgInventoryStockAdapter();
  if (adapter) {
    const pool = await getPool();
    if (pool) {
      // Idempotente: inserta SKUs faltantes y fuerza RETIRED en los -FE sin pisar ajustes manuales de bodega en SKUs activos
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        for (const r of rows) {
          await client.query(
            `INSERT INTO inventory_stock (sku, excel_code, stock_qty, reserved_qty, min_alert_qty, status, updated_at, updated_by, source)
             VALUES ($1, $2, $3, 0, $4, $5, NOW(), $6, 'catalog_seed')
             ON CONFLICT (sku) DO UPDATE SET
               excel_code = COALESCE(EXCLUDED.excel_code, inventory_stock.excel_code),
               stock_qty = CASE WHEN EXCLUDED.status = 'RETIRED' THEN 0 ELSE inventory_stock.stock_qty END,
               status = CASE WHEN EXCLUDED.status = 'RETIRED' THEN 'RETIRED' ELSE inventory_stock.status END,
               updated_at = NOW()`,
            [r.sku, r.excelCode, r.stockQty, r.minAlertQty, r.status, updatedBy]
          );
        }
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
      invalidateInventoryStockCache();
    }
  }
  return { seededCount: rows.length, activeInStockCount, retiredCount };
}

export async function reserveInventoryStockForOrder(
  items: Array<{ sku: string; qty?: number }>
): Promise<void> {
  const pool = await getPool();
  if (!pool || !Array.isArray(items) || items.length === 0) return;
  for (const item of items) {
    const sku = (item.sku || "").trim().toUpperCase();
    const qty = Math.max(1, Math.floor(Number(item.qty || 1)));
    if (!sku) continue;
    await pool
      .query(
        `UPDATE inventory_stock
            SET reserved_qty = reserved_qty + $2,
                status = CASE
                  WHEN status = 'RETIRED' THEN 'RETIRED'
                  WHEN GREATEST(0, stock_qty - (reserved_qty + $2)) = 0 THEN 'OUT_OF_STOCK'
                  WHEN GREATEST(0, stock_qty - (reserved_qty + $2)) <= min_alert_qty THEN 'LOW_STOCK'
                  ELSE 'IN_STOCK'
                END,
                updated_at = NOW()
          WHERE sku = $1 AND status <> 'RETIRED'`,
        [sku, qty]
      )
      .catch(() => {});
  }
  invalidateInventoryStockCache();
}

export async function deductInventoryStockForOrder(
  items: Array<{ sku: string; qty?: number }>
): Promise<void> {
  const pool = await getPool();
  if (!pool || !Array.isArray(items) || items.length === 0) return;
  for (const item of items) {
    const sku = (item.sku || "").trim().toUpperCase();
    const qty = Math.max(1, Math.floor(Number(item.qty || 1)));
    if (!sku) continue;
    await pool
      .query(
        `UPDATE inventory_stock
            SET stock_qty = GREATEST(0, stock_qty - $2),
                reserved_qty = GREATEST(0, reserved_qty - $2),
                status = CASE
                  WHEN status = 'RETIRED' THEN 'RETIRED'
                  WHEN GREATEST(0, GREATEST(0, stock_qty - $2) - GREATEST(0, reserved_qty - $2)) = 0 THEN 'OUT_OF_STOCK'
                  WHEN GREATEST(0, GREATEST(0, stock_qty - $2) - GREATEST(0, reserved_qty - $2)) <= min_alert_qty THEN 'LOW_STOCK'
                  ELSE 'IN_STOCK'
                END,
                updated_at = NOW(),
                updated_by = 'order_approved_deduct'
          WHERE sku = $1 AND status <> 'RETIRED'`,
        [sku, qty]
      )
      .catch(() => {});
  }
  invalidateInventoryStockCache();
}

export async function releaseExpiredInventoryReservations(now: Date = new Date()): Promise<number> {
  const pool = await getPool();
  if (!pool) return 0;
  const expired = await pool.query<{ id: number; items_json: Array<{ sku: string; qty?: number }> }>(
    `UPDATE orders
        SET stock_reserved_until = NULL,
            updated_at = NOW()
      WHERE stock_reserved_until IS NOT NULL
        AND stock_reserved_until < $1::timestamptz
        AND payment_status IN ('awaiting_receipt', 'not_applicable')
        AND status IN ('awaiting_payment', 'pending_dispatch')
      RETURNING id, items_json`,
    [now.toISOString()]
  );
  for (const row of expired.rows) {
    for (const item of Array.isArray(row.items_json) ? row.items_json : []) {
      const sku = (item.sku || "").trim().toUpperCase();
      const qty = Math.max(1, Math.floor(Number(item.qty || 1)));
      if (!sku) continue;
      await pool
        .query(
          `UPDATE inventory_stock
              SET reserved_qty = GREATEST(0, reserved_qty - $2),
                  status = CASE
                    WHEN status = 'RETIRED' THEN 'RETIRED'
                    WHEN GREATEST(0, stock_qty - GREATEST(0, reserved_qty - $2)) = 0 THEN 'OUT_OF_STOCK'
                    WHEN GREATEST(0, stock_qty - GREATEST(0, reserved_qty - $2)) <= min_alert_qty THEN 'LOW_STOCK'
                    ELSE 'IN_STOCK'
                  END,
                  updated_at = NOW()
            WHERE sku = $1 AND status <> 'RETIRED'`,
          [sku, qty]
        )
        .catch(() => {});
    }
  }
  if (expired.rows.length > 0) invalidateInventoryStockCache();
  return expired.rows.length;
}

export interface InboundBurstMediaRecord {
  id: number;
  sessionId: string;
  burstNonce: number;
  mediaType: "image" | "document" | "audio";
  mediaId: string;
  mimeType: string | null;
  filename: string | null;
  caption: string | null;
  transcriptText: string | null;
  consumed: boolean;
  createdAt: string;
}

/**
 * Registra un adjunto multimodal (`image` | `document` | `audio`) dentro del PG Burst Debouncer
 * actualizando atómicamente `customers.last_inbound_nonce` para consolidar ráfagas multi-foto + texto + audio.
 */
export async function registerInboundBurstMedia(params: {
  sessionId: string;
  mediaType: "image" | "document" | "audio";
  mediaId: string;
  mimeType?: string | null;
  filename?: string | null;
  caption?: string | null;
  transcriptText?: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
}): Promise<{ id: number; nonce: number; storageMode: "postgres" | "local_fallback" }> {
  const key = params.sessionId.trim();
  const nowIso = new Date().toISOString();
  const textLog =
    params.transcriptText?.trim() ||
    (params.caption?.trim()
      ? `[Adjunto ${params.mediaType}: ${params.filename || params.mediaId} — "${params.caption.trim().slice(0, 140)}"]`
      : `[Adjunto ${params.mediaType}: ${params.filename || params.mediaId}]`);
  const intentTag = params.mediaType === "audio" ? "audio_voice_note" : "inbound_burst_media";

  try {
    const pool = await getPool();
    if (pool) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(
          `INSERT INTO messages (session_id, channel, role, content, skus_used, intent_tag, ad_id, ad_tag, ctwa_clid, created_at)
           VALUES ($1, 'whatsapp', 'user', $2, '[]'::jsonb, $3, $4, $5, $6, NOW())`,
          [key, textLog, intentTag, params.adId ?? null, params.adTag ?? null, params.ctwaClid ?? null]
        );
        const custRes = await client.query<{ last_inbound_nonce: string | number }>(
          `INSERT INTO customers (phone_or_session, last_inbound_nonce, last_inbound_at, ad_id, ad_tag, ctwa_clid, updated_at)
           VALUES ($1, 1, NOW(), $2, $3, $4, NOW())
           ON CONFLICT (phone_or_session) DO UPDATE SET
             last_inbound_nonce = COALESCE(customers.last_inbound_nonce, 0) + 1,
             last_inbound_at = NOW(),
             ad_id = COALESCE(EXCLUDED.ad_id, customers.ad_id),
             ad_tag = COALESCE(EXCLUDED.ad_tag, customers.ad_tag),
             ctwa_clid = COALESCE(EXCLUDED.ctwa_clid, customers.ctwa_clid),
             updated_at = NOW()
           RETURNING last_inbound_nonce`,
          [key, params.adId ?? null, params.adTag ?? null, params.ctwaClid ?? null]
        );
        const nonce = Number(custRes.rows[0]?.last_inbound_nonce || 1);
        const mediaRes = await client.query<{ id: string | number }>(
          `INSERT INTO inbound_burst_media (session_id, burst_nonce, media_type, media_id, mime_type, filename, caption, transcript_text, consumed, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, FALSE, NOW())
           RETURNING id`,
          [
            key,
            nonce,
            params.mediaType,
            params.mediaId,
            params.mimeType ?? null,
            params.filename ?? null,
            params.caption ?? null,
            params.transcriptText ?? null,
          ]
        );
        await client.query("COMMIT");
        return { id: Number(mediaRes.rows[0]?.id || 0), nonce, storageMode: "postgres" };
      } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }
  } catch (err) {
    console.warn("[HermesDB] registerInboundBurstMedia fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (!store.inboundBurstMedia) store.inboundBurstMedia = [];
  const msgId = store.nextMessageId++;
  store.messages.push({
    id: msgId,
    sessionId: key,
    channel: "whatsapp",
    role: "user",
    content: textLog,
    skusUsed: [],
    quotedTotalUsd: null,
    latencyMs: null,
    intentTag,
    adId: params.adId ?? null,
    adTag: params.adTag ?? null,
    ctwaClid: params.ctwaClid ?? null,
    qaFlag: null,
    qaNote: null,
    createdAt: nowIso,
  });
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
    adId: params.adId ?? prev?.adId ?? null,
    adTag: params.adTag ?? prev?.adTag ?? null,
    ctwaClid: params.ctwaClid ?? prev?.ctwaClid ?? null,
    adHeadline: prev?.adHeadline ?? null,
    funnelStage: prev?.funnelStage ?? "chat_iniciado",
    lastFollowupAt: prev?.lastFollowupAt ?? null,
    followupCount: prev?.followupCount ?? 0,
    needsHuman: prev?.needsHuman ?? false,
    escalationReason: prev?.escalationReason ?? null,
    escalationSummary: prev?.escalationSummary ?? null,
    escalationUrgency: prev?.escalationUrgency ?? null,
    escalatedAt: prev?.escalatedAt ?? null,
    humanTakeoverUntil: prev?.humanTakeoverUntil ?? null,
    salesCloseStatus: prev?.salesCloseStatus ?? "OPEN",
    closedPaidUsd: prev?.closedPaidUsd ?? 0,
    closedPaidAt: prev?.closedPaidAt ?? null,
    lastInboundNonce: nextNonce,
    lastInboundAt: nowIso,
    lastClaimedNonce: prev?.lastClaimedNonce ?? 0,
    lastRepliedMessageId: prev?.lastRepliedMessageId ?? 0,
    updatedAt: nowIso,
  };
  const nextId = (store.inboundBurstMedia.reduce((m, r) => Math.max(m, r.id), 0) || 0) + 1;
  store.inboundBurstMedia.push({
    id: nextId,
    sessionId: key,
    burstNonce: nextNonce,
    mediaType: params.mediaType,
    mediaId: params.mediaId,
    mimeType: params.mimeType ?? null,
    filename: params.filename ?? null,
    caption: params.caption ?? null,
    transcriptText: params.transcriptText ?? null,
    consumed: false,
    createdAt: nowIso,
  });
  persistFallbackStore(store);
  return { id: nextId, nonce: nextNonce, storageMode: "local_fallback" };
}

export async function claimPendingInboundBurstMedia(
  sessionId: string
): Promise<InboundBurstMediaRecord[]> {
  const key = sessionId.trim();
  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query<Record<string, unknown>>(
        `UPDATE inbound_burst_media
            SET consumed = TRUE
          WHERE session_id = $1
            AND consumed = FALSE
            AND created_at >= NOW() - INTERVAL '3 minutes'
          RETURNING id, session_id, burst_nonce, media_type, media_id, mime_type, filename, caption, transcript_text, consumed, created_at`,
        [key]
      );
      return res.rows
        .map((r) => ({
          id: Number(r.id),
          sessionId: String(r.session_id),
          burstNonce: Number(r.burst_nonce || 0),
          mediaType: String(r.media_type) as "image" | "document" | "audio",
          mediaId: String(r.media_id),
          mimeType: typeof r.mime_type === "string" ? r.mime_type : null,
          filename: typeof r.filename === "string" ? r.filename : null,
          caption: typeof r.caption === "string" ? r.caption : null,
          transcriptText: typeof r.transcript_text === "string" ? r.transcript_text : null,
          consumed: Boolean(r.consumed),
          createdAt: r.created_at ? new Date(String(r.created_at)).toISOString() : new Date().toISOString(),
        }))
        .sort((a, b) => a.id - b.id);
    }
  } catch (err) {
    console.warn("[HermesDB] claimPendingInboundBurstMedia fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const rows = (store.inboundBurstMedia || []).filter((r) => r.sessionId === key && !r.consumed);
  for (const r of rows) r.consumed = true;
  if (rows.length > 0) persistFallbackStore(store);
  return rows.sort((a, b) => a.id - b.id);
}

export interface UpsertStructuredOrderV3Input {
  sessionId: string;
  customerName: string | null;
  phone: string | null;
  vehicle: VehicleProfile | null;
  itemsJson: Array<{ sku: string; name: string; unitPriceIva: number; qty?: number }>;
  totalUsd: number;
  deliveryAddress: string | null;
  paymentMethod: string | null;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  checkoutState: CheckoutStateV3;
  fulfillmentMode: FulfillmentModeV3 | null;
  batteryTradeIn?: boolean | null;
  sriIdType?: SriIdType | null;
  sriIdNumber?: string | null;
  sriLegalName?: string | null;
  sriEmail?: string | null;
  shippingCity?: string | null;
  shippingReference?: string | null;
  pickupEtaSlot?: string | null;
  adId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  reserveHours?: number;
}

export async function upsertStructuredOrderV3(
  input: UpsertStructuredOrderV3Input
): Promise<OrderRecord> {
  const total = Number(Number(input.totalUsd || 0).toFixed(2));
  const reserveHours = Math.max(1, Math.min(24, Number(input.reserveHours ?? 4)));
  const reservedUntilIso = new Date(Date.now() + reserveHours * 3600_000).toISOString();

  try {
    const pool = await getPool();
    if (pool) {
      const { rows } = await pool.query<Record<string, unknown>>(
        `INSERT INTO orders (
           session_id, customer_name, phone, vehicle, items_json,
           total_usd, delivery_address, payment_method, status, payment_status,
           checkout_state, fulfillment_mode, battery_trade_in,
           sri_id_type, sri_id_number, sri_legal_name, sri_email,
           shipping_city, shipping_reference, pickup_eta_slot, stock_reserved_until,
           ad_id, ad_tag, ctwa_clid, created_at, updated_at
         )
         VALUES (
           $1, $2, $3, $4::jsonb, $5::jsonb,
           $6, $7, $8, $9, $10,
           $11, $12, $13,
           $14, $15, $16, $17,
           $18, $19, $20, $21::timestamptz,
           $22, $23, $24, NOW(), NOW()
         )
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
          input.status,
          input.paymentStatus,
          input.checkoutState,
          input.fulfillmentMode,
          input.batteryTradeIn ?? null,
          input.sriIdType ?? null,
          input.sriIdNumber ?? null,
          input.sriLegalName ?? null,
          input.sriEmail ?? null,
          input.shippingCity ?? null,
          input.shippingReference ?? null,
          input.pickupEtaSlot ?? null,
          reservedUntilIso,
          input.adId ?? null,
          input.adTag ?? null,
          input.ctwaClid ?? null,
        ]
      );
      if (rows.length > 0) {
        const order = mapPgOrderRow(rows[0]);
        const generatedCode = formatPickupCode(order.id);
        if (!rows[0].pickup_code) {
          await pool
            .query(`UPDATE orders SET pickup_code = $2 WHERE id = $1 AND pickup_code IS NULL`, [order.id, generatedCode])
            .catch(() => {});
          order.pickupCode = generatedCode;
        }
        await reserveInventoryStockForOrder(order.itemsJson).catch(() => {});
        return order;
      }
    }
  } catch (err) {
    console.warn("[HermesDB] upsertStructuredOrderV3 fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  const saved: OrderRecord = {
    id: store.nextOrderId++,
    sessionId: input.sessionId.trim(),
    customerName: input.customerName,
    phone: input.phone,
    vehicle: input.vehicle,
    itemsJson: input.itemsJson || [],
    totalUsd: total,
    deliveryAddress: input.deliveryAddress,
    paymentMethod: input.paymentMethod,
    status: input.status,
    paymentStatus: input.paymentStatus,
    receiptMediaId: null,
    receiptReference: null,
    adId: input.adId ?? null,
    adTag: input.adTag ?? null,
    ctwaClid: input.ctwaClid ?? null,
    receiptReceivedAt: null,
    paymentVerifiedAt: null,
    dispatchNotifiedAt: null,
    createdAt: new Date().toISOString(),
  };
  store.orders.push(saved);
  persistFallbackStore(store);
  return saved;
}

export interface PaymentReceiptRecordV3 {
  id: number;
  orderId: number | null;
  sessionId: string;
  mediaId: string | null;
  mimeType: string | null;
  bankOrigin: string | null;
  destinationAcctLast4: string | null;
  amountUsd: number | null;
  referenceNumber: string | null;
  txDatetimeRaw: string | null;
  ocrConfidence: number | null;
  antifraudChecksJson: Record<string, unknown>;
  antifraudScore: number;
  verificationStatus: "PENDING_CAJA" | "APPROVED" | "REJECTED" | "DUPLICATE_BLOCKED";
  verifiedBy: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export async function isPaymentReceiptReferenceDuplicate(
  bankOrigin: string | null | undefined,
  referenceNumber: string | null | undefined
): Promise<boolean> {
  const bank = (bankOrigin || "").trim().toLowerCase();
  const ref = (referenceNumber || "").trim().toLowerCase();
  if (!bank || !ref) return false;

  try {
    const pool = await getPool();
    if (pool) {
      const res = await pool.query<{ cnt: string | number }>(
        `SELECT COUNT(*)::int AS cnt
           FROM payment_receipts
          WHERE lower(bank_origin) = $1
            AND lower(reference_number) = $2
            AND verification_status <> 'REJECTED'`,
        [bank, ref]
      );
      return Number(res.rows[0]?.cnt || 0) > 0;
    }
  } catch (err) {
    console.warn("[HermesDB] isPaymentReceiptReferenceDuplicate fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  return (store.paymentReceipts || []).some(
    (r) =>
      (r.bankOrigin || "").trim().toLowerCase() === bank &&
      (r.referenceNumber || "").trim().toLowerCase() === ref &&
      r.verificationStatus !== "REJECTED"
  );
}

export async function insertPaymentReceiptRecordV3(params: {
  orderId: number | null;
  sessionId: string;
  mediaId?: string | null;
  mimeType?: string | null;
  bankOrigin?: string | null;
  destinationAcctLast4?: string | null;
  amountUsd?: number | null;
  referenceNumber?: string | null;
  txDatetimeRaw?: string | null;
  ocrConfidence?: number | null;
  antifraudChecksJson: Record<string, unknown>;
  antifraudScore: number;
  verificationStatus: "PENDING_CAJA" | "APPROVED" | "REJECTED" | "DUPLICATE_BLOCKED";
}): Promise<{ ok: boolean; duplicateBlocked: boolean; id: number | null }> {
  const cleanBank = params.bankOrigin ? params.bankOrigin.trim() : null;
  const cleanRef = params.referenceNumber ? params.referenceNumber.trim() : null;

  try {
    const pool = await getPool();
    if (pool) {
      try {
        const res = await pool.query<{ id: string | number }>(
          `INSERT INTO payment_receipts (
             order_id, session_id, media_id, mime_type, bank_origin,
             destination_acct_last4, amount_usd, reference_number, tx_datetime_raw,
             ocr_confidence, antifraud_checks_json, antifraud_score, verification_status, created_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12, $13, NOW())
           RETURNING id`,
          [
            params.orderId,
            params.sessionId.trim(),
            params.mediaId ?? null,
            params.mimeType ?? null,
            cleanBank,
            params.destinationAcctLast4 ?? null,
            params.amountUsd ?? null,
            cleanRef,
            params.txDatetimeRaw ?? null,
            params.ocrConfidence ?? null,
            JSON.stringify(params.antifraudChecksJson || {}),
            params.antifraudScore,
            params.verificationStatus,
          ]
        );
        if (params.orderId) {
          await pool
            .query(
              `UPDATE orders SET checkout_state = 'RECEIPT_UPLOADED', updated_at = NOW() WHERE id = $1`,
              [params.orderId]
            )
            .catch(() => {});
        }
        return { ok: true, duplicateBlocked: params.verificationStatus === "DUPLICATE_BLOCKED", id: Number(res.rows[0]?.id || 0) };
      } catch (pgErr: unknown) {
        const code = (pgErr as { code?: string })?.code;
        if (code === "23505") {
          return { ok: false, duplicateBlocked: true, id: null };
        }
        throw pgErr;
      }
    }
  } catch (err) {
    console.warn("[HermesDB] insertPaymentReceiptRecordV3 fallback:", err instanceof Error ? err.message : String(err));
  }

  const store = loadFallbackStore();
  if (!store.paymentReceipts) store.paymentReceipts = [];
  if (
    cleanBank &&
    cleanRef &&
    params.verificationStatus !== "REJECTED" &&
    store.paymentReceipts.some(
      (r) =>
        (r.bankOrigin || "").toLowerCase() === cleanBank.toLowerCase() &&
        (r.referenceNumber || "").toLowerCase() === cleanRef.toLowerCase() &&
        r.verificationStatus !== "REJECTED"
    )
  ) {
    return { ok: false, duplicateBlocked: true, id: null };
  }

  const nextId = (store.paymentReceipts.reduce((m, r) => Math.max(m, r.id), 0) || 0) + 1;
  store.paymentReceipts.push({
    id: nextId,
    orderId: params.orderId,
    sessionId: params.sessionId.trim(),
    mediaId: params.mediaId ?? null,
    mimeType: params.mimeType ?? null,
    bankOrigin: cleanBank,
    destinationAcctLast4: params.destinationAcctLast4 ?? null,
    amountUsd: params.amountUsd ?? null,
    referenceNumber: cleanRef,
    txDatetimeRaw: params.txDatetimeRaw ?? null,
    ocrConfidence: params.ocrConfidence ?? null,
    antifraudChecksJson: params.antifraudChecksJson || {},
    antifraudScore: params.antifraudScore,
    verificationStatus: params.verificationStatus,
    verifiedBy: null,
    verifiedAt: null,
    createdAt: new Date().toISOString(),
  });
  persistFallbackStore(store);
  return { ok: true, duplicateBlocked: params.verificationStatus === "DUPLICATE_BLOCKED", id: nextId };
}

export function resetFallbackReceiptsAndBurstForTests(): void {
  const store = loadFallbackStore();
  store.paymentReceipts = [];
  store.inboundBurstMedia = [];
  store.orders = [];
  persistFallbackStore(store);
}

export function _ensureDeriveStockStatusReferenced(): typeof deriveStockStatus {
  return deriveStockStatus;
}
