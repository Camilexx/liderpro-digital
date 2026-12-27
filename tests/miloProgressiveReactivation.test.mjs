import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  applyCleanSpanishGrammar,
  buildApprovedTemplatePayload,
  buildGuayaquilDayPeriodGreeting,
  buildProgressiveReactivationPlan,
  buildTouch1InteractivePayload,
  buildTouch2InteractivePayload,
  claimDueQueueBatchSkipLocked,
  classifyConversationForReactivation,
  compareReactivationRowsForClaim,
  computeShadowToPendingPromotion,
  computeTouch1ScheduleUtc,
  computeTouch2ScheduleUtc,
  detectLopdpOptOut,
  detectSoftDecline,
  EC_DAYTIME_END_MINUTES,
  EC_DAYTIME_START_MINUTES,
  EC_TOUCH2_ADVANCE_END_MINUTES,
  EC_TOUCH2_ADVANCE_START_MINUTES,
  evaluateTouch2MinGapFromTouch1,
  getGuayaquilTimeParts,
  isGuayaquilQuietHours,
  makeGuayaquilDateUtc,
  MAX_SAFE_FREE_WINDOW_MS,
  MIN_TOUCH1_TO_TOUCH2_GAP_MS,
  MIN_TOUCH3_TO_TOUCH4_GAP_MS,
  REACTIVATION_BUTTON_IDS,
  redactCustomerNameInPreview,
  resolveReactivationButtonInboundContext,
  upsertQueueTouchesIdempotent,
  validateTemplatePayloadAgainstMetaSchema,
  verifyTouchImmediatelyBeforeSend,
} from "../src/lib/miloReactivationEngine.ts";
import { buildMiloReactivationTemplateSpec } from "../../01-liderpro-pedernales/ops/submit_waba_template.mjs";
import { evaluateEscalationPolicy } from "../src/lib/escalationGuard.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test("1. Intent FSM: COLD_BOUNCE blocks greetings, foreign +86 spam, and domestic B2B suppliers ('Les ofrezco / Importadora')", () => {
  const coldGreeting = classifyConversationForReactivation({
    conversationId: "wa:593991112233",
    customerPhone: "593991112233",
    lastInboundAtIso: "2026-12-25T16:00:00.000Z",
    messages: [
      { role: "user", content: "Hola buenas tardes", createdAt: "2026-12-25T16:00:00.000Z" },
      { role: "assistant", content: "¡Buenas tardes! ¿En qué te ayudo?", createdAt: "2026-12-25T16:00:03.000Z" },
    ],
  });
  assert.equal(coldGreeting.intentStage, "COLD_BOUNCE");
  assert.equal(coldGreeting.eligibleForReactivation, false);

  // Caso real detectado en auditoría (`wa:****8986` IMPORTADORA ANDINA ofreciendo vender a LíderPro)
  const domesticVendor = classifyConversationForReactivation({
    conversationId: "wa:593998887766",
    customerPhone: "593998887766",
    lastInboundAtIso: "2026-12-25T17:20:35.000Z",
    quotedTotalUsd: 99.71,
    quotedSkus: ["03042-HP"],
    messages: [
      { role: "user", content: "Que marca de aceites trabajan ???", createdAt: "2026-12-25T17:19:31.000Z" },
      { role: "user", content: "Les ofrezco lubricantes y bateria", createdAt: "2026-12-25T17:20:06.000Z" },
      { role: "user", content: "Directo sin intermediarios", createdAt: "2026-12-25T17:20:19.000Z" },
      { role: "user", content: "*IMPORTADORA ANDINA*", createdAt: "2026-12-25T17:20:35.000Z" },
    ],
  });
  assert.equal(domesticVendor.intentStage, "COLD_BOUNCE");
  assert.equal(domesticVendor.eligibleForReactivation, false);
  assert.equal(domesticVendor.reason, "vendor_or_foreign_solicitation");

  const foreignSpam = classifyConversationForReactivation({
    conversationId: "wa:8613800138000",
    customerPhone: "8613800138000",
    lastInboundAtIso: "2026-12-25T17:00:00.000Z",
    messages: [{ role: "user", content: "Hello auto parts supplier price list", createdAt: "2026-12-25T17:00:00.000Z" }],
  });
  assert.equal(foreignSpam.intentStage, "COLD_BOUNCE");
  assert.equal(foreignSpam.eligibleForReactivation, false);
});

test("2. Intent FSM: distinguishes WARM_PRODUCT_INTEREST (including ad prefill & multimodal vision) vs HOT_CHECKOUT_STALLED", () => {
  // Ad prefill en Turno 1 con palabras "instalación gratis" NO debe disparar falso positivo HOT
  const adPrefillWarm = classifyConversationForReactivation({
    conversationId: "wa:593981234567",
    customerPhone: "593981234567",
    adTag: "AD-A10",
    quotedTotalUsd: 99.71,
    quotedSkus: ["03042-HP", "02742HPIS4"],
    lastInboundAtIso: "2026-12-25T18:00:00.000Z",
    messages: [
      {
        role: "user",
        content: "[AD-A10] Cotizar Batería Bosch S4 / Ecuador 27 HP con instalación gratis",
        createdAt: "2026-12-25T18:00:00.000Z",
      },
      {
        role: "assistant",
        content: "Batería Ecuador 62Ah en $99.71 c/IVA. ¿Para qué modelo y año la buscas?",
        createdAt: "2026-12-25T18:00:04.000Z",
        skusUsed: ["03042-HP"],
        quotedTotalUsd: 99.71,
      },
    ],
  });
  assert.equal(adPrefillWarm.intentStage, "WARM_PRODUCT_INTEREST");
  assert.equal(adPrefillWarm.eligibleForReactivation, true);

  // Foto de producto analizada por Visión Multimodal V2 -> WARM_PRODUCT_INTEREST
  const visionWarm = classifyConversationForReactivation({
    conversationId: "wa:593987654321",
    customerPhone: "593987654321",
    vehicleLabel: "Chevrolet D-Max 2015",
    lastMediaAnalysis: {
      category: "LUBRICANT_OR_FLUID",
      summary: "Envase Mannol TS-4 15W-40 5L",
      matchedSkus: ["COMBO-MANNOL-2A"],
      quotedTotalUsd: 74.5,
    },
    quotedTotalUsd: 74.5,
    quotedSkus: ["COMBO-MANNOL-2A"],
    lastInboundAtIso: "2026-12-25T19:00:00.000Z",
    messages: [
      {
        role: "user",
        content: "¿Tienen este? [Análisis visual foto cliente: [LUBRICANT_OR_FLUID] Envase Mannol 15W-40]",
        createdAt: "2026-12-25T19:00:00.000Z",
      },
    ],
  });
  assert.equal(visionWarm.intentStage, "WARM_PRODUCT_INTEREST");
  assert.ok(visionWarm.intentScore >= 65);
  assert.match(visionWarm.productFocusLabel, /foto que nos enviaste/i);

  // Cliente pide cuenta bancaria / confirma reserva en mostrador -> HOT_CHECKOUT_STALLED
  const hotCheckout = classifyConversationForReactivation({
    conversationId: "wa:593993334455",
    customerPhone: "593993334455",
    city: "Santo Domingo",
    vehicleLabel: "Toyota Hilux 2018",
    quotedTotalUsd: 135.18,
    quotedSkus: ["03024-HP-I"],
    lastInboundAtIso: "2026-12-25T19:30:00.000Z",
    messages: [
      { role: "user", content: "Batería para Hilux 2018 envío a Santo Domingo", createdAt: "2026-12-25T19:25:00.000Z" },
      { role: "assistant", content: "Batería Ecuador 85Ah $135.18 c/IVA envío gratis.", createdAt: "2026-12-25T19:25:05.000Z", quotedTotalUsd: 135.18, skusUsed: ["03024-HP-I"] },
      { role: "user", content: "Confirmo el pedido, pásame la cuenta de Banco Pichincha para transferir", createdAt: "2026-12-25T19:30:00.000Z" },
    ],
  });
  assert.equal(hotCheckout.intentStage, "HOT_CHECKOUT_STALLED");
  assert.ok(hotCheckout.intentScore >= 85);
  assert.equal(hotCheckout.eligibleForReactivation, true);
});

