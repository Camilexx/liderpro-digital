// node --test tests/miloTelegramBridge.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildEscalationInlineKeyboard,
  buildVerifiedEscalationPayload,
  detectDeliveryModality,
  formatRecentTranscriptForAlert,
  formatVerifiedEscalationAlert,
  formatVerifiedEscalationAlertHtml,
  isPedernalesLocalZone,
  resolveEscalationPaymentBadge,
} from "../src/lib/miloB2bCloser.ts";
import {
  evaluateHumanEscalationMuteLock,
  HUMAN_TAKEOVER_DEFAULT_MS,
  isPedernalesLocalCity,
  sanitizeMiloLogisticsText,
} from "../src/lib/miloLogisticsPolicy.ts";

test("Caso real Gina Burgos (Pedernales, $107, sin comprobante): prohíbe 'foto de guía' y prohíbe 'listo para despachar'", () => {
  assert.equal(isPedernalesLocalZone("Pedernales"), true);
  assert.equal(isPedernalesLocalZone("Cojimíes"), true);
  assert.equal(isPedernalesLocalZone("Cuenca"), false);
  assert.equal(isPedernalesLocalCity("Pedernales"), true);
  assert.equal(isPedernalesLocalCity("Quito"), false);

  const payload = buildVerifiedEscalationPayload({
    cleanMessage: "[AD-A10] Necesito batería urgente a domicilio en Pedernales",
    customerName: "Gina Burgos",
    city: "Pedernales",
    quotedTotalUsd: 107.0,
    selectedSkusLabel: "03024-FE + 02724HPS4",
    clientMentionedFilters: false,
    reasonOverride: "Caso urgente / solicitud directa de atención humana",
    urgency: "alta",
    comprobanteRecibido: false,
  });

  assert.equal(payload.isPedernalesLocal, true);
  assert.equal(payload.modalidadEntrega, "ENTREGA_DOMICILIO_PEDERNALES");
  assert.equal(payload.comprobanteRecibido, false);
  assert.equal(payload.paymentStatus, "SIN_COMPROBANTE");
  assert.equal(payload.paymentStatusLabel, "🔴 SIN COMPROBANTE");

  // Regla bloqueante 1: PROHIBIDO hablar de guía de ruta / despacho interprovincial en Pedernales
  assert.doesNotMatch(payload.suggestedReply, /foto\s+de\s+(?:tu\s+)?gu[ií]a|gu[ií]a\s+de\s+(?:ruta|despacho)|interprovincial/i);
  assert.doesNotMatch(payload.missingFieldsAsked, /foto\s+de\s+(?:tu\s+)?gu[ií]a|gu[ií]a\s+de\s+(?:ruta|despacho)/i);

  // Regla bloqueante 2: PROHIBIDO "Ningún dato comercial pendiente" o "listo para despachar" sin pago
  assert.doesNotMatch(payload.missingFieldsAsked, /ning[uú]n\s+dato\s+comercial\s+pendiente|listo\s+para\s+despachar/i);
  assert.match(payload.missingFieldsAsked, /comprobante/i);
  assert.ok(payload.missingFieldKeys.includes("comprobante_pago"));

  // Sugerido debe exigir transferencia para domicilio o retiro en local con efectivo/tarjeta
  assert.match(payload.suggestedReply, /transferencia/i);
  assert.match(payload.suggestedReply, /local/i);
  assert.match(payload.suggestedReply, /efectivo|tarjeta/i);
});

test("Pedernales sin modalidad definida: exige preguntar Retiro en local vs Domicilio y bloquea falso despacho", () => {
  const payload = buildVerifiedEscalationPayload({
    cleanMessage: "Necesito una batería 55Ah urgente en Pedernales",
    customerName: "Gina Burgos",
    city: "Pedernales",
    quotedTotalUsd: 90.5,
    selectedSkusLabel: "03042-FE",
    clientMentionedFilters: false,
    comprobanteRecibido: false,
  });

  assert.equal(payload.modalidadEntrega, "PENDIENTE");
  assert.equal(payload.paymentStatusLabel, "🔴 SIN COMPROBANTE");
  assert.ok(payload.missingFieldKeys.includes("modalidad_entrega"));
  assert.match(payload.suggestedReply, /retirar\s+en\s+nuestro\s+local/i);
  assert.match(payload.suggestedReply, /efectivo,\s*tarjeta\s*o\s*transferencia/i);
  assert.match(payload.suggestedReply, /domicilio\s+en\s+Pedernales/i);
  assert.doesNotMatch(payload.suggestedReply, /gu[ií]a/i);
});

