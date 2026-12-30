import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  approveOrderPayment,
  buildApprovedDispatchMessage,
  buildRejectedPaymentMessage,
  cleanupExpiredZombieLocks,
  confirmCustomerClosePaid,
  generateAndSaveWeeklyAudit,
  getAdminDashboardSnapshot,
  getCustomer,
  getLiveInventoryStockMap60s,
  getRecentMessages,
  insertMessage,
  recordConversionEvent,
  rejectOrderPayment,
  releaseExpiredInventoryReservations,
  resolveCustomerHumanEscalation,
  resolveStaffWhatsAppPhone,
  seedInventoryStockFromCatalog,
  sendWhatsAppTextDirect,
  setCustomerHumanTakeover,
  updateOrderStatus,
  upsertCustomer,
  type ChannelType,
  type OrderStatus,
} from "@/lib/hermesDb";
import { getAudioTranscriberRuntimeConfig } from "@/lib/audioTranscriber";
import { getEcuadorFleetFitmentStatsV37 } from "@/data/ecuadorFleetFitment2026";
import { generateHermesReply } from "@/lib/hermesEngine";
import { getMiloVisionRuntimeConfig } from "@/lib/miloVisionEngine";
import { sendLifecycleCapiEvent } from "@/lib/metaCapi";
import { buildStaffDispatchOrderText } from "@/lib/miloB2bCloser";
import {
  HUMAN_TAKEOVER_DEFAULT_MS,
  isPedernalesLocalCity,
  sanitizeMiloLogisticsText,
} from "@/lib/miloLogisticsPolicy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAuthorizedAdmin(req: NextRequest): { configured: boolean; authorized: boolean } {
  const adminKey = (process.env.HERMES_ADMIN_KEY || "").trim();
  const cronSecret = (process.env.CRON_SECRET || "").trim();

  if (!adminKey && !cronSecret) {
    return { configured: false, authorized: false };
  }

  const headerKey = (req.headers.get("x-hermes-admin-key") || "").trim();
  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const candidate = headerKey || bearerKey;
  if (!candidate) {
    return { configured: true, authorized: false };
  }

  if (adminKey && safeEqual(adminKey, candidate)) {
    return { configured: true, authorized: true };
  }
  if (cronSecret && bearerKey && safeEqual(cronSecret, bearerKey)) {
    return { configured: true, authorized: true };
  }

  return { configured: true, authorized: false };
}

function authErrorResponse(configured: boolean) {
  if (!configured) {
    return NextResponse.json(
      { ok: false, error: "HERMES_ADMIN_KEY no está configurada en las variables de entorno del servidor." },
      { status: 503 }
    );
  }
  return NextResponse.json({ ok: false, error: "No autorizado." }, { status: 401 });
}