test("3. Terminal States: PAYMENT_RECEIPT (Vision Multimodal), ESCALATED_TO_HUMAN, ORDER_COMPLETED, and OPTED_OUT_LOPDP cancel instantly", () => {
  const baseHot = {
    conversationId: "wa:593994445566",
    customerPhone: "593994445566",
    city: "Pedernales",
    vehicleLabel: "Kia Rio 2019",
    quotedTotalUsd: 46.5,
    quotedSkus: ["COMBO-MANNOL-1B"],
    lastInboundAtIso: "2026-12-25T20:00:00.000Z",
    messages: [
      { role: "user", content: "Sepárame el combo Mannol para Kia Rio 2019", createdAt: "2026-12-25T20:00:00.000Z" },
    ],
  };

  // (a) Comprobante detectado por Visión Multimodal (`PAYMENT_RECEIPT`)
  const receiptVision = classifyConversationForReactivation({
    ...baseHot,
    visionCategory: "PAYMENT_RECEIPT",
  });
  assert.equal(receiptVision.intentStage, "PAYMENT_RECEIPT_UNDER_REVIEW");
  assert.equal(receiptVision.isTerminalCancel, true);
  assert.equal(receiptVision.eligibleForReactivation, false);

  // (b) Escalamiento a humano (`needsHuman = true`)
  const escalated = classifyConversationForReactivation({
    ...baseHot,
    needsHuman: true,
  });
  assert.equal(escalated.intentStage, "ESCALATED_TO_HUMAN");
  assert.equal(escalated.isTerminalCancel, true);
  assert.equal(escalated.eligibleForReactivation, false);

  // (c) Pedido completado (`salesCloseStatus = CLOSED_PAID`)
  const completed = classifyConversationForReactivation({
    ...baseHot,
    salesCloseStatus: "CLOSED_PAID",
    closedPaidUsd: 46.5,
  });
  assert.equal(completed.intentStage, "ORDER_COMPLETED");
  assert.equal(completed.isTerminalCancel, true);

  // (d) Oposición / Baja LOPDP Ecuador ("no gracias, ya compré" / "no molestar" / "parar")
  for (const phrase of ["No gracias amigo", "Ya compré en otro local", "parar", "Por favor no molestar"]) {
    assert.equal(detectLopdpOptOut(phrase).optedOut, true, `Should detect opt-out for: ${phrase}`);
  }
  const optedOut = classifyConversationForReactivation({
    ...baseHot,
    messages: [
      ...baseHot.messages,
      { role: "user", content: "No gracias, ya compré la batería ayer", createdAt: "2026-12-25T21:00:00.000Z" },
    ],
  });
  assert.equal(optedOut.intentStage, "OPTED_OUT_LOPDP");
  assert.equal(optedOut.isTerminalCancel, true);
  assert.equal(optedOut.eligibleForReactivation, false);
});

test("4. Timezone & < 23h 40m Free Window Math: 96-point 24h sweep in America/Guayaquil (UTC-5) advances Touch 2 to 19:30–20:15 EC when T+20h hits Quiet Hours (20:30–08:30)", () => {
  // Barrido exhaustivo cada 15 minutos durante las 24 horas del día en America/Guayaquil
  for (let h = 0; h < 24; h++) {
    for (const m of [0, 15, 30, 45]) {
      const inboundUtc = makeGuayaquilDateUtc(2026, 12, 25, h, m);
      const convId = `wa:59399000${String(h).padStart(2, "0")}${String(m).padStart(2, "0")}`;

      const t1 = computeTouch1ScheduleUtc(inboundUtc, convId);
      const t2 = computeTouch2ScheduleUtc(inboundUtc, convId);

      // Invariante 1: Ningún toque cae jamás en Quiet Hours (20:30 – 08:30 EC)
      assert.equal(
        isGuayaquilQuietHours(t1.scheduledFor),
        false,
        `Touch 1 landed in Quiet Hours for inbound ${h}:${m} EC -> ${t1.scheduledFor.toISOString()}`
      );
      assert.equal(
        isGuayaquilQuietHours(t2.scheduledFor),
        false,
        `Touch 2 landed in Quiet Hours for inbound ${h}:${m} EC -> ${t2.scheduledFor.toISOString()}`
      );

      // Invariante 2: Ambos toques ocurren después de `inboundUtc` y estrictamente <= 23h 40m (MAX_SAFE_FREE_WINDOW_MS)
      const t1DeltaMs = t1.scheduledFor.getTime() - inboundUtc.getTime();
      const t2DeltaMs = t2.scheduledFor.getTime() - inboundUtc.getTime();
      assert.ok(t1DeltaMs > 0 && t1DeltaMs <= MAX_SAFE_FREE_WINDOW_MS, `Touch 1 window violation at ${h}:${m} EC`);
      assert.ok(t2DeltaMs > 0 && t2DeltaMs <= MAX_SAFE_FREE_WINDOW_MS, `Touch 2 window violation at ${h}:${m} EC`);

      // Invariante 3: Si raw T+20h cae en Quiet Hours (20:30–08:30 EC), Touch 2 se adelanta a 19:30–20:15 EC previa
      const rawPlus20h = new Date(inboundUtc.getTime() + 20 * 3600_000);
      if (isGuayaquilQuietHours(rawPlus20h)) {
        assert.equal(t2.advancedFromQuietHours, true);
        const ecParts = getGuayaquilTimeParts(t2.scheduledFor);
        assert.ok(
          ecParts.minutesOfDay >= EC_TOUCH2_ADVANCE_START_MINUTES &&
            ecParts.minutesOfDay <= EC_TOUCH2_ADVANCE_END_MINUTES,
          `Touch 2 expected in 19:30..20:15 EC, got ${ecParts.hour}:${ecParts.minute} for inbound ${h}:${m} EC`
        );
        assert.ok(
          t2.scheduledFor.getTime() < rawPlus20h.getTime(),
          "Touch 2 must be advanced BEFORE raw T+20h quiet-hours timestamp"
        );
      } else {
        const ecParts = getGuayaquilTimeParts(t2.scheduledFor);
        assert.ok(
          ecParts.minutesOfDay >= EC_DAYTIME_START_MINUTES && ecParts.minutesOfDay < EC_DAYTIME_END_MINUTES
        );
      }
    }
  }
});

