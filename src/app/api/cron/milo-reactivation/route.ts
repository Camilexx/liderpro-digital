import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  claimAndProcessReactivationBatch,
  cleanupExpiredZombieLocks,
  getReactivationQueueSummary,
  isCustomerReactivationTemplateApproved,
  isReactivationLiveDispatchEnabled,
  listReactivationQueueRedactedPreviews,
  promoteShadowPreviewToPending,
  purgeUndispatchedShadowPreviews,
  reconcilePendingTouch2Rows,
  releaseExpiredInventoryReservations,
  resolveMaxPaidTemplatesPerDay,
  seedRecentLeadsShadowPreview,
  shieldManualCohortAndScrubQueues,
} from "@/lib/hermesDb";
import {
  getGuayaquilTimeParts,
  isGuayaquilQuietHours,
} from "@/lib/miloReactivationEngine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function timingSafeCompare(aStr: string, bStr: string): boolean {
  if (!aStr || !bStr) return false;
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function computeNexusCronHmac(secret: string): string {
  return crypto.createHmac("sha256", secret).update("nexus-liderpro-cron-v1").digest("hex");
}

function isAuthorizedReactivationCron(req: NextRequest): boolean {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const adminKey = (process.env.HERMES_ADMIN_KEY || "").trim();
  if (!cronSecret && !adminKey) return false;

  const authHeader = (req.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (bearerToken) {
    if (cronSecret && timingSafeCompare(bearerToken, cronSecret)) return true;
    if (adminKey && timingSafeCompare(bearerToken, adminKey)) return true;
  }

  const providedHmac = (req.headers.get("x-nexus-cron-key") || "").trim().toLowerCase();
  if (providedHmac) {
    const validHmacs = [cronSecret, adminKey].filter(Boolean).map(computeNexusCronHmac);
    if (validHmacs.some((expected) => timingSafeCompare(providedHmac, expected))) {
      return true;
    }
  }

  return false;
}

/**
 * GET /api/cron/milo-reactivation
 * - Aborta inmediatamente cualquier despacho si la hora actual en `America/Guayaquil`
 *   está en Quiet Hours (`20:30 – 08:30` EC).
 * - Si `REACTIVATION_LIVE_DISPATCH=true`, promueve de forma segura `SHADOW_PREVIEW -> PENDING`
 *   recalculando `scheduled_for_utc` vencidos únicamente si siguen `< 23h 40m`.
 */
export async function GET(req: NextRequest) {
  if (!isAuthorizedReactivationCron(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const asOfParam = req.nextUrl.searchParams.get("asOf");
    const parsedAsOf = asOfParam ? new Date(asOfParam) : null;
    const now = parsedAsOf && Number.isFinite(parsedAsOf.getTime()) ? parsedAsOf : new Date();
    const includePreviews = req.nextUrl.searchParams.get("previews") === "1";
    const liveEnabled = isReactivationLiveDispatchEnabled();
    const quietHoursActive = isGuayaquilQuietHours(now);
    const ecParts = getGuayaquilTimeParts(now);
    const ecClock = `${String(ecParts.hour).padStart(2, "0")}:${String(ecParts.minute).padStart(2, "0")} EC`;

    // Guardia Horaria Dura en Endpoint: aborta despacho en vivo o reclamo de lotes entre 20:30 y 08:30 EC
    if (quietHoursActive) {
      return NextResponse.json(
        {
          ok: true,
          policy: "MILO_PROGRESSIVE_REACTIVATION_V1_1_GATE0",
          abortedQuietHours: true,
          quietHoursWindowEc: "20:30-08:30",
          currentGuayaquilTime: ecClock,
          liveDispatchEnabled: liveEnabled,
          batch: {
            claimedCount: 0,
            dispatchedLiveCount: 0,
          },
        },
        { status: 200 }
      );
    }

    // Auto-curación ligera V3: libera locks zombis vencidos (>90m takeover / >12h escalación) y reservas de stock >4h
    const [zombieCleanup, releasedReservations] = await Promise.all([
      cleanupExpiredZombieLocks(now).catch(() => ({ cleanedCount: 0, sessions: [] })),
      releaseExpiredInventoryReservations(now).catch(() => 0),
    ]);

    const promotionResult = liveEnabled
      ? await promoteShadowPreviewToPending({ now })
      : null;

    const seedReport = await seedRecentLeadsShadowPreview({
      lookbackDays: 14,
      limitSessions: 50,
      now,
    });

    const reconciliationResult = await reconcilePendingTouch2Rows({ now });

    const batchResult = await claimAndProcessReactivationBatch({
      batchSize: 15,
      now,
    });

    const queueSummary = await getReactivationQueueSummary();

    return NextResponse.json(
      {
        ok: true,
        policy: "MILO_PROGRESSIVE_REACTIVATION_V1_1_GATE0",
        abortedQuietHours: false,
        currentGuayaquilTime: ecClock,
        liveDispatchEnabled: liveEnabled,
        templateApprovedInWaba: isCustomerReactivationTemplateApproved(),
        maxPaidTemplatesPerDay: resolveMaxPaidTemplatesPerDay(),
        promotion: promotionResult,
        v3Housekeeping: {
          cleanedZombieLocks: zombieCleanup.cleanedCount,
          releasedStockReservations: releasedReservations,
        },
        seed: {
          scannedConversations: seedReport.scannedConversations,
          eligibleConversations: seedReport.eligibleConversations,
          warmCount: seedReport.warmCount,
          hotCount: seedReport.hotCount,
          enqueuedTouchesTotal: seedReport.enqueuedTouchesTotal,
        },
        batch: {
          claimedCount: batchResult.claimedCount,
          dispatchedLiveCount: batchResult.dispatchedLiveCount,
          keptShadowPreviewCount: batchResult.keptShadowPreviewCount,
          cancelledByEventCount: batchResult.cancelledByEventCount,
          expiredFreeWindowCount: batchResult.expiredFreeWindowCount,
          skippedNoTemplateCount: batchResult.skippedNoTemplateCount,
          deferredCount: batchResult.deferredCount,
          failedCount: batchResult.failedCount,
          paidTemplatesDispatchedToday: batchResult.paidTemplatesDispatchedToday,
        },
        queueSummary,
        previews: includePreviews ? await listReactivationQueueRedactedPreviews(8) : undefined,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[MiloReactivationCron] GET failure:", message);
    return NextResponse.json(
      { ok: false, error: "reactivation_cron_failed", detail: message.slice(0, 180) },
      { status: 500 }
    );
  }
}

/**
 * POST /api/cron/milo-reactivation
 * Acciones administrativas HITL:
 * - `reseed_shadow`: limpia `SHADOW_PREVIEW` previos y regenera con motor V1.1 (`0` envíos reales).
 * - `promote_shadow_to_pending`: ejecuta promoción segura `< 23h 40m` cuando `REACTIVATION_LIVE_DISPATCH=true`.
 */
export async function POST(req: NextRequest) {
  if (!isAuthorizedReactivationCron(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    let action = "reseed_shadow";
    let lookbackDays = 14;
    let limitSessions = 60;
    let previewCount = 12;
    let advanceSameDayHotT3 = false;
    let sessionIds: string[] = [];
    let shieldDays = 45;
    let shieldReason = "MANUAL_EXCEL_MOSTRADOR_30DIC_77";
    try {
      const body = (await req.json()) as {
        action?: string;
        lookbackDays?: number;
        limitSessions?: number;
        previewCount?: number;
        advanceSameDayHotT3?: boolean;
        sessionIds?: string[];
        shieldDays?: number;
        reason?: string;
      };
      if (typeof body?.action === "string") action = body.action;
      if (typeof body?.lookbackDays === "number") lookbackDays = body.lookbackDays;
      if (typeof body?.limitSessions === "number") limitSessions = body.limitSessions;
      if (typeof body?.previewCount === "number") previewCount = body.previewCount;
      if (typeof body?.advanceSameDayHotT3 === "boolean") advanceSameDayHotT3 = body.advanceSameDayHotT3;
      if (Array.isArray(body?.sessionIds)) sessionIds = body.sessionIds.map(String);
      if (typeof body?.shieldDays === "number" && Number.isFinite(body.shieldDays)) shieldDays = body.shieldDays;
      if (typeof body?.reason === "string" && body.reason.trim()) shieldReason = body.reason.trim();
    } catch {
      // Body opcional
    }

    const liveEnabled = isReactivationLiveDispatchEnabled();

    if (action === "scrub_and_shield_sessions") {
      const scrub = await shieldManualCohortAndScrubQueues({
        sessionIds,
        shieldDays,
        reason: shieldReason,
      });
      const queueSummary = await getReactivationQueueSummary();
      return NextResponse.json({ ok: true, action, scrub, queueSummary }, { status: 200 });
    }

    if (action === "reconcile_pending_t2") {
      const reconciliation = await reconcilePendingTouch2Rows();
      const queueSummary = await getReactivationQueueSummary();
      return NextResponse.json({ ok: true, action, reconciliation, queueSummary }, { status: 200 });
    }

    if (action === "promote_shadow_to_pending") {
      if (!liveEnabled) {
        return NextResponse.json(
          { ok: false, error: "REACTIVATION_LIVE_DISPATCH_must_be_true_to_promote" },
          { status: 409 }
        );
      }
      const promotion = await promoteShadowPreviewToPending({ advanceSameDayHotT3 });
      const reconciliation = await reconcilePendingTouch2Rows();
      const queueSummary = await getReactivationQueueSummary();
      return NextResponse.json({ ok: true, action, promotion, reconciliation, queueSummary }, { status: 200 });
    }

    let purgedShadowRows = 0;
    if (!liveEnabled && action === "reseed_shadow") {
      purgedShadowRows = await purgeUndispatchedShadowPreviews();
    }

    const seedReport = await seedRecentLeadsShadowPreview({
      lookbackDays,
      limitSessions,
    });

    const batchResult = liveEnabled && isGuayaquilQuietHours(new Date())
      ? {
          liveDispatchEnabled: liveEnabled,
          dispatchMode: "LIVE" as const,
          claimedCount: 0,
          dispatchedLiveCount: 0,
          keptShadowPreviewCount: 0,
          cancelledByEventCount: 0,
          expiredFreeWindowCount: 0,
          skippedNoTemplateCount: 0,
          deferredCount: 0,
          failedCount: 0,
          paidTemplatesDispatchedToday: 0,
          maxPaidTemplatesPerDay: resolveMaxPaidTemplatesPerDay(),
          processedItems: [],
        }
      : await claimAndProcessReactivationBatch({ batchSize: 20 });

    const queueSummary = await getReactivationQueueSummary();
    const previews = await listReactivationQueueRedactedPreviews(previewCount);

    return NextResponse.json(
      {
        ok: true,
        policy: "MILO_PROGRESSIVE_REACTIVATION_V1_1_GATE0",
        liveDispatchEnabled: liveEnabled,
        purgedShadowRows,
        activationEnvFlag: "REACTIVATION_LIVE_DISPATCH=true",
        seedReport: {
          ...seedReport,
          samplePreviews: previews,
        },
        batchResult,
        queueSummary,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[MiloReactivationCron] POST failure:", message);
    return NextResponse.json(
      { ok: false, error: "reactivation_seed_failed", detail: message.slice(0, 180) },
      { status: 500 }
    );
  }
}
