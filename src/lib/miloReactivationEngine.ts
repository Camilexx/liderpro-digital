/**
 * MOTOR DE REACTIVACIÓN PROGRESIVA DE MILO V1.1 (GATE-0) — LíderPro Pedernales
 * ============================================================================
 * Subsistema determinista, libre de dependencias de Next.js (100% compatible
 * con `node --test` y `tsc --noEmit`), que implementa:
 *
 * 1. Integridad Estricta SKU-Precio (`verifySameTurnQuoteIntegrity`):
 *    - Solo imprime monto en dólares cuando SKU y precio provienen del MISMO turno
 *      o cotización estructurada verificada, con categoría única coherente y vehículo
 *      calificado (marca/modelo + año/motor).
 *    - Ante cualquier mezcla multi-categoría (ej. `wa:****8416` Montero 2004 con
 *      `COMBO-MANNOL-1B` + `03042-HP`), menú de rangos ("desde $...") o falta de
 *      año/motor (`wa:****4406`, `wa:****4424`), OMITE el monto (`verifiedTotalUsd = null`)
 *      y presenta botones contextuales de calificación (`🚗 Indicar año/motor`,
 *      `🚚 Consultar envío`, `💬 Hablar con asesor`).
 *
 * 2. Guardia Horaria `America/Guayaquil` (`UTC-5`, Quiet Hours `20:30–08:30`) + Copy Limpio:
 *    - Aborta despacho en vivo durante `20:30–08:30` EC.
 *    - Promoción segura `SHADOW_PREVIEW -> PENDING` (`computeShadowToPendingPromotion`)
 *      que recalcula `scheduled_for_utc` vencidos SOLO si siguen `< 23h 40m` (expira el resto).
 *    - Saludo dinámico por hora local EC (`buen día` `<12h`, `buenas tardes` `>=12h`),
 *      contracciones gramaticales (`"de el"` -> `"del"`, `"a el"` -> `"al"`) y normalización
 *      Unicode NFC para evitar corchetes o acentos rotos.
 */

import crypto from "node:crypto";

function isStoreLocationInquiryReact(rawText: string): boolean {
  const norm = String(rawText || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/\b(mi\s+direccion(?:\s+de\s+envio)?\s*(?:es|:)|direccion\s+de\s+(?:envio|entrega)\s*(?:es|:))\b/.test(norm)) {
    return false;
  }
  return /\b(tienen\s+(?:un\s+)?(?:local|sucursal|tienda)|un\s+local\s+(?:en\s+(?:venta|benta)\s+)?en\s+[a-z]|local\s+en\s+(?:venta|benta)|donde\s+(?:quedan|estan\s+ubicados)|direccion\s+del\s+local|sucursal\s+en\s+[a-z])\b/.test(
    norm
  );
}

export type ReactivationIntentStage =
  | "COLD_BOUNCE"
  | "WARM_PRODUCT_INTEREST"
  | "HOT_CHECKOUT_STALLED"
  | "ORDER_COMPLETED"
  | "PAYMENT_RECEIPT_UNDER_REVIEW"
  | "ESCALATED_TO_HUMAN"
  | "OPTED_OUT_LOPDP"
  | "COOLDOWN_30D";

export type ActiveReactivationStage = "WARM_PRODUCT_INTEREST" | "HOT_CHECKOUT_STALLED";

export type ReactivationTouchStep = 1 | 2 | 3 | 4;

export type ReactivationQueueStatus =
  | "SHADOW_PREVIEW"
  | "PENDING"
  | "PROCESSING"
  | "PAUSED_HUMAN_TAKEOVER"
  | "DISPATCHED"
  | "CANCELLED_BY_EVENT"
  | "EXPIRED_FREE_WINDOW"
  | "SKIPPED_OUTSIDE_24H_NO_TEMPLATE"
  | "SKIPPED_FINOPS_DAILY_CAP"
  | "COOLDOWN_30D"
  | "FAILED";

export type ReactivationDispatchMode = "SHADOW_PREVIEW" | "LIVE";

export type ReactivationPayloadType = "interactive" | "template";

export const MAX_SAFE_FREE_WINDOW_MINUTES = 23 * 60 + 40; // 23h 40m = 1420 min (margen 20m anti-131047)
export const MAX_SAFE_FREE_WINDOW_MS = MAX_SAFE_FREE_WINDOW_MINUTES * 60_000;
export const MIN_TOUCH1_TO_TOUCH2_GAP_HOURS = 6; // Regla dura anti-spam: mínimo 6h reales entre T1 y T2 / último mensaje
export const MIN_TOUCH1_TO_TOUCH2_GAP_MS = MIN_TOUCH1_TO_TOUCH2_GAP_HOURS * 3600_000;
export const MAX_AUTO_REACTIVATIONS_PER_24H = 2; // Tope duro anti-ping-pong: máx 2 reactivaciones automáticas / 24h rodantes
export const TOUCH_1_OFFSET_MINUTES = 60; // T + 60 min
export const TOUCH_2_OFFSET_HOURS = 20; // T + 20h
export const TOUCH_3_OFFSET_HOURS = 72; // Día 3 (T + 72h)
export const TOUCH_4_OFFSET_HOURS = 168; // Día 7 (T + 168h)
export const MIN_TOUCH3_TO_TOUCH4_GAP_HOURS = 96; // Regla dura: T4 bloqueado hasta T3 DISPATCHED + >=96h sin respuesta
export const MIN_TOUCH3_TO_TOUCH4_GAP_MS = MIN_TOUCH3_TO_TOUCH4_GAP_HOURS * 3600_000;
export const COOLDOWN_DAYS_AFTER_TOUCH_4 = 30;

/** Quiet Hours America/Guayaquil: 20:30 (1230m) – 08:30 (510m) */
export const EC_DAYTIME_START_MINUTES = 8 * 60 + 30; // 08:30 EC
export const EC_DAYTIME_END_MINUTES = 20 * 60 + 30; // 20:30 EC (exclusivo: >= 20:30 es horario nocturno)
export const EC_TOUCH2_ADVANCE_START_MINUTES = 19 * 60 + 30; // 19:30 EC
export const EC_TOUCH2_ADVANCE_END_MINUTES = 20 * 60 + 15; // 20:15 EC

export const MIN_SCORE_FOR_PAID_TEMPLATE = 65;
export const DEFAULT_MAX_PAID_TEMPLATES_PER_DAY = 3;

export const INTERNAL_STAFF_TEMPLATES_BLOCKLIST = new Set([
  "comprobante_pendiente_verificar",
]);

/** IDs oficiales de botones interactivos (<24h, todos titles <= 20 chars UTF-16) y payloads (>24h) */
export const REACTIVATION_BUTTON_IDS = {
  T1_RESERVE: "milo_react_t1_reserve",
  T1_DELIVERY: "milo_react_t1_delivery",
  T1_QUESTION: "milo_react_t1_question",
  T1_CONFIRM_VEHICLE: "milo_react_t1_confirm_veh",
  T1_SHIPPING_INFO: "milo_react_t1_shipping",
  T1_TALK_ADVISOR: "milo_react_t1_advisor",
  T2_KEEP_HOLD: "milo_react_t2_keep_hold",
  T2_RELEASE_NOW: "milo_react_t2_release",
  T2_QUESTION: "milo_react_t2_question",
  TPL_REOPEN_CART: "MILO_REACT_REOPEN_CART",
  TPL_OPT_OUT: "MILO_REACT_OPT_OUT",
} as const;

export interface ReactivationTranscriptTurn {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  skusUsed?: string[];
  quotedTotalUsd?: number | null;
  intentTag?: string | null;
}

export interface ReactivationMediaContext {
  category?: string | null;
  summary?: string | null;
  matchedSkus?: string[];
  quotedTotalUsd?: number | null;
}

export interface ReactivationOrderSummary {
  id?: number | string;
  status: string;
  paymentStatus?: string | null;
  receiptMediaId?: string | null;
  totalUsd?: number | null;
}

export interface ConversationClassificationInput {
  conversationId: string;
  customerPhone: string;
  customerName?: string | null;
  city?: string | null;
  adTag?: string | null;
  vehicleLabel?: string | null;
  hasMappedVehicleMakeModel?: boolean;
  hasQualifiedVehicleYear?: boolean;
  funnelStage?: string | null;
  salesStage?: string | null;
  salesCloseStatus?: string | null;
  closedPaidUsd?: number | null;
  needsHuman?: boolean;
  humanTakeoverUntil?: string | null;
  preOrderType?: "PRESENCIAL_RESERVATION" | "NATIONAL_DISPATCH_READY" | null;
  awaitingPaymentOrder?: boolean;
  comprobanteRecibido?: boolean;
  visionCategory?: string | null;
  lastMediaAnalysis?: ReactivationMediaContext | null;
  quotedProductSummary?: string | null;
  structuredQuoteTotalUsd?: number | null;
  structuredQuoteSkus?: string[];
  quotedSkus?: string[];
  quotedTotalUsd?: number | null;
  lastInboundAtIso: string;
  optedOutAtIso?: string | null;
  cooldownUntilIso?: string | null;
  messages: ReactivationTranscriptTurn[];
  orders?: ReactivationOrderSummary[];
  now?: Date;
}

export interface ConversationClassificationResult {
  conversationId: string;
  intentStage: ReactivationIntentStage;
  intentScore: number;
  eligibleForReactivation: boolean;
  isTerminalCancel: boolean;
  reason: string;
  detectedOptOutPhrase: string | null;
  inferredModality: "pedernales_local" | "envio_nacional" | "unconfirmed";
  productFocusLabel: string;
  verifiedTotalUsd: number | null;
  verifiedSkus: string[];
  needsVehicleOrSpecConfirmation: boolean;
  priceOmittedReason: string | null;
  frictionHint:
    | "battery_trade_in_or_install"
    | "national_shipping_trust"
    | "vehicle_confirmation"
    | "checkout_close";
}

export interface PlannedReactivationTouch {
  conversationId: string;
  customerPhone: string;
  customerName: string | null;
  touchStep: ReactivationTouchStep;
  intentStage: ActiveReactivationStage;
  intentScore: number;
  payloadType: ReactivationPayloadType;
  templateName: string | null;
  previewBody: string;
  waPayload: Record<string, unknown>;
  lastInboundAtUtc: string;
  scheduledForUtc: string;
  windowDeadlineUtc: string;
  cooldownUntilUtc: string | null;
  advancedFromQuietHours: boolean;
  contextSnapshot: {
    city: string | null;
    vehicleLabel: string | null;
    productFocusLabel: string;
    quotedTotalUsd: number | null;
    quotedSkus: string[];
    needsVehicleOrSpecConfirmation: boolean;
    priceOmittedReason: string | null;
    modality: "pedernales_local" | "envio_nacional" | "unconfirmed";
    hasVisionContext: boolean;
  };
}

export interface PreSendVerificationInput {
  touchStep: ReactivationTouchStep;
  payloadType: ReactivationPayloadType;
  templateName: string | null;
  queuedLastInboundAtIso: string;
  currentCustomerLastInboundAtIso: string | null;
  touch1SentOrScheduledAtIso?: string | null;
  touch3Status?: ReactivationQueueStatus | null;
  touch3DispatchedAtIso?: string | null;
  windowDeadlineIso?: string | null;
  dispatchedCountLast24h?: number;
  lastDispatchedAtIso?: string | null;
  latestUserMessageAtIso?: string | null;
  latestUserMessageText?: string | null;
  classificationNow: ConversationClassificationResult;
  paidTemplatesDispatchedToday: number;
  maxPaidTemplatesPerDay: number;
  liveDispatchEnabled: boolean;
  templateApprovedInWaba: boolean;
  now: Date;
}

export interface PreSendVerificationVerdict {
  action:
    | "DISPATCH_LIVE"
    | "KEEP_SHADOW_PREVIEW"
    | "CANCEL_BY_EVENT"
    | "EXPIRE_FREE_WINDOW"
    | "SKIP_NO_APPROVED_TEMPLATE"
    | "DEFER_QUIET_HOURS"
    | "DEFER_MIN_GAP_6H"
    | "DEFER_TOUCH4_PREREQUISITE"
    | "DEFER_FINOPS_DAILY_CAP";
  reason: string;
  nextScheduledForUtc?: string;
}

export function normalizePlainEs(raw: string | null | undefined): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function applyCleanSpanishGrammar(text: string): string {
  return String(text || "")
    .normalize("NFC")
    .replace(/\bde\s+el\b/g, "del")
    .replace(/\ba\s+el\b/g, "al")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function redactCustomerNameInPreview(body: string): string {
  return String(body || "")
    .normalize("NFC")
    .replace(/^Hola\s+(?!soy\b)[\p{L}\p{M}]+(?=[,!.\s])/u, "Hola [Cliente]")
    .replace(/^(?!Hola\b)[\p{L}\p{M}]+,\s+(buen\s+d[ií]a|buenas\s+tardes)/u, "[Cliente], $1")
    .replace(
      /(\[TEMPLATE[^\]]*\]\s+Hola\s+)(?!amigo\/a\b)[\p{L}\p{M}]+(?=[,!.\s])/u,
      "$1[Cliente]"
    );
}

