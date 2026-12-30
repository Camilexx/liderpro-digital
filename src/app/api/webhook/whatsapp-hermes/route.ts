import crypto from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { META_CONFIG } from "@/data/metaConfig";
import { VEHICLE_DATABASE } from "@/data/vehicles";
import privatePricing from "@/data/privatePricing.server.json";
import {
  AUDIO_FALLBACK_REPLY_ES,
  downloadMetaWhatsAppMedia,
  isAudioTranscriptionConfigured,
  transcribeAudioBuffer,
} from "@/lib/audioTranscriber";
import {
  analyzeAutomotiveImageWithVision,
  downloadMetaWhatsAppMediaHighRes,
  toPersistedMediaAnalysis,
  type AutomotiveVisionAnalysis,
  type VisionCatalogRow,
} from "@/lib/miloVisionEngine";
import { mergeMultiImageAnalyses } from "@/lib/miloVisionSchemaV3";
import { extractCityFromText, formatVehicleLabel, resolveAdContext } from "@/lib/hermesCatalog";
import {
  buildEscalationInlineKeyboard,
  cancelPendingQuoteFollowups,
  cancelPendingReactivationTouches,
  claimInboundBurstIfWinner,
  claimPendingInboundBurstMedia,
  claimWebhookMessageId,
  dispatchWarmQuoteStaffAlert,
  flagCustomerHumanEscalation,
  getCustomer,
  getLatestOrderNeedingReceipt,
  getLatestReactivationContextForSession,
  getLiveInventoryStockMap60s,
  getRecentMessages,
  insertMessage,
  isForeignB2bSupplierSpam,
  isInboundNonceStillCurrent,
  recordClientMessageDuringTakeover,
  recordConversionEvent,
  recordCustomerLopdpOptOut,
  recordStaffQuickReplyTakeover,
  registerInboundBurstMedia,
  registerInboundBurstMessage,
  resolveEscalationStaffRecipients,
  resolvePgDebounceWindowMs,
  sendTelegramAlert,
  sendTelegramMediaAlert,
  sendTelegramOperationsGroupAlert,
  syncConversationReactivationQueue,
  updateNotificationDeliveryStatusByWamid,
  upsertCustomer,
  upsertScheduledFollowup,
  type AdAttribution,
  type CommercialState,
  type CustomerRecord,
  type InboundBurstMediaRecord,
} from "@/lib/hermesDb";
import {
  detectLopdpOptOut,
  detectSoftDecline,
  resolveReactivationButtonInboundContext,
} from "@/lib/miloReactivationEngine";
import { evaluateEscalationPolicy } from "@/lib/escalationGuard";
import {
  buildQuote18hFollowupPlan,
  detectMaintenanceFollowupIntent,
} from "@/lib/maintenanceFollowups";
import { generateHermesReply } from "@/lib/hermesEngine";
import {
  buildLifecycleCapiPayload,
  sendLifecycleCapiEvent,
} from "@/lib/metaCapi";
import {
  classifyInboundImageTwoStage,
} from "@/lib/miloHumanizerV2";
import {
  buildVerifiedEscalationPayload,
  escapeTelegramHtml,
  formatRecentTranscriptForAlert,
  processPostEscalationPartialData,
  sanitizeCustomerName,
  type BulkCatalogSku,
} from "@/lib/miloB2bCloser";
import {
  evaluateHumanEscalationMuteLock,
  evaluateHumanTakeoverAntiGhosting,
  getDispatchTimingPhraseEC,
  isPedernalesLocalCity,
  sanitizeMiloLogisticsText,
} from "@/lib/miloLogisticsPolicy";
import { handleIncomingPaymentReceipt } from "@/lib/miloPayments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface PendingWhatsAppBurstItem {
  sessionId: string;
  from: string;
  targetPhoneId: string;
  entryId: string;
  msgId?: string;
  msgTimestamp?: string;
  contactName: string | null;
  adAttribution: AdAttribution | null;
  existingCust: CustomerRecord | null;
  nonce: number;
  hasMedia?: boolean;
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = (process.env.META_APP_SECRET || "").trim();
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;

  const providedHex = signatureHeader.slice("sha256=".length).trim();
  if (!/^[0-9a-fA-F]{64}$/.test(providedHex)) return false;

  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

async function postMetaGraph(
  path: string,
  token: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; status: number }> {
  if (!token) {
    console.error("[MiloWebhook] missing_token", { path });
    return { ok: false, status: 0 };
  }
  try {
    const res = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const safeErr = (await res.text().catch(() => "")).slice(0, 300);
      console.error("[MiloWebhook] graph_error", { path, status: res.status, body: safeErr });
      return { ok: false, status: res.status };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    console.error(
      "[MiloWebhook] graph_fetch_exception",
      path,
      err instanceof Error ? err.message : String(err)
    );
    return { ok: false, status: 0 };
  }
}

async function sendMetaWhatsAppReply(
  phoneNumberId: string,
  to: string,
  text: string
): Promise<{ ok: boolean; status: number }> {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || "").trim();
  if (!token || !phoneNumberId) {
    console.error("[MiloWebhook] missing_wa_credentials", { hasToken: Boolean(token), phoneNumberId });
    return { ok: false, status: 0 };
  }
  return postMetaGraph(`${phoneNumberId}/messages`, token, {
    messaging_product: "whatsapp",
    to,
    type: "text",
    text: { body: text },
  });
}

async function sendWhatsAppTypingIndicator(
  phoneNumberId: string,
  messageId: string | undefined,
  token: string
): Promise<void> {
  if (!token || !phoneNumberId || !messageId) return;
  try {
    await postMetaGraph(`${phoneNumberId}/messages`, token, {
      messaging_product: "whatsapp",
      status: "read",
      message_id: messageId,
      typing_indicator: { type: "text" },
    });
  } catch (err) {
    console.warn(
      "[MiloWebhook] typing_indicator_error",
      err instanceof Error ? err.message : String(err)
    );
  }
}

async function withWhatsAppTypingIndicator<T>(
  phoneNumberId: string,
  messageId: string | undefined,
  token: string,
  work: () => Promise<T>
): Promise<T> {
  if (messageId && token && phoneNumberId) {
    void sendWhatsAppTypingIndicator(phoneNumberId, messageId, token);
  }
  const intervalId =
    messageId && token && phoneNumberId
      ? setInterval(() => {
          void sendWhatsAppTypingIndicator(phoneNumberId, messageId, token);
        }, 10000)
      : null;

  try {
    return await work();
  } finally {
    if (intervalId) clearInterval(intervalId);
  }
}

function buildPublicCommentAck(channel: "Instagram" | "Facebook"): string {
  return (
    `¡Hola! Gracias por escribir a LíderPro Pedernales 🚗⚡ ` +
    `Te enviamos por mensaje privado (${channel === "Instagram" ? "DM" : "Messenger"}) la cotización exacta con IVA y stock de bodega. ` +
    `También atendemos 24/7 por WhatsApp: ${META_CONFIG.line247WaLink}`
  );
}

