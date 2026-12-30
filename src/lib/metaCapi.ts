/**
 * Meta Conversions API (CAPI) — Graph API v26.0 server-side emitter para WhatsApp Línea 24/7.
 *
 * - Graph API v26.0 estricta (sin parámetros obsoletos `date_format`, `pretty` ni cabecera `If-None-Match`).
 * - Dataset por defecto: 1841181450502602 (LiderPro_Pedernales_Dataset), override META_DATASET_ID / META_PIXEL_ID.
 * - Eventos soportados:
 *   * `Lead`          → mensaje entrante con `ctwa_clid` (action_source=business_messaging, messaging_channel=whatsapp).
 *   * `Contact`       → mensaje orgánico sin `ctwa_clid` (action_source=chat).
 *   * `QualifiedLead` → cotización completa con producto/cantidad/destino (action_source=business_messaging).
 *   * `Purchase`      → EXCLUSIVAMENTE cuando una cotización pasa a `CLOSED_PAID` con valor > 0 USD
 *                       y dentro de la ventana de 7 días del `ctwa_clid` (currency="USD", value).
 * - `ctwa_clid` siempre se envía EXACTO y SIN HASHEAR; teléfono siempre SHA-256 normalizado.
 * - Modo seguro: `META_CAPI_DRY_RUN` es `true` por defecto salvo valor explícito "false"|"0"|"off"|"no".
 *
 * Sin dependencias de Next.js: importable desde `node --test` (type stripping de Node >= 22.18).
 */
import { createHash } from "node:crypto";

export const DEFAULT_CAPI_DATASET_ID = "1841181450502602";
export const DEFAULT_CAPI_GRAPH_VERSION = "v26.0";
export const DEFAULT_CAPI_PAGE_ID = "1438514109348388";
export const DEFAULT_CAPI_WABA_ID = "1670018878039230";
export const SEVEN_DAYS_SEC = 7 * 86400;

export type CapiEventName = "Lead" | "Contact" | "QualifiedLead" | "Purchase";
export type CapiCloseStatus = "OPEN" | "ESCALATED_UNCONFIRMED" | "CLOSED_PAID";

export interface CapiInboundInput {
  /** wa_id del remitente (dígitos con código de país). Acepta `from` o alias `phone`. */
  from?: string;
  phone?: string | null;
  /** ID del mensaje WhatsApp (wamid…). */
  messageId?: string | null;
  /** Timestamp Unix (segundos) del mensaje según el webhook. */
  timestamp?: string | number | null;
  ctwaClid?: string | null;
  adId?: string | null;
  /** entry.id del webhook = WhatsApp Business Account ID. */
  wabaId?: string | null;
  pageId?: string | null;
}

export interface CapiLifecycleInput extends CapiInboundInput {
  eventName: "QualifiedLead" | "Purchase";
  valueUsd?: number | null;
  currency?: string;
  city?: string | null;
  skus?: string[];
  /** Timestamp Unix (segundos) cuando se capturó el ctwa_clid para validar ventana <= 7 días. */
  ctwaCapturedAtSec?: number | null;
  /** Para Purchase, exige explícitamente `CLOSED_PAID`. */
  closeStatus?: CapiCloseStatus;
  orderId?: number | string | null;
}

export interface CapiEvent {
  event_name: CapiEventName;
  event_time: number;
  event_id: string;
  action_source: "business_messaging" | "chat";
  messaging_channel?: "whatsapp";
  user_data: {
    ph?: string[];
    ctwa_clid?: string;
    page_id?: string;
    whatsapp_business_account_id?: string;
  };
  custom_data?: Record<string, string | number | string[]>;
}

export interface CapiPayload {
  data: CapiEvent[];
  test_event_code?: string;
}

export type CapiEnv = Record<string, string | undefined>;

export interface CapiSendResult {
  ok: boolean;
  dryRun: boolean;
  skipped?: string;
  eventId: string;
  eventName: CapiEventName;
  graphVersion: string;
  status?: number;
  error?: string;
  fbtraceId?: string | null;
  eventsReceived?: number | null;
  rawResponse?: Record<string, unknown> | string | null;
}