test("5. Anti-131047 Hard Lock & FinOps Governor: blocks freeform/interactive > 23h 40m, blocks internal staff templates, enforces MAX_PAID_TEMPLATES_PER_DAY", () => {
  const inboundIso = "2026-12-24T15:00:00.000Z"; // 10:00 EC Dec 24
  const after25h = new Date("2026-12-25T16:00:00.000Z"); // 11:00 EC Dec 25 (> 24h)

  const hotClass = classifyConversationForReactivation({
    conversationId: "wa:593995556677",
    customerPhone: "593995556677",
    city: "Quito",
    vehicleLabel: "Chevrolet D-Max 2018",
    quotedTotalUsd: 74.5,
    quotedSkus: ["COMBO-MANNOL-2A"],
    lastInboundAtIso: inboundIso,
    messages: [
      { role: "user", content: "Pásame la cuenta para el Kit 7L D-Max 2018 envío a Quito", createdAt: inboundIso },
    ],
    now: after25h,
  });

  // (a) Intentar despachar un payload interactivo/libre fuera de 23h 40m -> BLOQUEADO con EXPIRE_FREE_WINDOW
  const blockedInteractive = verifyTouchImmediatelyBeforeSend({
    touchStep: 2,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: inboundIso,
    currentCustomerLastInboundAtIso: inboundIso,
    classificationNow: hotClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: true,
    now: after25h,
  });
  assert.equal(blockedInteractive.action, "EXPIRE_FREE_WINDOW");

  // (b) Fuera de 24h, el planificador SOLO genera toques 3 y 4 con `payloadType === "template"` (0 toques 1/2 de texto libre)
  const planOutside24h = buildProgressiveReactivationPlan({
    input: {
      conversationId: "wa:593995556677",
      customerPhone: "593995556677",
      city: "Quito",
      vehicleLabel: "Chevrolet D-Max 2018",
      quotedTotalUsd: 74.5,
      quotedSkus: ["COMBO-MANNOL-2A"],
      lastInboundAtIso: inboundIso,
      messages: [
        { role: "user", content: "Pásame la cuenta para el Kit 7L D-Max 2018 envío a Quito", createdAt: inboundIso },
      ],
    },
    classification: hotClass,
    env: { MILO_REACTIVATION_TEMPLATE_NAME: "milo_seguimiento_cotizacion_v1" },
    now: after25h,
  });
  assert.ok(planOutside24h.length >= 1);
  for (const t of planOutside24h) {
    assert.ok(t.touchStep === 3 || t.touchStep === 4);
    assert.equal(t.payloadType, "template");
    assert.equal(t.waPayload.type, "template");
  }

  // (c) Bloqueo de plantilla interna de staff `comprobante_pendiente_verificar`
  const staffTplBlocked = buildApprovedTemplatePayload({
    customerPhone: "593995556677",
    customerName: "Carlos",
    touchStep: 3,
    templateName: "comprobante_pendiente_verificar",
    quotedTotalUsd: 74.5,
    classification: hotClass,
  });
  assert.equal(staffTplBlocked.sanitizedTemplateName, null);

  const skipUnapproved = verifyTouchImmediatelyBeforeSend({
    touchStep: 3,
    payloadType: "template",
    templateName: "comprobante_pendiente_verificar",
    queuedLastInboundAtIso: inboundIso,
    currentCustomerLastInboundAtIso: inboundIso,
    classificationNow: hotClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: false,
    now: new Date("2026-12-27T16:00:00.000Z"),
  });
  assert.equal(skipUnapproved.action, "SKIP_NO_APPROVED_TEMPLATE");

  // (d) Gobernador FinOps `MAX_PAID_TEMPLATES_PER_DAY` difiere al día siguiente cuando se alcanza el cupo
  const finopsCapVerdict = verifyTouchImmediatelyBeforeSend({
    touchStep: 3,
    payloadType: "template",
    templateName: "milo_seguimiento_cotizacion_v1",
    queuedLastInboundAtIso: inboundIso,
    currentCustomerLastInboundAtIso: inboundIso,
    classificationNow: hotClass,
    paidTemplatesDispatchedToday: 3,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: true,
    now: new Date("2026-12-27T16:00:00.000Z"),
  });
  assert.equal(finopsCapVerdict.action, "DEFER_FINOPS_DAILY_CAP");
  assert.ok(finopsCapVerdict.nextScheduledForUtc);
});

test("6. 1ms Pre-Send Guard, SHADOW_PREVIEW Default Lock, Button Limits (<=20 chars), 24h Session Reopen & Day-7 COOLDOWN_30D", () => {
  const inboundIso = "2026-12-25T15:00:00.000Z";
  const oneHourLater = new Date("2026-12-25T16:05:00.000Z"); // 11:05 EC

  const warmClass = classifyConversationForReactivation({
    conversationId: "wa:593996667788",
    customerPhone: "593996667788",
    city: "Pedernales",
    vehicleLabel: "Chevrolet D-Max 2013",
    quotedTotalUsd: 69.5,
    quotedSkus: ["COMBO-MANNOL-2A"],
    lastInboundAtIso: inboundIso,
    messages: [
      { role: "user", content: "Para Dmax diésel 4x4 2013", createdAt: inboundIso },
      { role: "assistant", content: "Kit Diésel 7L MANNOL 15W-40 + Filtro Advance $69.50 c/IVA en Pedernales.", createdAt: "2026-12-25T15:00:05.000Z", quotedTotalUsd: 69.5, skusUsed: ["COMBO-MANNOL-2A"] },
    ],
    now: oneHourLater,
  });

  // Validar títulos de botones interactivos <= 20 chars (requisito estricto Meta WhatsApp Cloud API)
  const t1Payload = buildTouch1InteractivePayload({
    customerPhone: "593996667788",
    customerName: "Luis",
    city: "Pedernales",
    vehicleLabel: "Chevrolet D-Max 2013",
    quotedTotalUsd: 69.5,
    classification: warmClass,
  });
  const t2Payload = buildTouch2InteractivePayload({
    customerPhone: "593996667788",
    customerName: "Luis",
    quotedTotalUsd: 69.5,
    classification: warmClass,
  });
  for (const btn of t1Payload.waPayload.interactive.action.buttons) {
    assert.ok(btn.reply.title.length <= 20, `T1 button title exceeds 20 chars: ${btn.reply.title}`);
  }
  for (const btn of t2Payload.waPayload.interactive.action.buttons) {
    assert.ok(btn.reply.title.length <= 20, `T2 button title exceeds 20 chars: ${btn.reply.title}`);
  }

  // (a) SHADOW_PREVIEW lock cuando `liveDispatchEnabled === false`
  const shadowVerdict = verifyTouchImmediatelyBeforeSend({
    touchStep: 1,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: inboundIso,
    currentCustomerLastInboundAtIso: inboundIso,
    classificationNow: warmClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: false,
    templateApprovedInWaba: false,
    now: oneHourLater,
  });
  assert.equal(shadowVerdict.action, "KEEP_SHADOW_PREVIEW");

  // (b) Re-verificación 1ms antes de Graph API: el cliente respondió hace 500ms -> CANCEL_BY_EVENT
  const clientJustRepliedVerdict = verifyTouchImmediatelyBeforeSend({
    touchStep: 1,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: inboundIso,
    currentCustomerLastInboundAtIso: "2026-12-25T16:04:59.500Z",
    classificationNow: warmClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: false,
    now: oneHourLater,
  });
  assert.equal(clientJustRepliedVerdict.action, "CANCEL_BY_EVENT");
  assert.equal(clientJustRepliedVerdict.reason, "client_replied_since_enqueued");

  // (c) Reapertura de sesión de 24h al pulsar botón de plantilla Meta
  const reopenCtx = resolveReactivationButtonInboundContext({
    buttonIdOrPayload: REACTIVATION_BUTTON_IDS.TPL_REOPEN_CART,
    buttonTitleOrText: "Retomar cotización",
    savedProductLabel: "Combo Alemán MANNOL 5W-30 + Filtro Advance",
    savedTotalUsd: 46.5,
    vehicleLabel: "Chevrolet D-Max 2013",
  });
  assert.equal(reopenCtx.isReactivationReply, true);
  assert.equal(reopenCtx.reopenedFromTemplate, true);
  assert.match(reopenCtx.syntheticUserPromptForMilo, /Combo Alemán MANNOL.*\$46\.50/i);

  // (d) Día 7 -> COOLDOWN_30D bloquea reactivaciones durante 30 días
  const planWithT4 = buildProgressiveReactivationPlan({
    input: {
      conversationId: "wa:593996667788",
      customerPhone: "593996667788",
      city: "Pedernales",
      vehicleLabel: "Chevrolet D-Max 2013",
      quotedTotalUsd: 46.5,
      quotedSkus: ["COMBO-MANNOL-1A"],
      lastInboundAtIso: inboundIso,
      messages: [
        { role: "user", content: "Para Dmax diésel 4x4 2013", createdAt: inboundIso },
      ],
    },
    classification: warmClass,
    now: oneHourLater,
  });
  const t4 = planWithT4.find((t) => t.touchStep === 4);
  assert.ok(t4 && t4.cooldownUntilUtc, "Touch 4 must define 30-day cooldown timestamp");

  const duringCooldown = classifyConversationForReactivation({
    conversationId: "wa:593996667788",
    customerPhone: "593996667788",
    city: "Pedernales",
    vehicleLabel: "Chevrolet D-Max 2013",
    quotedTotalUsd: 46.5,
    quotedSkus: ["COMBO-MANNOL-1A"],
    lastInboundAtIso: inboundIso,
    cooldownUntilIso: t4.cooldownUntilUtc,
    messages: [{ role: "user", content: "Para Dmax diésel 4x4 2013", createdAt: inboundIso }],
    now: new Date("2027-01-10T15:00:00.000Z"),
  });
  assert.equal(duringCooldown.intentStage, "COOLDOWN_30D");
  assert.equal(duringCooldown.eligibleForReactivation, false);
});