/** Verificación oficial de Webhook Meta Graph API v21.0 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && Boolean(META_CONFIG.verifyToken) && token === META_CONFIG.verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Forbidden" }, { status: 403 });
}

interface MetaMessagingEvent {
  sender?: { id?: string };
  recipient?: { id?: string };
  message?: { mid?: string; text?: string; is_echo?: boolean };
}

interface MetaChangeItem {
  field?: string;
  value?: {
    id?: string;
    comment_id?: string;
    item?: string;
    verb?: string;
    text?: string;
    message?: string;
    from?: { id?: string; username?: string; name?: string };
    metadata?: { phone_number_id?: string; display_phone_number?: string };
    messages?: Array<{
      id?: string;
      from?: string;
      timestamp?: string;
      type?: string;
      text?: { body?: string };
      interactive?: {
        type?: string;
        button_reply?: { id?: string; title?: string };
        list_reply?: { id?: string; title?: string; description?: string };
      };
      button?: { text?: string; payload?: string };
      referral?: {
        ad_id?: string;
        source_url?: string;
        source_id?: string;
        source_type?: string;
        headline?: string;
        body?: string;
        ctwa_clid?: string;
      };
      audio?: { id?: string; mime_type?: string };
      image?: { id?: string; mime_type?: string; caption?: string };
      document?: { id?: string; mime_type?: string; filename?: string; caption?: string };
      location?: { latitude?: number; longitude?: number; name?: string; address?: string };
    }>;
    contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
    statuses?: Array<{
      id?: string;
      status?: string;
      timestamp?: string;
      recipient_id?: string;
      errors?: Array<{
        code?: number;
        title?: string;
        message?: string;
        error_data?: { details?: string };
      }>;
    }>;
  };
}

type InboundWhatsAppMessage = NonNullable<NonNullable<MetaChangeItem["value"]>["messages"]>[number];

function extractInboundButtonId(msg: InboundWhatsAppMessage): string | null {
  if (msg.type === "interactive") {
    return (
      msg.interactive?.button_reply?.id ||
      msg.interactive?.list_reply?.id ||
      null
    );
  }
  if (msg.type === "button") {
    return msg.button?.payload || msg.button?.text || null;
  }
  return null;
}

function extractInboundText(msg: InboundWhatsAppMessage): string {
  if (msg.type === "text" && msg.text?.body) {
    return msg.text.body.trim();
  }
  if (msg.type === "interactive") {
    return (
      msg.interactive?.button_reply?.title ||
      msg.interactive?.list_reply?.title ||
      msg.interactive?.button_reply?.id ||
      msg.interactive?.list_reply?.id ||
      ""
    ).trim();
  }
  if (msg.type === "button") {
    return (msg.button?.text || msg.button?.payload || "").trim();
  }
  if (msg.type === "location" && msg.location && typeof msg.location.latitude === "number" && typeof msg.location.longitude === "number") {
    const lat = msg.location.latitude.toFixed(6);
    const lng = msg.location.longitude.toFixed(6);
    const locLabel = [msg.location.name, msg.location.address].filter(Boolean).join(" — ").trim();
    return `[Pin GPS WhatsApp: https://maps.google.com/?q=${lat},${lng}${locLabel ? ` (${locLabel})` : ""}]`;
  }
  return "";
}

async function syncLeadFollowupsAfterTurn(params: {
  sessionId: string;
  customerPhone: string;
  customerName: string | null;
  vehicleLabel: string | null;
  sourceMessage: string;
  orderCreated: boolean;
  quotedTotalUsd: number | null;
  matchedSkusCount: number;
  alreadySentCount?: number;
}): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  if (params.orderCreated) {
    await Promise.all([
      cancelPendingQuoteFollowups(params.sessionId),
      cancelPendingReactivationTouches(params.sessionId, "ORDER_COMPLETED"),
    ]);
    return;
  }

  await syncConversationReactivationQueue(params.sessionId, { now });

  const followupIntent = detectMaintenanceFollowupIntent(params.sourceMessage, now, params.quotedTotalUsd);
  if (followupIntent?.detected) {
    await upsertScheduledFollowup({
      phoneOrSession: params.sessionId,
      customerPhone: params.customerPhone,
      customerName: params.customerName,
      vehicleLabel: params.vehicleLabel,
      serviceType: followupIntent.serviceType,
      sourceMessage: params.sourceMessage,
      matchedPhrase: followupIntent.matchedPhrase,
      targetDate: followupIntent.targetDate,
      reminderDate: followupIntent.reminderDate,
      estimatedValueUsd: followupIntent.estimatedValueUsd,
      lastInboundAt: nowIso,
    });
    return;
  }

  // Seguimiento automático único a las 18h para leads en producto_cotizado / depósito diferido (ventana gratuita <= 23h Meta)
  const inferredStage =
    params.matchedSkusCount > 0 || (params.quotedTotalUsd !== null && params.quotedTotalUsd > 0)
      ? "producto_cotizado"
      : null;
  const quote18h = buildQuote18hFollowupPlan({
    funnelStage: inferredStage,
    orderCreated: params.orderCreated,
    quotedTotalUsd: params.quotedTotalUsd,
    sourceMessage: params.sourceMessage,
    lastInboundAt: now,
    alreadySentCount: params.alreadySentCount ?? 0,
  });
  if (quote18h?.shouldSchedule) {
    await upsertScheduledFollowup({
      phoneOrSession: params.sessionId,
      customerPhone: params.customerPhone,
      customerName: params.customerName,
      vehicleLabel: params.vehicleLabel,
      serviceType: quote18h.serviceType,
      sourceMessage: params.sourceMessage,
      matchedPhrase: quote18h.matchedPhrase,
      targetDate: quote18h.targetDate,
      reminderDate: quote18h.reminderDate,
      estimatedValueUsd: quote18h.estimatedValueUsd,
      lastInboundAt: nowIso,
      dueAt: quote18h.dueAtIso,
    });
  }
}

function extractAdAttribution(msg: InboundWhatsAppMessage, inboundText: string): AdAttribution | null {
  const adId = msg.referral?.ad_id?.trim() || msg.referral?.source_id?.trim() || null;
  const ctwaClid = msg.referral?.ctwa_clid?.trim() || null;
  const adHeadline = msg.referral?.headline?.trim() || null;
  const adBody = msg.referral?.body?.trim() || null;
  const adSourceUrl = msg.referral?.source_url?.trim() || null;
  const ctx = resolveAdContext(inboundText, adId, null, adHeadline, adBody);
  if (adId || ctwaClid || ctx || adHeadline || adBody) {
    return {
      adId: adId ?? ctx?.adIds[0] ?? null,
      adTag: ctx?.adTag ?? null,
      ctwaClid,
      adHeadline,
      adBody,
      adSourceUrl,
    };
  }
  const kwMatch = (inboundText || "").match(/\b(COSTA|REEL|PEDERNALES)\b/i);
  if (kwMatch) {
    return {
      adId: null,
      adTag: `ORG-${kwMatch[1].toUpperCase()}`,
      ctwaClid: null,
      adHeadline: null,
      adSourceUrl: null,
    };
  }
  return null;
}

interface MetaWebhookEntry {
  id?: string;
  messaging?: MetaMessagingEvent[];
  changes?: MetaChangeItem[];
}

/**
 * Webhook Omnicanal Meta Graph API v21.0 con:
 *  - Idempotencia persistente en Postgres (`claimWebhookMessageId`) contra reintentos y ráfagas de Meta
 *  - Respuesta HTTP 200 inmediata + ejecución controlada vía Next.js `after()` para tool calling 120B sin timeouts
 *  - Canales: WhatsApp Línea 24/7 (+593 96 748 9002), Instagram DMs/Comentarios y Facebook Messenger/Comentarios
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signatureHeader = req.headers.get("x-hub-signature-256");
    if (!verifyMetaSignature(rawBody, signatureHeader)) {
      console.warn("[MiloWebhook] invalid_signature", {
        hasSignatureHeader: Boolean(signatureHeader),
      });
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let body: {
      object?: string;
      entry?: MetaWebhookEntry[];
    };
    try {
      body = JSON.parse(rawBody) as {
        object?: string;
        entry?: MetaWebhookEntry[];
      };
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const objType = (body.object || "whatsapp_business_account").toLowerCase();
    const waToken = (process.env.WHATSAPP_ACCESS_TOKEN || process.env.WHATSAPP_TOKEN || "").trim();
    const igToken = (process.env.IG_ACCESS_TOKEN || waToken).trim();
    const fbToken = (process.env.FB_PAGE_ACCESS_TOKEN || waToken).trim();

    const queuedJobs: Array<() => Promise<void>> = [];
    const pendingWaBursts: PendingWhatsAppBurstItem[] = [];
    let supersededCount = 0;

    for (const entry of body.entry || []) {
      const entryId = entry.id || "";

      // 1. INSTAGRAM (DMs + Comentarios públicos con DM privado automático)
      if (objType === "instagram") {
        for (const ev of entry.messaging || []) {
          if (ev.message?.is_echo) continue;
          const senderId = ev.sender?.id || "";
          const text = ev.message?.text?.trim() || "";
          if (!senderId || !text) continue;
          const dedupKey = `ig_dm:${ev.message?.mid || `${senderId}:${text.slice(0, 60)}`}`;
          if (!(await claimWebhookMessageId(dedupKey))) continue;

          queuedJobs.push(async () => {
            const hermes = await generateHermesReply(text, [], {
              sessionId: `ig:${senderId}`,
              channel: "instagram",
              timeoutMs: 14000,
            });
            const dmText = `${hermes.reply}\n\n📲 Cierre directo 24/7 por WhatsApp: ${META_CONFIG.line247WaLink}`;
            await postMetaGraph("me/messages", igToken, {
              recipient: { id: senderId },
              message: { text: dmText },
            });
          });
        }

        for (const change of entry.changes || []) {
          if (change.field !== "comments") continue;
          const v = change.value;
          const commentId = v?.id || "";
          const text = (v?.text || "").trim();
          const fromId = v?.from?.id || "";
          if (!commentId || !text || (entryId && fromId === entryId)) continue;
          if (!(await claimWebhookMessageId(`ig_comment:${commentId}`))) continue;

          const username = v?.from?.username || null;
          queuedJobs.push(async () => {
            const hermes = await generateHermesReply(text, [], {
              sessionId: `ig:${fromId || commentId}`,
              channel: "instagram",
              customerName: username,
              timeoutMs: 14000,
            });
            await postMetaGraph(`${commentId}/replies`, igToken, {
              message: buildPublicCommentAck("Instagram"),
            });
            await postMetaGraph("me/messages", igToken, {
              recipient: { comment_id: commentId },
              message: {
                text: `${hermes.reply}\n\n📲 WhatsApp Pedernales 24/7: ${META_CONFIG.line247WaLink}`,
              },
            });
          });
        }
        continue;
      }

      // 2. FACEBOOK PAGE (Messenger + Comentarios en pauta/feed con Private Reply)
      if (objType === "page") {
        for (const ev of entry.messaging || []) {
          if (ev.message?.is_echo) continue;
          const senderId = ev.sender?.id || "";
          const text = ev.message?.text?.trim() || "";
          if (!senderId || !text) continue;
          const dedupKey = `fb_dm:${ev.message?.mid || `${senderId}:${text.slice(0, 60)}`}`;
          if (!(await claimWebhookMessageId(dedupKey))) continue;

          queuedJobs.push(async () => {
            const hermes = await generateHermesReply(text, [], {
              sessionId: `fb:${senderId}`,
              channel: "messenger",
              timeoutMs: 14000,
            });
            const dmText = `${hermes.reply}\n\n📲 Atención directa 24/7: ${META_CONFIG.line247WaLink}`;
            await postMetaGraph("me/messages", fbToken, {
              recipient: { id: senderId },
              message: { text: dmText },
            });
          });
        }

        for (const change of entry.changes || []) {
          if (change.field !== "feed") continue;
          const v = change.value;
          if (v?.item !== "comment" || v?.verb === "remove") continue;
          const commentId = v?.comment_id || v?.id || "";
          const text = (v?.message || v?.text || "").trim();
          const fromId = v?.from?.id || "";
          if (!commentId || !text || (entryId && fromId === entryId)) continue;
          if (!(await claimWebhookMessageId(`fb_comment:${commentId}`))) continue;

          const fromName = v?.from?.name || null;
          queuedJobs.push(async () => {
            const hermes = await generateHermesReply(text, [], {
              sessionId: `fb:${fromId || commentId}`,
              channel: "messenger",
              customerName: fromName,
              timeoutMs: 14000,
            });
            await postMetaGraph(`${commentId}/comments`, fbToken, {
              message: buildPublicCommentAck("Facebook"),
            });
            await postMetaGraph("me/messages", fbToken, {
              recipient: { comment_id: commentId },
              message: {
                text: `${hermes.reply}\n\n📲 Pedidos y despachos 24/7 por WhatsApp: ${META_CONFIG.line247WaLink}`,
              },
            });
          });
        }
        continue;
      }

      // 3. WHATSAPP BUSINESS ACCOUNT (Exclusivamente Línea 24/7 +593 96 748 9002 / Phone ID 1496009743586982)
      for (const change of entry.changes || []) {
        const value = change.value;
        const phoneId = (value?.metadata?.phone_number_id || "").trim();
        const displayPhone = (value?.metadata?.display_phone_number || "").replace(/\D/g, "");

        // Regla operativa: Milo NO opera en Línea 1 (Matriz +593 98 389 3231).
        if (displayPhone.endsWith(META_CONFIG.matrizDigits)) continue;
        if (META_CONFIG.phoneNumberId247 && phoneId && phoneId !== META_CONFIG.phoneNumberId247) continue;

        // 3A. Trazabilidad Real de Entrega (`value.statuses[]`: sent / delivered / read / failed + error code 131047)
        for (const st of value?.statuses || []) {
          const stWamid = (st.id || "").trim();
          const stStatus = (st.status || "").trim().toLowerCase();
          if (!stWamid || !stStatus) continue;
          const firstErr = st.errors?.[0];
          const errCode = typeof firstErr?.code === "number" ? firstErr.code : null;
          const errTitle =
            firstErr?.title ||
            firstErr?.error_data?.details ||
            firstErr?.message ||
            null;
          queuedJobs.push(async () => {
            const matched = await updateNotificationDeliveryStatusByWamid({
              wamid: stWamid,
              status: stStatus,
              recipientId: st.recipient_id ?? null,
              metaErrorCode: errCode,
              metaErrorTitle: errTitle ? String(errTitle).slice(0, 180) : null,
              rawMeta: st,
            });
            if (stStatus === "failed" && matched.isStaffAlert) {
              const roleLbl = matched.recipientRole || "Mostrador/Staff";
              const last4 = matched.recipientPhoneLast4 || (st.recipient_id || "").slice(-4) || "????";
              const alertHtml =
                `🚨 <b>FALLO ENTREGA WHATSAPP A STAFF (${escapeTelegramHtml(roleLbl)} · ***${escapeTelegramHtml(last4)})</b>\n` +
                `<b>Error Meta:</b> <code>${errCode ?? "unknown"}</code> · ${escapeTelegramHtml(String(errTitle || "delivery_failed").slice(0, 180))}\n` +
                `${matched.sessionId ? `<b>Lead/Sesión:</b> <code>${escapeTelegramHtml(matched.sessionId)}</code>\n` : ""}` +
                `<i>Respaldo automático activado: atiende al cliente desde Telegram o desde el tablero /mostrador.</i>`;
              await Promise.all([
                sendTelegramAlert(alertHtml, { parseMode: "HTML" }).catch(() => false),
                sendTelegramOperationsGroupAlert(alertHtml, { parseMode: "HTML" }).catch(() => ({ ok: false })),
              ]);
            }
          });
        }

        const staffPhonesSet = new Set(
          resolveEscalationStaffRecipients()
            .map((r) => r.phone)
            .filter(Boolean)
        );

        const contactNameByWaId = new Map<string, string>();
        for (const c of value?.contacts || []) {
          if (c.wa_id && c.profile?.name) {
            contactNameByWaId.set(c.wa_id, c.profile.name);
          }
        }

        for (const msg of value?.messages || []) {
          if (!msg.from) continue;
          const from = msg.from;
          const targetPhoneId = phoneId || META_CONFIG.phoneNumberId247;
          const contactName = sanitizeCustomerName(contactNameByWaId.get(from) || null);

          let textBody = extractInboundText(msg);
          const buttonIdOrPayload = extractInboundButtonId(msg);
          const adAttribution = extractAdAttribution(msg, textBody);

          // Política de calidad Meta CAPI (Orden #122): NO disparar Lead/Contact en mensajes fríos entrantes.
          // La señal CAPI (`QualifiedLead` / `Purchase`) se emite ÚNICAMENTE al confirmar pedido / intención real de pago o venta pagada.

          if (textBody || buttonIdOrPayload) {
            const dedupKey = msg.id ? `wa:${msg.id}` : `wa_txt:${from}:${(textBody || buttonIdOrPayload || "").slice(0, 60)}`;
            if (!(await claimWebhookMessageId(dedupKey))) continue;

            const sessionId = `wa:${from}`;
            const cleanFromDigits = from.replace(/\D/g, "");

            // 3B. Quick-Reply `"Tomar cliente"` enviado por un número de Staff (Mostrador / Gene / CEO):
            // Persiste el mensaje entrante (abre ventana 24h gratuita), registra SLA humano y responde con 1-toque wa.me.
            const isStaffSender =
              Boolean(cleanFromDigits) &&
              Array.from(staffPhonesSet).some((p) => p.endsWith(cleanFromDigits.slice(-9)));
            const isTomarClienteTap =
              /^tomar\s+cliente$/i.test((textBody || "").trim()) ||
              /^tomar\s+cliente$/i.test((buttonIdOrPayload || "").trim());
            if (isStaffSender && isTomarClienteTap) {
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || "Tomar cliente",
                  intentTag: "staff_quick_reply_tomar_cliente",
                });
                const slaRes = await recordStaffQuickReplyTakeover(cleanFromDigits);
                const lead = slaRes.latestLead;
                const staffReply = lead
                  ? `✅ *SLA registrado · Ventana 24h abierta*\nCliente: *${lead.customerName || "WhatsApp"}* (${lead.pickupCode})\nDetalle: ${lead.summary.slice(0, 140)}${lead.quotedTotalUsd ? ` ($${lead.quotedTotalUsd.toFixed(2)})` : ""}\n📲 Atender directo: ${lead.waMeUrl}`
                  : "✅ *Ventana 24h abierta en WhatsApp Mostrador.* No hay leads pendientes en cola ahora mismo.";
                await sendMetaWhatsAppReply(targetPhoneId, from, staffReply);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: staffReply,
                  intentTag: "staff_quick_reply_ack",
                });
                await Promise.all([
                  sendTelegramAlert(
                    `🟢 <b>MOSTRADOR TOMÓ CLIENTE (Quick-Reply 24h)</b>\nStaff: <code>***${cleanFromDigits.slice(-4)}</code>${lead ? ` · Lead: <b>${escapeTelegramHtml(lead.customerName || lead.phoneDigits)}</b> (${escapeTelegramHtml(lead.pickupCode)})` : ""}`,
                    { parseMode: "HTML" }
                  ).catch(() => false),
                  sendTelegramOperationsGroupAlert(
                    `🟢 <b>Mostrador tomó el cliente</b> (***${cleanFromDigits.slice(-4)})${lead ? ` — ${escapeTelegramHtml(lead.customerName || lead.phoneDigits)} (${escapeTelegramHtml(lead.pickupCode)})` : ""}`
                  ).catch(() => ({ ok: false })),
                ]);
              });
              continue;
            }

            // Al recibir cualquier interacción del cliente, cancelar toques pendientes del ciclo previo
            await cancelPendingReactivationTouches(sessionId, "CLIENT_REPLIED");

            // Guardia Anti-Spam Proveedores B2B Extranjeros (ej. +86 con pitch comercial en inglés):
            // Registra el mensaje en Postgres para auditoría sin cotizar catálogo ni disparar alertas/seguimientos.
            const spamVerdict = isForeignB2bSupplierSpam({ phone: from, text: textBody });
            let isRepeatForeignSpam = false;
            if (!spamVerdict.isSpam && !from.replace(/\D/g, "").startsWith("593")) {
              const prevMsgs = await getRecentMessages(sessionId, 3);
              isRepeatForeignSpam = prevMsgs.some((m) => m.intentTag === "foreign_b2b_supplier_spam");
            }
            if (spamVerdict.isSpam || isRepeatForeignSpam) {
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody,
                  intentTag: "foreign_b2b_supplier_spam",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                console.log("[MiloWebhook] BLOCKED_FOREIGN_B2B_SUPPLIER_SPAM", {
                  prefix: from.replace(/\D/g, "").slice(0, 3),
                  reason: spamVerdict.reason || "repeat_foreign_spam_session",
                });
              });
              continue;
            }

            const existingCust = await getCustomer(sessionId);

            // Detección de clic en botones del Motor de Reactivación (Toques 1/2 o Reapertura 24h desde Plantilla Toque 3/4)
            // y cumplimiento inmediato de baja/oposición LOPDP Ecuador ("no gracias", "ya compré", "parar", "no molestar").
            const isLikelyReactButton =
              msg.type === "interactive" ||
              msg.type === "button" ||
              /^milo_react_/i.test(buttonIdOrPayload || "");
            const reactSnap = isLikelyReactButton
              ? await getLatestReactivationContextForSession(sessionId).catch(() => null)
              : null;
            const savedProdSummary =
              existingCust?.commercialState?.cartItems?.map((i) => i.name).join(" + ") ||
              existingCust?.lastQuote?.options?.[0]?.items?.map((i) => i.name).join(" + ") ||
              reactSnap?.productFocusLabel ||
              null;
            const savedTotalUsd =
              existingCust?.lastQuote?.options?.[0]?.totalUsd ??
              existingCust?.commercialState?.escalationContext?.confirmedSubtotalUsd ??
              reactSnap?.quotedTotalUsd ??
              null;
            const savedVehicleLabel =
              formatVehicleLabel(existingCust?.activeVehicle ?? null) ||
              reactSnap?.vehicleLabel ||
              null;
            const btnCtx = resolveReactivationButtonInboundContext({
              buttonIdOrPayload,
              buttonTitleOrText: textBody,
              savedProductLabel: savedProdSummary,
              savedTotalUsd,
              vehicleLabel: savedVehicleLabel,
            });
            const optOutCheck = detectLopdpOptOut(buttonIdOrPayload || textBody);
            const softDeclineCheck = detectSoftDecline(textBody);

            if (btnCtx.isOptOut || optOutCheck.optedOut) {
              const phrase = optOutCheck.matchedPhrase || "button_opt_out";
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || buttonIdOrPayload || "SOLICITUD_BAJA_LOPDP",
                  intentTag: "lopdp_opt_out_request",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                await recordCustomerLopdpOptOut(sessionId, phrase);
                const ack =
                  btnCtx.softAckReply ||
                  "Entendido, hemos registrado tu solicitud y no enviaremos más recordatorios por este medio. Cuando necesites algo en LíderPro Pedernales, aquí estaremos a tus órdenes.";
                await sendMetaWhatsAppReply(targetPhoneId, from, ack);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: ack,
                  intentTag: "lopdp_opt_out_confirmed",
                });
              });
              continue;
            }

            if (softDeclineCheck.declined) {
              const phrase = softDeclineCheck.matchedPhrase || "soft_decline";
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || "RECHAZO_SUAVE",
                  intentTag: "rechazo_suave_inbound",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                await cancelPendingReactivationTouches(sessionId, `SOFT_DECLINE:${phrase}`);
                const softClose =
                  "¡Entendido, con todo gusto! Disculpa si no era la medida exacta que buscabas; aquí quedamos a las órdenes en LíderPro Pedernales cuando necesites verificar otro amperaje o repuesto. No te enviaremos más recordatorios automáticos.";
                await sendMetaWhatsAppReply(targetPhoneId, from, softClose);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: softClose,
                  intentTag: "rechazo_suave_cierre",
                });
              });
              continue;
            }

            if (btnCtx.isSoftRelease && btnCtx.softAckReply) {
              const softReply = btnCtx.softAckReply;
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || buttonIdOrPayload || "Liberar por ahora",
                  intentTag: "reactivation_soft_release_inbound",
                });
                await sendMetaWhatsAppReply(targetPhoneId, from, softReply);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: softReply,
                  intentTag: "reactivation_soft_release_ack",
                });
              });
              continue;
            }

            if (btnCtx.isAdvisorHandoff) {
              const advisorReply =
                btnCtx.directContextReply ||
                "¡Con gusto! Ya le pasé tu consulta a un asesor de LíderPro Pedernales para que te atienda personalmente por este mismo chat en seguida.";
              queuedJobs.push(async () => {
                const effCity = existingCust?.city ?? reactSnap?.city ?? null;
                const isPedLocalBtn = isPedernalesLocalCity(effCity);
                // Validar compuerta anti-bloqueo en Turno 1 (`EXPLICIT_HUMAN_REQUEST` siempre habilitado)
                evaluateEscalationPolicy({
                  turnCount: 1,
                  userText: textBody || buttonIdOrPayload || "💬 Hablar con asesor",
                  isPedernalesLocal: isPedLocalBtn,
                  isNationalLead: !isPedLocalBtn && Boolean(effCity),
                  hasQualifiedVehicle: Boolean(savedVehicleLabel),
                  quotedTotalUsd: savedTotalUsd,
                  matchedSkusCount: 0,
                });
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || "💬 Hablar con asesor",
                  intentTag: "reactivation_advisor_handoff_inbound",
                  adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                  adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                });
                await Promise.all([
                  cancelPendingQuoteFollowups(sessionId),
                  cancelPendingReactivationTouches(sessionId, "ESCALATED_TO_HUMAN"),
                ]);
                const recent = await getRecentMessages(sessionId, 6);
                const safeName = sanitizeCustomerName(existingCust?.name ?? contactName) || "Cliente WhatsApp";
                const verifiedEsc = buildVerifiedEscalationPayload({
                  cleanMessage: textBody || "💬 Hablar con asesor",
                  customerName: safeName,
                  city: effCity,
                  vehicleLabel: savedVehicleLabel,
                  quotedTotalUsd: savedTotalUsd,
                  selectedSkusLabel: savedProdSummary,
                  clientMentionedFilters: Boolean(existingCust?.commercialState?.escalationContext?.clientMentionedFilters),
                  reasonOverride: "SOLICITUD DIRECTA DE ASESOR (Botón Reactivación WhatsApp)",
                  urgency: "alta",
                  dispatchTimingPhrase: getDispatchTimingPhraseEC(),
                });
                await flagCustomerHumanEscalation({
                  phoneOrSession: sessionId,
                  reason: verifiedEsc.reason,
                  summary: savedProdSummary || "Cliente solicitó hablar con asesor desde botón de reactivación",
                  urgency: "alta",
                  customerName: existingCust?.name ?? contactName ?? null,
                  customerPhone: from,
                  city: effCity,
                  adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                  adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                  quotedTotalUsd: savedTotalUsd,
                  vehicleLabel: savedVehicleLabel,
                  quotedSummary: savedProdSummary,
                  confirmedByClient: verifiedEsc.confirmedByClient,
                  missingFieldsAsked: verifiedEsc.missingFieldsAsked,
                  actionNeeded: "Atender personalmente al cliente por WhatsApp (pulsó 💬 Hablar con asesor).",
                  howToHandle: verifiedEsc.howToHandle,
                  suggestedReply: verifiedEsc.suggestedReply,
                  paymentStatusLabel: verifiedEsc.paymentStatusLabel,
                  modalidadEntrega: verifiedEsc.modalidadEntrega,
                  comprobanteRecibido: false,
                  recentMessages: recent,
                  sendLiveAlerts: true,
                });
                await sendMetaWhatsAppReply(targetPhoneId, from, advisorReply);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: advisorReply,
                  intentTag: "escalamiento_humano",
                  adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                  adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                });
              });
              continue;
            }

            if (btnCtx.isVehicleSpecRequest && btnCtx.directContextReply) {
              const specReply = btnCtx.directContextReply;
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody || "🚗 Indicar año/motor",
                  intentTag: "reactivation_vehicle_spec_inbound",
                  adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                  adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                });
                await cancelPendingReactivationTouches(sessionId, "CLIENT_REPLIED_VEHICLE_SPEC_BUTTON");
                await sendMetaWhatsAppReply(targetPhoneId, from, specReply);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: specReply,
                  intentTag: "reactivation_vehicle_spec_prompt",
                  adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                  adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                });
              });
              continue;
            }

            if (btnCtx.isReactivationReply && btnCtx.syntheticUserPromptForMilo) {
              textBody = btnCtx.syntheticUserPromptForMilo;
            }
            const muteVerdict = evaluateHumanEscalationMuteLock({
              needsHuman: existingCust?.needsHuman,
              escalatedAt: existingCust?.escalatedAt,
              lastHumanInterventionAt: existingCust?.commercialState?.escalationContext?.lastHumanInterventionAt ?? null,
              humanTakeoverUntil: existingCust?.humanTakeoverUntil ?? null,
            });

            if (muteVerdict.muted) {
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: textBody,
                  intentTag: muteVerdict.humanTakeoverActive
                    ? "human_takeover_inbound"
                    : "human_mute_lock_inbound",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });

                // Si el administrador tomó el hilo desde Telegram (`human_takeover`),
                // alertar de inmediato a Telegram/Grupo y aplicar Guardia Anti-Ghosting 15m en horario comercial EC.
                if (muteVerdict.humanTakeoverActive) {
                  await recordClientMessageDuringTakeover(sessionId);
                  const antiGhost = evaluateHumanTakeoverAntiGhosting({
                    lastClientMsgAt: existingCust?.humanTakeoverLastClientMsgAt ?? null,
                    lastHumanReplyAt:
                      existingCust?.lastHumanReplyAt ??
                      existingCust?.commercialState?.escalationContext?.lastHumanInterventionAt ??
                      null,
                    isMedia: false,
                  });
                  const recent = await getRecentMessages(sessionId, 6);
                  const transcript = formatRecentTranscriptForAlert(recent, 6);
                  const safeName = sanitizeCustomerName(existingCust?.name ?? contactName) || "Cliente WhatsApp";
                  const cityLbl = existingCust?.city || "Por confirmar";
                  const relayHtml =
                    `💬 <b>MENSAJE EN VIVO DEL CLIENTE (MODO HUMANO ACTIVO)</b>\n` +
                    `<b>Cliente:</b> ${escapeTelegramHtml(safeName)} | <b>Tel:</b> <code>${escapeTelegramHtml(from)}</code> | ${escapeTelegramHtml(cityLbl)}\n\n` +
                    `📩 <b>Acaba de escribir:</b>\n"${escapeTelegramHtml(textBody.slice(0, 600))}"\n\n` +
                    `🗣️ <b>ÚLTIMOS 6 MENSAJES:</b>\n${escapeTelegramHtml(transcript)}\n\n` +
                    `${antiGhost.shouldReactivateAssistedReception ? "⚠️ <b>ANTI-GHOSTING ACTIVADO (&gt;=15m sin respuesta humana):</b> Milo envió recepción asistida.\n" : ""}` +
                    `<i>↩️ Haz Reply a este mensaje para responder por WhatsApp Oficial.</i>`;
                  await Promise.all([
                    sendTelegramAlert(relayHtml, {
                      parseMode: "HTML",
                      replyMarkup: buildEscalationInlineKeyboard(from),
                    }),
                    sendTelegramOperationsGroupAlert(
                      `💬 <b>Mensaje cliente en espera:</b> ${escapeTelegramHtml(safeName)} (<code>+${escapeTelegramHtml(from)}</code>): "${escapeTelegramHtml(textBody.slice(0, 260))}"\n📲 <a href="https://wa.me/${escapeTelegramHtml(from)}">Responder por WhatsApp</a>`
                    ).catch(() => ({ ok: false })),
                  ]);
                  if (antiGhost.shouldReactivateAssistedReception && antiGhost.assistedReceptionReply) {
                    await sendMetaWhatsAppReply(targetPhoneId, from, antiGhost.assistedReceptionReply);
                    await insertMessage({
                      sessionId,
                      channel: "whatsapp",
                      role: "assistant",
                      content: antiGhost.assistedReceptionReply,
                      intentTag: "anti_ghosting_assisted_reception",
                    });
                  }
                  console.log("[MiloWebhook] HUMAN_TAKEOVER_RELAYED_TO_TG", {
                    toSuffix: from.slice(-4),
                    reason: muteVerdict.reason,
                    antiGhostActivated: antiGhost.shouldReactivateAssistedReception,
                  });
                  return;
                }

                // Regla 5 (Des-trabe Conversacional Anti-Loop): si el cliente responde con datos parciales
                // (ej. "Envío a cuenca", RUC, nombre o vehículos), actualiza contexto, refresca resumen
                // ejecutivo a Edwin y responde 1 sola confirmación ágil sin repetir preguntas ya contestadas.
                const postUpdate = processPostEscalationPartialData({
                  inboundText: textBody,
                  existingCity: existingCust?.city ?? null,
                  existingName: existingCust?.name ?? contactName,
                  existingVehicleLabel: formatVehicleLabel(existingCust?.activeVehicle ?? null) || null,
                  existingContext: {
                    ...(existingCust?.commercialState?.escalationContext ?? {}),
                    adTag:
                      existingCust?.commercialState?.escalationContext?.adTag ??
                      adAttribution?.adTag ??
                      existingCust?.adTag ??
                      null,
                    adId:
                      existingCust?.commercialState?.escalationContext?.adId ??
                      adAttribution?.adId ??
                      existingCust?.adId ??
                      null,
                  },
                  catalogEntries: privatePricing as BulkCatalogSku[],
                  dispatchTimingPhrase: getDispatchTimingPhraseEC(),
                });

                if (postUpdate.hasNewData) {
                  const nextCommercialState: CommercialState = {
                    cartItems: existingCust?.commercialState?.cartItems ?? [],
                    discussedCategories: existingCust?.commercialState?.discussedCategories ?? [],
                    batteryTradeIn: existingCust?.commercialState?.batteryTradeIn ?? null,
                    salesStage: existingCust?.commercialState?.salesStage ?? "cotizacion",
                    lastSuggestedItems: existingCust?.commercialState?.lastSuggestedItems ?? [],
                    lastRecommendedSkus: existingCust?.commercialState?.lastRecommendedSkus ?? [],
                    escalationContext: postUpdate.updatedContext,
                    updatedAt: new Date().toISOString(),
                  };

                  await upsertCustomer({
                    phoneOrSession: sessionId,
                    name: postUpdate.updatedName ?? sanitizeCustomerName(existingCust?.name) ?? null,
                    activeVehicle: existingCust?.activeVehicle ?? null,
                    city: postUpdate.updatedCity ?? existingCust?.city ?? null,
                    customerType: existingCust?.customerType ?? "taller",
                    commercialState: nextCommercialState,
                    adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                    adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                    ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                    adHeadline: adAttribution?.adHeadline ?? existingCust?.adHeadline ?? null,
                    funnelStage: existingCust?.funnelStage ?? "producto_cotizado",
                  });

                  await flagCustomerHumanEscalation({
                    phoneOrSession: sessionId,
                    reason: postUpdate.updatedEscalation.reason,
                    summary:
                      postUpdate.updatedContext.confirmedSummary ||
                      existingCust?.escalationSummary ||
                      textBody.slice(0, 240),
                    urgency: postUpdate.updatedEscalation.urgency,
                    customerName: postUpdate.updatedName,
                    customerPhone: from,
                    city: postUpdate.updatedCity,
                    adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                    vehicleLabel: postUpdate.updatedVehicleText,
                    confirmedByClient: postUpdate.updatedEscalation.confirmedByClient,
                    missingFieldsAsked: postUpdate.updatedEscalation.missingFieldsAsked,
                    actionNeeded: postUpdate.updatedEscalation.actionNeeded,
                    howToHandle: postUpdate.updatedEscalation.howToHandle,
                    suggestedReply: postUpdate.updatedEscalation.suggestedReply,
                    paymentStatusLabel: postUpdate.updatedEscalation.paymentStatusLabel,
                    modalidadEntrega: postUpdate.updatedEscalation.modalidadEntrega,
                    comprobanteRecibido: postUpdate.updatedEscalation.comprobanteRecibido,
                    sendLiveAlerts: true,
                    isUpdate: true,
                    forceRefresh: true,
                  });

                  if (postUpdate.shouldReplyToClient && postUpdate.clientAckReply) {
                    const cleanAck = sanitizeMiloLogisticsText(postUpdate.clientAckReply, new Date(), {
                      isPedernalesLocal: isPedernalesLocalCity(postUpdate.updatedCity),
                    });
                    await sendMetaWhatsAppReply(targetPhoneId, from, cleanAck);
                    await insertMessage({
                      sessionId,
                      channel: "whatsapp",
                      role: "assistant",
                      content: cleanAck,
                      intentTag: "post_escalation_context_update",
                      adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                      adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                      ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                    });
                  }

                  console.log("[MiloWebhook] POST_ESCALATION_CONTEXT_REFRESHED", {
                    toSuffix: from.slice(-4),
                    newFields: postUpdate.newFieldKeys,
                    replied: postUpdate.shouldReplyToClient,
                  });
                  return;
                }

                // Si un cliente escalado por urgencia en Pedernales comparte su Pin GPS, confirmar recepción al instante
                if (textBody.startsWith("[Pin GPS WhatsApp:")) {
                  const gpsAck =
                    "Recibido tu pin de ubicación GPS en Pedernales. Nuestro técnico motorizado ya tiene el punto para salir en 15 minutos con tu batería, multímetro y pago al recibir.";
                  await sendMetaWhatsAppReply(targetPhoneId, from, gpsAck);
                  await insertMessage({
                    sessionId,
                    channel: "whatsapp",
                    role: "assistant",
                    content: gpsAck,
                    intentTag: "urgencia_gps_pedernales_ack",
                    adId: adAttribution?.adId ?? existingCust?.adId ?? null,
                    adTag: adAttribution?.adTag ?? existingCust?.adTag ?? null,
                    ctwaClid: adAttribution?.ctwaClid ?? existingCust?.ctwaClid ?? null,
                  });
                }

                // Aunque no haya datos estructurados nuevos, reenviar el mensaje a Telegram si está escalado
                const recent = await getRecentMessages(sessionId, 6);
                const transcript = formatRecentTranscriptForAlert(recent, 6);
                const safeName = sanitizeCustomerName(existingCust?.name ?? contactName) || "Cliente WhatsApp";
                const relayHtml =
                  `💬 <b>NUEVO MENSAJE EN HILO ESCALADO</b>\n` +
                  `<b>Cliente:</b> ${escapeTelegramHtml(safeName)} | <b>Tel:</b> <code>${escapeTelegramHtml(from)}</code> | ${escapeTelegramHtml(existingCust?.city || "Por confirmar")}\n\n` +
                  `📩 <b>Escribió:</b> "${escapeTelegramHtml(textBody.slice(0, 500))}"\n\n` +
                  `🗣️ <b>ÚLTIMOS 6 MENSAJES:</b>\n${escapeTelegramHtml(transcript)}\n\n` +
                  `<i>↩️ Haz Reply para responder directo por WhatsApp Oficial.</i>`;
                await sendTelegramAlert(relayHtml, {
                  parseMode: "HTML",
                  replyMarkup: buildEscalationInlineKeyboard(from),
                });

                console.log("[MiloWebhook] HUMAN_ESCALATION_MUTE_LOCK_ACTIVE", {
                  toSuffix: from.slice(-4),
                  reason: muteVerdict.reason,
                });
              });
              continue;
            }

            // Fase 1 (Postgres Atómico Serverless): persiste de inmediato el mensaje entrante
            // y actualiza atómicamente `last_inbound_nonce` + `last_inbound_at` sin RAM compartida.
            const reg = await registerInboundBurstMessage({
              sessionId,
              channel: "whatsapp",
              content: textBody,
              adId: adAttribution?.adId ?? null,
              adTag: adAttribution?.adTag ?? null,
              ctwaClid: adAttribution?.ctwaClid ?? null,
            });
            pendingWaBursts.push({
              sessionId,
              from,
              targetPhoneId,
              entryId,
              msgId: msg.id,
              msgTimestamp: msg.timestamp,
              contactName,
              adAttribution,
              existingCust,
              nonce: reg.nonce,
            });
            continue;
          }

          if (msg.type === "audio") {
            const audioId = msg.audio?.id || "";
            const audioMime = msg.audio?.mime_type || "audio/ogg";
            const dedupKey = msg.id ? `wa:${msg.id}` : `wa_aud:${from}:${audioId}`;
            if (!(await claimWebhookMessageId(dedupKey))) continue;

            // UX Instantánea V3.1 (<300ms): marcar leído + "escribiendo..." antes de descargar/transcribir audio
            const instantTypingAck = sendWhatsAppTypingIndicator(targetPhoneId, msg.id, waToken);
            const sessionId = `wa:${from}`;
            const [, , existingCust] = await Promise.all([
              Promise.race([instantTypingAck, sleepMs(260)]),
              cancelPendingReactivationTouches(sessionId, "CLIENT_REPLIED"),
              getCustomer(sessionId),
            ]);
            const muteVerdict = evaluateHumanEscalationMuteLock({
              needsHuman: existingCust?.needsHuman,
              escalatedAt: existingCust?.escalatedAt,
              lastHumanInterventionAt: existingCust?.commercialState?.escalationContext?.lastHumanInterventionAt ?? null,
              humanTakeoverUntil: existingCust?.humanTakeoverUntil ?? null,
            });

            // Transcribir en línea antes del debounce PG (Groq Whisper <= 2.2s + guardia idioma ES + "1540"->"15W-40")
            let transcriptText = "";
            let transcribeFailReason: string | null = null;
            if (audioId && waToken && isAudioTranscriptionConfigured()) {
              const dl = await downloadMetaWhatsAppMedia(audioId, waToken);
              if (dl.ok && dl.buffer) {
                const tr = await transcribeAudioBuffer({
                  buffer: dl.buffer,
                  mimeType: dl.mimeType || audioMime,
                });
                if (tr.ok && tr.text) {
                  transcriptText = tr.text;
                } else {
                  transcribeFailReason = tr.reason || "transcription_empty";
                }
              } else {
                transcribeFailReason = dl.reason || "audio_download_failed";
              }
            } else {
              transcribeFailReason = "audio_transcription_unconfigured";
            }

            // Si está en pausa humana: JAMÁS descartar silenciosamente — guardar transcripción y reenviar a Telegram
            if (muteVerdict.muted) {
              queuedJobs.push(async () => {
                const loggedAudio = transcriptText
                  ? `[Nota de voz transcrita]: ${transcriptText}`
                  : `[Nota de voz sin transcripción legible (${transcribeFailReason || "error"})]`;
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: loggedAudio,
                  intentTag: "audio_voice_note_muted",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                const safeName = sanitizeCustomerName(existingCust?.name ?? contactName) || "Cliente WhatsApp";
                await sendTelegramAlert(
                  `🎙️ <b>NOTA DE VOZ EN HILO HUMANO</b>\n` +
                    `<b>Cliente:</b> ${escapeTelegramHtml(safeName)} | <code>+${escapeTelegramHtml(from)}</code>\n` +
                    `📝 <b>Transcripción:</b> "${escapeTelegramHtml(loggedAudio.slice(0, 500))}"`,
                  { parseMode: "HTML", replyMarkup: buildEscalationInlineKeyboard(from) }
                );
              });
              continue;
            }

            if (!transcriptText) {
              queuedJobs.push(async () => {
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: `[Nota de voz no legible: ${transcribeFailReason || "asr_fallback"}]`,
                  intentTag: "audio_transcription_failed",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                await sendMetaWhatsAppReply(targetPhoneId, from, AUDIO_FALLBACK_REPLY_ES);
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "assistant",
                  content: AUDIO_FALLBACK_REPLY_ES,
                  intentTag: "audio_transcription_failed",
                });
              });
              continue;
            }

            // Encolar audio transcrito dentro del PG Burst Debouncer unificado (cero respuestas duplicadas con texto!)
            const regAudio = await registerInboundBurstMedia({
              sessionId,
              mediaType: "audio",
              mediaId: audioId || `aud_${Date.now()}`,
              mimeType: audioMime,
              transcriptText,
              adId: adAttribution?.adId ?? null,
              adTag: adAttribution?.adTag ?? null,
              ctwaClid: adAttribution?.ctwaClid ?? null,
            });
            pendingWaBursts.push({
              sessionId,
              from,
              targetPhoneId,
              entryId,
              msgId: msg.id,
              msgTimestamp: msg.timestamp,
              contactName,
              adAttribution,
              existingCust,
              nonce: regAudio.nonce,
              hasMedia: false,
            });
            continue;
          }

          if (msg.type === "image" || msg.type === "document") {
            const mediaId = msg.type === "image" ? msg.image?.id || "" : msg.document?.id || "";
            const filename = msg.type === "document" ? msg.document?.filename || "comprobante.pdf" : "adjunto_whatsapp.jpg";
            const caption = msg.type === "image" ? msg.image?.caption || "" : msg.document?.caption || "";
            const mimeType = msg.type === "image" ? msg.image?.mime_type || "image/jpeg" : msg.document?.mime_type || "application/pdf";
            const dedupKey = msg.id ? `wa:${msg.id}` : `wa_doc:${from}:${mediaId}`;
            if (!(await claimWebhookMessageId(dedupKey))) continue;

            // UX Instantánea V3.1 (<300ms): marcar leído + "escribiendo..." antes del debounce y Vision HIGH
            const instantTypingAck = sendWhatsAppTypingIndicator(targetPhoneId, msg.id, waToken);
            const sessionId = `wa:${from}`;
            const [, , existingCust] = await Promise.all([
              Promise.race([instantTypingAck, sleepMs(260)]),
              cancelPendingReactivationTouches(sessionId, "CLIENT_REPLIED"),
              getCustomer(sessionId),
            ]);
            const muteVerdict = evaluateHumanEscalationMuteLock({
              needsHuman: existingCust?.needsHuman,
              escalatedAt: existingCust?.escalatedAt,
              lastHumanInterventionAt: existingCust?.commercialState?.escalationContext?.lastHumanInterventionAt ?? null,
              humanTakeoverUntil: existingCust?.humanTakeoverUntil ?? null,
            });

            // Si un humano está activamente atendiendo: registrar, reenviar foto urgente a Telegram/Grupo y aplicar Guardia Anti-Ghosting 15m
            if (muteVerdict.humanTakeoverActive) {
              queuedJobs.push(async () => {
                await recordClientMessageDuringTakeover(sessionId);
                const antiGhost = evaluateHumanTakeoverAntiGhosting({
                  lastClientMsgAt: existingCust?.humanTakeoverLastClientMsgAt ?? null,
                  lastHumanReplyAt:
                    existingCust?.lastHumanReplyAt ??
                    existingCust?.commercialState?.escalationContext?.lastHumanInterventionAt ??
                    null,
                  isMedia: true,
                });
                await insertMessage({
                  sessionId,
                  channel: "whatsapp",
                  role: "user",
                  content: `[Adjunto WhatsApp ${msg.type}: ${filename}${caption ? ` — "${caption.slice(0, 120)}"` : ""}]`,
                  intentTag: "human_takeover_media",
                  adId: adAttribution?.adId ?? null,
                  adTag: adAttribution?.adTag ?? null,
                  ctwaClid: adAttribution?.ctwaClid ?? null,
                });
                const dl = mediaId && waToken ? await downloadMetaWhatsAppMediaHighRes(mediaId, waToken) : null;
                const safeName = sanitizeCustomerName(existingCust?.name ?? contactName) || "Cliente WhatsApp";
                const capHtml =
                  `📎 <b>ADJUNTO EN MODO HUMANO ACTIVO</b>\n` +
                  `<b>Cliente:</b> ${escapeTelegramHtml(safeName)} | <code>+${escapeTelegramHtml(from)}</code>\n` +
                  `🗂️ ${escapeTelegramHtml(filename)}${caption ? ` · <i>"${escapeTelegramHtml(caption.slice(0, 140))}"</i>` : ""}` +
                  `${antiGhost.shouldReactivateAssistedReception ? "\n⚠️ <b>ANTI-GHOSTING (&gt;=15m):</b> Milo envió acuse de recepción asistida." : ""}`;
                if (dl?.ok && dl.buffer) {
                  await sendTelegramMediaAlert({
                    buffer: dl.buffer,
                    mimeType: dl.mimeType || mimeType,
                    filename,
                    captionHtml: capHtml,
                    replyMarkup: buildEscalationInlineKeyboard(from),
                  });
                } else {
                  await sendTelegramAlert(capHtml, {
                    parseMode: "HTML",
                    replyMarkup: buildEscalationInlineKeyboard(from),
                  });
                }
                await sendTelegramOperationsGroupAlert(
                  `📎 <b>Foto/Archivo de cliente en espera:</b> ${escapeTelegramHtml(safeName)} (<code>+${escapeTelegramHtml(from)}</code>) · ${escapeTelegramHtml(filename)}\n📲 <a href="https://wa.me/${escapeTelegramHtml(from)}">Atender por WhatsApp</a>`
                ).catch(() => ({ ok: false }));
                if (antiGhost.shouldReactivateAssistedReception && antiGhost.assistedReceptionReply) {
                  await sendMetaWhatsAppReply(targetPhoneId, from, antiGhost.assistedReceptionReply);
                  await insertMessage({
                    sessionId,
                    channel: "whatsapp",
                    role: "assistant",
                    content: antiGhost.assistedReceptionReply,
                    intentTag: "anti_ghosting_assisted_reception",
                  });
                }
              });
              continue;
            }

            // Encolar foto/PDF dentro del PG Burst Debouncer unificado (fusiona 2+ fotos + texto en 1 solo turno!)
            const regMedia = await registerInboundBurstMedia({
              sessionId,
              mediaType: msg.type,
              mediaId: mediaId || `media_${Date.now()}`,
              mimeType,
              filename,
              caption,
              adId: adAttribution?.adId ?? null,
              adTag: adAttribution?.adTag ?? null,
              ctwaClid: adAttribution?.ctwaClid ?? null,
            });
            pendingWaBursts.push({
              sessionId,
              from,
              targetPhoneId,
              entryId,
              msgId: msg.id,
              msgTimestamp: msg.timestamp,
              contactName,
              adAttribution,
              existingCust,
              nonce: regMedia.nonce,
              hasMedia: true,
            });
          }
        }
      }
    }

    // Fase 2 (Postgres Atómico Serverless V3): consolida texto + audios + 1..4 fotos/PDF en 1 solo turno (<8s P95).
    if (pendingWaBursts.length > 0) {
      const anyMediaBurst = pendingWaBursts.some((b) => b.hasMedia);
      const debounceWindowMs = anyMediaBurst
        ? Math.min(3200, Math.max(2500, resolvePgDebounceWindowMs()))
        : Math.min(2500, resolvePgDebounceWindowMs());
      await sleepMs(debounceWindowMs);

      const claimResults = await Promise.all(
        pendingWaBursts.map(async (item) => ({
          item,
          claim: await claimInboundBurstIfWinner(item.sessionId, item.nonce),
        }))
      );

      for (const { item, claim } of claimResults) {
        if (!claim.won || !claim.consolidatedText) {
          supersededCount += 1;
          console.log("[MiloWebhook] PG_DEBOUNCE_SUPERSEDED", {
            toSuffix: item.from.slice(-4),
            expectedNonce: claim.expectedNonce,
            currentNonce: claim.currentNonce,
            storageMode: claim.storageMode,
          });
          continue;
        }

        const consolidatedText = claim.consolidatedText;
        const burstMessageIds = claim.burstMessageIds;
        const burstCount = claim.messageCount;

        queuedJobs.push(async () => {
          await withWhatsAppTypingIndicator(item.targetPhoneId, item.msgId, waToken, async () => {
            // 1. Reclamar adjuntos multimodales consolidados de este burst (fotos, PDFs, audios)
            const [burstMediaItems, freshCust, pendingOrder, stockMap] = await Promise.all([
              claimPendingInboundBurstMedia(item.sessionId),
              getCustomer(item.sessionId),
              getLatestOrderNeedingReceipt(item.sessionId),
              getLiveInventoryStockMap60s().catch(() => null),
            ]);

            const visualMediaItems = burstMediaItems.filter(
              (m): m is InboundBurstMediaRecord => m.mediaType === "image" || m.mediaType === "document"
            );

            // Resolver `isNational` con contexto real (ciudad en perfil, ciudad en texto/caption, o ad_tag nacional aunque ad_tag sea NULL)
            const cityInBurstText = extractCityFromText(consolidatedText);
            const effCityForMedia = cityInBurstText || freshCust?.city || item.existingCust?.city || null;
            const adTagUpper = (
              item.adAttribution?.adTag ||
              freshCust?.adTag ||
              item.existingCust?.adTag ||
              ""
            ).toUpperCase();
            const isPedLocalImg = isPedernalesLocalCity(effCityForMedia);
            const isNationalImg =
              !isPedLocalImg &&
              (/^AD-B/i.test(adTagUpper) ||
                Boolean(effCityForMedia) ||
                /\b(env[ií]o\s+(?:nacional|gratis|a\s+)|quito|guayaquil|cuenca|ambato|santo\s+domingo|manta|portoviejo|esmeraldas|machala|ibarra|riobamba|loja)\b/i.test(
                  consolidatedText
                ));
            const hasRealPendingPaymentOrder =
              Boolean(pendingOrder) ||
              Boolean(freshCust?.commercialState?.humanizerState?.awaiting_payment_order) ||
              freshCust?.commercialState?.checkoutDraft?.state === "PAYMENT_PENDING";

            let mergedVisionAnalysis: AutomotiveVisionAnalysis | null = null;
            let primaryDownloadedBuffer: Buffer | null = null;
            let primaryDownloadedMime: string | null = null;
            let primaryMediaRecord: InboundBurstMediaRecord | null = null;

            if (visualMediaItems.length > 0) {
              // Analizar hasta 3 adjuntos en paralelo (soportando foto+foto bajo capó+etiqueta y PDF nativo Gemini 2.5 Flash)
              const toAnalyze = visualMediaItems.slice(-3);
              const settled = await Promise.allSettled(
                toAnalyze.map(async (mRec) => {
                  const dl = mRec.mediaId && waToken
                    ? await downloadMetaWhatsAppMediaHighRes(mRec.mediaId, waToken)
                    : { ok: false as const, buffer: undefined, mimeType: mRec.mimeType || undefined };
                  const buf = dl.ok && dl.buffer ? dl.buffer : Buffer.alloc(0);
                  const mime =
                    dl.ok && dl.mimeType && dl.mimeType !== "audio/ogg"
                      ? dl.mimeType
                      : mRec.mimeType || (mRec.mediaType === "document" ? "application/pdf" : "image/jpeg");
                  const analysis = await analyzeAutomotiveImageWithVision({
                    buffer: buf,
                    mimeType: mime,
                    caption: [mRec.caption, consolidatedText.replace(/\[Adjunto [^\]]+\]/g, "").trim()]
                      .filter(Boolean)
                      .join(" ")
                      .trim(),
                    filename: mRec.filename || undefined,
                    mediaId: mRec.mediaId,
                    hasPendingPaymentOrder: hasRealPendingPaymentOrder,
                    isNational: isNationalImg,
                    isPedernales: isPedLocalImg,
                    catalog: privatePricing as VisionCatalogRow[],
                    vehicleDb: VEHICLE_DATABASE,
                    stockMap,
                  });
                  return { mRec, buf, mime, analysis };
                })
              );

              const okItems = settled
                .filter(
                  (
                    r
                  ): r is PromiseFulfilledResult<{
                    mRec: InboundBurstMediaRecord;
                    buf: Buffer;
                    mime: string;
                    analysis: AutomotiveVisionAnalysis;
                  }> => r.status === "fulfilled"
                )
                .map((r) => r.value);

              if (okItems.length > 0) {
                mergedVisionAnalysis = mergeMultiImageAnalyses(okItems.map((x) => x.analysis));
                const chosen =
                  okItems.find((x) => x.analysis.routeToPaymentVerification) || okItems[okItems.length - 1];
                primaryDownloadedBuffer = chosen.buf.length > 0 ? chosen.buf : null;
                primaryDownloadedMime = chosen.mime;
                primaryMediaRecord = chosen.mRec;
              }

              // Determinar si es comprobante bancario (imagen o PDF) -> Motor Antifraude 5 Reglas + Tarjeta Caja 1-click
              const twoStage = classifyInboundImageTwoStage({
                caption: [primaryMediaRecord?.caption, consolidatedText].filter(Boolean).join(" "),
                filename: primaryMediaRecord?.filename,
                mimeType: primaryDownloadedMime || primaryMediaRecord?.mimeType,
                hasPendingPaymentOrder: hasRealPendingPaymentOrder,
                visionSummary: mergedVisionAnalysis ? `[${mergedVisionAnalysis.category}] ${mergedVisionAnalysis.summary}` : "",
                visionLooksLikeReceipt: mergedVisionAnalysis?.routeToPaymentVerification ?? null,
              });
              const looksLikeReceipt =
                mergedVisionAnalysis?.routeToPaymentVerification === true ||
                twoStage.finalCategory === "COMPROBANTE_TRANSFERENCIA";

              if (looksLikeReceipt) {
                const receiptRes = await handleIncomingPaymentReceipt({
                  sessionId: item.sessionId,
                  channel: "whatsapp",
                  mediaId: primaryMediaRecord?.mediaId ?? null,
                  mimeType: primaryDownloadedMime ?? primaryMediaRecord?.mimeType ?? null,
                  filename: primaryMediaRecord?.filename ?? "comprobante.pdf",
                  caption: primaryMediaRecord?.caption ?? mergedVisionAnalysis?.summary ?? "",
                  buffer: primaryDownloadedBuffer,
                  visionAnalysis: mergedVisionAnalysis,
                });
                await sendMetaWhatsAppReply(item.targetPhoneId, item.from, receiptRes.reply);
                return;
              }

              // CERO ESCALACIÓN Y CERO TELEGRAM SPAM EN FOTOS DE PRODUCTO (batería/vano motor/aceite/filtro/matrícula):
              // Persistir `lastMediaAnalysis` y cotizar directo conectado a stock real sin tarjeta de takeover.
              if (mergedVisionAnalysis) {
                const persistedMedia = toPersistedMediaAnalysis(mergedVisionAnalysis);
                const nextVisualState: CommercialState = {
                  cartItems: freshCust?.commercialState?.cartItems ?? [],
                  discussedCategories: freshCust?.commercialState?.discussedCategories ?? [],
                  batteryTradeIn: freshCust?.commercialState?.batteryTradeIn ?? null,
                  salesStage: freshCust?.commercialState?.salesStage ?? "descubrimiento",
                  lastSuggestedItems: freshCust?.commercialState?.lastSuggestedItems ?? [],
                  lastRecommendedSkus: freshCust?.commercialState?.lastRecommendedSkus ?? [],
                  escalationContext: freshCust?.commercialState?.escalationContext ?? null,
                  humanizerState: freshCust?.commercialState?.humanizerState ?? null,
                  checkoutDraft: freshCust?.commercialState?.checkoutDraft ?? null,
                  lastMediaAnalysis: persistedMedia,
                  unmappedDiagnosticAttempts: freshCust?.commercialState?.unmappedDiagnosticAttempts ?? 0,
                  preOrderType: freshCust?.commercialState?.preOrderType ?? null,
                  updatedAt: new Date().toISOString(),
                };
                await upsertCustomer({
                  phoneOrSession: item.sessionId,
                  name: freshCust?.name ?? item.contactName ?? null,
                  activeVehicle: freshCust?.activeVehicle ?? null,
                  city: effCityForMedia ?? freshCust?.city ?? null,
                  customerType: freshCust?.customerType ?? "particular",
                  commercialState: nextVisualState,
                  adId: freshCust?.adId ?? item.adAttribution?.adId ?? null,
                  adTag: freshCust?.adTag ?? item.adAttribution?.adTag ?? null,
                  ctwaClid: freshCust?.ctwaClid ?? item.adAttribution?.ctwaClid ?? null,
                  adHeadline: freshCust?.adHeadline ?? item.adAttribution?.adHeadline ?? null,
                  funnelStage: freshCust?.funnelStage ?? "chat_iniciado",
                });
              }
            }

            const effectivePrompt = mergedVisionAnalysis
              ? [
                  consolidatedText.replace(/\[Adjunto [^\]]+\]/g, "").trim(),
                  `[Análisis visual foto cliente: [${mergedVisionAnalysis.category}] ${mergedVisionAnalysis.summary}]`,
                ]
                  .filter(Boolean)
                  .join(" ")
              : consolidatedText;

            const hermes = await generateHermesReply(effectivePrompt, [], {
              sessionId: item.sessionId,
              channel: "whatsapp",
              customerName: item.contactName,
              customerPhone: item.from,
              adAttribution: item.adAttribution,
              skipPersistUserMessage: true,
              burstMessageIds,
              isImageAttachment: visualMediaItems.length > 0,
              imageCaption: primaryMediaRecord?.caption ?? null,
              imageFilename: primaryMediaRecord?.filename ?? null,
              visionAnalysis: mergedVisionAnalysis,
              timeoutMs: 7500,
            });
            // Guardia anti-doble-respuesta: si el cliente envió otro mensaje mientras Milo pensaba,
            // suprimir esta respuesta obsoleta para que el turno consolidado más reciente responda 1 sola vez.
            const stillLatest = await isInboundNonceStillCurrent(item.sessionId, claim.expectedNonce);
            if (!stillLatest) {
              console.log("[MiloWebhook] SUPPRESSED_STALE_REPLY_NEWER_BURST", {
                toSuffix: item.from.slice(-4),
                expectedNonce: claim.expectedNonce,
              });
              return;
            }
            const bubbles = hermes.bubbles?.length ? hermes.bubbles.slice(0, 1) : [hermes.reply];
            let lastSendRes = { ok: false, status: 0 };
            for (const bubble of bubbles) {
              lastSendRes = await sendMetaWhatsAppReply(item.targetPhoneId, item.from, bubble);
            }
            // CRM Recordatorios + Seguimiento Automático 18h (Ventana Gratuita <= 23h Meta · 0 costo)
            try {
              await syncLeadFollowupsAfterTurn({
                sessionId: item.sessionId,
                customerPhone: item.from,
                customerName: item.contactName ?? item.existingCust?.name ?? null,
                vehicleLabel: formatVehicleLabel(hermes.activeVehicle ?? item.existingCust?.activeVehicle ?? null) || null,
                sourceMessage: effectivePrompt,
                orderCreated: hermes.orderCreated,
                quotedTotalUsd: hermes.quotedTotalUsd ?? null,
                matchedSkusCount: hermes.matchedSkus.length,
              });
            } catch (fuErr) {
              console.warn(
                "[MiloWebhook] followup_capture_nonfatal",
                fuErr instanceof Error ? fuErr.message : String(fuErr)
              );
            }
            // Alerta Ejecutiva de Cierre Asistido (Warm-Quote Alert):
            // PROHIBIDO interrumpir en Turno 1 antes de tener vehículo+año calificados Y modalidad (Local vs Nacional).
            if (
              !hermes.escalatedToHuman &&
              !hermes.orderCreated &&
              (hermes.turnCount ?? 1) >= 2 &&
              hermes.intentTag !== "producto_sin_stock" &&
              hermes.intentTag !== "fuera_de_tema" &&
              hermes.intentTag !== "pregunta_ilogica"
            ) {
              const effVehicle = hermes.activeVehicle ?? item.existingCust?.activeVehicle ?? null;
              const vehLabel = formatVehicleLabel(effVehicle) || null;
              const hasVehYear = Boolean(effVehicle?.year) || /\b(19[89]\d|20[0-2]\d)\b/.test(vehLabel || "");
              const effCity = hermes.city ?? item.existingCust?.city ?? null;
              const effAdTag = item.adAttribution?.adTag ?? item.existingCust?.adTag ?? null;
              const modalityConfirmed =
                Boolean(effCity && effCity.trim().length > 1) ||
                Boolean(effAdTag && /^AD-B/i.test(effAdTag)) ||
                Boolean(hermes.preOrderType);
              const hasQuoteSignal =
                Boolean(vehLabel) &&
                hasVehYear &&
                modalityConfirmed &&
                ((hermes.quotedTotalUsd !== null && hermes.quotedTotalUsd > 0) || hermes.matchedSkus.length > 0);
              if (hasQuoteSignal) {
                try {
                  await dispatchWarmQuoteStaffAlert({
                    sessionId: item.sessionId,
                    customerPhone: item.from,
                    customerName: item.contactName ?? item.existingCust?.name ?? null,
                    city: effCity,
                    adTag: effAdTag,
                    vehicleLabel: vehLabel,
                    hasVehicleYear: hasVehYear,
                    turnCount: hermes.turnCount ?? 1,
                    modalityConfirmed,
                    intentTag: hermes.intentTag,
                    escalatedToHuman: Boolean(hermes.escalatedToHuman),
                    orderCreated: Boolean(hermes.orderCreated),
                    matchedSkus: hermes.matchedSkus,
                    quotedTotalUsd: hermes.quotedTotalUsd ?? null,
                    lastUserMessage: consolidatedText,
                    sendLiveAlerts: true,
                  });
                } catch (wqErr) {
                  console.warn(
                    "[MiloWebhook] warm_quote_alert_nonfatal",
                    wqErr instanceof Error ? wqErr.message : String(wqErr)
                  );
                }
              }
            }
            // CAPI Calidad: emitir QualifiedLead SOLO ante Pedido Confirmado o Intención Real de Pago
            if (
              (hermes.orderCreated || hermes.paymentClosingIntentReady) &&
              hermes.quotedTotalUsd &&
              hermes.quotedTotalUsd > 0
            ) {
              const qlInput = {
                from: item.from,
                eventName: "QualifiedLead" as const,
                valueUsd: hermes.quotedTotalUsd,
                currency: "USD",
                city: hermes.city,
                skus: hermes.matchedSkus,
                ctwaClid: item.adAttribution?.ctwaClid ?? item.existingCust?.ctwaClid ?? null,
                adId: item.adAttribution?.adId ?? item.existingCust?.adId ?? null,
                wabaId: item.entryId || null,
                timestamp: item.msgTimestamp,
              };
              const qlEvId = buildLifecycleCapiPayload(qlInput, process.env).data[0].event_id;
              if (await claimWebhookMessageId(`capi:${qlEvId}`)) {
                const qlRes = await sendLifecycleCapiEvent(qlInput);
                await recordConversionEvent({
                  sessionId: item.sessionId,
                  eventName: "QualifiedLead",
                  adId: qlInput.adId,
                  adTag: item.adAttribution?.adTag ?? item.existingCust?.adTag ?? null,
                  ctwaClid: qlInput.ctwaClid,
                  valueUsd: hermes.quotedTotalUsd,
                  skusUsed: hermes.matchedSkus,
                  metaCapiSent: Boolean(qlRes.ok && !qlRes.dryRun),
                });
                console.log("[MiloWebhook] capi_qualified_lead_result", qlRes);
              }
            }
            console.log("[MiloWebhook] wa_reply_result", {
              targetPhoneId: item.targetPhoneId,
              toSuffix: item.from.slice(-4),
              ok: lastSendRes.ok,
              status: lastSendRes.status,
              bubbles: bubbles.length,
              burstCount,
              nonce: claim.expectedNonce,
              storageMode: claim.storageMode,
              model: hermes.model,
              usedFallback: hermes.usedFallback,
            });
          });
        });
      }
    }

    if (queuedJobs.length > 0) {
      after(async () => {
        const results = await Promise.allSettled(queuedJobs.map((job) => job()));
        for (const res of results) {
          if (res.status === "rejected") {
            console.error(
              "[MiloWebhook] background_job_error",
              res.reason instanceof Error ? res.reason.message : String(res.reason)
            );
          }
        }
      });
    }

    if (queuedJobs.length === 0 && supersededCount > 0) {
      return NextResponse.json(
        { status: "superseded", object: objType, queued: 0, superseded: supersededCount },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { status: "ok", object: objType, queued: queuedJobs.length, superseded: supersededCount },
      { status: 200 }
    );
  } catch (err) {
    console.error("[MiloWebhook] route_exception", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ status: "ignored" }, { status: 200 });
  }
}