test("Pedernales RETIRO_EN_LOCAL_CONFIRMADO habilita badge amarillo y efectivo/tarjeta/transferencia en caja", () => {
  const mod = detectDeliveryModality({
    city: "Pedernales",
    text: "Paso retirando hoy por el local con tarjeta",
  });
  assert.equal(mod, "RETIRO_EN_LOCAL_CONFIRMADO");

  const badge = resolveEscalationPaymentBadge({
    comprobanteRecibido: false,
    modalidadEntrega: mod,
  });
  assert.equal(badge.status, "PAGO_LOCAL_POR_CONFIRMAR");
  assert.equal(badge.label, "🟡 PAGO EN LOCAL POR CONFIRMAR");

  const payload = buildVerifiedEscalationPayload({
    cleanMessage: "Paso retirando hoy por el local con tarjeta",
    customerName: "Gina Burgos",
    city: "Pedernales",
    quotedTotalUsd: 90.5,
    selectedSkusLabel: "03042-FE",
    clientMentionedFilters: false,
    comprobanteRecibido: false,
  });
  assert.equal(payload.paymentStatusLabel, "🟡 PAGO EN LOCAL POR CONFIRMAR");
  assert.match(payload.missingFieldsAsked, /cobrar\s+en\s+caja/i);
  assert.doesNotMatch(payload.suggestedReply, /gu[ií]a/i);
});

test("Otra ciudad (Cuenca): exige comprobante antes de despachar y cambia a badge verde al adjuntar recibo", () => {
  const unpaid = buildVerifiedEscalationPayload({
    cleanMessage: "Envíenme a Cuenca el combo 5W-40",
    customerName: "Carlos Vera",
    city: "Cuenca",
    quotedTotalUsd: 97.5,
    selectedSkusLabel: "COMBO-MANNOL-2B",
    clientMentionedFilters: false,
    comprobanteRecibido: false,
  });
  assert.equal(unpaid.isPedernalesLocal, false);
  assert.equal(unpaid.modalidadEntrega, "ENVIO_NACIONAL");
  assert.equal(unpaid.paymentStatusLabel, "🔴 SIN COMPROBANTE");
  assert.ok(unpaid.missingFieldKeys.includes("comprobante_pago"));
  assert.match(unpaid.suggestedReply, /comprobante/i);
  assert.match(unpaid.suggestedReply, /foto\s+de\s+gu[ií]a/i);

  const paid = buildVerifiedEscalationPayload({
    cleanMessage: "Ya envié el comprobante para Cuenca",
    customerName: "Carlos Vera",
    city: "Cuenca",
    quotedTotalUsd: 97.5,
    selectedSkusLabel: "COMBO-MANNOL-2B",
    clientMentionedFilters: false,
    comprobanteRecibido: true,
  });
  assert.equal(paid.paymentStatus, "COMPROBANTE_ADJUNTO");
  assert.equal(paid.paymentStatusLabel, "🟢 COMPROBANTE ADJUNTO");
  assert.match(paid.missingFieldsAsked, /verificar\s+acreditaci[oó]n/i);
});