test("7. Idempotency Anti-Duplicate (conversation_id, touch_step) & Concurrent SKIP LOCKED Zero-Duplicate Claiming", () => {
  const inboundIso = "2026-12-25T14:00:00.000Z";
  const nowAtEnqueue = new Date("2026-12-25T14:05:00.000Z");
  const input = {
    conversationId: "wa:593997778899",
    customerPhone: "593997778899",
    city: "Pedernales",
    vehicleLabel: "Kia Sportage 2017",
    quotedTotalUsd: 120.88,
    quotedSkus: ["03024-HP-I"],
    lastInboundAtIso: inboundIso,
    messages: [
      { role: "user", content: "Sepárame la batería para Kia Sportage 2017", createdAt: inboundIso },
    ],
  };
  const cls = classifyConversationForReactivation({ ...input, now: nowAtEnqueue });
  const plan = buildProgressiveReactivationPlan({ input, classification: cls, now: nowAtEnqueue });
  assert.equal(plan.length, 4);

  const queueMap = new Map();
  // Sincronizar 3 veces seguidas la misma conversación -> llave única (conversation_id, touch_step) impide duplicados
  upsertQueueTouchesIdempotent(queueMap, plan, "LIVE");
  upsertQueueTouchesIdempotent(queueMap, plan, "LIVE");
  upsertQueueTouchesIdempotent(queueMap, plan, "LIVE");
  assert.equal(queueMap.size, 4);

  // Dos workers concurrentes ejecutan en T + 65 min -> solo Worker A reclama Toque 1; Worker B recibe 0 duplicados (SKIP LOCKED)
  const atPlus65m = new Date("2026-12-25T15:05:00.000Z");
  const claimedByA = claimDueQueueBatchSkipLocked(queueMap, "worker-A", atPlus65m, 10);
  const claimedByB = claimDueQueueBatchSkipLocked(queueMap, "worker-B", atPlus65m, 10);
  assert.equal(claimedByA.length, 1);
  assert.equal(claimedByA[0].touchStep, 1);
  assert.equal(claimedByB.length, 0);

  // Una vez DISPATCHED, un re-sync del mismo ciclo NO vuelve a encolar Toque 1
  claimedByA[0].status = "DISPATCHED";
  upsertQueueTouchesIdempotent(queueMap, plan, "LIVE");
  assert.equal(queueMap.get("wa:593997778899::1").status, "DISPATCHED");
});