export function stripAdPrefillNoise(raw: string | null | undefined): string {
  const norm = normalizePlainEs(raw);
  if (!norm) return "";
  if (/^\[ad-[a-z0-9-]+\]/.test(norm)) {
    return "";
  }
  return norm
    .replace(/\[ad-[a-z0-9-]+\]\s*cotizar[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectLopdpOptOut(rawText: string | null | undefined): {
  optedOut: boolean;
  matchedPhrase: string | null;
} {
  const raw = String(rawText || "").trim();
  if (!raw) return { optedOut: false, matchedPhrase: null };
  if (raw === REACTIVATION_BUTTON_IDS.TPL_OPT_OUT) {
    return { optedOut: true, matchedPhrase: "button_opt_out" };
  }
  const norm = normalizePlainEs(raw);
  const patterns: RegExp[] = [
    /\bno\s+gracias\b/,
    /\bya\s+compre\b/,
    /\bya\s+lo\s+compre\b/,
    /\bya\s+la\s+compre\b/,
    /\bya\s+consegui\b/,
    /\bya\s+solucione\b/,
    /\bno\s+molestar\b/,
    /\bno\s+me\s+(?:escrib\w*|mand\w*|envi\w*|llam\w*)\b/,
    /\bdar(?:me)?\s+de\s+baja\b/,
    /\belimin\w*\s+mi\s+(?:numero|contacto|datos)\b/,
    /\bcancelar\s+suscripcion\b/,
    /^(?:parar|stop|baja|alto|no\s+mas)$/,
    /\bno\s+deseo\s+(?:mas\s+)?(?:mensajes|informacion)\b/,
    /\bno\s+estoy\s+interesad[oa]\b/,
  ];
  for (const rx of patterns) {
    const m = norm.match(rx);
    if (m) {
      return { optedOut: true, matchedPhrase: m[0] };
    }
  }
  return { optedOut: false, matchedPhrase: null };
}

/**
 * Detecta rechazo suave conversacional (`wa:****9641`: "no tiene gracias", "no tienen gracias", "no hay gracias", "no me sirve gracias")
 * que debe cancelar los toques automáticos en curso sin bloquear futuras consultas nuevas del cliente.
 */
export function detectSoftDecline(rawText: string | null | undefined): {
  declined: boolean;
  matchedPhrase: string | null;
} {
  const norm = normalizePlainEs(rawText);
  if (!norm) return { declined: false, matchedPhrase: null };
  const patterns: RegExp[] = [
    /\bno\s+(?:tiene[ns]?|hay|me\s+sirve)\s*,?\s*gracias\b/,
    /\bno\s+es\s+lo\s+que\s+busco\b/,
  ];
  for (const rx of patterns) {
    const m = norm.match(rx);
    if (m) {
      return { declined: true, matchedPhrase: m[0] };
    }
  }
  return { declined: false, matchedPhrase: null };
}

export function isInboundVendorOrSolicitation(messages: ReactivationTranscriptTurn[], phone: string): boolean {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits && !digits.startsWith("593")) {
    return true;
  }
  if (messages.some((m) => m.intentTag === "foreign_b2b_supplier_spam")) {
    return true;
  }
  const userNorm = messages
    .filter((m) => m.role === "user")
    .map((m) => normalizePlainEs(m.content))
    .join(" || ");

  return /\b(les\s+ofrezco|le\s+ofrezco|les\s+ofrecemos|somos\s+importadores|importadora\s+[a-z]+|distribucion\s+al\s+por\s+mayor\s+para\s+su\s+local|directo\s+sin\s+intermediarios|catalogo\s+mayorista\s+para\s+distribuidores|auto\s+parts\s+supplier|oem\s+factory)\b/.test(
    userNorm
  );
}

export function getGuayaquilTimeParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  minutesOfDay: number;
} {
  const ecEpochMs = date.getTime() - 5 * 3600_000;
  const ec = new Date(ecEpochMs);
  const year = ec.getUTCFullYear();
  const month = ec.getUTCMonth() + 1;
  const day = ec.getUTCDate();
  const hour = ec.getUTCHours();
  const minute = ec.getUTCMinutes();
  return {
    year,
    month,
    day,
    hour,
    minute,
    minutesOfDay: hour * 60 + minute,
  };
}

export function makeGuayaquilDateUtc(
  year: number,
  month: number,
  day: number,
  hourEc: number,
  minuteEc: number
): Date {
  return new Date(Date.UTC(year, month - 1, day, hourEc + 5, minuteEc, 0, 0));
}

export function isGuayaquilQuietHours(date: Date): boolean {
  const { minutesOfDay } = getGuayaquilTimeParts(date);
  return minutesOfDay >= EC_DAYTIME_END_MINUTES || minutesOfDay < EC_DAYTIME_START_MINUTES;
}

export function buildGuayaquilDayPeriodGreeting(targetUtc: Date): "buen día" | "buenas tardes" {
  const { hour } = getGuayaquilTimeParts(targetUtc);
  return hour < 12 ? "buen día" : "buenas tardes";
}

export function deterministicJitterMinutes(seedKey: string, maxInclusive: number): number {
  if (maxInclusive <= 0) return 0;
  const digest = crypto.createHash("sha256").update(seedKey).digest();
  const num = digest.readUInt16BE(0);
  return num % (maxInclusive + 1);
}

export function computeTouch1ScheduleUtc(lastInboundAt: Date, conversationId: string): {
  scheduledFor: Date;
  windowDeadline: Date;
  adjustedForQuietHours: boolean;
} {
  const windowDeadline = new Date(lastInboundAt.getTime() + MAX_SAFE_FREE_WINDOW_MS);
  const raw = new Date(lastInboundAt.getTime() + TOUCH_1_OFFSET_MINUTES * 60_000);
  if (!isGuayaquilQuietHours(raw)) {
    return { scheduledFor: raw, windowDeadline, adjustedForQuietHours: false };
  }

  const rawEc = getGuayaquilTimeParts(raw);
  const jitter = deterministicJitterMinutes(`${conversationId}:t1`, 15);
  const dayOffset = rawEc.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
  const candidate = makeGuayaquilDateUtc(rawEc.year, rawEc.month, rawEc.day + dayOffset, 8, 35 + jitter);
  const clamped = candidate.getTime() <= windowDeadline.getTime() ? candidate : windowDeadline;
  return {
    scheduledFor: clamped,
    windowDeadline,
    adjustedForQuietHours: true,
  };
}

export function computeTouch2ScheduleUtc(lastInboundAt: Date, conversationId: string): {
  scheduledFor: Date;
  windowDeadline: Date;
  advancedFromQuietHours: boolean;
} {
  const windowDeadline = new Date(lastInboundAt.getTime() + MAX_SAFE_FREE_WINDOW_MS);
  const rawPlus20h = new Date(lastInboundAt.getTime() + TOUCH_2_OFFSET_HOURS * 3600_000);

  if (!isGuayaquilQuietHours(rawPlus20h)) {
    const safeRaw = rawPlus20h.getTime() <= windowDeadline.getTime() ? rawPlus20h : windowDeadline;
    return {
      scheduledFor: safeRaw,
      windowDeadline,
      advancedFromQuietHours: false,
    };
  }

  const rawEc = getGuayaquilTimeParts(rawPlus20h);
  const dayOffsetBack = rawEc.minutesOfDay < EC_DAYTIME_START_MINUTES ? -1 : 0;
  const slotOffsetMin = deterministicJitterMinutes(`${conversationId}:t2`, 45);
  const totalMin = EC_TOUCH2_ADVANCE_START_MINUTES + slotOffsetMin;
  const hourEc = Math.floor(totalMin / 60);
  const minEc = totalMin % 60;

  let advanced = makeGuayaquilDateUtc(rawEc.year, rawEc.month, rawEc.day + dayOffsetBack, hourEc, minEc);
  if (advanced.getTime() <= lastInboundAt.getTime()) {
    advanced = makeGuayaquilDateUtc(rawEc.year, rawEc.month, rawEc.day, hourEc, minEc);
  }
  if (advanced.getTime() > windowDeadline.getTime()) {
    advanced = windowDeadline;
  }

  return {
    scheduledFor: advanced,
    windowDeadline,
    advancedFromQuietHours: true,
  };
}

export function computeTemplateTouchScheduleUtc(
  lastInboundAt: Date,
  offsetHours: number,
  conversationId: string,
  stepLabel: string
): { scheduledFor: Date; adjustedForQuietHours: boolean } {
  const raw = new Date(lastInboundAt.getTime() + offsetHours * 3600_000);
  if (!isGuayaquilQuietHours(raw)) {
    return { scheduledFor: raw, adjustedForQuietHours: false };
  }
  const rawEc = getGuayaquilTimeParts(raw);
  const dayOffset = rawEc.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
  const jitter = deterministicJitterMinutes(`${conversationId}:${stepLabel}`, 45);
  const nextMorning = makeGuayaquilDateUtc(rawEc.year, rawEc.month, rawEc.day + dayOffset, 9, jitter);
  return { scheduledFor: nextMorning, adjustedForQuietHours: true };
}

/**
 * Recalcula la promoción segura `SHADOW_PREVIEW -> PENDING` al activar envío real:
 * - Si `scheduledForUtc` ya venció, lo reprograma a horario diurno EC (`now` o `08:35..08:50` EC).
 * - En toques interactivos (`1` y `2`), SOLO promueve a `PENDING` si el nuevo horario sigue
 *   estrictamente `< 23h 40m` desde `lastInboundAtUtc`; de lo contrario marca `EXPIRED_FREE_WINDOW`.
 */
export function computeShadowToPendingPromotion(params: {
  conversationId: string;
  touchStep: ReactivationTouchStep;
  payloadType: ReactivationPayloadType;
  lastInboundAtIso: string;
  scheduledForIso: string;
  now: Date;
}): {
  newStatus: "PENDING" | "EXPIRED_FREE_WINDOW" | "CANCELLED_BY_EVENT";
  newScheduledForUtc: string;
  reason: string;
} {
  const lastInMs = Date.parse(params.lastInboundAtIso);
  const schedMs = Date.parse(params.scheduledForIso);
  if (!Number.isFinite(lastInMs) || !Number.isFinite(schedMs)) {
    return {
      newStatus: "CANCELLED_BY_EVENT",
      newScheduledForUtc: params.now.toISOString(),
      reason: "invalid_timestamps",
    };
  }

  const deadlineMs = lastInMs + MAX_SAFE_FREE_WINDOW_MS;
  let candidateDate = new Date(schedMs);

  if (schedMs <= params.now.getTime() || isGuayaquilQuietHours(candidateDate)) {
    if (!isGuayaquilQuietHours(params.now)) {
      const staggerMin = deterministicJitterMinutes(`${params.conversationId}:prom:${params.touchStep}`, 3);
      candidateDate = new Date(params.now.getTime() + staggerMin * 60_000);
    } else {
      const ec = getGuayaquilTimeParts(params.now);
      const dayOffset = ec.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
      const startHour = params.payloadType === "interactive" ? 8 : 9;
      const baseMin = params.payloadType === "interactive" ? 35 : 0;
      const jitter = deterministicJitterMinutes(`${params.conversationId}:prom:${params.touchStep}`, 15);
      candidateDate = makeGuayaquilDateUtc(ec.year, ec.month, ec.day + dayOffset, startHour, baseMin + jitter);
    }
  }

  if (params.payloadType === "interactive" || params.touchStep === 1 || params.touchStep === 2) {
    if (candidateDate.getTime() > deadlineMs) {
      return {
        newStatus: "EXPIRED_FREE_WINDOW",
        newScheduledForUtc: params.scheduledForIso,
        reason: "expired_23h40m_free_window_on_promotion",
      };
    }
    return {
      newStatus: "PENDING",
      newScheduledForUtc: candidateDate.toISOString(),
      reason: "promoted_within_23h40m_free_window",
    };
  }

  if (params.now.getTime() - lastInMs > 14 * 24 * 3600_000) {
    return {
      newStatus: "CANCELLED_BY_EVENT",
      newScheduledForUtc: params.scheduledForIso,
      reason: "stale_over_14d_on_promotion",
    };
  }

  return {
    newStatus: "PENDING",
    newScheduledForUtc: candidateDate.toISOString(),
    reason: "promoted_template_touch",
  };
}

type SkuDomainCategory = "battery" | "diesel_7l" | "caneca_20l" | "combo_or_oil" | "filter" | "other";

function classifySingleSkuCategory(rawSku: string): SkuDomainCategory {
  const s = (rawSku || "").trim().toUpperCase();
  if (/^(?:030|027)|HP|S4/.test(s)) return "battery";
  if (/COMBO-MANNOL-2/.test(s)) return "diesel_7l";
  if (/-20$|COMBO-MANNOL-3/.test(s)) return "caneca_20l";
  if (/^(?:COMBO-MANNOL|012MN|LP-MAN|LP-LUR|0368AR|016AM)/.test(s)) return "combo_or_oil";
  if (/^(?:080A|078A|LP-FIL|AA-)/.test(s)) return "filter";
  return "other";
}

function isPriceConsistentWithCategory(cat: SkuDomainCategory, priceUsd: number): boolean {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return false;
  switch (cat) {
    case "battery":
      return priceUsd >= 85 && priceUsd <= 360;
    case "diesel_7l":
      return priceUsd >= 62 && priceUsd <= 135;
    case "caneca_20l":
      return priceUsd >= 75 && priceUsd <= 320;
    case "combo_or_oil":
      return priceUsd >= 18 && priceUsd <= 145;
    case "filter":
      return priceUsd >= 4 && priceUsd <= 65;
    default:
      return priceUsd >= 4 && priceUsd <= 500;
  }
}

function extractProductDollarPricesFromText(assistantText: string): number[] {
  const cleaned = String(assistantText || "")
    // Ignorar umbral publicitario fijo de envío gratis ("compras desde $35" / "desde $35.00")
    .replace(/(?:compras\s+)?desde\s+\$35(?:\.00)?\b/gi, " ");
  const matches = cleaned.matchAll(/\$(\d{1,4}(?:\.\d{1,2})?)/g);
  const values = new Set<number>();
  for (const m of matches) {
    const num = Number.parseFloat(m[1]);
    if (Number.isFinite(num) && num > 0) {
      values.add(Number(num.toFixed(2)));
    }
  }
  return Array.from(values);
}

/**
 * MOTOR DE INTEGRIDAD SKU-PRECIO V1.1:
 * Garantiza que JAMÁS se cruce el nombre de una categoría (ej. Batería Bosch S4)
 * con el precio de otra (ej. $46.50 de Combo Mannol en `wa:****8416`), y omite el precio
 * ante cualquier ambigüedad, menú multi-opción o falta de año/motor (`wa:****4406`, `wa:****4424`).
 */
export function resolveVerifiedQuoteAndFocus(input: ConversationClassificationInput): {
  label: string;
  verifiedTotalUsd: number | null;
  verifiedSkus: string[];
  needsVehicleOrSpecConfirmation: boolean;
  priceOmittedReason: string | null;
  frictionHint: ConversationClassificationResult["frictionHint"];
} {
  const vehRaw = (input.vehicleLabel || "").trim();
  const inferredYearInLabel = /\b(19[89]\d|20[0-2]\d)\b/.test(vehRaw);
  const hasVehicleYear =
    typeof input.hasQualifiedVehicleYear === "boolean"
      ? input.hasQualifiedVehicleYear
      : inferredYearInLabel;
  const hasMappedMakeModel =
    typeof input.hasMappedVehicleMakeModel === "boolean"
      ? input.hasMappedVehicleMakeModel
      : Boolean(vehRaw && vehRaw.split(/\s+/).length >= 2 && !/^[A-Z0-9\s]+$/.test(vehRaw));

  const vehDisplay = /^\d{4}$/.test(vehRaw) ? `vehículo ${vehRaw}` : vehRaw;
  const vehSuffix = vehDisplay ? ` para tu ${vehDisplay}` : "";

  const userMsgs = input.messages.filter((m) => m.role === "user");
  const assistantMsgs = input.messages.filter((m) => m.role === "assistant");
  const allUserNorm = userMsgs.map((m) => normalizePlainEs(m.content)).join(" || ");

  // Guardia V3 Pickups/SUV Diésel (`wa:****9013`): D-Max, Hilux, BT-50, Amarok, H-1, Montero Diésel
  // JAMÁS propagar Combo 5W-30 5L ($46.50 gasolina) en reactivaciones T1-T3 -> mapear a Kit Diésel 7L (15W-40 / 10W-40 + Filtro Advance).
  const vehAndChatNorm = normalizePlainEs(`${vehRaw} ${allUserNorm}`);
  const isPickupSuvModel = /\b(d[-\s]?max|dimax|hilux|bt[-\s]?50|amarok|h[-\s]?1|montero)\b/.test(vehAndChatNorm);
  const isExplicitGasoline = /\b(gasolina|2\.7)\b/.test(vehAndChatNorm);
  const isExplicitDiesel =
    /\b(diesel|disel|tdi|turbo\s*diesel)\b/.test(vehAndChatNorm) ||
    /\b(amarok|h[-\s]?1)\b/.test(vehAndChatNorm);
  const isDieselPickupOrSuv = isPickupSuvModel && isExplicitDiesel && !isExplicitGasoline;

  // 1. Detectar qué pidió realmente el CLIENTE (prioridad absoluta sobre fallbacks genéricos de Milo)
  const userAskedBattery = /\b(bateria|bosch|s4|27\s*hp|31\s*shd|amper|ah|\d{1,2}\s*placas|n40|arranque)\b/.test(allUserNorm);
  const userAskedCaneca20L = /\b(caneca|20l|20\s*litros)\b/.test(allUserNorm);
  const userAskedDiesel7L = /\b(7l|7\s*litros|kit\s*4x4)\b/.test(allUserNorm) || (isDieselPickupOrSuv && !userAskedBattery && !userAskedCaneca20L);
  const userAskedGearboxOil = /\b(caja\s+de\s+cambio|75w-?90|80w-?90|gl-?[45])\b/.test(allUserNorm);
  const userAskedOilOrFilter =
    userAskedGearboxOil ||
    /\b(aceite|galon|mannol|kendall|combo|5w-?30|10w-?30|15w-?40|20w-?50|filtro|bujia|lubricante)\b/.test(allUserNorm);

  // 2. Determinar la categoría real de foco según lo que pidió el usuario (o foto de visión multimodal)
  let focusCategory: SkuDomainCategory = "other";
  let focusLabel = "";

  if (input.quotedProductSummary && input.quotedProductSummary.trim().length > 3) {
    focusLabel = input.quotedProductSummary.trim().slice(0, 95);
    const normSum = normalizePlainEs(focusLabel);
    focusCategory = /\b(bateria|bosch|s4|hp)\b/.test(normSum) ? "battery" : "combo_or_oil";
  } else if (input.lastMediaAnalysis?.summary) {
    const mediaCat = (input.lastMediaAnalysis.category || "").toUpperCase();
    if (mediaCat === "BATTERY_UNDER_HOOD") {
      focusCategory = "battery";
      focusLabel = `la batería de la foto que nos enviaste${vehSuffix}`;
    } else if (mediaCat === "FILTER_OR_PART_CODE") {
      focusCategory = "filter";
      focusLabel = `el filtro/código de la foto que nos enviaste${vehSuffix}`;
    } else {
      focusCategory = "combo_or_oil";
      focusLabel = `el lubricante/repuesto de la foto que nos enviaste${vehSuffix}`;
    }
  } else if (userAskedOilOrFilter && !userAskedBattery) {
    if (userAskedCaneca20L) {
      focusCategory = "caneca_20l";
      focusLabel = `la Caneca MANNOL 20L con Factura SRI${vehSuffix}`;
    } else if (userAskedDiesel7L) {
      focusCategory = "diesel_7l";
      focusLabel = `el Kit Diésel 7L MANNOL (15W-40 / 10W-40) + Filtro Advance${vehSuffix}`;
    } else if (userAskedGearboxOil) {
      focusCategory = "combo_or_oil";
      focusLabel = `el aceite de caja de cambios${vehSuffix}`;
    } else if (/\bkendall\b/.test(allUserNorm)) {
      focusCategory = "combo_or_oil";
      focusLabel = `el lubricante Kendall + Filtro${vehSuffix}`;
    } else {
      focusCategory = "combo_or_oil";
      focusLabel = /\b(filtro|combo)\b/.test(allUserNorm)
        ? `el Combo de Aceite MANNOL + Filtro${vehSuffix}`
        : `el lubricante MANNOL${vehSuffix}`;
    }
  } else if (userAskedBattery && !userAskedOilOrFilter) {
    focusCategory = "battery";
    focusLabel = `la Batería Bosch S4 / Ecuador High Power${vehSuffix}`;
  } else {
    // Fallback controlado si usuario mencionó ambos o ninguno
    const lastTurnSkus = [...assistantMsgs].reverse().find((m) => (m.skusUsed || []).length > 0)?.skusUsed || [];
    const cats = new Set(lastTurnSkus.map(classifySingleSkuCategory).filter((c) => c !== "other"));
    if (cats.size === 1 && cats.has("battery")) {
      focusCategory = "battery";
      focusLabel = `la Batería Bosch S4 / Ecuador High Power${vehSuffix}`;
    } else if (cats.size === 1 && cats.has("diesel_7l")) {
      focusCategory = "diesel_7l";
      focusLabel = `el Kit 4x4 MANNOL 7 Litros + Filtro Advance${vehSuffix}`;
    } else if (cats.size === 1 && cats.has("combo_or_oil")) {
      focusCategory = "combo_or_oil";
      focusLabel = `el Combo Alemán MANNOL + Filtro Advance${vehSuffix}`;
    } else if (vehRaw) {
      focusCategory = "other";
      focusLabel = `los repuestos/lubricantes para tu ${vehRaw}`;
    } else {
      focusCategory = "other";
      focusLabel = "tu cotización de repuestos/lubricantes";
    }
  }

  // 3. Evaluar si falta confirmar vehículo / año / motor o si el último turno asistente pidió modelo/año
  const lastAssistantMsg = assistantMsgs.length > 0 ? assistantMsgs[assistantMsgs.length - 1] : null;
  const lastAssistantNorm = normalizePlainEs(lastAssistantMsg?.content || "");
  const assistantStillAskingVehicle =
    /\b(para\s+que\s+(?:marca|modelo|ano|vehiculo)|indicar\s+la\s+marca,\s*modelo\s+y\s+ano|que\s+modelo\s+y\s+ano)\b/.test(
      lastAssistantNorm
    );

  const hasStructuredCart =
    typeof input.structuredQuoteTotalUsd === "number" &&
    input.structuredQuoteTotalUsd > 0 &&
    Array.isArray(input.structuredQuoteSkus) &&
    input.structuredQuoteSkus.length > 0;

  const needsVehicleOrSpecConfirmation =
    !hasStructuredCart && (!hasVehicleYear || !hasMappedMakeModel || assistantStillAskingVehicle);

  // 4. Verificar integridad estricta SKU-Precio en el MISMO turno
  if (hasStructuredCart) {
    const structSkus = input.structuredQuoteSkus || [];
    const structTotal = Number(input.structuredQuoteTotalUsd);
    const cats = new Set(structSkus.map(classifySingleSkuCategory).filter((c) => c !== "other" && c !== "filter"));
    if (cats.size <= 1) {
      const cat = Array.from(cats)[0] ?? focusCategory;
      if (isPriceConsistentWithCategory(cat, structTotal)) {
        return {
          label: focusLabel,
          verifiedTotalUsd: Number(structTotal.toFixed(2)),
          verifiedSkus: structSkus,
          needsVehicleOrSpecConfirmation: false,
          priceOmittedReason: null,
          frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
        };
      }
    }
  }

  if (needsVehicleOrSpecConfirmation) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: true,
      priceOmittedReason: !hasVehicleYear
        ? "missing_vehicle_year"
        : !hasMappedMakeModel
        ? "unmapped_vehicle_or_missing_engine"
        : "assistant_awaiting_vehicle_confirmation",
      frictionHint: "vehicle_confirmation",
    };
  }

  // Inspeccionar el último mensaje asistente: jamás mezclar SKUs de un turno con precios de otro si hay conflicto
  if (!lastAssistantMsg) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: "no_assistant_quote_turn",
      frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
    };
  }

  const isGenericRangeMenu = /\bdesde\s+\$\d+(?:\.\d+)?\s*\(/.test(lastAssistantNorm);
  const pricesInLastTurn = extractProductDollarPricesFromText(lastAssistantMsg.content);

  // Buscar el turno estructurado con SKUs del mismo producto (el propio último turno, o el turno previo si el último
  // turno repite exactamente el mismo monto único confirmado, como `wa:****9013` Turno 4 "$46.50")
  let candidateTurn: ReactivationTranscriptTurn | null = null;
  if (
    typeof lastAssistantMsg.quotedTotalUsd === "number" &&
    lastAssistantMsg.quotedTotalUsd > 0 &&
    Array.isArray(lastAssistantMsg.skusUsed) &&
    lastAssistantMsg.skusUsed.length > 0
  ) {
    candidateTurn = lastAssistantMsg;
  } else if (pricesInLastTurn.length === 1) {
    const uniqueTextPrice = pricesInLastTurn[0];
    const matchingStructuredTurn = [...assistantMsgs]
      .reverse()
      .find(
        (m) =>
          typeof m.quotedTotalUsd === "number" &&
          Math.abs(m.quotedTotalUsd - uniqueTextPrice) < 0.02 &&
          Array.isArray(m.skusUsed) &&
          m.skusUsed.length > 0
      );
    if (matchingStructuredTurn) {
      candidateTurn = matchingStructuredTurn;
    }
  }

  if (!candidateTurn || isGenericRangeMenu) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: isGenericRangeMenu ? "ambiguous_range_menu" : "no_same_turn_verified_sku_price_pair",
      frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
    };
  }

  // Si en el último mensaje asistente aparecen >= 2 precios distintos de productos (ej. Ecuador $135.18 vs Bosch $150.09),
  // el cliente aún no eligió cuál de las 2 opciones quiere -> omitir precio para cero ambigüedad
  if (pricesInLastTurn.length > 1) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: "multiple_unchosen_price_options_in_turn",
      frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
    };
  }

  const turnSkus = (candidateTurn.skusUsed || []).filter(Boolean);
  const turnPrice = Number(candidateTurn.quotedTotalUsd);
  const hasBatInTurn = turnSkus.some((s) => classifySingleSkuCategory(s) === "battery");
  const hasLubInTurn = turnSkus.some((s) => {
    const c = classifySingleSkuCategory(s);
    return c === "combo_or_oil" || c === "diesel_7l" || c === "caneca_20l";
  });

  // BLOQUEO ANTI-CRUCE CATEGORÍAS (Caso `wa:****8416` ['COMBO-MANNOL-1B', '03042-HP'] con $46.50)
  if (hasBatInTurn && hasLubInTurn) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: true,
      priceOmittedReason: "cross_category_sku_collision_blocked",
      frictionHint: "vehicle_confirmation",
    };
  }

  // El monto del turno también debe coincidir con el monto impreso en el texto de ese turno (evita bugs tipo `usd: 4.65` cuando texto dijo `$46.50`)
  const candidateTurnTextPrices = extractProductDollarPricesFromText(candidateTurn.content);
  if (
    candidateTurnTextPrices.length !== 1 ||
    Math.abs(candidateTurnTextPrices[0] - turnPrice) > 0.02
  ) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: "turn_db_usd_mismatch_with_rendered_text",
      frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
    };
  }

  // El SKU del turno debe coincidir con la categoría del producto enfocado y su banda de precio real
  const dominantSkuCat = hasBatInTurn
    ? "battery"
    : turnSkus.every((s) => classifySingleSkuCategory(s) === "diesel_7l")
    ? "diesel_7l"
    : hasLubInTurn
    ? "combo_or_oil"
    : focusCategory;

  if (
    (focusCategory === "battery" && dominantSkuCat !== "battery") ||
    (focusCategory !== "battery" && focusCategory !== "other" && dominantSkuCat === "battery") ||
    !isPriceConsistentWithCategory(dominantSkuCat, turnPrice)
  ) {
    return {
      label: focusLabel,
      verifiedTotalUsd: null,
      verifiedSkus: [],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: "category_price_band_mismatch_blocked",
      frictionHint: focusCategory === "battery" ? "battery_trade_in_or_install" : "checkout_close",
    };
  }

  // Guardia V3: si es pickup/SUV diésel (`wa:****9013` D-Max Diésel) y el turno previo arrastraba 5W-30 5L ($46.50 gasolina),
  // bloquear el precio gasolina erróneo y mapear a Kit Diésel 7L (`COMBO-MANNOL-2A` 15W-40 / 10W-40 + Filtro Advance).
  if (isDieselPickupOrSuv && !userAskedBattery && (turnPrice < 62 || /5w-?30/i.test(candidateTurn.content))) {
    return {
      label: `el Kit Diésel 7L MANNOL (15W-40 / 10W-40) + Filtro Advance${vehSuffix}`,
      verifiedTotalUsd: null,
      verifiedSkus: ["COMBO-MANNOL-2A"],
      needsVehicleOrSpecConfirmation: false,
      priceOmittedReason: "diesel_pickup_gasoline_5w30_blocked",
      frictionHint: "checkout_close",
    };
  }

  // Alinear etiqueta exacta si es Combo 5L ($46.50) vs Kit 7L (>=$69.50)
  if (dominantSkuCat === "combo_or_oil" && turnPrice < 62 && /7\s*litros|7l/i.test(focusLabel)) {
    focusLabel = `el Combo Alemán MANNOL + Filtro Advance${vehSuffix}`;
  }

  return {
    label: focusLabel,
    verifiedTotalUsd: Number(turnPrice.toFixed(2)),
    verifiedSkus: turnSkus,
    needsVehicleOrSpecConfirmation: false,
    priceOmittedReason: null,
    frictionHint:
      dominantSkuCat === "battery"
        ? "battery_trade_in_or_install"
        : dominantSkuCat === "diesel_7l" || dominantSkuCat === "caneca_20l"
        ? "national_shipping_trust"
        : "checkout_close",
  };
}