test("Tarjeta de Telegram HTML + texto incluye estado de cobro, últimos 6 mensajes con hora EC y Tel 593...", () => {
  const transcriptMsgs = [
    { role: "user", content: "[AD-A10] Necesito batería urgente a domicilio en Pedernales", createdAt: "2026-11-30T20:31:45.378Z" },
    { role: "assistant", content: "Para tu vehículo: Batería Ecuador 55Ah en $90.50 con usada", createdAt: "2026-11-30T20:31:52.248Z", intentTag: "escalamiento_humano" },
  ];
  const transcript = formatRecentTranscriptForAlert(transcriptMsgs, 6);
  assert.match(transcript, /\[15:31\] Cliente: \[AD-A10\] Necesito bater[ií]a urgente/);
  assert.match(transcript, /\[15:31\] Milo: Para tu veh[ií]culo/);

  const html = formatVerifiedEscalationAlertHtml({
    urgency: "alta",
    customerName: "Gina Burgos",
    phoneDigits: "593995145029",
    contactRef: "https://wa.me/593995145029",
    city: "Pedernales",
    adTag: "AD-A10",
    reason: "Caso urgente",
    confirmedByClient: "• Batería Ecuador 55Ah ($90.50)",
    missingFieldsAsked: "Comprobante de pago",
    suggestedReply: "Hola Gina, ¿prefieres retirar en local o domicilio en Pedernales?",
    paymentStatusLabel: "🔴 SIN COMPROBANTE",
    modalidadEntrega: "ENTREGA_DOMICILIO_PEDERNALES",
    recentMessages: transcriptMsgs,
  });

  const lines = html.split("\n");
  assert.equal(lines.length, 6, `La tarjeta ejecutiva debe tener exactamente 6 líneas, obtuvo ${lines.length}`);
  assert.match(html, /🟡 <b>APOYO REQUERIDO<\/b> · Meta Ad AD-A10/);
  assert.match(html, /<code>\+593995145029<\/code>/);
  assert.match(html, /https:\/\/wa\.me\/593995145029/);
  assert.match(html, /🔴 Pendiente de pago/);
  assert.match(html, /💬 <b>Último del cliente:<\/b>/);

  const plain = formatVerifiedEscalationAlert({
    urgency: "alta",
    customerName: "Gina Burgos",
    contactRef: "wa:5939*****029",
    city: "Pedernales",
    adTag: "AD-A10",
    reason: "Caso urgente",
    confirmedByClient: "• Batería Ecuador 55Ah",
    missingFieldsAsked: "Comprobante de pago",
    suggestedReply: "Hola Gina",
    paymentStatusLabel: "🔴 SIN COMPROBANTE",
    modalidadEntrega: "ENTREGA_DOMICILIO_PEDERNALES",
    recentMessages: transcriptMsgs,
  });
  assert.match(plain, /🔴 SIN COMPROBANTE/);
  assert.match(plain, /ÚLTIMOS 6 MENSAJES/);
});

test("Botones Inline Telegram + sanitize Pedernales + human_takeover 2h lock", () => {
  const kb = buildEscalationInlineKeyboard("593995145029");
  assert.ok(kb && Array.isArray(kb.inline_keyboard));
  const flat = kb.inline_keyboard.flat();
  assert.equal(flat.length, 5);
  for (const btn of flat) {
    assert.ok(btn.callback_data.length <= 64, `callback demasiado largo: ${btn.callback_data}`);
  }
  assert.deepEqual(
    flat.map((b) => b.callback_data),
    [
      "lp:gene:593995145029",
      "lp:mostrador:593995145029",
      "lp:reply:593995145029",
      "lp:h:593995145029",
      "lp:bot:593995145029",
    ]
  );

  // Sanitizer local Pedernales borra cualquier mención a guía de ruta
  const sanitized = sanitizeMiloLogisticsText(
    "Listo para despacharlo hoy mismo con foto de guía de ruta",
    new Date("2026-11-30T15:00:00-05:00"),
    { isPedernalesLocal: true }
  );
  assert.doesNotMatch(sanitized, /gu[ií]a/i);

  // human_takeover 2h silencia a Milo, y al expirar/devolver control se reactiva
  const now = new Date("2026-11-30T16:00:00-05:00");
  const active = evaluateHumanEscalationMuteLock(
    { needsHuman: true, humanTakeoverUntil: new Date(now.getTime() + HUMAN_TAKEOVER_DEFAULT_MS) },
    now
  );
  assert.equal(active.muted, true);
  assert.equal(active.humanTakeoverActive, true);

  const released = evaluateHumanEscalationMuteLock(
    { needsHuman: false, escalatedAt: null, humanTakeoverUntil: null },
    now
  );
  assert.equal(released.muted, false);
  assert.equal(released.humanTakeoverActive, false);
});