export async function GET(req: NextRequest) {
  try {
    const auth = isAuthorizedAdmin(req);
    if (!auth.configured || !auth.authorized) {
      return authErrorResponse(auth.configured);
    }

    const { searchParams } = new URL(req.url);
    const daysRaw = Number(searchParams.get("days") || "7");
    const days = Number.isFinite(daysRaw) ? daysRaw : 7;
    const view = (searchParams.get("view") || "").toLowerCase();

    if (view === "health_v3") {
      const expiredReservationsReleased = await releaseExpiredInventoryReservations().catch(() => 0);
      const stockMap = await getLiveInventoryStockMap60s(true);
      const rows = Array.from(stockMap.values());
      const activeInStock = rows.filter((r) => r.status === "IN_STOCK").length;
      const lowStock = rows.filter((r) => r.status === "LOW_STOCK").length;
      const outOfStock = rows.filter((r) => r.status === "OUT_OF_STOCK").length;
      const retired = rows.filter((r) => r.status === "RETIRED").length;
      const feActive = rows.filter((r) => /-FE(?:$|[-A-Z0-9])/i.test(r.sku) && r.status !== "RETIRED").length;
      const visionEngine = getMiloVisionRuntimeConfig();
      const audioEngine = getAudioTranscriberRuntimeConfig();
      const fleetFitment = getEcuadorFleetFitmentStatsV37();
      return NextResponse.json(
        {
          ok: true,
          version: "MILO_V3_7",
          includesV34Vision: true,
          includesV36MostradorCapiPurchase: true,
          includesV36HeavyTruckBatteryGuard: true,
          includesV36ManualCohortShield: true,
          includesV37EcuadorFleetFitment: true,
          fleetFitment: {
            engineVersion: fleetFitment.engineVersion,
            totalBrands: fleetFitment.totalBrands,
            totalModelsAndMotorizations: fleetFitment.totalModelsAndMotorizations,
            totalAliasesAndJargonRules: fleetFitment.totalAliasesAndJargonRules,
            disambiguationFamiliesCount: fleetFitment.disambiguationFamiliesCount,
            byWave: fleetFitment.byWave,
            bySegment: fleetFitment.bySegment,
            byGuard: fleetFitment.byGuard,
          },
          visionEngine,
          audioEngine,
          counterBridge: {
            staffTemplateName: (process.env.WHATSAPP_STAFF_ALERT_TEMPLATE || "liderpro_alerta_mostrador_v1").trim(),
            operationsGroupConfigured: Boolean((process.env.TELEGRAM_OPERATIONS_GROUP_ID || "").trim()),
            mostradorBoardConfigured: Boolean(
              (process.env.MOSTRADOR_VIEW_TOKEN || process.env.HERMES_ADMIN_KEY || "").trim()
            ),
            statusWebhookAuditEnabled: true,
            antiGhosting15mEnabled: true,
          },
          telegramCashier: {
            webhookSecretConfigured: Boolean((process.env.TELEGRAM_WEBHOOK_SECRET || "").trim()),
            mode: "signed_pm2_forwarder_case_b",
          },
          inventoryStock: {
            totalRows: rows.length,
            activeInStock,
            lowStock,
            outOfStock,
            retired,
            feActive,
            expiredReservationsReleased,
          },
        },
        { status: 200 }
      );
    }

    if (view === "latest_escalated") {
      const dashboard = await getAdminDashboardSnapshot({ channel: "whatsapp", onlyFix: false, days: 14 });
      const latest = (dashboard.escalations || [])[0] || null;
      return NextResponse.json(
        {
          ok: true,
          latest: latest
            ? {
                sessionId: latest.sessionId,
                phone: latest.sessionId.startsWith("wa:") ? latest.sessionId.slice(3).replace(/[^\d]/g, "") : "",
                customerName: latest.customerName || null,
                city: latest.city || null,
                reason: latest.reason || null,
                escalatedAt: latest.escalatedAt || null,
              }
            : null,
        },
        { status: 200 }
      );
    }

    if (view === "dashboard") {
      const channel = (searchParams.get("channel") || "all").toLowerCase();
      const onlyFix = searchParams.get("onlyFix") === "1" || searchParams.get("onlyFix") === "true";
      const dashboard = await getAdminDashboardSnapshot({ channel, onlyFix, days });
      return NextResponse.json({ ok: true, dashboard }, { status: 200 });
    }

    if (view === "history") {
      const rawSession = (searchParams.get("sessionId") || "").trim();
      const phoneRaw = (searchParams.get("phone") || "").replace(/[^\d]/g, "");
      const sessionId = rawSession || (phoneRaw ? `wa:${phoneRaw}` : "");
      if (!sessionId) {
        return NextResponse.json({ ok: false, error: "Se requiere 'sessionId' o 'phone'." }, { status: 400 });
      }
      const limitRaw = Number(searchParams.get("limit") || "15");
      const limit = Math.max(1, Math.min(30, Number.isFinite(limitRaw) ? limitRaw : 15));
      const [customer, messages] = await Promise.all([
        getCustomer(sessionId),
        getRecentMessages(sessionId, limit),
      ]);
      return NextResponse.json(
        {
          ok: true,
          sessionId,
          customer: customer
            ? {
                name: customer.name,
                city: customer.city,
                needsHuman: Boolean(customer.needsHuman),
                humanTakeoverUntil: customer.humanTakeoverUntil ?? null,
                adTag: customer.adTag ?? null,
                salesCloseStatus: customer.salesCloseStatus ?? "OPEN",
                modalidadEntrega: customer.commercialState?.escalationContext?.modalidadEntrega ?? null,
                comprobanteRecibido: Boolean(customer.commercialState?.escalationContext?.comprobanteRecibido),
                paymentStatus: customer.commercialState?.escalationContext?.paymentStatus ?? null,
                lastSuggestedReply: customer.commercialState?.escalationContext?.lastSuggestedReply ?? null,
              }
            : null,
          messages: messages.map((m) => ({
            id: m.id,
            role: m.role,
            content: m.content,
            intentTag: m.intentTag,
            createdAt: m.createdAt,
          })),
        },
        { status: 200 }
      );
    }

    const notifyTelegram =
      searchParams.get("cron") === "1" ||
      searchParams.get("notify") === "1" ||
      req.headers.get("x-vercel-cron") === "1";

    const { report, telegramSent } = await generateAndSaveWeeklyAudit(days, {
      notifyTelegram,
    });
    return NextResponse.json({ ok: true, audit: report, telegramSent }, { status: 200 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo generar la auditoría semanal de Milo." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = isAuthorizedAdmin(req);
    if (!auth.configured || !auth.authorized) {
      return authErrorResponse(auth.configured);
    }

    let days = 7;
    let notifyTelegram = true;
    try {
      const body = (await req.json()) as { days?: number; notifyTelegram?: boolean };
      if (typeof body?.days === "number" && Number.isFinite(body.days)) {
        days = body.days;
      }
      if (typeof body?.notifyTelegram === "boolean") {
        notifyTelegram = body.notifyTelegram;
      }
    } catch {
      // Body vacío usa valores por defecto
    }

    const { report, telegramSent } = await generateAndSaveWeeklyAudit(days, {
      notifyTelegram,
    });
    return NextResponse.json({ ok: true, audit: report, telegramSent }, { status: 200 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo generar la auditoría semanal de Milo." },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = isAuthorizedAdmin(req);
    if (!auth.configured || !auth.authorized) {
      return authErrorResponse(auth.configured);
    }

    const body = (await req.json()) as {
      action?: string;
      sessionId?: string;
      orderId?: number | string;
      status?: string;
      reason?: string;
      message?: string;
      city?: string | null;
      clearBadName?: boolean;
      unmute?: boolean;
      skusUsed?: string[];
      quotedTotalUsd?: number | null;
      confirmedUsd?: number;
      intentTag?: string;
      pauseHours?: number;
      dryRun?: boolean;
      fallbackMessage?: string;
      target?: "gene" | "mostrador";
      staffPhoneOverride?: string;
      detail?: string;
      amountLabel?: string;
      paymentLabel?: string;
      modality?: string;
      lastClientMessage?: string;
    };

    if (body.action === "telegram_transfer_staff") {
      const target = body.target === "gene" || body.target === "mostrador" ? body.target : null;
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!target || !targetSession) {
        return NextResponse.json(
          { ok: false, error: "Se requieren 'target' ('gene' | 'mostrador') y 'sessionId'." },
          { status: 400 }
        );
      }

      const [existing, recentMsgs] = await Promise.all([
        getCustomer(targetSession),
        getRecentMessages(targetSession, 6),
      ]);
      const clientPhoneDigits = targetSession.startsWith("wa:")
        ? targetSession.slice(3).replace(/[^\d]/g, "")
        : targetSession.replace(/[^\d]/g, "");
      const overrideDigits = (body.staffPhoneOverride || "").replace(/[^\d]/g, "");
      const staffPhone = overrideDigits.length >= 10 ? overrideDigits : resolveStaffWhatsAppPhone(target);
      const targetLabel = target === "gene" ? "Gene" : "Mostrador Pedernales";
      const lastUserText =
        body.lastClientMessage ||
        recentMsgs
          .filter((m) => m.role === "user")
          .slice(-2)
          .map((m) => m.content)
          .join(" | ") ||
        "";

      const escCtx = existing?.commercialState?.escalationContext;
      const orderText = buildStaffDispatchOrderText({
        target,
        customerName: existing?.name ?? null,
        clientPhoneDigits,
        city: body.city ?? existing?.city ?? null,
        modality: body.modality ?? escCtx?.modalidadEntrega ?? null,
        detail: body.detail ?? escCtx?.confirmedSummary ?? existing?.escalationSummary ?? null,
        amountLabel:
          body.amountLabel ??
          (typeof escCtx?.confirmedSubtotalUsd === "number"
            ? `$${escCtx.confirmedSubtotalUsd.toFixed(2)} USD`
            : null),
        paymentLabel: body.paymentLabel ?? escCtx?.paymentStatus ?? null,
        actionNote: body.reason ?? existing?.escalationReason ?? null,
        lastClientMessage: lastUserText,
      });

      const dryRun = Boolean(body.dryRun);
      const waSent = dryRun ? false : staffPhone ? await sendWhatsAppTextDirect(staffPhone, orderText) : false;
      const backupWaLink = staffPhone
        ? `https://wa.me/${staffPhone}?text=${encodeURIComponent(orderText)}`
        : clientPhoneDigits
        ? `https://wa.me/${clientPhoneDigits}`
        : "";

      if (!dryRun && waSent) {
        await setCustomerHumanTakeover(targetSession, HUMAN_TAKEOVER_DEFAULT_MS);
      }

      return NextResponse.json(
        {
          ok: dryRun ? true : Boolean(waSent || backupWaLink),
          target,
          targetLabel,
          sessionId: targetSession,
          customerName: existing?.name || null,
          staffConfigured: Boolean(staffPhone),
          waSent,
          dryRun,
          backupWaLink,
          orderText,
        },
        { status: 200 }
      );
    }

    if (body.action === "telegram_bridge_reply" || body.action === "telegram_send_suggested") {
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!targetSession) {
        return NextResponse.json({ ok: false, error: "Se requiere 'sessionId'." }, { status: 400 });
      }
      const existing = await getCustomer(targetSession);
      const isPedernales = isPedernalesLocalCity(existing?.city);
      let replyText = typeof body.message === "string" ? body.message.trim() : "";
      if (body.action === "telegram_send_suggested" && !replyText) {
        const storedSuggested = existing?.commercialState?.escalationContext?.lastSuggestedReply || "";
        replyText = (storedSuggested || body.fallbackMessage || "").trim();
      }
      if (!replyText) {
        return NextResponse.json(
          { ok: false, error: "No hay mensaje para enviar ('message' o 'lastSuggestedReply' vacío)." },
          { status: 400 }
        );
      }

      if (body.action === "telegram_send_suggested") {
        replyText = sanitizeMiloLogisticsText(replyText, new Date(), { isPedernalesLocal: isPedernales });
      }

      const pauseHoursRaw = Number(body.pauseHours ?? 1.5);
      const pauseHours = Number.isFinite(pauseHoursRaw) ? Math.max(0.25, Math.min(24, pauseHoursRaw)) : 1.5;
      const dryRun = Boolean(body.dryRun);
      const waTarget = targetSession.startsWith("wa:") ? targetSession.slice(3).replace(/[^\d]/g, "") : "";
      const whatsappSent = dryRun
        ? true
        : waTarget
        ? await sendWhatsAppTextDirect(waTarget, replyText)
        : false;

      let humanTakeoverUntil: string | null = null;
      if (whatsappSent && !dryRun) {
        const takeover = await setCustomerHumanTakeover(targetSession, pauseHours * 60 * 60 * 1000);
        humanTakeoverUntil = takeover.humanTakeoverUntil;
        await insertMessage({
          sessionId: targetSession,
          channel: "whatsapp",
          role: "assistant",
          content: replyText,
          intentTag: body.intentTag || "human_telegram_reply",
          adId: existing?.adId ?? null,
          adTag: existing?.adTag ?? null,
          ctwaClid: existing?.ctwaClid ?? null,
        });
      }

      return NextResponse.json(
        {
          ok: whatsappSent,
          sessionId: targetSession,
          customerName: existing?.name || null,
          city: existing?.city || null,
          sentText: replyText,
          whatsappSent,
          dryRun,
          humanTakeoverUntil,
          pauseHours,
        },
        { status: whatsappSent ? 200 : 502 }
      );
    }

    if (body.action === "telegram_return_to_milo") {
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!targetSession) {
        return NextResponse.json({ ok: false, error: "Se requiere 'sessionId'." }, { status: 400 });
      }
      const [existing, recentMsgs] = await Promise.all([
        getCustomer(targetSession),
        getRecentMessages(targetSession, 8),
      ]);
      const res = await resolveCustomerHumanEscalation(targetSession);

      // Re-enganche automático V3 (`wa:****9641` Foto #2 fix):
      // Si el último mensaje guardado es `role = 'user'` sin respuesta posterior (<= 60 min),
      // Milo procesa automáticamente el mensaje/foto pendiente y envía 1 respuesta coherente por WhatsApp.
      let reengaged = false;
      let reengagedReply: string | null = null;
      const lastMsg = recentMsgs.length > 0 ? recentMsgs[recentMsgs.length - 1] : null;
      const isRecentUnansweredUser =
        Boolean(lastMsg && lastMsg.role === "user") &&
        Date.now() - Date.parse(lastMsg!.createdAt) <= 60 * 60 * 1000;

      if (isRecentUnansweredUser && !body.dryRun) {
        const trailingUsers: string[] = [];
        for (let i = recentMsgs.length - 1; i >= 0; i--) {
          if (recentMsgs[i].role === "user") trailingUsers.unshift(recentMsgs[i].content);
          else break;
        }
        const pendingPrompt = trailingUsers.join(" | ").trim();
        const waDigits = targetSession.startsWith("wa:") ? targetSession.slice(3).replace(/\D/g, "") : "";
        if (pendingPrompt && waDigits) {
          const hermes = await generateHermesReply(pendingPrompt, [], {
            sessionId: targetSession,
            channel: "whatsapp",
            customerName: existing?.name ?? null,
            customerPhone: waDigits,
            skipPersistUserMessage: true,
            timeoutMs: 9000,
          });
          const sent = await sendWhatsAppTextDirect(waDigits, hermes.reply);
          reengaged = sent;
          reengagedReply = hermes.reply;
        }
      }

      return NextResponse.json(
        {
          ok: true,
          sessionId: targetSession,
          customerName: existing?.name || null,
          returnedToMilo: res.ok,
          resumedTouches: res.resumedTouches ?? 0,
          reengaged,
          reengagedReply,
        },
        { status: 200 }
      );
    }

    if (body.action === "cleanup_zombie_locks") {
      const cleanup = await cleanupExpiredZombieLocks();
      const seed = await seedInventoryStockFromCatalog("milo_v3_bootstrap");
      return NextResponse.json(
        {
          ok: true,
          action: "cleanup_zombie_locks",
          cleanup,
          inventorySeed: seed,
        },
        { status: 200 }
      );
    }

    if (body.action === "confirm_close_paid") {
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const confirmedUsd = Number(body.confirmedUsd ?? body.quotedTotalUsd ?? 0);
      if (!targetSession || !Number.isFinite(confirmedUsd) || confirmedUsd <= 0) {
        return NextResponse.json(
          { ok: false, error: "Se requieren 'sessionId' y 'confirmedUsd' > 0." },
          { status: 400 }
        );
      }
      const closed = await confirmCustomerClosePaid({
        sessionId: targetSession,
        confirmedUsd,
        operatorNote: body.reason ?? null,
      });
      if (!closed.ok || !closed.customer) {
        return NextResponse.json({ ok: false, error: "Sesión no encontrada." }, { status: 404 });
      }
      const waDigits = targetSession.startsWith("wa:") ? targetSession.slice(3).replace(/\D/g, "") : "";
      const capiPurchase = await sendLifecycleCapiEvent({
        from: waDigits,
        eventName: "Purchase",
        valueUsd: confirmedUsd,
        currency: "USD",
        city: closed.customer.city,
        skus: Array.isArray(body.skusUsed) ? body.skusUsed : [],
        ctwaClid: closed.customer.ctwaClid ?? null,
        adId: closed.customer.adId ?? null,
        closeStatus: "CLOSED_PAID",
      });
      await recordConversionEvent({
        sessionId: targetSession,
        eventName: "Purchase",
        adId: closed.customer.adId ?? null,
        adTag: closed.customer.adTag ?? null,
        ctwaClid: closed.customer.ctwaClid ?? null,
        valueUsd: confirmedUsd,
        skusUsed: Array.isArray(body.skusUsed) ? body.skusUsed : [],
        metaCapiSent: Boolean(capiPurchase.ok && !capiPurchase.dryRun),
      });
      return NextResponse.json(
        {
          ok: true,
          sessionId: targetSession,
          salesCloseStatus: "CLOSED_PAID",
          closedPaidUsd: confirmedUsd,
          capiPurchase,
        },
        { status: 200 }
      );
    }

    if (body.action === "send_verified_reply") {
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      const replyText = typeof body.message === "string" ? body.message.trim() : "";
      if (!targetSession || !replyText) {
        return NextResponse.json(
          { ok: false, error: "Se requieren 'sessionId' y 'message'." },
          { status: 400 }
        );
      }

      if (body.unmute !== false) {
        await resolveCustomerHumanEscalation(targetSession);
      }

      const existing = await getCustomer(targetSession);
      if (body.city || body.clearBadName) {
        await upsertCustomer({
          phoneOrSession: targetSession,
          name: body.clearBadName ? null : existing?.name ?? null,
          activeVehicle: existing?.activeVehicle ?? null,
          city: body.city ?? existing?.city ?? null,
          customerType: existing?.customerType ?? "taller",
          commercialState: existing?.commercialState ?? undefined,
          adId: existing?.adId ?? null,
          adTag: existing?.adTag ?? null,
          ctwaClid: existing?.ctwaClid ?? null,
          adHeadline: existing?.adHeadline ?? null,
          funnelStage: "producto_cotizado",
        });
      }

      const waTarget = targetSession.startsWith("wa:") ? targetSession.slice(3).replace(/[^\d]/g, "") : "";
      const whatsappSent = waTarget ? await sendWhatsAppTextDirect(waTarget, replyText) : false;

      if (whatsappSent) {
        await insertMessage({
          sessionId: targetSession,
          channel: "whatsapp",
          role: "assistant",
          content: replyText,
          skusUsed: Array.isArray(body.skusUsed) ? body.skusUsed : [],
          quotedTotalUsd: typeof body.quotedTotalUsd === "number" ? body.quotedTotalUsd : null,
          intentTag: body.intentTag || "b2b_flota",
          adId: existing?.adId ?? null,
          adTag: existing?.adTag ?? null,
          ctwaClid: existing?.ctwaClid ?? null,
        });
      }

      return NextResponse.json(
        { ok: whatsappSent, sessionId: targetSession, whatsappSent, unmuted: body.unmute !== false },
        { status: whatsappSent ? 200 : 502 }
      );
    }

    if (body.action === "resolve_escalation") {
      const targetSession = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
      if (!targetSession) {
        return NextResponse.json(
          { ok: false, error: "Se requiere 'sessionId' para resolver el escalamiento." },
          { status: 400 }
        );
      }
      const res = await resolveCustomerHumanEscalation(targetSession);
      return NextResponse.json({ ok: true, resolved: res.ok, sessionId: targetSession }, { status: 200 });
    }

    if (body.action === "approve_payment") {
      const targetOrderId = Number(body.orderId);
      if (!Number.isFinite(targetOrderId) || targetOrderId <= 0) {
        return NextResponse.json({ ok: false, error: "Se requiere 'orderId' válido." }, { status: 400 });
      }
      const approved = await approveOrderPayment(targetOrderId);
      if (!approved) {
        return NextResponse.json({ ok: false, error: "Pedido no encontrado." }, { status: 404 });
      }
      const dispatchMessage = buildApprovedDispatchMessage(approved);
      const msgChannel: ChannelType = approved.sessionId.startsWith("wa:")
        ? "whatsapp"
        : approved.sessionId.startsWith("ig:")
        ? "instagram"
        : approved.sessionId.startsWith("fb:")
        ? "messenger"
        : "demo_web";

      await insertMessage({
        sessionId: approved.sessionId,
        channel: msgChannel,
        role: "assistant",
        content: dispatchMessage,
        skusUsed: approved.itemsJson.map((i) => i.sku),
        quotedTotalUsd: approved.totalUsd,
        intentTag: "pago_verificado_despacho",
      });

      const waTarget = approved.sessionId.startsWith("wa:")
        ? approved.sessionId.slice(3)
        : approved.phone || "";
      const whatsappNotified =
        msgChannel === "whatsapp" && waTarget ? await sendWhatsAppTextDirect(waTarget, dispatchMessage) : false;

      await confirmCustomerClosePaid({
        sessionId: approved.sessionId,
        confirmedUsd: approved.totalUsd,
        operatorNote: `approve_payment order #${approved.id}`,
      });
      const capiPurchase = await sendLifecycleCapiEvent({
        from: waTarget,
        eventName: "Purchase",
        valueUsd: approved.totalUsd,
        currency: "USD",
        skus: approved.itemsJson.map((i) => i.sku),
        ctwaClid: approved.ctwaClid ?? null,
        adId: approved.adId ?? null,
        orderId: approved.id,
        closeStatus: "CLOSED_PAID",
      });
      await recordConversionEvent({
        sessionId: approved.sessionId,
        eventName: "Purchase",
        adId: approved.adId ?? null,
        adTag: approved.adTag ?? null,
        ctwaClid: approved.ctwaClid ?? null,
        valueUsd: approved.totalUsd,
        skusUsed: approved.itemsJson.map((i) => i.sku),
        metaCapiSent: Boolean(capiPurchase.ok && !capiPurchase.dryRun),
      });

      return NextResponse.json(
        { ok: true, order: approved, dispatchMessage, whatsappNotified, salesCloseStatus: "CLOSED_PAID", capiPurchase },
        { status: 200 }
      );
    }

    if (body.action === "reject_payment") {
      const targetOrderId = Number(body.orderId);
      if (!Number.isFinite(targetOrderId) || targetOrderId <= 0) {
        return NextResponse.json({ ok: false, error: "Se requiere 'orderId' válido." }, { status: 400 });
      }
      const rejected = await rejectOrderPayment(targetOrderId, body.reason ?? null);
      if (!rejected) {
        return NextResponse.json({ ok: false, error: "Pedido no encontrado." }, { status: 404 });
      }
      const rejectionMessage = buildRejectedPaymentMessage(rejected, body.reason ?? null);
      const msgChannel: ChannelType = rejected.sessionId.startsWith("wa:")
        ? "whatsapp"
        : rejected.sessionId.startsWith("ig:")
        ? "instagram"
        : rejected.sessionId.startsWith("fb:")
        ? "messenger"
        : "demo_web";

      await insertMessage({
        sessionId: rejected.sessionId,
        channel: msgChannel,
        role: "assistant",
        content: rejectionMessage,
        quotedTotalUsd: rejected.totalUsd,
        intentTag: "pago_rechazado_reintento",
      });

      const waTarget = rejected.sessionId.startsWith("wa:")
        ? rejected.sessionId.slice(3)
        : rejected.phone || "";
      const whatsappNotified =
        msgChannel === "whatsapp" && waTarget ? await sendWhatsAppTextDirect(waTarget, rejectionMessage) : false;

      return NextResponse.json(
        { ok: true, order: rejected, rejectionMessage, whatsappNotified },
        { status: 200 }
      );
    }

    const orderId = Number(body.orderId);
    const validStatuses: OrderStatus[] = [
      "pending_dispatch",
      "awaiting_payment",
      "payment_pending_verification",
      "ready_for_dispatch",
      "dispatched",
      "completed",
      "cancelled",
    ];
    const nextStatus = validStatuses.includes(body.status as OrderStatus)
      ? (body.status as OrderStatus)
      : null;

    if (!Number.isFinite(orderId) || orderId <= 0 || !nextStatus) {
      return NextResponse.json(
        { ok: false, error: "Se requieren 'orderId' y 'status' válido." },
        { status: 400 }
      );
    }

    const res = await updateOrderStatus(orderId, nextStatus);
    if (!res.ok) {
      return NextResponse.json({ ok: false, error: "Pedido no encontrado." }, { status: 404 });
    }
    return NextResponse.json({ ok: true, order: res.order }, { status: 200 });
  } catch {
    return NextResponse.json(
      { ok: false, error: "No se pudo actualizar el estado del pedido." },
      { status: 500 }
    );
  }
}
