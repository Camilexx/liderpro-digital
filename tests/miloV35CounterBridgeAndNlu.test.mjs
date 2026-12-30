import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  detectPresencialReservationCommit,
  evaluateEscalationPolicy,
} from "../src/lib/escalationGuard.ts";
import {
  advanceCheckoutStateMachine,
  createEmptyCheckoutDraft,
  isStoreLocationInquiry,
} from "../src/lib/miloCheckoutMachine.ts";
import {
  runMiloHumanizerTurn,
  validateAndRepairClosingReply,
} from "../src/lib/miloHumanizerV2.ts";
import {
  evaluateHumanTakeoverAntiGhosting,
} from "../src/lib/miloLogisticsPolicy.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

test("V3.5 Caso 1 — 'Retiro en el Local, gracias' y variantes ecuatorianas crean reserva LP-XXXX sin bloquear por correo/RUC + link directo mostrador", () => {
  for (const phrase of [
    "Retiro en el Local, gracias",
    "retiro en el mostrador",
    "retiro en la tienda",
    "paso a retirar",
    "voy para el local",
    "compro allá",
  ]) {
    assert.equal(
      detectPresencialReservationCommit(phrase),
      true,
      `Debe detectar retiro presencial para: ${phrase}`
    );
  }

  const draft = createEmptyCheckoutDraft({
    state: "QUOTED",
    totalUsd: 99.71,
    items: [{ sku: "03042-HP", name: "Batería Ecuador 42 HP 62Ah", qty: 1, unitPriceIva: 99.71 }],
    shippingCity: "Pedernales",
  });

  const res = advanceCheckoutStateMachine({
    userText: "Retiro en el Local, gracias",
    draft,
    quotedTotalUsd: 99.71,
    quotedItems: draft.items,
    customerCity: "Pedernales",
    customerName: "Agustín Intriago",
    isPedernalesLocal: true,
    isBatteryOrder: true,
  });

  assert.equal(res.handled, true);
  assert.equal(res.shouldCreateOrUpdateOrder, true);
  assert.equal(res.readyForLocalPickupOrCod, true);
  assert.equal(res.nextDraft.state, "READY_FOR_DISPATCH_OR_PICKUP");
  assert.match(res.reply || "", /LP-PEND/);
  assert.match(res.reply || "", /Vía al Carmen/i);
  assert.match(res.reply || "", /https:\/\/wa\.me\/593983893231\?text=/);
});

test("V3.5 Caso 2 — Moto Tuko 150 / Shineray / Daytona / IGM / mototaxi: PROHIBIDO cotizar baterías de auto (42Ah-105Ah), escala a mostrador", () => {
  for (const motoMsg of [
    "Buenas tardes, necesito una batería para moto Tuko 150 en Pedernales",
    "Tienen batería para moto Shineray 200cc?",
    "Precio de batería para mototaxi Daytona",
    "Busco batería para moto IGM",
  ]) {
    const turn = runMiloHumanizerTurn({
      sessionId: "wa:593939580377",
      userText: motoMsg,
      catalog,
    });
    assert.equal(turn.intentTag, "bateria_moto_escalar_mostrador", `Moto msg: ${motoMsg}`);
    assert.equal(turn.escalated, true);
    assert.equal(turn.skusUsed.length, 0);
    assert.equal(turn.quotedTotalUsd, null);
    assert.doesNotMatch(turn.reply, /55\s*Ah|62\s*Ah|64\s*Ah|85\s*Ah|105\s*Ah|\$112\.33|\$99\.71/i);
    assert.match(turn.reply, /mostrador|Vía al Carmen/i);
  }

  const guard = evaluateEscalationPolicy({
    turnCount: 1,
    userText: "necesito batería para moto Tuko 150",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: true,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
    isMotoBatteryCounterCheck: true,
  });
  assert.equal(guard.allowEscalation, true);
});

test("V3.5 Caso 3 — Alias 'DMX' normaliza a Chevrolet D-Max y cotiza Grupo 24/27 (jamás 55Ah)", () => {
  const turn = runMiloHumanizerTurn({
    sessionId: "wa:593990001111",
    userText: "Buenas, necesito batería para una DMX 2019 en Pedernales",
    catalog,
  });
  assert.equal(turn.state.vehiculo_modelo, "Chevrolet D-Max");
  assert.equal(turn.intentTag, "cotizacion_bateria");
  assert.ok(
    turn.skusUsed.some((s) => ["03024-HP-I", "02724HPS4", "03027-HP", "02727HPS4"].includes(s)),
    `Esperado SKU Grupo 24/27 para DMX, recibido: ${turn.skusUsed.join(",")}`
  );
  assert.doesNotMatch(turn.reply, /55\s*Ah|\$112\.33/i);
});

