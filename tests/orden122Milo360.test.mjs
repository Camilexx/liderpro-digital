import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  InboundMessageDebouncer,
  DEFAULT_DEBOUNCE_SILENCE_MS,
  hasRoboticOrLeakedTone,
  normalizeEcuadorianHumanCopy,
  normalizeViscosity,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";
import {
  buildEscalationInlineKeyboard,
  buildStaffDispatchOrderText,
  formatVerifiedEscalationAlertHtml,
} from "../src/lib/miloB2bCloser.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

test("Orden #122 — Ráfaga de 3 mensajes ('Hola' + 'Tiene batería para Dmax' + 'Cuánto cuesta') se consolida en 1 solo turno", async () => {
  assert.equal(DEFAULT_DEBOUNCE_SILENCE_MS, 3000, "Debounce por defecto debe ser 3.0s");
  const debouncer = new InboundMessageDebouncer({ silenceMs: 45, maxWindowMs: 200 });
  const p1 = debouncer.enqueue("wa:593900000099", "Hola");
  const p2 = debouncer.enqueue("wa:593900000099", "Tiene batería para Dmax");
  const p3 = debouncer.enqueue("wa:593900000099", "Cuánto cuesta");
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1, null);
  assert.equal(r2, null);
  assert.equal(r3, "Hola\nTiene batería para Dmax\nCuánto cuesta");

  const turn = runMiloHumanizerTurn({
    sessionId: "wa:593900000099",
    userText: r3,
    catalog,
  });
  assert.equal(turn.bubbles.length, 1, "Debe responder en 1 sola burbuja limpia");
  assert.ok(turn.reply.includes("$"), "Debe entregar precio exacto");
  assert.doesNotMatch(turn.reply, /\btu\s+tu\b/i, "Cero repetición 'tu tu'");
  assert.equal(hasRoboticOrLeakedTone(turn.reply), false);
});

test("Orden #122 — Audio con jerga ('quiero el galón 5.30 para poer') cotiza galón 5W-30 real y JAMÁS 'El galón (1L)'", () => {
  assert.equal(normalizeViscosity("quiero el galón 5.30 para poer"), "5W-30");
  assert.equal(normalizeViscosity("5 30 TDI Adisel"), "5W-30");

  const turn = runMiloHumanizerTurn({
    sessionId: "wa:593900000099",
    userText: "Quiero solo el galón 5.30 para Poer en Pedernales",
    catalog,
  });
  assert.doesNotMatch(turn.reply, /El gal[oó]n\s*\(1L\)/i, "Jamás confundir galón con 1L");
  assert.match(turn.reply, /5W-30/i, "Debe respetar viscosidad 5W-30");
  assert.ok(turn.quotedTotalUsd !== null && turn.quotedTotalUsd > 20, "Precio debe corresponder a galón real, no 1L");
  assert.equal(hasRoboticOrLeakedTone(turn.reply), false);
});

test("Orden #122 — Meta Ad referral completo (source_id + headline + body) + 'urgente' en Turno 1 NO escala a ciegas y pregunta amperios bien", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "wa:593900000099",
    userText: "[AD-A10] Necesito batería urgente a domicilio en Pedernales",
    catalog,
    referral: {
      sourceId: "120255987814910368",
      adTag: "AD-A10",
      headline: "Baterías a Domicilio Gratis Pedernales",
      body: "Instalación y chequeo de alternador gratis",
    },
  });
  assert.equal(t1.escalated, false, "NO debe escalar en Turno 1 solo por la palabra 'urgente'");
  assert.doesNotMatch(t1.reply, /\btu\s+tu\b/i, "Cero tartamudeo 'tu tu'");
  assert.match(t1.reply, /\$89\.74/, "Debe dar precio exacto SRI entregando usada ($89.74 para 03042-FE -35%)");

  const t2 = runMiloHumanizerTurn({
    sessionId: "wa:593900000099",
    userText: "De cuantos Amperias tiene",
    catalog,
    prevState: t1.state,
  });
  assert.match(t2.reply, /45Ah|55Ah|95Ah/i, "Debe responder rango real de amperaje");
  assert.doesNotMatch(t2.reply, /Bienvenido a L[ií]derPro/i, "Jamás reiniciar conversación en Turno 2");
});