const sha256 = (v: string) => createHash("sha256").update(v, "utf8").digest("hex");

function resolveInputPhone(input: { from?: string | null; phone?: string | null }): string {
  return String(input.from || input.phone || "");
}

export function normalizePhoneDigits(phone: string): string {
  return (phone || "").replace(/\D/g, "");
}

export function hashPhone(phone: string): string | null {
  const digits = normalizePhoneDigits(phone);
  return digits.length >= 8 ? sha256(digits) : null;
}

export function isCapiDryRun(env: CapiEnv): boolean {
  const raw = (env.META_CAPI_DRY_RUN ?? "").trim().toLowerCase();
  return !["false", "0", "off", "no"].includes(raw);
}

export function resolveEventTime(timestamp: CapiInboundInput["timestamp"], nowSec: number): number {
  const n = Number(timestamp);
  // Meta rechaza eventos > 7 días o en el futuro; fuera de rango ⇒ ahora.
  if (Number.isFinite(n) && n > 0 && n <= nowSec + 60 && nowSec - n < SEVEN_DAYS_SEC) return Math.floor(n);
  return nowSec;
}

export function isWithinCtwaSevenDayWindow(ctwaCapturedAtSec: number | null | undefined, eventTimeSec: number): boolean {
  if (ctwaCapturedAtSec === null || ctwaCapturedAtSec === undefined) return true;
  const captured = Number(ctwaCapturedAtSec);
  if (!Number.isFinite(captured) || captured <= 0) return true;
  const diff = eventTimeSec - Math.floor(captured);
  return diff >= -60 && diff <= SEVEN_DAYS_SEC;
}

export function classifyCapiEvent(input: CapiInboundInput): "Lead" | "Contact" {
  return (input.ctwaClid || "").trim() ? "Lead" : "Contact";
}

/**
 * event_id determinista:
 *  - Lead:    lp_lead_<sha256(ctwa_clid)[:24]>        (1 lead por clic CTWA)
 *  - Contact: lp_contact_<sha256(from|YYYY-MM-DD)[:24]> (1 contacto por remitente/día UTC)
 */
export function buildCapiEventId(input: CapiInboundInput, eventTimeSec: number): string {
  const clid = (input.ctwaClid || "").trim();
  if (clid) return `lp_lead_${sha256(`ctwa:${clid}`).slice(0, 24)}`;
  const day = new Date(eventTimeSec * 1000).toISOString().slice(0, 10);
  return `lp_contact_${sha256(`wa:${normalizePhoneDigits(resolveInputPhone(input))}|${day}`).slice(0, 24)}`;
}

export function buildLifecycleEventId(input: CapiLifecycleInput, eventTimeSec: number): string {
  const clid = (input.ctwaClid || "").trim();
  const ident = clid || `wa:${normalizePhoneDigits(resolveInputPhone(input))}`;
  const day = new Date(eventTimeSec * 1000).toISOString().slice(0, 10);
  const valKey = typeof input.valueUsd === "number" && Number.isFinite(input.valueUsd) ? input.valueUsd.toFixed(2) : "0.00";
  const prefix = input.eventName === "Purchase" ? "lp_purchase" : "lp_qlead";
  const orderKey = input.orderId ? `|ord:${String(input.orderId)}` : "";
  return `${prefix}_${sha256(`${input.eventName}:${ident}|${day}|${valKey}${orderKey}`).slice(0, 24)}`;
}