function inferModality(input: ConversationClassificationInput): "pedernales_local" | "envio_nacional" | "unconfirmed" {
  const cityNorm = normalizePlainEs(input.city);
  const adTagUpper = (input.adTag || "").toUpperCase();
  if (input.preOrderType === "PRESENCIAL_RESERVATION") return "pedernales_local";
  if (input.preOrderType === "NATIONAL_DISPATCH_READY") return "envio_nacional";
  if (cityNorm && /\b(pedernales|cojimies|jama)\b/.test(cityNorm)) return "pedernales_local";
  if (cityNorm && cityNorm.length >= 3) return "envio_nacional";
  if (/^AD-A|^ORG-PEDERNALES/.test(adTagUpper)) return "pedernales_local";
  if (/^AD-B/.test(adTagUpper)) return "envio_nacional";

  const firstUser = normalizePlainEs(input.messages.find((m) => m.role === "user")?.content || "");
  if (/\[ad-a\d+\]|en pedernales/.test(firstUser)) return "pedernales_local";
  if (/\[ad-b\d*\]|envio gratis/.test(firstUser)) return "envio_nacional";
  return "unconfirmed";
}

export function classifyConversationForReactivation(
  input: ConversationClassificationInput
): ConversationClassificationResult {
  const now = input.now ?? new Date();
  const modality = inferModality(input);
  const verified = resolveVerifiedQuoteAndFocus(input);
  const orders = input.orders ?? [];
  const userMsgs = input.messages.filter((m) => m.role === "user");
  const assistantMsgs = input.messages.filter((m) => m.role === "assistant");
  const lastUserMsg = userMsgs.length > 0 ? userMsgs[userMsgs.length - 1] : null;

  const baseFields = {
    inferredModality: modality,
    productFocusLabel: verified.label,
    verifiedTotalUsd: verified.verifiedTotalUsd,
    verifiedSkus: verified.verifiedSkus,
    needsVehicleOrSpecConfirmation: verified.needsVehicleOrSpecConfirmation,
    priceOmittedReason: verified.priceOmittedReason,
    frictionHint: verified.frictionHint,
  };

  if (input.optedOutAtIso) {
    return {
      conversationId: input.conversationId,
      intentStage: "OPTED_OUT_LOPDP",
      intentScore: 0,
      eligibleForReactivation: false,
      isTerminalCancel: true,
      reason: "persisted_lopdp_opt_out",
      detectedOptOutPhrase: "persisted_opt_out",
      ...baseFields,
    };
  }

  for (const candidateMsg of userMsgs.slice(-2).reverse()) {
    const optCheck = detectLopdpOptOut(candidateMsg.content);
    if (optCheck.optedOut) {
      return {
        conversationId: input.conversationId,
        intentStage: "OPTED_OUT_LOPDP",
        intentScore: 0,
        eligibleForReactivation: false,
        isTerminalCancel: true,
        reason: `lopdp_opt_out:${optCheck.matchedPhrase}`,
        detectedOptOutPhrase: optCheck.matchedPhrase,
        ...baseFields,
      };
    }
  }

  // Rechazo suave en el ÚLTIMO mensaje del cliente (ej. `wa:****9641`: "No tiene gracias") ->
  // cancela toques automáticos en curso (`CANCELLED_BY_EVENT`) sin bloquear nuevas consultas futuras.
  if (lastUserMsg) {
    const softCheck = detectSoftDecline(lastUserMsg.content);
    if (softCheck.declined) {
      return {
        conversationId: input.conversationId,
        intentStage: "OPTED_OUT_LOPDP",
        intentScore: 0,
        eligibleForReactivation: false,
        isTerminalCancel: true,
        reason: `soft_decline:${softCheck.matchedPhrase}`,
        detectedOptOutPhrase: softCheck.matchedPhrase,
        ...baseFields,
      };
    }
  }

  const hasReceiptUnderReview =
    input.comprobanteRecibido === true ||
    input.visionCategory === "PAYMENT_RECEIPT" ||
    orders.some(
      (o) =>
        o.status !== "cancelled" &&
        (o.paymentStatus === "pending_verification" || Boolean(o.receiptMediaId))
    ) ||
    userMsgs.some(
      (m) =>
        m.intentTag === "comprobante_pendiente_verificacion" ||
        /\[comprobante adjunto:/i.test(normalizePlainEs(m.content))
    );

  if (hasReceiptUnderReview) {
    return {
      conversationId: input.conversationId,
      intentStage: "PAYMENT_RECEIPT_UNDER_REVIEW",
      intentScore: 100,
      eligibleForReactivation: false,
      isTerminalCancel: true,
      reason: "payment_receipt_under_review",
      detectedOptOutPhrase: null,
      ...baseFields,
      frictionHint: "checkout_close",
    };
  }

  const hasCompletedOrActiveOrder =
    input.salesCloseStatus === "CLOSED_PAID" ||
    (typeof input.closedPaidUsd === "number" && input.closedPaidUsd > 0) ||
    orders.some(
      (o) =>
        o.status !== "cancelled" &&
        (["ready_for_dispatch", "dispatched", "completed", "pending_dispatch"].includes(o.status) ||
          o.paymentStatus === "verified")
    );

  if (hasCompletedOrActiveOrder) {
    return {
      conversationId: input.conversationId,
      intentStage: "ORDER_COMPLETED",
      intentScore: 100,
      eligibleForReactivation: false,
      isTerminalCancel: true,
      reason: "order_completed_or_active",
      detectedOptOutPhrase: null,
      ...baseFields,
      frictionHint: "checkout_close",
    };
  }

  const takeoverUntilMs = input.humanTakeoverUntil ? Date.parse(input.humanTakeoverUntil) : Number.NaN;
  const hasTakeoverTs = Number.isFinite(takeoverUntilMs);
  const takeoverActive = hasTakeoverTs && takeoverUntilMs > now.getTime();
  // Si `humanTakeoverUntil` existía y YA venció (< now), auto-libera (erradica Zombie Mute Lock)
  const needsHumanEffective = input.needsHuman === true && !(hasTakeoverTs && !takeoverActive);
  if (needsHumanEffective || takeoverActive) {
    return {
      conversationId: input.conversationId,
      intentStage: "ESCALATED_TO_HUMAN",
      intentScore: 0,
      eligibleForReactivation: false,
      isTerminalCancel: !takeoverActive,
      reason: takeoverActive ? "human_takeover_active" : "needs_human_active",
      detectedOptOutPhrase: null,
      ...baseFields,
    };
  }

  const cooldownMs = input.cooldownUntilIso ? Date.parse(input.cooldownUntilIso) : Number.NaN;
  if (Number.isFinite(cooldownMs) && cooldownMs > now.getTime()) {
    return {
      conversationId: input.conversationId,
      intentStage: "COOLDOWN_30D",
      intentScore: 0,
      eligibleForReactivation: false,
      isTerminalCancel: false,
      reason: "cooldown_30d_active",
      detectedOptOutPhrase: null,
      ...baseFields,
    };
  }

  if (isInboundVendorOrSolicitation(input.messages, input.customerPhone)) {
    return {
      conversationId: input.conversationId,
      intentStage: "COLD_BOUNCE",
      intentScore: 0,
      eligibleForReactivation: false,
      isTerminalCancel: false,
      reason: "vendor_or_foreign_solicitation",
      detectedOptOutPhrase: null,
      ...baseFields,
    };
  }

  if (userMsgs.length === 0) {
    return {
      conversationId: input.conversationId,
      intentStage: "COLD_BOUNCE",
      intentScore: 0,
      eligibleForReactivation: false,
      isTerminalCancel: false,
      reason: "no_inbound_user_messages",
      detectedOptOutPhrase: null,
      ...baseFields,
    };
  }

  const cleanedUserTurns = userMsgs.map((m, idx) =>
    idx === 0 ? stripAdPrefillNoise(m.content) : normalizePlainEs(m.content)
  );
  const cleanedJoined = cleanedUserTurns.filter(Boolean).join(" || ");
  const allUserNorm = userMsgs.map((m) => normalizePlainEs(m.content)).join(" || ");

  const lastUserOnlyAskedLocation = Boolean(lastUserMsg && isStoreLocationInquiryReact(lastUserMsg.content));
  const hasExplicitCheckoutSignal =
    !lastUserOnlyAskedLocation &&
    (input.salesStage === "cierre" ||
      input.salesStage === "pedido_confirmado" ||
      input.funnelStage === "pedido_confirmado" ||
      Boolean(input.preOrderType) ||
      input.awaitingPaymentOrder === true ||
      /\b(numero\s+de\s+cuenta|pasame\s+la\s+cuenta|dame\s+la\s+cuenta|cuenta\s+bancaria|datos\s+para\s+(?:transferir|pagar|depositar)|banco\s+pichincha|voy\s+a\s+transferir|ya\s+(?:le|te)\s+transfiero|ya\s+(?:le|te)\s+confirmo|confirmo\s+(?:el\s+)?pedido|me\s+lo\s+llevo|me\s+la\s+llevo|separamelo|separame|dejamelo\s+separado|apartamelo|apartame|paso\s+(?:hoy|manana|por\s+el\s+local|a\s+retirar|a\s+las\s+\d)|voy\s+(?:hoy|manana|para\s+alla|al\s+local)|retiro\s+en\s+(?:mostrador|local|tienda)|enviamelo|despachamelo|costo\s+de\s+envio|cuanto\s+(?:sale|cuesta|es)\s+el\s+envio)\b/.test(
        cleanedJoined
      ));

  const hasQuoteOrSku =
    verified.verifiedTotalUsd !== null ||
    (typeof input.quotedTotalUsd === "number" && input.quotedTotalUsd > 0) ||
    Boolean(input.quotedSkus && input.quotedSkus.length > 0) ||
    assistantMsgs.some(
      (m) =>
        (Array.isArray(m.skusUsed) && m.skusUsed.length > 0) ||
        (typeof m.quotedTotalUsd === "number" && m.quotedTotalUsd > 0)
    );

  const hasVisionProductSignal =
    Boolean(input.lastMediaAnalysis && input.lastMediaAnalysis.category !== "PAYMENT_RECEIPT") ||
    userMsgs.some((m) =>
      /\[analisis visual foto cliente:|\[foto de envase\/producto adjunta\]|\[adjunto whatsapp image:/i.test(
        normalizePlainEs(m.content)
      )
    );

  const hasProductOrVehicleQuery =
    hasQuoteOrSku ||
    hasVisionProductSignal ||
    Boolean(input.vehicleLabel && input.vehicleLabel.trim().length > 1) ||
    input.funnelStage === "producto_cotizado" ||
    input.funnelStage === "objecion" ||
    /\b(precio|cuanto\s+(?:vale|cuesta|sale)|a\s+como|stock|tienen|disponible|bateria|bosch|ecuador|mannol|aceite|lubricante|filtro|refrigerante|caneca|combo|kit|amper|placas|5w-?30|10w-?30|15w-?40|20w-?50|75w-?90|hilux|dmax|d-max|montero|rio|sportage|tucson|accent|aveo|sail|spark|vitara|mazda|camioneta|cotizar)\b/.test(
      allUserNorm
    );

  const onlyOutOfStock =
    !hasQuoteOrSku &&
    assistantMsgs.length > 0 &&
    assistantMsgs.every((m) => m.intentTag === "producto_sin_stock");

  if (onlyOutOfStock || (!hasExplicitCheckoutSignal && !hasProductOrVehicleQuery)) {
    return {
      conversationId: input.conversationId,
      intentStage: "COLD_BOUNCE",
      intentScore: lastUserMsg ? 12 : 0,
      eligibleForReactivation: false,
      isTerminalCancel: false,
      reason: onlyOutOfStock ? "out_of_stock_honest_decline" : "greeting_or_ambiguous_without_product",
      detectedOptOutPhrase: null,
      ...baseFields,
    };
  }

  let score = hasExplicitCheckoutSignal ? 78 : 45;
  if (verified.verifiedTotalUsd !== null) score += 10;
  else if (hasQuoteOrSku) score += 5;
  if (!verified.needsVehicleOrSpecConfirmation && input.vehicleLabel) score += 8;
  else if (input.vehicleLabel) score += 4;
  if (modality !== "unconfirmed") score += 5;
  if (hasVisionProductSignal) score += 8;
  if (userMsgs.length >= 2) score += 5;
  if (userMsgs.length >= 4) score += 3;

  if (hasExplicitCheckoutSignal) {
    const hotScore = Math.min(98, Math.max(78, score));
    return {
      conversationId: input.conversationId,
      intentStage: "HOT_CHECKOUT_STALLED",
      intentScore: hotScore,
      eligibleForReactivation: true,
      isTerminalCancel: false,
      reason: "checkout_transfer_or_pickup_stalled",
      detectedOptOutPhrase: null,
      ...baseFields,
      frictionHint: "checkout_close",
    };
  }

  const warmScore = Math.min(74, Math.max(42, score));
  return {
    conversationId: input.conversationId,
    intentStage: "WARM_PRODUCT_INTEREST",
    intentScore: warmScore,
    eligibleForReactivation: true,
    isTerminalCancel: false,
    reason: hasVisionProductSignal ? "multimodal_vision_product_interest" : "quoted_or_queried_product_stalled",
    detectedOptOutPhrase: null,
    ...baseFields,
  };
}

export function formatFirstName(rawName: string | null | undefined): string {
  const clean = String(rawName || "")
    .normalize("NFC")
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return "";
  const first = clean.split(" ")[0];
  if (!first || first.length < 2 || /^(cliente|whatsapp|usuario|hola|buenos|buenas)$/i.test(first)) {
    return "";
  }
  const chars = Array.from(first);
  return chars[0].toLocaleUpperCase("es-EC") + chars.slice(1).join("").toLocaleLowerCase("es-EC");
}

/**
 * Redacta Toque 1 (`T + 60 min`, `< 24h`):
 * - Solo imprime precio si `classification.verifiedTotalUsd` superó la compuerta de integridad SKU-Precio.
 * - Si falta año/motor o hay ambigüedad (`wa:****8416`, `wa:****4406`, `wa:****4424`), omite el precio
 *   y entrega botones contextuales (`🚗 Indicar año/motor`, `🚚 Consultar envío`, `💬 Hablar con asesor`).
 */
export function buildTouch1InteractivePayload(params: {
  customerPhone: string;
  customerName: string | null;
  city: string | null;
  vehicleLabel: string | null;
  quotedTotalUsd?: number | null;
  scheduledForUtc?: Date;
  classification: ConversationClassificationResult;
}): { previewBody: string; waPayload: Record<string, unknown> } {
  const to = params.customerPhone.replace(/\D/g, "");
  const firstName = formatFirstName(params.customerName);
  const greet = firstName ? `Hola ${firstName}` : "Hola";

  const safePrice = params.classification.verifiedTotalUsd;
  const priceBit =
    typeof safePrice === "number" && safePrice > 0 ? ` ($${safePrice.toFixed(2)} c/IVA)` : "";

  const useQualificationButtons =
    params.classification.intentStage !== "HOT_CHECKOUT_STALLED" &&
    (params.classification.needsVehicleOrSpecConfirmation || safePrice === null);

  let resolutionLine = "";
  if (params.classification.intentStage === "HOT_CHECKOUT_STALLED") {
    if (params.classification.inferredModality === "pedernales_local") {
      resolutionLine =
        `Te dejé separado a mano ${params.classification.productFocusLabel}${priceBit} en nuestro mostrador de Vía al Carmen (frente a la gasolinera), con instalación y chequeo sin costo.`;
    } else {
      const dest = params.city?.trim() ? ` a ${params.city.trim()}` : " a tu ciudad";
      resolutionLine =
        `Dejé lista tu orden de ${params.classification.productFocusLabel}${priceBit}. Despachamos desde nuestra bodega matriz en Pedernales${dest} con envío asegurado, foto de guía y factura SRI.`;
    }
  } else if (useQualificationButtons) {
    const missingDetail = params.vehicleLabel
      ? "el cilindraje/motor exacto y ciudad de entrega"
      : "marca, modelo, año/motor y ciudad de entrega";
    resolutionLine =
      `Quedé atento a tu consulta sobre ${params.classification.productFocusLabel}. ` +
      `Si me confirmas ${missingDetail}, te doy el valor exacto verificado por manual en bodega (con envío gratis desde $35 y factura SRI).`;
  } else if (params.classification.frictionHint === "battery_trade_in_or_install") {
    resolutionLine =
      params.classification.inferredModality === "pedernales_local"
        ? `Quedé atento por ${params.classification.productFocusLabel}${priceBit}. Recuerda que en Pedernales incluye chequeo de alternador e instalación gratis (y recibimos tu batería usada en parte de pago).`
        : `Quedé atento por ${params.classification.productFocusLabel}${priceBit}. Todas nuestras baterías son lote fresco de fábrica con garantía nacional, factura SRI y envío gratis asegurado.`;
  } else {
    resolutionLine =
      params.classification.inferredModality === "pedernales_local"
        ? `Te dejé anotado ${params.classification.productFocusLabel}${priceBit} en bodega de Pedernales (Vía al Carmen) por si deseas retirarlo o pedir envío local sin costo.`
        : `Te dejé guardada la cotización de ${params.classification.productFocusLabel}${priceBit} con envío gratis a domicilio/oficina y factura electrónica SRI.`;
  }

  const rawBody = `${greet}, soy Milo de LíderPro 👋 ${resolutionLine}\n\n¿Cómo te queda más cómodo avanzar?`;
  const bodyText = applyCleanSpanishGrammar(rawBody);

  // Todos los títulos cumplen estrictamente <= 20 UTF-16 code units de Meta WhatsApp Cloud API
  const buttons = useQualificationButtons
    ? [
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_CONFIRM_VEHICLE,
            title: "🚗 Indicar año/motor", // 20 UTF-16 code units exactos
          },
        },
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_SHIPPING_INFO,
            title: "🚚 Consultar envío", // 18 UTF-16 code units
          },
        },
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_TALK_ADVISOR,
            title: "💬 Hablar con asesor", // 20 UTF-16 code units exactos
          },
        },
      ]
    : [
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_RESERVE,
            title: "✅ Separar pedido",
          },
        },
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_DELIVERY,
            title: "🚚 Envío / Retiro",
          },
        },
        {
          type: "reply",
          reply: {
            id: REACTIVATION_BUTTON_IDS.T1_QUESTION,
            title: "💬 Tengo una duda",
          },
        },
      ];

  return {
    previewBody: bodyText,
    waPayload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: bodyText },
        footer: { text: "LíderPro Pedernales · Stock verificado" },
        action: { buttons },
      },
    },
  };
}