test("Orden #122 — Cero voseo argentino y cero tartamudeo en normalizador ecuatoriano", () => {
  const dirty = "Para tu tu vehículo: ¿Podés confirmar si sumás algo más? Recordá que mañana hacés el depósito. El galón (1L) cuesta $12.50.";
  assert.equal(hasRoboticOrLeakedTone(dirty), true);
  const clean = normalizeEcuadorianHumanCopy(dirty);
  assert.doesNotMatch(clean, /\b(podés|sumás|hacés|recordá)\b/i);
  assert.doesNotMatch(clean, /\btu\s+tu\b/i);
  assert.doesNotMatch(clean, /El gal[oó]n\s*\(1L\)/i);
  assert.match(clean, /puedes/i);
  assert.match(clean, /sumas/i);
  assert.match(clean, /recuerda/i);
  assert.match(clean, /El litro \(1L\)/i);
});

test("Orden #122 — Tarjeta ejecutiva de 6 líneas (Venta Lista vs Apoyo Requerido) + Orden Gene/Mostrador + CAPI calidad backend", () => {
  const readyCard = formatVerifiedEscalationAlertHtml({
    urgency: "media",
    customerName: "María Mendoza",
    phoneDigits: "593900000099",
    contactRef: "https://wa.me/593900000099",
    city: "Pedernales",
    adId: "120255987814910368",
    adTag: "AD-A10",
    reason: "Venta cerrada para retiro hoy en Mostrador Pedernales",
    confirmedByClient: "• 1x Batería Ecuador 55Ah (Con usada) — $90.50 c/IVA",
    missingFieldsAsked: "Cobro en caja",
    suggestedReply: "Listo María, te esperamos.",
    modalidadEntrega: "RETIRO_EN_LOCAL_CONFIRMADO",
    quotedTotalUsd: 90.5,
    isReadyForDispatch: true,
    isSandboxTest: true,
    recentMessages: [
      { role: "user", content: "Quiero la Batería Ecuador 55Ah entregando mi usada", createdAt: "2026-12-01T14:00:00Z" },
      { role: "user", content: "Paso a retirar hoy al mostrador y pago en efectivo", createdAt: "2026-12-01T14:00:02Z" },
    ],
  });
  const lines = readyCard.split("\n");
  assert.equal(lines.length, 6, "Debe tener exactamente 6 líneas");
  assert.match(lines[0], /🟢 <b>VENTA LISTA PARA DESPACHO<\/b> · Meta Ad 120255987814910368/);
  assert.match(lines[1], /👤 <b>Cliente:<\/b> María Mendoza · <a href="https:\/\/wa\.me\/593900000099">/);
  assert.match(lines[2], /🛒 <b>Detalle:<\/b> 1x Batería Ecuador 55Ah/);
  assert.match(lines[3], /💵 <b>Cobro:<\/b> \$90\.50 USD · 🟡 Pago en local/);
  assert.match(lines[4], /📌 <b>Acción \/ Motivo:<\/b>/);
  assert.match(lines[5], /💬 <b>Último del cliente:<\/b> "Quiero la Batería Ecuador 55Ah/);

  const kb = buildEscalationInlineKeyboard("593900000099", { isSandboxTest: true });
  const cbs = kb.inline_keyboard.flat().map((b) => b.callback_data);
  assert.deepEqual(cbs, [
    "lptest:gene:593900000099",
    "lptest:mostrador:593900000099",
    "lptest:reply:593900000099",
    "lptest:h:593900000099",
    "lptest:bot:593900000099",
  ]);

  const geneOrder = buildStaffDispatchOrderText({
    target: "gene",
    customerName: "María Mendoza",
    clientPhoneDigits: "593900000099",
    city: "Pedernales",
    modality: "Mostrador Pedernales",
    detail: "1x Batería Ecuador 55Ah (Con usada)",
    amountLabel: "$90.50 USD",
    paymentLabel: "🟡 Pago en local",
    actionNote: "Confirmar instalación gratis en local",
    lastClientMessage: "Paso a retirar hoy al mostrador",
  });
  assert.match(geneOrder, /ORDEN TRANSFERIDA A GENE/);
  assert.match(geneOrder, /https:\/\/wa\.me\/593900000099/);

  // Verificación estática de calidad Meta CAPI: route.ts NO dispara CAPI en cold inbound
  const routeSrc = fs.readFileSync(
    path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
    "utf8"
  );
  assert.ok(!routeSrc.includes("sendWhatsAppCapiEvent("), "route.ts NO debe enviar CAPI en mensajes fríos entrantes");
  assert.ok(routeSrc.includes("paymentClosingIntentReady"), "route.ts debe exigir intención real de pago / pedido confirmado para QualifiedLead");
});
