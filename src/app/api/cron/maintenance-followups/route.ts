import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { META_CONFIG } from "@/data/metaConfig";
import {
  expireStalePendingFollowups,
  listDueScheduledFollowups,
  markScheduledFollowupDispatched,
  scrubScheduledFollowupsByIds,
  sendTelegramAlert,
} from "@/lib/hermesDb";
import { escapeTelegramHtml } from "@/lib/miloB2bCloser";
import {
  buildCustomerReminderMessage,
  buildOneClickWaMeUrl,
  evaluateMeta24hWindow,
  isEcuadorCommercialHours,
  type MaintenanceServiceType,
} from "@/lib/maintenanceFollowups";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function computeHmacForSecret(secret: string): string {
  return crypto.createHmac("sha256", secret).update("nexus-liderpro-cron-v1").digest("hex");
}

function safeStrEq(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const adminKey = (process.env.HERMES_ADMIN_KEY || "").trim();
  const dbUrl = (process.env.DATABASE_URL || "").trim();

  // 1. Autorización nativa Vercel Cron (`Authorization: Bearer <CRON_SECRET>`)
  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  if (bearerToken) {
    if (cronSecret && safeStrEq(bearerToken, cronSecret)) return true;
    if (adminKey && safeStrEq(bearerToken, adminKey)) return true;
  }

  // 2. Autorización HMAC Nexus (`x-nexus-cron-key`)
  const candidates = [dbUrl, cronSecret, adminKey]
    .filter(Boolean)
    .map(computeHmacForSecret);
  if (candidates.length === 0) return false;
  const provided = (req.headers.get("x-nexus-cron-key") || "").trim().toLowerCase();
  if (!provided) return false;
  return candidates.some((expected) => safeStrEq(provided, expected));
}

async function sendMetaWhatsAppFreeform(to: string, bodyText: string): Promise<boolean> {
  const token = (
    process.env.WHATSAPP_ACCESS_TOKEN ||
    process.env.META_WA_ACCESS_TOKEN ||
    process.env.WHATSAPP_TOKEN ||
    ""
  ).trim();
  const phoneId = (process.env.META_WA_PHONE_NUMBER_ID || META_CONFIG.phoneNumberId247 || "").trim();
  if (!token || !phoneId) return false;
  const res = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "text",
      text: { body: bodyText, preview_url: false },
    }),
    signal: AbortSignal.timeout(10000),
  });
  return res.ok;
}