/**
 * Regla dura anti-spam `T1 -> T2` (`MIN_GAP >= 6h`):
 * - T2 únicamente puede despacharse si transcurrieron `>= 6 horas` reales desde el
 *   `dispatched_at_utc` (o `scheduled_for_utc`) de T1.
 * - Si `last_inbound + 23h 40m` (`windowDeadlineIso`) vence antes de cumplir las 6 horas
 *   (o si el aplazamiento cae en Quiet Hours `20:30–08:30` EC y el siguiente día supera el deadline),
 *   transiciona T2 a `CANCELLED_BY_EVENT` con `reason: "min_gap_6h_window_conflict"`.
 */
export function evaluateTouch2MinGapFromTouch1(params: {
  touch1AnchorIso: string | null | undefined;
  touch2ScheduledForIso?: string | null;
  windowDeadlineIso: string;
  now: Date;
}): {
  action: "OK" | "DEFER_MIN_GAP_6H" | "CANCEL_BY_EVENT";
  reason: string;
  nextScheduledForUtc?: string;
} {
  const t1Ms = params.touch1AnchorIso ? Date.parse(params.touch1AnchorIso) : Number.NaN;
  const deadlineMs = Date.parse(params.windowDeadlineIso);
  if (!Number.isFinite(t1Ms) || !Number.isFinite(deadlineMs)) {
    return { action: "OK", reason: "no_touch1_anchor_present" };
  }

  const minAllowedMs = t1Ms + MIN_TOUCH1_TO_TOUCH2_GAP_MS;
  let candidateDate = new Date(minAllowedMs + 60_000); // +1 min de margen sobre la marca exacta de 6h

  if (isGuayaquilQuietHours(candidateDate)) {
    const ec = getGuayaquilTimeParts(candidateDate);
    const dayOffset = ec.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
    candidateDate = makeGuayaquilDateUtc(ec.year, ec.month, ec.day + dayOffset, 8, 35);
  }

  // Conflicto de ventana: la ventana gratuita <23h40m vence antes de completar el gap mínimo de 6h
  if (minAllowedMs > deadlineMs || candidateDate.getTime() > deadlineMs) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "min_gap_6h_window_conflict",
    };
  }

  const schedMs = params.touch2ScheduledForIso ? Date.parse(params.touch2ScheduledForIso) : Number.NaN;
  const hasExplicitSchedule = Number.isFinite(schedMs);
  const scheduledTooEarly = hasExplicitSchedule && schedMs < minAllowedMs;
  const nowTooEarlyAtSend = !hasExplicitSchedule && params.now.getTime() < minAllowedMs;

  if (nowTooEarlyAtSend || scheduledTooEarly) {
    return {
      action: "DEFER_MIN_GAP_6H",
      reason: "min_gap_6h_from_touch1",
      nextScheduledForUtc: candidateDate.toISOString(),
    };
  }

  return { action: "OK", reason: "min_gap_6h_satisfied" };
}