test("V3.5 Caso 4 — 'JAC S2' tras anuncio [AD-B14] 31 SHD 105Ah limpia el bucle 105Ah y cotiza 12V 55Ah/62Ah/65Ah", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "wa:593990002222",
    userText: "[AD-B14] Hola, vi el anuncio de batería 31 SHD 105Ah",
    catalog,
    referral: { adTag: "AD-B14" },
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "wa:593990002222",
    userText: "Es para un JAC S2 2021 en Quito",
    catalog,
    prevState: t1.state,
  });
  assert.equal(t2.state.vehiculo_modelo, "JAC S2");
  assert.doesNotMatch(t2.reply, /31\s*SHD|105\s*Ah|104\s*Ah|N100/i);
  assert.ok(
    t2.skusUsed.some((s) => ["03042-HP", "02742HPIS4", "03065-HP", "02724HPS4"].includes(s)),
    `Esperado SKU 55/62/65Ah para JAC S2, recibido: ${t2.skusUsed.join(",")}`
  );

  const t3 = runMiloHumanizerTurn({
    sessionId: "wa:593990002222",
    userText: "La necesito de 65 H",
    catalog,
    prevState: t2.state,
  });
  assert.equal(t3.state.battery_amp_requested, 65);
  assert.doesNotMatch(t3.reply, /31\s*SHD|105\s*Ah/i);
  assert.ok(t3.skusUsed.includes("03065-HP") || t3.skusUsed.includes("02724HPS4"));
});

test("V3.5 Caso 5 — 'La bosch' tras contexto previo bloquea estrictamente BATERIAS (0 aceite 5W-30 / 0 Simoniz) y [Cód: 078AO-1539] cotiza el SKU exacto", () => {
  const prevWithOil = runMiloHumanizerTurn({
    sessionId: "wa:593990003333",
    userText: "Tengo un Chevrolet Sail 2018 en Pedernales, quiero cotizar cambio de aceite",
    catalog,
  });
  const boschTurn = runMiloHumanizerTurn({
    sessionId: "wa:593990003333",
    userText: "Mejor cotízame la bosch",
    catalog,
    prevState: prevWithOil.state,
  });
  assert.equal(boschTurn.state.wants_battery, true);
  assert.equal(boschTurn.state.battery_brand, "bosch");
  assert.equal(boschTurn.intentTag, "cotizacion_bateria");
  assert.doesNotMatch(boschTurn.reply, /5W-30|10W-40|MANNOL|Simoniz|cera/i);
  assert.match(boschTurn.reply, /Bosch\s+S4/i);

  // Carrito web con código explícito `[Cód: 078AO-1539]` (filtro D-Max — cero desvío a Simoniz $4.95)
  const webCartTurn = runMiloHumanizerTurn({
    sessionId: "wa:593963283436",
    userText: "Hola, quiero cotizar desde la web: 1x Filtro de Aceite D-Max [Cód: 078AO-1539]",
    catalog,
  });
  assert.equal(webCartTurn.intentTag, "cotizacion_sku_exacto_web");
  assert.doesNotMatch(webCartTurn.reply, /Simoniz|4\.95/i);
  assert.ok(webCartTurn.skusUsed.length === 1);
});

test("V3.5 Caso 6 — Pregunta 'dirección en Santo Domingo / Riobamba' aclara sede única Pedernales + envío directo SIN escupir cuenta bancaria", () => {
  for (const locQ of [
    "Envíeme la dirección en Santo Domingo por favor",
    "Tienen local en Riobamba?",
    "Dónde quedan en Santo Domingo?",
  ]) {
    assert.equal(isStoreLocationInquiry(locQ), true, `Debe detectar pregunta de sucursal: ${locQ}`);
    const turn = runMiloHumanizerTurn({
      sessionId: "wa:593990004444",
      userText: locQ,
      catalog,
    });
    assert.equal(turn.intentTag, "info_confianza_local_sri");
    assert.match(turn.reply, /Pedernales/i);
    assert.match(turn.reply, /Vía al Carmen/i);
    assert.doesNotMatch(turn.reply, /2216090525|1308068814|Adrián Mosquera/i);
  }
});

test("V3.5 Caso 7 — Prohibición dura de alucinar guías, despachos o pagos confirmados sin orden verificada (Caso Luis Sábando)", () => {
  for (const hallucinated of [
    "¡Listo Luis! Acabo de generar tu guía de envío hacia Guayaquil.",
    "Tu pedido ya fue despachado y tu número de guía es EC-99412.",
    "Pago confirmado y transferencia verificada, ya salió tu pedido.",
  ]) {
    const check = validateAndRepairClosingReply({
      reply: hallucinated,
      userMessage: "Ya te paso mi dirección en Guayaquil para que me envíes",
      orderCreated: false,
      orderStatus: null,
      isPedernalesLocal: false,
      quotedTotalUsd: 112.33,
      itemSummary: "Batería Bosch S4 55Ah",
    });
    assert.equal(check.repaired, true, `Debe reparar alucinación: ${hallucinated}`);
    assert.ok(check.reasons.includes("blocked_fake_tracking_or_dispatch"));
    assert.doesNotMatch(check.reply, /acabo de generar|guía|despachado|pago confirmado|ya salió/i);
  }

  // Incluso si existe orden `awaiting_payment` NO verificada, sigue prohibido afirmar guía/despacho
  const unverifiedOrderCheck = validateAndRepairClosingReply({
    reply: "Tu pedido ya fue despachado hoy con guía lista.",
    userMessage: "Listo envíamelo",
    orderCreated: true,
    orderStatus: "awaiting_payment",
    isPedernalesLocal: false,
    quotedTotalUsd: 99.71,
    itemSummary: "Batería Ecuador 42 HP",
  });
  assert.equal(unverifiedOrderCheck.repaired, true);
  assert.ok(unverifiedOrderCheck.reasons.includes("blocked_fake_tracking_or_dispatch"));
});