async function sendMetaUtilityTemplate(
  to: string,
  templateName: string,
  params: string[]
): Promise<boolean> {
  const token = (
    process.env.WHATSAPP_ACCESS_TOKEN ||
    process.env.META_WA_ACCESS_TOKEN ||
    process.env.WHATSAPP_TOKEN ||
    ""
  ).trim();
  const phoneId = (process.env.META_WA_PHONE_NUMBER_ID || META_CONFIG.phoneNumberId247 || "").trim();
  if (!token || !phoneId) return false;
  const res = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${phoneId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: templateName,
        language: { code: "es" },
        components: [
          {
            type: "body",
            parameters: params.map((p) => ({ type: "text", text: p.slice(0, 120) })),
          },
        ],
      },
    }),
    signal: AbortSignal.timeout(10000),
  });
  return res.ok;
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  const dryRun = req.nextUrl.searchParams.get("dryRun") === "1";
  const asOf = req.nextUrl.searchParams.get("asOf") || undefined;
  const parsedAsOf = asOf ? new Date(asOf) : null;
  const now = parsedAsOf && Number.isFinite(parsedAsOf.getTime()) ? parsedAsOf : new Date();
  const commercialHoursEc = isEcuadorCommercialHours(now);

  // Candado Anti-Spam V3.5: expirar filas PENDING con > 72h de antigüedad como EXPIRED_STALE antes de despachar
  const staleExpiredCount = await expireStalePendingFollowups(72, now, dryRun).catch(() => 0);

  const due = await listDueScheduledFollowups(asOf);

  const summary = {
    ok: true,
    dryRun,
    commercialHoursEc,
    skippedOutsideCommercialHours: !dryRun && !commercialHoursEc,
    policy: "META_23H_FREE_WINDOW_SAFE_ANTI_131047_STALE_72H_GUARD",
    staleExpired72hCount: staleExpiredCount,
    dueCount: due.length,
    dispatchedWhatsapp24h: 0,
    dispatchedMetaTemplate: 0,
    dispatchedTelegramOneClick: 0,
    expired23hSkippedZeroCost: 0,
    items: [] as Array<Record<string, unknown>>,
  };

  for (const row of due) {
    const decision = evaluateMeta24hWindow(row.lastInboundAt, now, process.env);
    const serviceType = row.serviceType as MaintenanceServiceType;
    const isQuote18h = serviceType === "seguimiento_cotizacion_18h";
    const msg = buildCustomerReminderMessage({
      customerName: row.customerName,
      vehicleLabel: row.vehicleLabel,
      serviceType,
      targetDate: row.targetDate,
      estimatedValueUsd: row.estimatedValueUsd,
    });
    const waMeUrl = buildOneClickWaMeUrl(row.customerPhone, msg);

    let executed = false;
    if (!dryRun && commercialHoursEc) {
      if (decision.channel === "WHATSAPP_24H_FREEFORM" && decision.inside24hWindow) {
        executed = await sendMetaWhatsAppFreeform(row.customerPhone, msg);
        if (executed) {
          await markScheduledFollowupDispatched(row.id, "SENT_WHATSAPP", decision.channel);
          summary.dispatchedWhatsapp24h += 1;
        }
      } else if (isQuote18h && !decision.inside24hWindow) {
        // Candado estricto Orden #165-B: en seguimiento 18h respetar ventana <= 23.0h (0 costo Meta; jamás disparar plantilla pagada)
        await markScheduledFollowupDispatched(row.id, "EXPIRED_23H_WINDOW", "SKIPPED_OUTSIDE_23H_FREE_WINDOW");
        summary.expired23hSkippedZeroCost += 1;
        executed = true;
      } else if (!isQuote18h && decision.channel === "META_UTILITY_TEMPLATE" && decision.templateName) {
        executed = await sendMetaUtilityTemplate(row.customerPhone, decision.templateName, [
          row.customerName || "Cliente",
          row.targetDate,
          row.vehicleLabel || "tu vehículo",
        ]);
        if (executed) {
          await markScheduledFollowupDispatched(row.id, "SENT_TEMPLATE", decision.channel);
          summary.dispatchedMetaTemplate += 1;
        }
      }

      // Fallback 100% seguro fuera de ventana 24h para mantenimientos programados (jamás dispara error 131047)
      if (!executed && !isQuote18h) {
        const html =
          `🔔 <b>RECORDATORIO DE MANTENIMIENTO (3 DÍAS ANTES · 24H-SAFE)</b>\n` +
          `<b>Cliente:</b> ${escapeTelegramHtml(row.customerName || "Cliente WhatsApp")} | <code>${escapeTelegramHtml(row.customerPhone)}</code>\n` +
          `<b>Vehículo:</b> ${escapeTelegramHtml(row.vehicleLabel || "Por confirmar")} | <b>Fecha objetivo:</b> ${escapeTelegramHtml(row.targetDate)}\n` +
          `<b>Servicio:</b> ${escapeTelegramHtml(row.serviceType)} | <b>Ticket est.:</b> $${row.estimatedValueUsd.toFixed(2)}\n` +
          `<i>Ventana 24h Meta expirada (${decision.hoursSinceLastInbound}h) → envío protegido con enlace 1-clic:</i>\n` +
          `👉 <a href="${escapeTelegramHtml(waMeUrl)}">Abrir WhatsApp con mensaje listo</a>`;
        const tgOk = await sendTelegramAlert(html, { parseMode: "HTML" });
        if (tgOk) {
          await markScheduledFollowupDispatched(row.id, "DISPATCHED_TELEGRAM_1CLICK", "TELEGRAM_1CLICK_WA_ME");
          summary.dispatchedTelegramOneClick += 1;
          executed = true;
        }
      }
    }

    summary.items.push({
      id: row.id,
      targetDate: row.targetDate,
      reminderDate: row.reminderDate,
      serviceType: row.serviceType,
      estimatedValueUsd: row.estimatedValueUsd,
      channel: decision.channel,
      inside24hWindow: decision.inside24hWindow,
      preventsMetaError131047: decision.preventsMetaError131047,
      executed,
    });
  }

  return NextResponse.json(summary, { status: 200 });
}

/**
 * POST /api/cron/maintenance-followups
 * Depuración administrativa autenticada (Bearer CRON_SECRET / HERMES_ADMIN_KEY):
 * expira filas PENDING > maxAgeHours como EXPIRED_STALE y cancela IDs puntuales (rescate manual / bugs pre-V3.5).
 */
export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  let body: {
    expireStaleHours?: number;
    cancellations?: Array<{ id: number; status?: "CANCELLED" | "EXPIRED_STALE"; reason: string }>;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    body = {};
  }
  const staleHours =
    typeof body.expireStaleHours === "number" && Number.isFinite(body.expireStaleHours)
      ? body.expireStaleHours
      : 72;
  const expiredStaleCount = await expireStalePendingFollowups(staleHours, new Date(), false);
  const scrubRes = await scrubScheduledFollowupsByIds(
    Array.isArray(body.cancellations) ? body.cancellations : []
  );
  return NextResponse.json(
    {
      ok: true,
      expiredStaleCount,
      cancelledExplicitCount: scrubRes.updatedCount,
      remainingPendingCount: scrubRes.remainingPending.length,
      remainingPending: scrubRes.remainingPending,
    },
    { status: 200 }
  );
}