/**
 * Redacta Toque 2 (`T + 20h` o adelantado `19:30–20:15` EC, `< 23h 40m`):
 * - Saludo dinámico según hora programada en `America/Guayaquil` (`buen día` <12h, `buenas tardes` >=12h).
 * - Contracción gramatical española limpia (`"del"` en vez de `"de el"`).
 * - Si `classification.verifiedTotalUsd == null` (sin SKU/precio verificado), JAMÁS dice
 *   "mantener reservado el stock": usa cierre consultivo breve pidiendo año/motor con botón `🚗 Indicar año/motor`.
 */
export function buildTouch2InteractivePayload(params: {
  customerPhone: string;
  customerName: string | null;
  city?: string | null;
  vehicleLabel?: string | null;
  quotedTotalUsd?: number | null;
  scheduledForUtc?: Date;
  classification: ConversationClassificationResult;
}): { previewBody: string; waPayload: Record<string, unknown> } {
  const to = params.customerPhone.replace(/\D/g, "");
  const firstName = formatFirstName(params.customerName);
  const periodGreeting = buildGuayaquilDayPeriodGreeting(params.scheduledForUtc ?? new Date());
  const greet = firstName ? `${firstName}, ${periodGreeting}` : `Hola, ${periodGreeting}`;

  const safePrice = params.classification.verifiedTotalUsd;
  const hasVerifiedQuote =
    typeof safePrice === "number" &&
    Number.isFinite(safePrice) &&
    safePrice > 0 &&
    !params.classification.needsVehicleOrSpecConfirmation;

  if (!hasVerifiedQuote) {
    const cleanVeh = (params.vehicleLabel || "").trim();
    const cleanCity = (params.city || "").trim();
    const isPedCity = cleanCity.toLowerCase() === "pedernales";
    const specAsk = cleanVeh
      ? cleanCity
        ? `Si todavía deseas cotizar exacto tu ${cleanVeh} para ${cleanCity}, indícame el cilindraje/motor para confirmarte el valor verificado por manual.`
        : `Si todavía deseas cotizar exacto tu ${cleanVeh}, indícame el cilindraje/motor y tu ciudad para confirmarte el valor verificado por manual.`
      : cleanCity
      ? isPedCity
        ? `Si todavía necesitas la cotización exacta en Pedernales, indícame la marca, modelo y año de tu vehículo (o foto de tu batería) para confirmarte el valor por manual.`
        : `Si todavía necesitas la cotización exacta con envío gratis a ${cleanCity}, indícame la marca, modelo y año de tu vehículo (o foto de tu batería) para confirmarte el valor por manual.`
      : `Si todavía necesitas la cotización exacta, indícame la marca, modelo, año/motor de tu vehículo y tu ciudad para confirmarte el valor por manual.`;
    const rawConsultBody =
      `${greet} 👋 Te escribo rapidito sin compromiso desde LíderPro por tu consulta sobre ` +
      `${params.classification.productFocusLabel}. ${specAsk}`;
    const bodyText = applyCleanSpanishGrammar(rawConsultBody);

    const buttons = [
      {
        type: "reply",
        reply: {
          id: REACTIVATION_BUTTON_IDS.T1_CONFIRM_VEHICLE,
          title: "🚗 Indicar año/motor", // 20 UTF-16 code units exactos
        },
      },
      {
        type: "reply",
        reply: {
          id: REACTIVATION_BUTTON_IDS.T1_TALK_ADVISOR,
          title: "💬 Hablar con asesor", // 20 UTF-16 code units exactos
        },
      },
      {
        type: "reply",
        reply: {
          id: REACTIVATION_BUTTON_IDS.T2_RELEASE_NOW,
          title: "⏳ Liberar por ahora",
        },
      },
    ];

    return {
      previewBody: bodyText,
      waPayload: {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text: bodyText },
          footer: { text: "Cero presión · Responde en 1 toque" },
          action: { buttons },
        },
      },
    };
  }

  const priceBit = ` ($${safePrice.toFixed(2)} c/IVA)`;
  const rawBody =
    `${greet} 👋 Te escribo rapidito sin compromiso desde LíderPro: aún tengo apuntada la disponibilidad de ` +
    `${params.classification.productFocusLabel}${priceBit}. ` +
    `¿Deseas que te mantenga reservado el stock en bodega o lo liberamos por ahora?`;
  const bodyText = applyCleanSpanishGrammar(rawBody);

  const buttons = [
    {
      type: "reply",
      reply: {
        id: REACTIVATION_BUTTON_IDS.T2_KEEP_HOLD,
        title: "✅ Mantener reserva",
      },
    },
    {
      type: "reply",
      reply: {
        id: REACTIVATION_BUTTON_IDS.T2_RELEASE_NOW,
        title: "⏳ Liberar por ahora",
      },
    },
    {
      type: "reply",
      reply: {
        id: REACTIVATION_BUTTON_IDS.T2_QUESTION,
        title: "💬 Consultar algo",
      },
    },
  ];

  return {
    previewBody: bodyText,
    waPayload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "interactive",
      interactive: {
        type: "button",
        body: { text: bodyText },
        footer: { text: "Cero presión · Responde en 1 toque" },
        action: { buttons },
      },
    },
  };
}