export function buildCapiPayload(
  input: CapiInboundInput,
  env: CapiEnv,
  nowSec = Math.floor(Date.now() / 1000)
): CapiPayload {
  const eventName = classifyCapiEvent(input);
  const eventTime = resolveEventTime(input.timestamp, nowSec);
  const clid = (input.ctwaClid || "").trim();
  const ph = hashPhone(resolveInputPhone(input));

  const ev: CapiEvent = {
    event_name: eventName,
    event_time: eventTime,
    event_id: buildCapiEventId(input, eventTime),
    action_source: clid ? "business_messaging" : "chat",
    user_data: {},
  };
  if (ph) ev.user_data.ph = [ph];
  if (clid) {
    ev.messaging_channel = "whatsapp";
    // CRÍTICO: ctwa_clid en texto plano SIN HASHEAR (especificación Meta Business Messaging v26.0)
    ev.user_data.ctwa_clid = clid;
    const waba = (input.wabaId || "").trim();
    if (waba) ev.user_data.whatsapp_business_account_id = waba;
    const pageId = (input.pageId || env.META_PAGE_ID || DEFAULT_CAPI_PAGE_ID).trim();
    if (pageId) ev.user_data.page_id = pageId;
  }
  const adId = (input.adId || "").trim();
  if (adId) ev.custom_data = { ad_id: adId, lead_channel: "whatsapp_247" };
  else ev.custom_data = { lead_channel: "whatsapp_247" };

  const payload: CapiPayload = { data: [ev] };
  const testCode = (env.META_CAPI_TEST_EVENT_CODE || "").trim();
  if (testCode) payload.test_event_code = testCode;
  return payload;
}

export function buildLifecycleCapiPayload(
  input: CapiLifecycleInput,
  env: CapiEnv = process.env,
  nowSec = Math.floor(Date.now() / 1000)
): CapiPayload {
  const eventTime = resolveEventTime(input.timestamp, nowSec);
  const clid = (input.ctwaClid || "").trim();
  const ph = hashPhone(resolveInputPhone(input));
  const waba = (input.wabaId || env.WHATSAPP_WABA_ID || DEFAULT_CAPI_WABA_ID).trim();
  const pageId = (input.pageId || env.META_PAGE_ID || DEFAULT_CAPI_PAGE_ID).trim();

  const ev: CapiEvent = {
    event_name: input.eventName,
    event_time: eventTime,
    event_id: buildLifecycleEventId(input, eventTime),
    action_source: "business_messaging",
    messaging_channel: "whatsapp",
    user_data: {},
    custom_data: {
      currency: (input.currency || "USD").toUpperCase(),
      lead_channel: "whatsapp_247",
    },
  };

  if (ph) ev.user_data.ph = [ph];
  if (clid) ev.user_data.ctwa_clid = clid;
  if (pageId) ev.user_data.page_id = pageId;
  if (waba) ev.user_data.whatsapp_business_account_id = waba;

  if (typeof input.valueUsd === "number" && Number.isFinite(input.valueUsd) && input.valueUsd > 0) {
    ev.custom_data!.value = Number(input.valueUsd.toFixed(2));
  }
  const adId = (input.adId || "").trim();
  if (adId) ev.custom_data!.ad_id = adId;
  if (input.city) ev.custom_data!.delivery_city = input.city;
  if (Array.isArray(input.skus) && input.skus.length > 0) {
    ev.custom_data!.content_ids = input.skus.slice(0, 10);
  }

  const payload: CapiPayload = { data: [ev] };
  const testCode = (env.META_CAPI_TEST_EVENT_CODE || "").trim();
  if (testCode) payload.test_event_code = testCode;
  return payload;
}