test("V3.5 Caso 8 — Guardia Anti-Ghosting 15m en human_takeover durante horario comercial EC (08:00-18:00)", () => {
  // 10:30 EC = 15:30 UTC (martes horario comercial)
  const commercialNow = new Date("2026-12-29T15:30:00.000Z");
  const client18mAgo = new Date(commercialNow.getTime() - 18 * 60_000).toISOString();
  const human30mAgo = new Date(commercialNow.getTime() - 30 * 60_000).toISOString();

  const shouldAssist = evaluateHumanTakeoverAntiGhosting({
    lastClientMsgAt: client18mAgo,
    lastHumanReplyAt: human30mAgo,
    isMedia: true,
    now: commercialNow,
  });
  assert.equal(shouldAssist.shouldReactivateAssistedReception, true);
  assert.match(shouldAssist.assistedReceptionReply || "", /mostrador/i);
  assert.match(shouldAssist.assistedReceptionReply || "", /593983893231/);

  // Si humano respondió hace 5 min (después del mensaje del cliente), NO reactivar
  const humanRecent = evaluateHumanTakeoverAntiGhosting({
    lastClientMsgAt: client18mAgo,
    lastHumanReplyAt: new Date(commercialNow.getTime() - 5 * 60_000).toISOString(),
    isMedia: false,
    now: commercialNow,
  });
  assert.equal(humanRecent.shouldReactivateAssistedReception, false);

  // Fuera de horario comercial (22:00 EC = 03:00 UTC), NO reactivar
  const nightNow = new Date("2026-12-30T03:00:00.000Z");
  const nightCheck = evaluateHumanTakeoverAntiGhosting({
    lastClientMsgAt: new Date(nightNow.getTime() - 25 * 60_000).toISOString(),
    lastHumanReplyAt: null,
    now: nightNow,
  });
  assert.equal(nightCheck.shouldReactivateAssistedReception, false);
});

test("V3.5 Caso 9 — Puente staff 131047 (hermesDb.ts): ventana cerrada envía template directo sin texto ciego + timeout 4500ms + value.statuses[] audit", () => {
  const dbSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");
  const webhookSrc = fs.readFileSync(
    path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
    "utf8"
  );
  const cronSrc = fs.readFileSync(
    path.join(__dirname, "../src/app/api/cron/maintenance-followups/route.ts"),
    "utf8"
  );
  const vercelJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../vercel.json"), "utf8")
  );

  // 1. Verifica ventana 23h antes de texto libre + timeout 4500ms + plantilla liderpro_alerta_mostrador_v1 + fallback comprobante_pendiente_verificar
  assert.match(dbSrc, /hasStaffInboundWithinHours\(cleanTo,\s*23\)/);
  assert.match(dbSrc, /liderpro_alerta_mostrador_v1/);
  assert.match(dbSrc, /template_direct_window_closed/);
  assert.match(dbSrc, /opts\?\.timeoutMs\s*\?\?\s*4500/);
  assert.match(dbSrc, /notification_delivery_logs/);
  assert.match(dbSrc, /TELEGRAM_OPERATIONS_GROUP_ID/);

  // 2. Webhook procesa value.statuses[] (sent/delivered/read/failed + 131047 -> alerta Telegram respaldo) y Quick-Reply "Tomar cliente"
  assert.match(webhookSrc, /value\?\.statuses/);
  assert.match(webhookSrc, /updateNotificationDeliveryStatusByWamid/);
  assert.match(webhookSrc, /stStatus\s*===\s*"failed"\s*&&\s*matched\.isStaffAlert/);
  assert.match(webhookSrc, /tomar\\s\+cliente/i);

  // 3. Cron maintenance-followups programado 14:00 y 21:00 UTC + expira >72h como EXPIRED_STALE + Bearer CRON_SECRET
  assert.match(cronSrc, /expireStalePendingFollowups\(72/);
  assert.match(cronSrc, /WHATSAPP_ACCESS_TOKEN/);
  assert.ok(
    vercelJson.crons.some(
      (c) => c.path === "/api/cron/maintenance-followups" && c.schedule === "0 14,21 * * *"
    )
  );
});