/**
 * Sanitiza un parámetro de texto para WhatsApp Cloud API Templates:
 * - Prohíbe saltos de línea `\r`/`\n`, tabuladores `\t` y >=4 espacios consecutivos (evita error `#132018`).
 * - Garantiza cadena no vacía (evita error `#132000`).
 */
export function sanitizeMetaTemplateTextParam(raw: string, fallback: string, maxLen = 110): string {
  const clean = applyCleanSpanishGrammar(String(raw || "").replace(/[\r\n\t]+/g, " "))
    .replace(/\s{2,}/g, " ")
    .trim();
  const safe = clean || fallback;
  return safe.slice(0, maxLen).trim() || fallback;
}

export interface MetaTemplateComponentSchema {
  type: "HEADER" | "BODY" | "FOOTER" | "BUTTONS" | string;
  format?: string;
  text?: string;
  buttons?: Array<{ type: string; text?: string; url?: string }>;
}

/**
 * Valida determinísticamente un payload `type: "template"` contra el esquema real devuelto por
 * `GET /{template_id}?fields=status,category,components` para prevenir error `#132000`.
 */
export function validateTemplatePayloadAgainstMetaSchema(
  waPayload: Record<string, unknown>,
  schemaComponents: MetaTemplateComponentSchema[]
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  const tpl = waPayload?.template as
    | {
        name?: string;
        language?: { code?: string };
        components?: Array<{
          type?: string;
          sub_type?: string;
          index?: string;
          parameters?: Array<{ type?: string; text?: string; payload?: string }>;
        }>;
      }
    | undefined;

  if (!tpl || waPayload?.type !== "template") {
    return { ok: false, errors: ["missing_template_object"] };
  }
  const sentComponents = Array.isArray(tpl.components) ? tpl.components : [];

  const headerSpec = schemaComponents.find((c) => c.type === "HEADER");
  const headerVars = headerSpec?.text ? (headerSpec.text.match(/\{\{\d+\}\}/g) || []).length : 0;
  const sentHeaders = sentComponents.filter((c) => c.type === "header");
  if (headerVars === 0 && sentHeaders.length > 0) {
    errors.push(`header_expects_0_vars_but_sent_${sentHeaders.length}`);
  } else if (headerVars > 0) {
    const sentHeaderParams = sentHeaders[0]?.parameters?.length ?? 0;
    if (sentHeaderParams !== headerVars) {
      errors.push(`header_expects_${headerVars}_params_but_sent_${sentHeaderParams}`);
    }
  }

  const bodySpec = schemaComponents.find((c) => c.type === "BODY");
  const bodyVars = bodySpec?.text ? (bodySpec.text.match(/\{\{\d+\}\}/g) || []).length : 0;
  const sentBodies = sentComponents.filter((c) => c.type === "body");
  if (bodyVars === 0 && sentBodies.length > 0) {
    errors.push("body_expects_0_vars_but_body_component_sent");
  } else if (bodyVars > 0) {
    if (sentBodies.length !== 1) {
      errors.push(`body_expects_1_component_got_${sentBodies.length}`);
    } else {
      const params = sentBodies[0].parameters || [];
      if (params.length !== bodyVars) {
        errors.push(`body_expects_${bodyVars}_params_got_${params.length}`);
      }
      for (let i = 0; i < params.length; i++) {
        const p = params[i];
        const txt = String(p?.text ?? "");
        if (p?.type !== "text" || !txt.trim()) {
          errors.push(`body_param_${i + 1}_empty_or_non_text`);
        }
        if (/[\r\n\t]|\s{4,}/.test(txt)) {
          errors.push(`body_param_${i + 1}_forbidden_whitespace`);
        }
      }
    }
  }

  const buttonsSpec = schemaComponents.find((c) => c.type === "BUTTONS");
  const qrSpecs = (buttonsSpec?.buttons || []).filter((b) => b.type === "QUICK_REPLY");
  const sentQrButtons = sentComponents.filter((c) => c.type === "button" && c.sub_type === "quick_reply");
  if (sentQrButtons.length > qrSpecs.length) {
    errors.push(`buttons_sent_${sentQrButtons.length}_exceeds_schema_${qrSpecs.length}`);
  }
  for (const btn of sentQrButtons) {
    const idxNum = Number(btn.index);
    if (!Number.isInteger(idxNum) || idxNum < 0 || idxNum >= qrSpecs.length) {
      errors.push(`button_invalid_index_${String(btn.index)}`);
    }
    const p = btn.parameters?.[0];
    if (!p || p.type !== "payload" || !String(p.payload || "").trim()) {
      errors.push(`button_index_${String(btn.index)}_missing_payload`);
    }
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Construye payload `type: "template"` estrictamente alineado al esquema aprobado de
 * `milo_seguimiento_cotizacion_v1` (WABA ID `1705632021012242`, `UTILITY`, `es`):
 * - HEADER estático (0 variables -> se omite componente `header`).
 * - BODY con 2 variables `{{1}}` (nombre) y `{{2}}` (producto tras `"sobre tu consulta de {{2}}"`).
 * - FOOTER estático (0 variables -> se omite componente `footer`).
 * - BUTTONS: 2 `quick_reply` en índices `"0"` (`Retomar cotización`) y `"1"` (`No gracias`).
 */
export function buildApprovedTemplatePayload(params: {
  customerPhone: string;
  customerName: string | null;
  touchStep: 3 | 4;
  templateName: string | null;
  quotedTotalUsd?: number | null;
  classification: ConversationClassificationResult;
}): { previewBody: string; waPayload: Record<string, unknown>; sanitizedTemplateName: string | null } {
  const to = params.customerPhone.replace(/\D/g, "");
  const rawTpl = (params.templateName || "").trim();
  const sanitizedTemplateName =
    rawTpl && !INTERNAL_STAFF_TEMPLATES_BLOCKLIST.has(rawTpl.toLowerCase()) ? rawTpl : null;

  const firstName = sanitizeMetaTemplateTextParam(formatFirstName(params.customerName), "amigo/a", 40);
  const safePrice = params.classification.verifiedTotalUsd;
  const priceBit =
    typeof safePrice === "number" && safePrice > 0 ? ` ($${safePrice.toFixed(2)} c/IVA)` : "";
  // Alinea gramática tras `"sobre tu consulta de {{2}}"`: evita `"de el Combo"`, `"de tu cotización"` o `"para tu 2001"`.
  const normalizedFocus = applyCleanSpanishGrammar(params.classification.productFocusLabel)
    .replace(/\bpara\s+tu\s+(\d{4})\b/i, "para tu vehículo $1")
    .replace(/^el\s+/i, "")
    .replace(/^tu\s+cotizaci[oó]n\s+de\s+/i, "")
    .replace(/^tu\s+/i, "");
  const itemParam = sanitizeMetaTemplateTextParam(
    `${normalizedFocus}${priceBit}`,
    "repuestos y lubricantes",
    110
  );

  const rawPreview =
    params.touchStep === 3
      ? `[TEMPLATE ${sanitizedTemplateName || "PENDIENTE_APROBACION_META"}] Hola ${firstName}, te escribimos de LíderPro Pedernales sobre tu consulta de ${itemParam}. Aún mantenemos registrada tu solicitud en bodega con facturación electrónica SRI. Indícanos con un botón si deseas retomar la atención o cerrar esta consulta.`
      : `[TEMPLATE DÍA 7 -> COOLDOWN_30D ${sanitizedTemplateName || "PENDIENTE_APROBACION_META"}] Hola ${firstName}, te escribimos de LíderPro Pedernales sobre tu consulta de ${itemParam}. Aún mantenemos registrada tu solicitud en bodega con facturación electrónica SRI. Indícanos con un botón si deseas retomar la atención o cerrar esta consulta.`;
  const previewBody = applyCleanSpanishGrammar(rawPreview);

  return {
    previewBody,
    sanitizedTemplateName,
    waPayload: {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: {
        name: sanitizedTemplateName || "milo_seguimiento_cotizacion_v1",
        language: { code: "es" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: firstName },
              { type: "text", text: itemParam },
            ],
          },
          {
            type: "button",
            sub_type: "quick_reply",
            index: "0",
            parameters: [{ type: "payload", payload: REACTIVATION_BUTTON_IDS.TPL_REOPEN_CART }],
          },
          {
            type: "button",
            sub_type: "quick_reply",
            index: "1",
            parameters: [{ type: "payload", payload: REACTIVATION_BUTTON_IDS.TPL_OPT_OUT }],
          },
        ],
      },
    },
  };
}