async function postCapiPayload(
  payload: CapiPayload,
  env: CapiEnv,
  fetchImpl: typeof fetch
): Promise<CapiSendResult> {
  const ev = payload.data[0];
  const version = (env.META_GRAPH_VERSION || DEFAULT_CAPI_GRAPH_VERSION).trim();
  const base = { eventId: ev.event_id, eventName: ev.event_name, graphVersion: version };

  if (isCapiDryRun(env)) {
    return { ok: true, dryRun: true, ...base };
  }

  const datasetId = (env.META_DATASET_ID || env.META_PIXEL_ID || DEFAULT_CAPI_DATASET_ID).trim();
  const token = (env.META_CAPI_ACCESS_TOKEN || env.META_ACCESS_TOKEN || "").trim();
  if (!token) return { ok: false, dryRun: false, skipped: "missing_token", ...base };

  // Graph API v26.0: URL limpia sin query params legados (`date_format`, `pretty`) ni cabecera `If-None-Match`
  try {
    const res = await fetchImpl(`https://graph.facebook.com/${version}/${datasetId}/events`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const rawTxt = await res.text().catch(() => "");
    let parsedJson: Record<string, unknown> | null = null;
    if (rawTxt) {
      try {
        const j = JSON.parse(rawTxt);
        if (j && typeof j === "object") parsedJson = j as Record<string, unknown>;
      } catch {
        parsedJson = null;
      }
    }
    const headerTrace =
      typeof res.headers?.get === "function"
        ? res.headers.get("x-fb-trace-id") || res.headers.get("facebook-api-version") || null
        : null;
    const errObj =
      parsedJson && typeof parsedJson.error === "object" && parsedJson.error !== null
        ? (parsedJson.error as Record<string, unknown>)
        : null;
    const fbtraceId =
      (typeof parsedJson?.fbtrace_id === "string" && parsedJson.fbtrace_id) ||
      (typeof errObj?.fbtrace_id === "string" && errObj.fbtrace_id) ||
      headerTrace ||
      null;
    const eventsReceived =
      typeof parsedJson?.events_received === "number" ? parsedJson.events_received : null;

    if (!res.ok) {
      return {
        ok: false,
        dryRun: false,
        status: res.status,
        error: rawTxt.slice(0, 200),
        fbtraceId,
        eventsReceived,
        rawResponse: parsedJson ?? rawTxt.slice(0, 200),
        ...base,
      };
    }
    return {
      ok: true,
      dryRun: false,
      status: res.status,
      fbtraceId,
      eventsReceived,
      rawResponse: parsedJson ?? (rawTxt ? rawTxt.slice(0, 200) : null),
      ...base,
    };
  } catch (err) {
    return {
      ok: false,
      dryRun: false,
      error: err instanceof Error ? err.message.slice(0, 160) : "fetch_error",
      ...base,
    };
  }
}

export async function sendWhatsAppCapiEvent(
  input: CapiInboundInput,
  env: CapiEnv = process.env,
  fetchImpl: typeof fetch = fetch
): Promise<CapiSendResult> {
  const payload = buildCapiPayload(input, env);
  const ev = payload.data[0];
  const version = (env.META_GRAPH_VERSION || DEFAULT_CAPI_GRAPH_VERSION).trim();
  if (!normalizePhoneDigits(resolveInputPhone(input)) && !ev.user_data.ctwa_clid) {
    return { ok: false, dryRun: true, skipped: "no_user_data", eventId: ev.event_id, eventName: ev.event_name, graphVersion: version };
  }
  return postCapiPayload(payload, env, fetchImpl);
}

export async function sendLifecycleCapiEvent(
  input: CapiLifecycleInput,
  env: CapiEnv = process.env,
  fetchImpl: typeof fetch = fetch,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<CapiSendResult> {
  const payload = buildLifecycleCapiPayload(input, env, nowSec);
  const ev = payload.data[0];
  const version = (env.META_GRAPH_VERSION || DEFAULT_CAPI_GRAPH_VERSION).trim();
  const base = { eventId: ev.event_id, eventName: ev.event_name, graphVersion: version };

  if (!normalizePhoneDigits(resolveInputPhone(input)) && !ev.user_data.ctwa_clid) {
    return { ok: false, dryRun: true, skipped: "no_user_data", ...base };
  }

  if (input.eventName === "Purchase") {
    if (input.closeStatus !== "CLOSED_PAID") {
      return { ok: false, dryRun: true, skipped: "purchase_requires_closed_paid", ...base };
    }
    if (!(typeof input.valueUsd === "number" && Number.isFinite(input.valueUsd) && input.valueUsd > 0)) {
      return { ok: false, dryRun: true, skipped: "purchase_requires_positive_value", ...base };
    }
    if (!isWithinCtwaSevenDayWindow(input.ctwaCapturedAtSec, ev.event_time)) {
      return { ok: false, dryRun: true, skipped: "outside_ctwa_7d_window", ...base };
    }
  }

  return postCapiPayload(payload, env, fetchImpl);
}