test("8. SQL Migration & Postgres Worker Contract: verifies idempotent DDL, indexes, UNIQUE (conversation_id, touch_step) & FOR UPDATE SKIP LOCKED", () => {
  const sqlPath = path.join(__dirname, "../migrations/20261226_milo_reactivation_queue.sql");
  const sql = fs.readFileSync(sqlPath, "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS milo_reactivation_queue/i);
  assert.match(sql, /UNIQUE\s*\(\s*conversation_id\s*,\s*touch_step\s*\)/i);
  assert.match(sql, /ON milo_reactivation_queue\s*\(\s*status\s*,\s*scheduled_for_utc/i);

  const dbCode = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");
  assert.match(dbCode, /FOR UPDATE SKIP LOCKED/);
  assert.match(dbCode, /REACTIVATION_LIVE_DISPATCH/);

  const cronCode = fs.readFileSync(
    path.join(__dirname, "../src/app/api/cron/milo-reactivation/route.ts"),
    "utf8"
  );
  assert.match(cronCode, /CRON_SECRET/);
  assert.match(cronCode, /timingSafeEqual/);
  assert.match(cronCode, /abortedQuietHours/);
  assert.match(cronCode, /promoteShadowPreviewToPending/);
});

test("9. V1.1 Gate-0 Regression (wa:****8416, wa:****4406, wa:****4424): blocks cross-category SKU-price collision & omits price with contextual buttons when vehicle/engine missing", () => {
  // Caso exacto `wa:****8416`: Montero iO 2004 pidió aceite+filtro+bujía, Milo lanzó menú genérico ['COMBO-MANNOL-1B', '03042-HP'] + $46.50
  const montero8416 = classifyConversationForReactivation({
    conversationId: "wa:593990008416",
    customerPhone: "593990008416",
    vehicleLabel: "MONTERO 2004",
    hasMappedVehicleMakeModel: false,
    hasQualifiedVehicleYear: true,
    quotedSkus: ["COMBO-MANNOL-1B", "03042-HP"],
    quotedTotalUsd: 46.5,
    lastInboundAtIso: "2026-12-26T03:31:28.148Z",
    messages: [
      { role: "user", content: "Mitsubishi Montero io", createdAt: "2026-12-26T03:31:25.336Z" },
      { role: "user", content: "Un galón aceite Filtro Bujia Q precio", createdAt: "2026-12-26T03:31:25.336Z" },
      { role: "user", content: "2004", createdAt: "2026-12-26T03:31:28.148Z" },
      {
        role: "assistant",
        content:
          "Combos MANNOL + filtro desde $38.50 (5L) / $46.50 (5W-30 5L) y Baterías HP desde $99.71 (62Ah con usada) c/IVA (envío local gratis en compras desde $35). ¿Para qué marca, modelo y año lo buscas?",
        createdAt: "2026-12-26T03:31:43.725Z",
        skusUsed: ["COMBO-MANNOL-1B", "03042-HP"],
        quotedTotalUsd: 46.5,
      },
    ],
  });

  assert.equal(montero8416.verifiedTotalUsd, null, "wa:****8416 must omit ambiguous $46.50 price");
  assert.doesNotMatch(montero8416.productFocusLabel, /Bater[ií]a|Bosch/i, "wa:****8416 must NOT label as Bosch Battery");
  assert.match(montero8416.productFocusLabel, /Aceite|MANNOL/i);
  assert.equal(montero8416.needsVehicleOrSpecConfirmation, true);

  const t1Montero = buildTouch1InteractivePayload({
    customerPhone: "593990008416",
    customerName: "Adri\u0301an", // NFD combining accent from iOS WhatsApp
    city: null,
    vehicleLabel: "MONTERO 2004",
    classification: montero8416,
  });
  assert.doesNotMatch(t1Montero.previewBody, /\$46\.50|Bater[ií]a/i);
  const btnTitles = t1Montero.waPayload.interactive.action.buttons.map((b) => b.reply.title);
  assert.deepEqual(btnTitles, ["🚗 Indicar año/motor", "🚚 Consultar envío", "💬 Hablar con asesor"]);
  for (const title of btnTitles) {
    assert.ok(title.length <= 20, `Meta API button limit <= 20 UTF-16 units violated: ${title} (${title.length})`);
  }

  // Caso `wa:****4406`: falta vehículo/año y hay múltiples opciones de batería ($112.38 vs $124.82) -> omite $125.88
  const bat4406 = classifyConversationForReactivation({
    conversationId: "wa:593990004406",
    customerPhone: "593990004406",
    vehicleLabel: null,
    hasMappedVehicleMakeModel: false,
    hasQualifiedVehicleYear: false,
    quotedSkus: ["03024-HP-I", "02724HPS4", "03042-HP", "02742HPIS4"],
    quotedTotalUsd: 125.88,
    lastInboundAtIso: "2026-12-25T21:58:44.563Z",
    messages: [
      { role: "user", content: "[AD-B14] Cotizar Batería Bosch S4 / Ecuador 27 HP (envío gratis + SRI)", createdAt: "2026-12-25T21:58:44.563Z" },
      {
        role: "assistant",
        content: "Batería Ecuador 62Ah en $112.38 y Bosch S4 55Ah en $124.82 c/IVA con despacho y Envío GRATIS a tu ciudad. ¿Para qué modelo y año la buscas?",
        createdAt: "2026-12-25T21:58:54.141Z",
        skusUsed: ["03024-HP-I", "02724HPS4", "03042-HP", "02742HPIS4"],
        quotedTotalUsd: 125.88,
      },
    ],
  });
  assert.equal(bat4406.verifiedTotalUsd, null);
  assert.equal(bat4406.needsVehicleOrSpecConfirmation, true);
});

test("10. V1.1 Clean Copy + V3 Diesel Guard: dynamic EC greeting ('buen día' <12h, 'buenas tardes' >=12h), 'de el' -> 'del', NFC redaction & D-Max Diesel remapped from 5W-30 5L to Diesel 7L", () => {
  // Caso real `wa:****9013` (V3 Fix): D-Max Diésel 2013 arrastraba 5W-30 5L ($46.50 gasolina) -> V3 bloquea $46.50 y remapea a Kit Diésel 7L!
  const dmax9013 = classifyConversationForReactivation({
    conversationId: "wa:593990009013",
    customerPhone: "593990009013",
    city: "Pedernales",
    adTag: "AD-A16",
    vehicleLabel: "Chevrolet D-Max 2013",
    hasMappedVehicleMakeModel: true,
    hasQualifiedVehicleYear: true,
    quotedSkus: ["COMBO-MANNOL-1A", "COMBO-MANNOL-1B"],
    quotedTotalUsd: 46.5,
    lastInboundAtIso: "2026-12-26T03:12:22.134Z",
    messages: [
      { role: "user", content: "[AD-A16] Cotizar Combo MANNOL + filtro Advance + regalo en Pedernales", createdAt: "2026-12-26T03:08:33.059Z" },
      {
        role: "assistant",
        content: "Combo Alemán MANNOL 5W-30 (garrafa 5L) + Filtro Advance + Cockpit Care sale $46.50 c/IVA en Pedernales (envío local gratis en compras desde $35). ¿Para qué modelo y año lo buscas?",
        createdAt: "2026-12-26T03:08:39.630Z",
        skusUsed: ["COMBO-MANNOL-1A", "COMBO-MANNOL-1B"],
        quotedTotalUsd: 46.5,
      },
      { role: "user", content: "Para Dmax diésel 4x4 2013", createdAt: "2026-12-26T03:12:22.134Z" },
      {
        role: "assistant",
        content: "Para tu D-Max diésel 2013 el combo es MANNOL 5W-30 + Filtro Advance + Cockpit Care de regalo a $46.50 c/IVA en Pedernales. ¿Lo quieres para retiro en tienda o domicilio en Pedernales?",
        createdAt: "2026-12-26T03:12:32.818Z",
      },
    ],
  });

  assert.equal(dmax9013.verifiedTotalUsd, null);
  assert.equal(dmax9013.priceOmittedReason, "diesel_pickup_gasoline_5w30_blocked");
  assert.match(dmax9013.productFocusLabel, /Kit Di[eé]sel 7L/i);

  // Auto gasolina (Kia Rio 2019) sí conserva Combo 5L $46.50 + saludo dinámico EC y redacción NFC
  const rioGas = classifyConversationForReactivation({
    conversationId: "wa:593990009099",
    customerPhone: "593990009099",
    city: "Pedernales",
    adTag: "AD-A16",
    vehicleLabel: "Kia Rio 2019",
    hasMappedVehicleMakeModel: true,
    hasQualifiedVehicleYear: true,
    quotedSkus: ["COMBO-MANNOL-1B"],
    quotedTotalUsd: 46.5,
    lastInboundAtIso: "2026-12-26T03:12:22.134Z",
    messages: [
      { role: "user", content: "[AD-A16] Cotizar Combo MANNOL + filtro Advance + regalo en Pedernales", createdAt: "2026-12-26T03:08:33.059Z" },
      {
        role: "assistant",
        content: "Combo Alemán MANNOL 5W-30 (garrafa 5L) + Filtro Advance + Cockpit Care sale $46.50 c/IVA en Pedernales. ¿Para qué modelo y año lo buscas?",
        createdAt: "2026-12-26T03:08:39.630Z",
        skusUsed: ["COMBO-MANNOL-1B"],
        quotedTotalUsd: 46.5,
      },
      { role: "user", content: "Para Kia Rio gasolina 2019", createdAt: "2026-12-26T03:12:22.134Z" },
      {
        role: "assistant",
        content: "Para tu Kia Rio 2019 el combo es MANNOL 5W-30 + Filtro Advance + Cockpit Care de regalo a $46.50 c/IVA en Pedernales.",
        createdAt: "2026-12-26T03:12:32.818Z",
      },
    ],
  });
  assert.equal(rioGas.verifiedTotalUsd, 46.5);

  const sched1812Ec = new Date("2026-12-26T23:12:22.000Z"); // 18:12 EC
  const sched0915Ec = new Date("2026-12-26T14:15:00.000Z"); // 09:15 EC
  assert.equal(buildGuayaquilDayPeriodGreeting(sched0915Ec), "buen día");
  assert.equal(buildGuayaquilDayPeriodGreeting(sched1812Ec), "buenas tardes");

  const t2Afternoon = buildTouch2InteractivePayload({
    customerPhone: "593990009099",
    customerName: "Jose\u0301", // NFD combining accent test
    scheduledForUtc: sched1812Ec,
    classification: rioGas,
  });

  assert.match(t2Afternoon.previewBody, /^José, buenas tardes 👋/);
  assert.doesNotMatch(t2Afternoon.previewBody, /\bde el\b/i);
  assert.match(t2Afternoon.previewBody, /\bdisponibilidad del Combo\b/);

  const redacted = redactCustomerNameInPreview(t2Afternoon.previewBody);
  assert.match(redacted, /^\[Cliente\], buenas tardes 👋/);
  assert.doesNotMatch(redacted, /\[Cliente\s*,/);
  assert.equal(applyCleanSpanishGrammar("disponibilidad de el Kit y vamos a el local"), "disponibilidad del Kit y vamos al local");
});

test("11. V1.1 Shadow-to-Pending Promotion & WABA Template CLI Spec: recalculates overdue schedules only if < 23h 40m", () => {
  const lastIn = "2026-12-26T03:12:22.000Z";
  // Promoción a las 10:00 EC (15:00 UTC, +11.8h < 23h40m) con touch 1 vencido (13:36 UTC) -> promueve a PENDING
  const okPromo = computeShadowToPendingPromotion({
    conversationId: "wa:593990009013",
    touchStep: 1,
    payloadType: "interactive",
    lastInboundAtIso: lastIn,
    scheduledForIso: "2026-12-26T13:36:00.000Z",
    now: new Date("2026-12-26T15:00:00.000Z"),
  });
  assert.equal(okPromo.newStatus, "PENDING");
  assert.ok(Date.parse(okPromo.newScheduledForUtc) >= Date.parse("2026-12-26T15:00:00.000Z"));

  // Promoción cuando ya pasaron 23h 50m (> 23h 40m) -> EXPIRED_FREE_WINDOW (jamás promueve a PENDING)
  const expiredPromo = computeShadowToPendingPromotion({
    conversationId: "wa:593990009013",
    touchStep: 2,
    payloadType: "interactive",
    lastInboundAtIso: lastIn,
    scheduledForIso: "2026-12-26T23:12:22.000Z",
    now: new Date("2026-12-27T03:05:00.000Z"),
  });
  assert.equal(expiredPromo.newStatus, "EXPIRED_FREE_WINDOW");

  // Validar spec de plantilla WABA `milo_seguimiento_cotizacion_v1`
  const tplSpec = buildMiloReactivationTemplateSpec();
  assert.equal(tplSpec.name, "milo_seguimiento_cotizacion_v1");
  assert.equal(tplSpec.category, "UTILITY");
  assert.equal(tplSpec.language, "es");
  const btns = tplSpec.components.find((c) => c.type === "BUTTONS")?.buttons || [];
  assert.equal(btns.length, 2);
});

test("12. V1.1 Go-Live Blindajes: paid touches (3,4) prioritize HOT intent_score DESC over 50-pt WARM; advisor button bypasses Turn-1 block; vehicle button preserves context", () => {
  // (a) Prioridad en toques pagos (touch_step IN (3,4)): HOT (88/82) y WARM alto (73) deben ir ANTES que WARM (50) aunque el 50-pt venció primero
  const paidRows = [
    { id: 1, touchStep: 3, intentStage: "WARM_PRODUCT_INTEREST", intentScore: 50, scheduledForUtc: "2026-12-26T13:30:00.000Z" },
    { id: 2, touchStep: 3, intentStage: "HOT_CHECKOUT_STALLED", intentScore: 86, scheduledForUtc: "2026-12-26T14:15:00.000Z" },
    { id: 3, touchStep: 4, intentStage: "WARM_PRODUCT_INTEREST", intentScore: 50, scheduledForUtc: "2026-12-26T13:31:00.000Z" },
    { id: 4, touchStep: 3, intentStage: "HOT_CHECKOUT_STALLED", intentScore: 91, scheduledForUtc: "2026-12-26T14:20:00.000Z" },
    { id: 5, touchStep: 3, intentStage: "WARM_PRODUCT_INTEREST", intentScore: 73, scheduledForUtc: "2026-12-26T14:00:00.000Z" },
    { id: 6, touchStep: 1, intentStage: "WARM_PRODUCT_INTEREST", intentScore: 55, scheduledForUtc: "2026-12-26T13:40:00.000Z" },
  ];
  const sorted = [...paidRows].sort(compareReactivationRowsForClaim);
  assert.equal(sorted[0].id, 6, "Free <24h touch (step 1) must be claimed first without starvation");
  const paidOrder = sorted.filter((r) => r.touchStep === 3 || r.touchStep === 4).map((r) => `${r.intentStage}:${r.intentScore}`);
  assert.deepEqual(paidOrder, [
    "HOT_CHECKOUT_STALLED:91",
    "HOT_CHECKOUT_STALLED:86",
    "WARM_PRODUCT_INTEREST:73",
    "WARM_PRODUCT_INTEREST:50",
    "WARM_PRODUCT_INTEREST:50",
  ]);
  // Con tope MAX_PAID_TEMPLATES_PER_DAY=3, los 3 cupos salen para HOT:91, HOT:86 y WARM:73 (0 para WARM:50)
  const top3Paid = paidOrder.slice(0, 3);
  assert.ok(top3Paid.every((x) => !x.endsWith(":50")), "Daily cap of 3 paid templates must prioritize HOT over 50-pt WARM");

  // Verificar contrato SQL en hermesDb.ts (ORDER BY paid touch_step IN (3, 4) + sort post-RETURNING)
  const dbCode = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");
  assert.match(dbCode, /CASE WHEN touch_step IN \(3, 4\) THEN intent_score ELSE 0 END DESC/);
  assert.match(dbCode, /\.sort\(compareReactivationRowsForClaim\)/);

  // (b) Botón `💬 Hablar con asesor` activa handoff humano real en Turno 1 sin bloqueo (incluso con foto borrosa previa)
  const escTurn1Text = evaluateEscalationPolicy({
    turnCount: 1,
    userText: "💬 Hablar con asesor",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
    visionCategory: "LOW_CLARITY_NEEDS_GUIDED_RETRY",
  });
  assert.equal(escTurn1Text.allowEscalation, true);
  assert.equal(escTurn1Text.blockedReason, null);
  assert.equal(escTurn1Text.handoffKind, "EXPLICIT_HUMAN_REQUEST");
  assert.equal(escTurn1Text.isExplicitHumanRequest, true);

  const escTurn1Id = evaluateEscalationPolicy({
    turnCount: 1,
    userText: REACTIVATION_BUTTON_IDS.T1_TALK_ADVISOR,
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
  });
  assert.equal(escTurn1Id.allowEscalation, true);
  assert.equal(escTurn1Id.handoffKind, "EXPLICIT_HUMAN_REQUEST");

  const advisorBtn = resolveReactivationButtonInboundContext({
    buttonIdOrPayload: REACTIVATION_BUTTON_IDS.T1_TALK_ADVISOR,
    buttonTitleOrText: "💬 Hablar con asesor",
    savedProductLabel: "el Combo de Aceite MANNOL + Filtro para tu MONTERO 2004",
    vehicleLabel: "MONTERO 2004",
  });
  assert.equal(advisorBtn.isAdvisorHandoff, true);
  assert.match(advisorBtn.directContextReply, /asesor/i);
  assert.match(advisorBtn.directContextReply, /MONTERO 2004/i);

  // (c) Botón `🚗 Indicar año/motor` pide el dato faltante SIN reiniciar saludo ni perder contexto
  const vehBtnMontero = resolveReactivationButtonInboundContext({
    buttonIdOrPayload: REACTIVATION_BUTTON_IDS.T1_CONFIRM_VEHICLE,
    buttonTitleOrText: "🚗 Indicar año/motor",
    savedProductLabel: "el Combo de Aceite MANNOL + Filtro para tu MONTERO 2004",
    vehicleLabel: "MONTERO 2004",
  });
  assert.equal(vehBtnMontero.isVehicleSpecRequest, true);
  assert.match(vehBtnMontero.directContextReply, /MONTERO 2004/i);
  assert.match(vehBtnMontero.directContextReply, /cilindraje\/motor/i);
  assert.doesNotMatch(vehBtnMontero.directContextReply, /^(hola|bienvenido)/i);

  const vehBtnBat = resolveReactivationButtonInboundContext({
    buttonIdOrPayload: REACTIVATION_BUTTON_IDS.T1_CONFIRM_VEHICLE,
    buttonTitleOrText: "🚗 Indicar año/motor",
    savedProductLabel: "la Batería Bosch S4 / Ecuador High Power",
    vehicleLabel: null,
  });
  assert.equal(vehBtnBat.isVehicleSpecRequest, true);
  assert.match(vehBtnBat.directContextReply, /Batería Bosch S4/i);
  assert.match(vehBtnBat.directContextReply, /marca, modelo, año y motor/i);
  assert.doesNotMatch(vehBtnBat.directContextReply, /^(hola|bienvenido)/i);

  const routeCode = fs.readFileSync(
    path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
    "utf8"
  );
  assert.match(routeCode, /btnCtx\.isAdvisorHandoff/);
  assert.match(routeCode, /btnCtx\.isVehicleSpecRequest/);
  assert.match(routeCode, /getLatestReactivationContextForSession/);
});

test("13. V2.1 Anti-Spam T1->T2 (MIN_GAP >= 6h) & Consultative T2 Copy without SKU/Price", () => {
  // (a) Caso real `wa:****4424`: T1 a las 08:46 EC (13:46 UTC), T2 a las 09:58 EC (72 min!), ventana vence 13:38 EC (18:38 UTC).
  //     T1 + 6h = 14:46 EC > 13:38 EC -> DEBE cancelar T2 con `min_gap_6h_window_conflict`.
  const conflict4424 = evaluateTouch2MinGapFromTouch1({
    touch1AnchorIso: "2026-12-26T13:46:00.000Z", // 08:46 EC
    touch2ScheduledForIso: "2026-12-26T14:58:00.000Z", // 09:58 EC
    windowDeadlineIso: "2026-12-26T18:38:52.000Z", // 13:38 EC
    now: new Date("2026-12-26T13:50:00.000Z"),
  });
  assert.equal(conflict4424.action, "CANCEL_BY_EVENT");
  assert.equal(conflict4424.reason, "min_gap_6h_window_conflict");

  // También verificado directamente dentro de `verifyTouchImmediatelyBeforeSend`
  const warmClassNoPrice = classifyConversationForReactivation({
    conversationId: "wa:593990004424",
    customerPhone: "593990004424",
    vehicleLabel: null,
    hasMappedVehicleMakeModel: false,
    hasQualifiedVehicleYear: false,
    lastInboundAtIso: "2026-12-25T18:58:52.000Z",
    messages: [
      { role: "user", content: "[AD-B14] Cotizar Batería Bosch S4", createdAt: "2026-12-25T18:58:52.000Z" },
    ],
  });
  assert.equal(warmClassNoPrice.verifiedTotalUsd, null);

  const worker4424 = verifyTouchImmediatelyBeforeSend({
    touchStep: 2,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: "2026-12-25T18:58:52.000Z",
    currentCustomerLastInboundAtIso: "2026-12-25T18:58:52.000Z",
    touch1SentOrScheduledAtIso: "2026-12-26T13:46:00.000Z",
    windowDeadlineIso: "2026-12-26T18:38:52.000Z",
    classificationNow: warmClassNoPrice,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: false,
    now: new Date("2026-12-26T14:58:00.000Z"), // 09:58 EC
  });
  assert.equal(worker4424.action, "CANCEL_BY_EVENT");
  assert.equal(worker4424.reason, "min_gap_6h_window_conflict");

  // (b) Caso real `wa:****4406`: T1 enviado 08:45:17 EC (13:45:17 UTC), T2 a las 12:58 EC (4h13m), ventana vence 16:38 EC (21:38 UTC).
  //     T1 + 6h = 14:45:17 EC <= 16:38 EC -> DEBE diferir T2 a >= 14:46 EC (`DEFER_MIN_GAP_6H`).
  const defer4406 = evaluateTouch2MinGapFromTouch1({
    touch1AnchorIso: "2026-12-26T13:45:17.000Z", // 08:45:17 EC
    touch2ScheduledForIso: "2026-12-26T17:58:00.000Z", // 12:58 EC
    windowDeadlineIso: "2026-12-26T21:38:44.000Z", // 16:38 EC
    now: new Date("2026-12-26T13:50:00.000Z"),
  });
  assert.equal(defer4406.action, "DEFER_MIN_GAP_6H");
  assert.ok(
    Date.parse(defer4406.nextScheduledForUtc) - Date.parse("2026-12-26T13:45:17.000Z") >= MIN_TOUCH1_TO_TOUCH2_GAP_MS
  );
  assert.ok(Date.parse(defer4406.nextScheduledForUtc) <= Date.parse("2026-12-26T21:38:44.000Z"));

  // Si T2 ya estaba programado > 6h después de T1 (ej. 18:12 EC vs T1 08:45 EC), reconciliar NO debe adelantarlo a 14:46 EC
  const keep1812 = evaluateTouch2MinGapFromTouch1({
    touch1AnchorIso: "2026-12-26T13:45:17.000Z", // 08:45 EC
    touch2ScheduledForIso: "2026-12-26T23:12:22.000Z", // 18:12 EC (+9h27m >= 6h)
    windowDeadlineIso: "2026-12-27T02:52:22.000Z",
    now: new Date("2026-12-26T13:52:00.000Z"),
  });
  assert.equal(keep1812.action, "OK");

  // (c) Copy T2 sin SKU/precio verificado (`quotedTotalUsd == null`): PROHIBIDO "mantener reservado el stock",
  //     debe usar cierre consultivo breve pidiendo año/motor con botón `🚗 Indicar año/motor`.
  const t2NoPrice = buildTouch2InteractivePayload({
    customerPhone: "593990004406",
    customerName: "Carlos",
    vehicleLabel: null,
    scheduledForUtc: new Date("2026-12-26T19:46:17.000Z"), // 14:46 EC
    classification: warmClassNoPrice,
  });
  assert.doesNotMatch(t2NoPrice.previewBody, /mantener\s+reservado|mantenga\s+reservado/i);
  assert.match(t2NoPrice.previewBody, /a[ñn]o\/motor/i);
  const t2BtnTitles = t2NoPrice.waPayload.interactive.action.buttons.map((b) => b.reply.title);
  assert.equal(t2BtnTitles[0], "🚗 Indicar año/motor");
  for (const t of t2BtnTitles) {
    assert.ok(t.length <= 20, `T2 consultative button exceeds 20 chars: ${t}`);
  }
});

test("14. V2.2 Anti-Ping-Pong (wa:****4406): blocks T1 re-enqueue after >=1 dispatched in 24h, enforces 6h cooldown & max 2/24h cap, preserves city in T2", () => {
  // Caso exacto `wa:****4406`: recibió T1 a las 08:45 EC (13:45 UTC), respondió "Ambato" a las 08:46 EC (13:46 UTC).
  // Con dispatchedCountLast24h = 1 -> PROHIBIDO volver a encolar T1; solo T2 >= 6h después y recordando "Ambato".
  const input4406 = {
    conversationId: "wa:593990004406",
    customerPhone: "593990004406",
    customerName: "Cliente",
    city: "Ambato",
    adTag: "AD-B14",
    vehicleLabel: null,
    hasMappedVehicleMakeModel: false,
    hasQualifiedVehicleYear: false,
    lastInboundAtIso: "2026-12-26T13:46:18.000Z", // 08:46:18 EC
    messages: [
      { role: "user", content: "[AD-B14] Cotizar Batería Bosch S4", createdAt: "2026-12-25T21:58:44.000Z" },
      { role: "user", content: "Ambato", createdAt: "2026-12-26T13:46:18.000Z" },
    ],
  };
  const cls4406 = classifyConversationForReactivation(input4406);
  const planAfterReply = buildProgressiveReactivationPlan({
    input: input4406,
    classification: cls4406,
    now: new Date("2026-12-26T13:50:00.000Z"),
    dispatchedCountLast24h: 1,
    lastDispatchedAtIso: "2026-12-26T13:45:17.000Z",
    existingTouch1AnchorIso: "2026-12-26T13:45:17.000Z",
  });

  // PROHIBIDO planificar T1 otra vez
  assert.equal(planAfterReply.some((t) => t.touchStep === 1), false, "Must NEVER re-enqueue T1 after >=1 dispatched in 24h");
  const t2Plan = planAfterReply.find((t) => t.touchStep === 2);
  assert.ok(t2Plan, "Should schedule contextual T2 >= 6h after last message");
  assert.ok(
    Date.parse(t2Plan.scheduledForUtc) - Date.parse("2026-12-26T13:46:18.000Z") >= MIN_TOUCH1_TO_TOUCH2_GAP_MS,
    "T2 must respect >= 6h gap from last user message"
  );
  // Memoria de ciudad: menciona Ambato y NO vuelve a pedir "tu ciudad"
  assert.match(t2Plan.previewBody, /Ambato/i);
  assert.doesNotMatch(t2Plan.previewBody, /tu ciudad/i);
  assert.doesNotMatch(t2Plan.previewBody, /mantener\s+reservado|mantenga\s+reservado/i);

  // Worker 1ms pre-send también bloquea cualquier T1 residual si dispatchedCountLast24h >= 1
  const blockT1 = verifyTouchImmediatelyBeforeSend({
    touchStep: 1,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: "2026-12-26T13:46:18.000Z",
    currentCustomerLastInboundAtIso: "2026-12-26T13:46:18.000Z",
    dispatchedCountLast24h: 1,
    lastDispatchedAtIso: "2026-12-26T13:45:17.000Z",
    classificationNow: cls4406,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: false,
    now: new Date("2026-12-26T14:46:18.000Z"), // 09:46 EC
  });
  assert.equal(blockT1.action, "CANCEL_BY_EVENT");
  assert.equal(blockT1.reason, "t1_blocked_already_dispatched_24h");

  // Tope duro de 2 reactivaciones automáticas por 24h rodantes
  const cap2Plan = buildProgressiveReactivationPlan({
    input: input4406,
    classification: cls4406,
    now: new Date("2026-12-26T20:00:00.000Z"),
    dispatchedCountLast24h: 2,
    lastDispatchedAtIso: "2026-12-26T19:58:00.000Z",
  });
  assert.equal(cap2Plan.length, 0, "Max 2 auto-reactivations per rolling 24h must enqueue 0 touches");

  const blockCap2 = verifyTouchImmediatelyBeforeSend({
    touchStep: 2,
    payloadType: "interactive",
    templateName: null,
    queuedLastInboundAtIso: "2026-12-26T13:46:18.000Z",
    currentCustomerLastInboundAtIso: "2026-12-26T13:46:18.000Z",
    dispatchedCountLast24h: 2,
    lastDispatchedAtIso: "2026-12-26T19:58:00.000Z",
    classificationNow: cls4406,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: false,
    now: new Date("2026-12-27T01:00:00.000Z"),
  });
  assert.equal(blockCap2.action, "CANCEL_BY_EVENT");
  assert.equal(blockCap2.reason, "rolling_24h_cap_2_reached");
});

test("15. V2.3 Revenue Boost: WABA 1705632021012242 schema alignment (anti-#132000), T4 blocked until T3 DISPATCHED + >=96h, and soft decline 'no tiene gracias' cancels auto-touches", () => {
  // (a) Esquema real devuelto por Meta Graph API `GET /1705632021012242?fields=status,category,components`
  const liveMetaComponents = [
    { type: "HEADER", format: "TEXT", text: "Seguimiento de cotización LíderPro" },
    {
      type: "BODY",
      text: "Hola {{1}}, te escribimos de LíderPro Pedernales sobre tu consulta de {{2}}. Aún mantenemos registrada tu solicitud en bodega con facturación electrónica SRI. Indícanos con un botón si deseas retomar la atención o cerrar esta consulta.",
    },
    { type: "FOOTER", text: "LíderPro Pedernales · Responde o pulsa No gracias" },
    {
      type: "BUTTONS",
      buttons: [
        { type: "QUICK_REPLY", text: "Retomar cotización" },
        { type: "QUICK_REPLY", text: "No gracias" },
      ],
    },
  ];

  // Validar 3 casos reales HOT (`wa:****7520`, `wa:****3345`, `wa:****8539`) contra el esquema live de Meta
  const hotCases = [
    {
      phone: "593969277520",
      name: "Carlos",
      focus: "la Batería Bosch S4 / Ecuador High Power para tu 2001",
      expectNot: /para tu 2001|de el/i,
      expectMatch: /vehículo 2001/i,
    },
    {
      phone: "593959533345",
      name: null,
      focus: "el Combo de Aceite MANNOL + Filtro para tu Kia Rio 2019",
      expectNot: /\bde el\b/i,
      expectMatch: /^Combo de Aceite MANNOL/i,
    },
    {
      phone: "593985688539",
      name: null,
      focus: "tu cotización de repuestos/lubricantes",
      expectNot: /\bde tu cotizaci/i,
      expectMatch: /^repuestos\/lubricantes$/i,
    },
  ];

  for (const hc of hotCases) {
    const built = buildApprovedTemplatePayload({
      customerPhone: hc.phone,
      customerName: hc.name,
      touchStep: 3,
      templateName: "milo_seguimiento_cotizacion_v1",
      classification: {
        conversationId: `wa:${hc.phone}`,
        intentStage: "HOT_CHECKOUT_STALLED",
        intentScore: 98,
        eligibleForReactivation: true,
        isTerminalCancel: false,
        reason: "checkout_transfer_or_pickup_stalled",
        detectedOptOutPhrase: null,
        inferredModality: "envio_nacional",
        productFocusLabel: hc.focus,
        verifiedTotalUsd: null,
        verifiedSkus: [],
        needsVehicleOrSpecConfirmation: false,
        priceOmittedReason: null,
        frictionHint: "checkout_close",
      },
    });
    const validation = validateTemplatePayloadAgainstMetaSchema(built.waPayload, liveMetaComponents);
    assert.equal(validation.ok, true, `Schema mismatch (#132000 risk): ${validation.errors.join(", ")}`);
    const comps = built.waPayload.template.components;
    assert.equal(comps.some((c) => c.type === "header"), false, "Static HEADER must NOT send header component");
    const bodyParams = comps.find((c) => c.type === "body").parameters;
    assert.equal(bodyParams.length, 2);
    assert.match(bodyParams[1].text, hc.expectMatch);
    assert.doesNotMatch(built.previewBody, hc.expectNot);
    const qrButtons = comps.filter((c) => c.type === "button" && c.sub_type === "quick_reply");
    assert.equal(qrButtons.length, 2);
    assert.equal(qrButtons[0].index, "0");
    assert.equal(qrButtons[1].index, "1");
  }

  // Prueba negativa anti-#132000: detectar header indebido o cantidad errónea de parámetros body
  const badPayload = {
    type: "template",
    template: {
      name: "milo_seguimiento_cotizacion_v1",
      language: { code: "es" },
      components: [
        { type: "header", parameters: [{ type: "text", text: "X" }] },
        { type: "body", parameters: [{ type: "text", text: "SoloUno" }] },
      ],
    },
  };
  const badCheck = validateTemplatePayloadAgainstMetaSchema(badPayload, liveMetaComponents);
  assert.equal(badCheck.ok, false);
  assert.ok(badCheck.errors.some((e) => e.includes("header_expects_0_vars")));
  assert.ok(badCheck.errors.some((e) => e.includes("body_expects_2_params")));

  // (b) Bloqueo duro T4 hasta T3 DISPATCHED + >= 96h sin respuesta
  const baseHotClass = classifyConversationForReactivation({
    conversationId: "wa:593969277520",
    customerPhone: "593969277520",
    city: "Santo Domingo",
    vehicleLabel: "2001",
    lastInboundAtIso: "2026-12-23T18:05:00.000Z",
    messages: [{ role: "user", content: "Pásame la cuenta para transferir", createdAt: "2026-12-23T18:05:00.000Z" }],
  });

  // T4 cuando T3 aún está en SHADOW_PREVIEW o null -> DEFER_TOUCH4_PREREQUISITE
  const t4NoT3 = verifyTouchImmediatelyBeforeSend({
    touchStep: 4,
    payloadType: "template",
    templateName: "milo_seguimiento_cotizacion_v1",
    queuedLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    currentCustomerLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    touch3Status: "SHADOW_PREVIEW",
    touch3DispatchedAtIso: null,
    classificationNow: baseHotClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: true,
    now: new Date("2026-12-30T16:00:00.000Z"),
  });
  assert.equal(t4NoT3.action, "DEFER_TOUCH4_PREREQUISITE");
  assert.equal(t4NoT3.reason, "touch4_requires_touch3_dispatched_plus_96h");

  // T4 cuando T3 fue DISPATCHED hace 95h (< 96h) -> DEFER_TOUCH4_PREREQUISITE
  const t3SentIso = "2026-12-26T17:15:00.000Z";
  const at95h = new Date(Date.parse(t3SentIso) + 95 * 3600_000);
  const t4TooEarly = verifyTouchImmediatelyBeforeSend({
    touchStep: 4,
    payloadType: "template",
    templateName: "milo_seguimiento_cotizacion_v1",
    queuedLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    currentCustomerLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    touch3Status: "DISPATCHED",
    touch3DispatchedAtIso: t3SentIso,
    classificationNow: baseHotClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: true,
    now: at95h,
  });
  assert.equal(t4TooEarly.action, "DEFER_TOUCH4_PREREQUISITE");
  assert.equal(t4TooEarly.reason, "touch4_waiting_96h_after_touch3_dispatched");
  assert.ok(Date.parse(t4TooEarly.nextScheduledForUtc) - Date.parse(t3SentIso) >= MIN_TOUCH3_TO_TOUCH4_GAP_MS);

  // T4 cuando T3 fue DISPATCHED hace >= 96h y en horario diurno -> DISPATCH_LIVE
  const at97h = new Date(Date.parse(t3SentIso) + 97 * 3600_000); // 13:15 EC Dec 30
  const t4Ready = verifyTouchImmediatelyBeforeSend({
    touchStep: 4,
    payloadType: "template",
    templateName: "milo_seguimiento_cotizacion_v1",
    queuedLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    currentCustomerLastInboundAtIso: "2026-12-23T18:05:00.000Z",
    touch3Status: "DISPATCHED",
    touch3DispatchedAtIso: t3SentIso,
    classificationNow: baseHotClass,
    paidTemplatesDispatchedToday: 0,
    maxPaidTemplatesPerDay: 3,
    liveDispatchEnabled: true,
    templateApprovedInWaba: true,
    now: at97h,
  });
  assert.equal(t4Ready.action, "DISPATCH_LIVE");

  // (c) Rechazo suave "No tiene gracias" (`wa:****9641`) cancela automáticamente toques futuros
  assert.equal(detectSoftDecline("No tiene gracias").declined, true);
  const soft9641 = classifyConversationForReactivation({
    conversationId: "wa:593990009641",
    customerPhone: "593990009641",
    lastInboundAtIso: "2026-12-26T14:59:29.000Z",
    messages: [
      { role: "user", content: "[AD-B14] Cotizar Batería Ecuador 31 SHD 105A", createdAt: "2026-12-26T14:57:41.000Z" },
      { role: "user", content: "Y de 65 amperios?", createdAt: "2026-12-26T14:58:57.000Z" },
      { role: "user", content: "No tiene gracias", createdAt: "2026-12-26T14:59:29.000Z" },
    ],
  });
  assert.equal(soft9641.isTerminalCancel, true);
  assert.equal(soft9641.eligibleForReactivation, false);
  assert.match(soft9641.reason, /soft_decline/i);
});