export function buildProgressiveReactivationPlan(params: {
  input: ConversationClassificationInput;
  classification: ConversationClassificationResult;
  env?: NodeJS.ProcessEnv;
  now?: Date;
  dispatchedCountLast24h?: number;
  lastDispatchedAtIso?: string | null;
  existingTouch1AnchorIso?: string | null;
}): PlannedReactivationTouch[] {
  const { input, classification } = params;
  const dispatchedLast24h = Math.max(0, Number(params.dispatchedCountLast24h || 0));
  if (
    !classification.eligibleForReactivation ||
    (classification.intentStage !== "WARM_PRODUCT_INTEREST" &&
      classification.intentStage !== "HOT_CHECKOUT_STALLED")
  ) {
    return [];
  }
  // Tope duro anti-ping-pong: máx 2 reactivaciones automáticas enviadas por ventana rodante de 24h
  if (dispatchedLast24h >= MAX_AUTO_REACTIVATIONS_PER_24H) {
    return [];
  }

  const env = params.env ?? process.env;
  const now = params.now ?? input.now ?? new Date();
  const lastInboundAt = new Date(input.lastInboundAtIso);
  if (!Number.isFinite(lastInboundAt.getTime())) {
    return [];
  }

  const activeStage: ActiveReactivationStage = classification.intentStage;
  const elapsedMs = now.getTime() - lastInboundAt.getTime();
  const insideSafeFreeWindow = elapsedMs <= MAX_SAFE_FREE_WINDOW_MS;

  const tplDay3 = (env.MILO_REACTIVATION_TEMPLATE_NAME || "").trim() || null;
  const tplDay7 = (env.MILO_REACTIVATION_DAY7_TEMPLATE_NAME || tplDay3 || "").trim() || null;

  const contextSnapshot: PlannedReactivationTouch["contextSnapshot"] = {
    city: input.city ?? null,
    vehicleLabel: input.vehicleLabel ?? null,
    productFocusLabel: classification.productFocusLabel,
    quotedTotalUsd: classification.verifiedTotalUsd,
    quotedSkus: classification.verifiedSkus.slice(0, 6),
    needsVehicleOrSpecConfirmation: classification.needsVehicleOrSpecConfirmation,
    priceOmittedReason: classification.priceOmittedReason,
    modality: classification.inferredModality,
    hasVisionContext: Boolean(input.lastMediaAnalysis),
  };

  const touches: PlannedReactivationTouch[] = [];

  if (insideSafeFreeWindow) {
    const t1Sched = computeTouch1ScheduleUtc(lastInboundAt, input.conversationId);
    const t2Sched = computeTouch2ScheduleUtc(lastInboundAt, input.conversationId);

    // Regla dura anti-ping-pong: si la sesión ya tuvo >= 1 toque DISPATCHED en últimas 24h,
    // PROHIBIDO volver a encolar touch_step = 1 (ni repetir "Hola..., soy Milo de LíderPro").
    let plannedT1Iso: string | null = null;
    if (
      dispatchedLast24h === 0 &&
      elapsedMs < 14 * 3600_000 &&
      t1Sched.scheduledFor.getTime() < t2Sched.scheduledFor.getTime() - 90 * 60_000
    ) {
      plannedT1Iso = t1Sched.scheduledFor.toISOString();
      const t1Msg = buildTouch1InteractivePayload({
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        city: input.city ?? null,
        vehicleLabel: input.vehicleLabel ?? null,
        scheduledForUtc: t1Sched.scheduledFor,
        classification,
      });
      touches.push({
        conversationId: input.conversationId,
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        touchStep: 1,
        intentStage: activeStage,
        intentScore: classification.intentScore,
        payloadType: "interactive",
        templateName: null,
        previewBody: t1Msg.previewBody,
        waPayload: t1Msg.waPayload,
        lastInboundAtUtc: lastInboundAt.toISOString(),
        scheduledForUtc: plannedT1Iso,
        windowDeadlineUtc: t1Sched.windowDeadline.toISOString(),
        cooldownUntilUtc: null,
        advancedFromQuietHours: t1Sched.adjustedForQuietHours,
        contextSnapshot,
      });
    }

    let effectiveT2Date =
      t2Sched.scheduledFor.getTime() < now.getTime() && !isGuayaquilQuietHours(now)
        ? now
        : t2Sched.scheduledFor;

    let includeT2 = effectiveT2Date.getTime() <= t2Sched.windowDeadline.getTime();
    const anchorCandidatesMs = [
      plannedT1Iso ? Date.parse(plannedT1Iso) : Number.NaN,
      params.existingTouch1AnchorIso ? Date.parse(params.existingTouch1AnchorIso) : Number.NaN,
      params.lastDispatchedAtIso ? Date.parse(params.lastDispatchedAtIso) : Number.NaN,
      dispatchedLast24h >= 1 ? lastInboundAt.getTime() : Number.NaN,
    ].filter((ms) => Number.isFinite(ms));
    const maxCooldownAnchorIso =
      anchorCandidatesMs.length > 0 ? new Date(Math.max(...anchorCandidatesMs)).toISOString() : null;

    if (includeT2 && maxCooldownAnchorIso) {
      const gapCheck = evaluateTouch2MinGapFromTouch1({
        touch1AnchorIso: maxCooldownAnchorIso,
        touch2ScheduledForIso: effectiveT2Date.toISOString(),
        windowDeadlineIso: t2Sched.windowDeadline.toISOString(),
        now,
      });
      if (gapCheck.action === "CANCEL_BY_EVENT") {
        includeT2 = false;
      } else if (gapCheck.action === "DEFER_MIN_GAP_6H" && gapCheck.nextScheduledForUtc) {
        effectiveT2Date = new Date(gapCheck.nextScheduledForUtc);
      }
    }

    if (includeT2 && effectiveT2Date.getTime() <= t2Sched.windowDeadline.getTime()) {
      const t2Msg = buildTouch2InteractivePayload({
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        city: input.city ?? null,
        vehicleLabel: input.vehicleLabel ?? null,
        scheduledForUtc: effectiveT2Date,
        classification,
      });
      touches.push({
        conversationId: input.conversationId,
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        touchStep: 2,
        intentStage: activeStage,
        intentScore: classification.intentScore,
        payloadType: "interactive",
        templateName: null,
        previewBody: t2Msg.previewBody,
        waPayload: t2Msg.waPayload,
        lastInboundAtUtc: lastInboundAt.toISOString(),
        scheduledForUtc: effectiveT2Date.toISOString(),
        windowDeadlineUtc: t2Sched.windowDeadline.toISOString(),
        cooldownUntilUtc: null,
        advancedFromQuietHours: t2Sched.advancedFromQuietHours,
        contextSnapshot,
      });
    }
  }

  const qualifiesForTemplateFollowup =
    (activeStage === "HOT_CHECKOUT_STALLED" || classification.intentScore >= MIN_SCORE_FOR_PAID_TEMPLATE) &&
    elapsedMs <= 14 * 24 * 3600_000;

  if (qualifiesForTemplateFollowup) {
    const windowDeadlineIso = new Date(lastInboundAt.getTime() + MAX_SAFE_FREE_WINDOW_MS).toISOString();

    if (elapsedMs < 6.2 * 24 * 3600_000) {
      const t3Sched = computeTemplateTouchScheduleUtc(lastInboundAt, TOUCH_3_OFFSET_HOURS, input.conversationId, "t3");
      const t3Msg = buildApprovedTemplatePayload({
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        touchStep: 3,
        templateName: tplDay3,
        classification,
      });
      touches.push({
        conversationId: input.conversationId,
        customerPhone: input.customerPhone,
        customerName: input.customerName ?? null,
        touchStep: 3,
        intentStage: activeStage,
        intentScore: classification.intentScore,
        payloadType: "template",
        templateName: t3Msg.sanitizedTemplateName,
        previewBody: t3Msg.previewBody,
        waPayload: t3Msg.waPayload,
        lastInboundAtUtc: lastInboundAt.toISOString(),
        scheduledForUtc: t3Sched.scheduledFor.toISOString(),
        windowDeadlineUtc: windowDeadlineIso,
        cooldownUntilUtc: null,
        advancedFromQuietHours: t3Sched.adjustedForQuietHours,
        contextSnapshot,
      });
    }

    const t4Sched = computeTemplateTouchScheduleUtc(lastInboundAt, TOUCH_4_OFFSET_HOURS, input.conversationId, "t4");
    const cooldownBase = Math.max(t4Sched.scheduledFor.getTime(), now.getTime());
    const cooldownUntilIso = new Date(cooldownBase + COOLDOWN_DAYS_AFTER_TOUCH_4 * 24 * 3600_000).toISOString();
    const t4Msg = buildApprovedTemplatePayload({
      customerPhone: input.customerPhone,
      customerName: input.customerName ?? null,
      touchStep: 4,
      templateName: tplDay7,
      classification,
    });
    touches.push({
      conversationId: input.conversationId,
      customerPhone: input.customerPhone,
      customerName: input.customerName ?? null,
      touchStep: 4,
      intentStage: activeStage,
      intentScore: classification.intentScore,
      payloadType: "template",
      templateName: t4Msg.sanitizedTemplateName,
      previewBody: t4Msg.previewBody,
      waPayload: t4Msg.waPayload,
      lastInboundAtUtc: lastInboundAt.toISOString(),
      scheduledForUtc: t4Sched.scheduledFor.toISOString(),
      windowDeadlineUtc: windowDeadlineIso,
      cooldownUntilUtc: cooldownUntilIso,
      advancedFromQuietHours: t4Sched.adjustedForQuietHours,
      contextSnapshot,
    });
  }

  return touches;
}

export function verifyTouchImmediatelyBeforeSend(
  input: PreSendVerificationInput
): PreSendVerificationVerdict {
  const { now, classificationNow } = input;

  if (classificationNow.isTerminalCancel || !classificationNow.eligibleForReactivation) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: `terminal_state:${classificationNow.intentStage}:${classificationNow.reason}`,
    };
  }

  const queuedInMs = Date.parse(input.queuedLastInboundAtIso);
  const currentCustInMs = input.currentCustomerLastInboundAtIso
    ? Date.parse(input.currentCustomerLastInboundAtIso)
    : Number.NaN;
  const latestMsgInMs = input.latestUserMessageAtIso
    ? Date.parse(input.latestUserMessageAtIso)
    : Number.NaN;

  if (
    (Number.isFinite(currentCustInMs) && Number.isFinite(queuedInMs) && currentCustInMs > queuedInMs + 1000) ||
    (Number.isFinite(latestMsgInMs) && Number.isFinite(queuedInMs) && latestMsgInMs > queuedInMs + 1000)
  ) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "client_replied_since_enqueued",
    };
  }

  if (input.latestUserMessageText && detectLopdpOptOut(input.latestUserMessageText).optedOut) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "client_opted_out_lopdp",
    };
  }
  if (input.latestUserMessageText && detectSoftDecline(input.latestUserMessageText).declined) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "client_soft_declined",
    };
  }

  if (!input.liveDispatchEnabled) {
    return {
      action: "KEEP_SHADOW_PREVIEW",
      reason: "reactivation_live_dispatch_disabled_shadow_preview",
    };
  }

  if (isGuayaquilQuietHours(now)) {
    const ec = getGuayaquilTimeParts(now);
    const dayOffset = ec.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
    const nextMorning = makeGuayaquilDateUtc(ec.year, ec.month, ec.day + dayOffset, 8, 35);
    if (
      input.payloadType === "interactive" &&
      Number.isFinite(queuedInMs) &&
      nextMorning.getTime() - queuedInMs > MAX_SAFE_FREE_WINDOW_MS
    ) {
      return {
        action: "EXPIRE_FREE_WINDOW",
        reason: "quiet_hours_exceeds_23h40m_free_window",
      };
    }
    return {
      action: "DEFER_QUIET_HOURS",
      reason: "guayaquil_quiet_hours_2030_0830",
      nextScheduledForUtc: nextMorning.toISOString(),
    };
  }

  const dispatchedLast24h = Math.max(0, Number(input.dispatchedCountLast24h || 0));
  if (dispatchedLast24h >= MAX_AUTO_REACTIVATIONS_PER_24H) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "rolling_24h_cap_2_reached",
    };
  }
  if (input.touchStep === 1 && dispatchedLast24h >= 1) {
    return {
      action: "CANCEL_BY_EVENT",
      reason: "t1_blocked_already_dispatched_24h",
    };
  }

  const anchorMs = Number.isFinite(currentCustInMs) ? currentCustInMs : queuedInMs;
  const elapsedMs = Number.isFinite(anchorMs) ? now.getTime() - anchorMs : Number.POSITIVE_INFINITY;

  if (input.touchStep === 1 || input.touchStep === 2 || input.payloadType === "interactive") {
    if (elapsedMs > MAX_SAFE_FREE_WINDOW_MS) {
      return {
        action: "EXPIRE_FREE_WINDOW",
        reason: "outside_23h40m_free_window_anti_131047",
      };
    }
    if (input.touchStep === 2) {
      const anchorCandidates = [
        input.touch1SentOrScheduledAtIso ? Date.parse(input.touch1SentOrScheduledAtIso) : Number.NaN,
        input.lastDispatchedAtIso ? Date.parse(input.lastDispatchedAtIso) : Number.NaN,
        dispatchedLast24h >= 1 && Number.isFinite(anchorMs) ? anchorMs : Number.NaN,
      ].filter((ms) => Number.isFinite(ms));

      if (anchorCandidates.length > 0) {
        const strictCooldownAnchorIso = new Date(Math.max(...anchorCandidates)).toISOString();
        const deadlineIso =
          input.windowDeadlineIso ||
          (Number.isFinite(anchorMs)
            ? new Date(anchorMs + MAX_SAFE_FREE_WINDOW_MS).toISOString()
            : new Date(now.getTime() + 60_000).toISOString());
        const gapCheck = evaluateTouch2MinGapFromTouch1({
          touch1AnchorIso: strictCooldownAnchorIso,
          windowDeadlineIso: deadlineIso,
          now,
        });
        if (gapCheck.action === "CANCEL_BY_EVENT") {
          return {
            action: "CANCEL_BY_EVENT",
            reason: "min_gap_6h_window_conflict",
          };
        }
        if (gapCheck.action === "DEFER_MIN_GAP_6H") {
          return {
            action: "DEFER_MIN_GAP_6H",
            reason: gapCheck.reason,
            nextScheduledForUtc: gapCheck.nextScheduledForUtc,
          };
        }
      }
    }
    return {
      action: "DISPATCH_LIVE",
      reason: "verified_free_window_interactive",
    };
  }

  const tplClean = (input.templateName || "").trim();
  if (
    !tplClean ||
    INTERNAL_STAFF_TEMPLATES_BLOCKLIST.has(tplClean.toLowerCase()) ||
    !input.templateApprovedInWaba
  ) {
    return {
      action: "SKIP_NO_APPROVED_TEMPLATE",
      reason: "outside_24h_requires_approved_customer_meta_template",
    };
  }

  // Regla dura T4: bloquea `touch_step = 4` hasta que `touch_step = 3` cumpla `DISPATCHED` + `>= 96h` sin respuesta
  if (input.touchStep === 4) {
    const t3SentMs = input.touch3DispatchedAtIso ? Date.parse(input.touch3DispatchedAtIso) : Number.NaN;
    if (input.touch3Status !== "DISPATCHED" || !Number.isFinite(t3SentMs)) {
      const ec = getGuayaquilTimeParts(now);
      const tomorrowMorning = makeGuayaquilDateUtc(ec.year, ec.month, ec.day + 1, 9, 15);
      return {
        action: "DEFER_TOUCH4_PREREQUISITE",
        reason: "touch4_requires_touch3_dispatched_plus_96h",
        nextScheduledForUtc: tomorrowMorning.toISOString(),
      };
    }
    const elapsedSinceT3 = now.getTime() - t3SentMs;
    if (elapsedSinceT3 < MIN_TOUCH3_TO_TOUCH4_GAP_MS) {
      let minT4Date = new Date(t3SentMs + MIN_TOUCH3_TO_TOUCH4_GAP_MS);
      if (isGuayaquilQuietHours(minT4Date)) {
        const ecMin = getGuayaquilTimeParts(minT4Date);
        const dayOffset = ecMin.minutesOfDay >= EC_DAYTIME_END_MINUTES ? 1 : 0;
        minT4Date = makeGuayaquilDateUtc(ecMin.year, ecMin.month, ecMin.day + dayOffset, 9, 15);
      }
      return {
        action: "DEFER_TOUCH4_PREREQUISITE",
        reason: "touch4_waiting_96h_after_touch3_dispatched",
        nextScheduledForUtc: minT4Date.toISOString(),
      };
    }
  }

  if (input.paidTemplatesDispatchedToday >= input.maxPaidTemplatesPerDay) {
    const ec = getGuayaquilTimeParts(now);
    const tomorrowMorning = makeGuayaquilDateUtc(ec.year, ec.month, ec.day + 1, 9, 5);
    return {
      action: "DEFER_FINOPS_DAILY_CAP",
      reason: `finops_daily_template_cap_reached:${input.maxPaidTemplatesPerDay}`,
      nextScheduledForUtc: tomorrowMorning.toISOString(),
    };
  }

  return {
    action: "DISPATCH_LIVE",
    reason: "verified_approved_meta_template_within_finops_cap",
  };
}

export function resolveReactivationButtonInboundContext(params: {
  buttonIdOrPayload: string | null | undefined;
  buttonTitleOrText: string | null | undefined;
  savedProductLabel?: string | null;
  savedTotalUsd?: number | null;
  vehicleLabel?: string | null;
}): {
  isReactivationReply: boolean;
  isOptOut: boolean;
  isSoftRelease: boolean;
  isAdvisorHandoff: boolean;
  isVehicleSpecRequest: boolean;
  reopenedFromTemplate: boolean;
  syntheticUserPromptForMilo: string | null;
  softAckReply: string | null;
  directContextReply: string | null;
} {
  const id = String(params.buttonIdOrPayload || "").trim();
  const txt = String(params.buttonTitleOrText || "").trim();
  const normTxt = normalizePlainEs(txt);
  const rawProd = params.savedProductLabel?.trim() || "";
  const prod = rawProd || "tu cotización guardada";
  const priceTxt =
    typeof params.savedTotalUsd === "number" && params.savedTotalUsd > 0
      ? ` por $${params.savedTotalUsd.toFixed(2)} c/IVA`
      : "";
  const cleanVeh = params.vehicleLabel?.trim() || "";
  const vehAlreadyInProd =
    Boolean(cleanVeh) && normalizePlainEs(prod).includes(normalizePlainEs(cleanVeh));
  const vehTxt = cleanVeh && !vehAlreadyInProd ? ` para tu ${cleanVeh}` : "";

  if (id === REACTIVATION_BUTTON_IDS.TPL_OPT_OUT) {
    return {
      isReactivationReply: true,
      isOptOut: true,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: true,
      syntheticUserPromptForMilo: null,
      softAckReply:
        "Listo, hemos registrado tu solicitud y no enviaremos más recordatorios por este medio. Cuando necesites algo en LíderPro Pedernales, aquí estaremos a las órdenes.",
      directContextReply: null,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.T2_RELEASE_NOW) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: true,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: null,
      softAckReply:
        "¡Con todo gusto! Liberamos la reserva temporal por ahora sin ningún compromiso. Cuando gustes retomar la cotización, escríbenos por aquí y te atendemos enseguida.",
      directContextReply: null,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.TPL_REOPEN_CART) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: true,
      syntheticUserPromptForMilo: `Deseo retomar el resumen exacto de mi carrito (${prod}${vehTxt}${priceTxt}) para confirmar pedido.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  if (
    id === REACTIVATION_BUTTON_IDS.T1_CONFIRM_VEHICLE ||
    normTxt.includes("indicar ano/motor") ||
    normTxt.includes("confirmar ano/motor")
  ) {
    const contextSpecReply = cleanVeh
      ? applyCleanSpanishGrammar(
          `¡Perfecto! Ya tengo anotado tu ${cleanVeh} sobre ${prod}. Indícame por favor el cilindraje/motor exacto (ej. gasolina o diésel) y tu ciudad de entrega para confirmarte el valor exacto verificado por manual.`
        )
      : applyCleanSpanishGrammar(
          `¡Perfecto! Para confirmarte el valor exacto verificado por manual de ${prod}, indícame por favor la marca, modelo, año y motor de tu vehículo (y tu ciudad de entrega).`
        );
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: true,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: `Te confirmo marca, modelo, año y motor de mi vehículo para cotizar exacto ${prod}${vehTxt}.`,
      softAckReply: null,
      directContextReply: contextSpecReply,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.T1_SHIPPING_INFO) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: `Deseo consultar condiciones de envío o retiro en mostrador para ${prod}${vehTxt}.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  if (
    id === REACTIVATION_BUTTON_IDS.T1_TALK_ADVISOR ||
    normTxt.includes("hablar con asesor") ||
    normTxt.includes("hablar con un asesor")
  ) {
    const advisorReply = applyCleanSpanishGrammar(
      `¡Con gusto! Ya le pasé tu consulta sobre ${prod}${vehTxt} a un asesor de LíderPro Pedernales para que te atienda personalmente por este mismo chat en seguida.`
    );
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: true,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: "Quiero hablar con un asesor humano por favor.",
      softAckReply: null,
      directContextReply: advisorReply,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.T1_RESERVE || id === REACTIVATION_BUTTON_IDS.T2_KEEP_HOLD) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: `Sí, por favor sepárame el pedido de ${prod}${vehTxt}${priceTxt} e indícame el siguiente paso para cerrar.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.T1_DELIVERY) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: `Quiero coordinar el envío nacional o retiro en mostrador Pedernales de ${prod}${vehTxt}${priceTxt}.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  if (id === REACTIVATION_BUTTON_IDS.T1_QUESTION || id === REACTIVATION_BUTTON_IDS.T2_QUESTION) {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: false,
      syntheticUserPromptForMilo: `Tengo una consulta rápida antes de confirmar ${prod}${vehTxt}${priceTxt}.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  if (normTxt === "retomar cotizacion" || normTxt === "ver mi carrito" || normTxt === "separar pedido") {
    return {
      isReactivationReply: true,
      isOptOut: false,
      isSoftRelease: false,
      isAdvisorHandoff: false,
      isVehicleSpecRequest: false,
      reopenedFromTemplate: true,
      syntheticUserPromptForMilo: `Deseo retomar el resumen exacto de mi carrito (${prod}${vehTxt}${priceTxt}) para confirmar pedido.`,
      softAckReply: null,
      directContextReply: null,
    };
  }

  return {
    isReactivationReply: false,
    isOptOut: false,
    isSoftRelease: false,
    isAdvisorHandoff: false,
    isVehicleSpecRequest: false,
    reopenedFromTemplate: false,
    syntheticUserPromptForMilo: null,
    softAckReply: null,
    directContextReply: null,
  };
}

/**
 * Comparador determinístico de reclamo de lote para el cron de reactivación:
 * 1) Toques gratuitos `< 24h` (`touchStep IN (1, 2)`) se procesan primero para nunca quedar bloqueados por plantillas.
 * 2) Para toques pagos (`touchStep IN (3, 4)`), prioriza estrictamente `intentScore DESC`,
 *    luego `HOT_CHECKOUT_STALLED` sobre `WARM_PRODUCT_INTEREST`, luego `scheduledForUtc ASC`, luego `id ASC`.
 * Garantiza que el tope diario `MAX_PAID_TEMPLATES_PER_DAY=3` consuma primero los leads HOT de mayor puntaje.
 */
export function compareReactivationRowsForClaim(
  a: {
    touchStep: number;
    intentStage: ReactivationIntentStage;
    intentScore: number;
    scheduledForUtc: string;
    id?: number;
  },
  b: {
    touchStep: number;
    intentStage: ReactivationIntentStage;
    intentScore: number;
    scheduledForUtc: string;
    id?: number;
  }
): number {
  const aIsFree = a.touchStep === 1 || a.touchStep === 2 ? 0 : 1;
  const bIsFree = b.touchStep === 1 || b.touchStep === 2 ? 0 : 1;
  if (aIsFree !== bIsFree) return aIsFree - bIsFree;

  if (aIsFree === 1) {
    if (b.intentScore !== a.intentScore) return b.intentScore - a.intentScore;
    const aHot = a.intentStage === "HOT_CHECKOUT_STALLED" ? 0 : 1;
    const bHot = b.intentStage === "HOT_CHECKOUT_STALLED" ? 0 : 1;
    if (aHot !== bHot) return aHot - bHot;
    const aSched = Date.parse(a.scheduledForUtc);
    const bSched = Date.parse(b.scheduledForUtc);
    if (aSched !== bSched) return aSched - bSched;
    return (a.id ?? 0) - (b.id ?? 0);
  }

  if (b.intentScore !== a.intentScore) return b.intentScore - a.intentScore;
  const aSched = Date.parse(a.scheduledForUtc);
  const bSched = Date.parse(b.scheduledForUtc);
  if (aSched !== bSched) return aSched - bSched;
  return (a.id ?? 0) - (b.id ?? 0);
}

export interface InMemoryReactivationQueueEntry extends PlannedReactivationTouch {
  status: ReactivationQueueStatus;
  dispatchMode: ReactivationDispatchMode;
  lockedByWorker: string | null;
  dispatchedAtUtc: string | null;
  cancelReason: string | null;
}

export function upsertQueueTouchesIdempotent(
  queueMap: Map<string, InMemoryReactivationQueueEntry>,
  touches: PlannedReactivationTouch[],
  mode: ReactivationDispatchMode
): number {
  const targetStatus: ReactivationQueueStatus = mode === "LIVE" ? "PENDING" : "SHADOW_PREVIEW";
  let upserted = 0;
  for (const t of touches) {
    const uniqueKey = `${t.conversationId}::${t.touchStep}`;
    const existing = queueMap.get(uniqueKey);
    if (existing) {
      const newerCycle = Date.parse(t.lastInboundAtUtc) > Date.parse(existing.lastInboundAtUtc) + 1000;
      if ((existing.status === "DISPATCHED" || existing.status === "COOLDOWN_30D") && !newerCycle) {
        continue;
      }
    }
    queueMap.set(uniqueKey, {
      ...t,
      status: targetStatus,
      dispatchMode: mode,
      lockedByWorker: null,
      dispatchedAtUtc: null,
      cancelReason: null,
    });
    upserted += 1;
  }
  return upserted;
}

export function claimDueQueueBatchSkipLocked(
  queueMap: Map<string, InMemoryReactivationQueueEntry>,
  workerId: string,
  now: Date,
  batchSize: number
): InMemoryReactivationQueueEntry[] {
  const claimed: InMemoryReactivationQueueEntry[] = [];
  const candidates = Array.from(queueMap.values())
    .filter(
      (r) =>
        (r.status === "PENDING" || r.status === "SHADOW_PREVIEW") &&
        r.lockedByWorker === null &&
        Date.parse(r.scheduledForUtc) <= now.getTime()
    )
    .sort(compareReactivationRowsForClaim);

  for (const row of candidates) {
    if (claimed.length >= batchSize) break;
    row.lockedByWorker = workerId;
    if (row.dispatchMode === "LIVE") {
      row.status = "PROCESSING";
    }
    claimed.push(row);
  }
  return claimed;
}
