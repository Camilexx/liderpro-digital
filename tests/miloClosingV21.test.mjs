import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  createEmptyHumanizerState,
  detectCityOnlyMessage,
  hasBrokenLiterArithmetic,
  isSoftDeclineMessage,
  runMiloHumanizerTurn,
  sanitizeWebUrlsAscii,
  toAsciiSlugSegment,
  validateAndRepairClosingReply,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const privatePricing = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

test("B->C Fix 1 (wa:****0174): Battery freshness/year & warranty objection answered FIRST with fresh batch + written warranty + SRI + N40 price", () => {
  const res = runMiloHumanizerTurn({
    sessionId: "wa:593990000174",
    userText:
      "La N40 a como está y de qué año son porque hay locales que venden baterías de años pasados y nunca quieren resolver la garantía",
    catalog: privatePricing,
  });

  assert.equal(res.intentTag, "objecion_garantia_lote_bateria");
  assert.match(res.reply, /lote fresco/i);
  assert.match(res.reply, /garant[ií]a escrita/i);
  assert.match(res.reply, /SRI/i);
  assert.match(res.reply, /N40/i);
  assert.match(res.reply, /\$\d+\.\d{2}/);
  assert.ok(res.reply.includes("?"), "Must close with an advancing question");
  assert.ok(res.reply.indexOf("lote fresco") < res.reply.indexOf("?"), "Must resolve batch/warranty BEFORE asking vehicle");
});

test("B->C Fix 2 (wa:****1764): Uncarried brand Kendall 20W-50 6L separates gallon vs extra liter price (0 '$46.50 el litro' bug)", () => {
  const prevState = createEmptyHumanizerState({
    ciudad_entrega: "Pedernales",
    vehiculo_modelo: "Chevrolet D-Max",
    vehiculo_anio: 2009,
    turn_count: 1,
  });
  const res = runMiloHumanizerTurn({
    sessionId: "wa:593990001764",
    userText: "6 litros de kendall en 20w-50",
    catalog: privatePricing,
    prevState,
  });

  assert.equal(res.intentTag, "marca_no_manejada_alternativa");
  assert.match(res.reply, /No manejamos Kendall/i);
  assert.match(res.reply, /gal[oó]n.*\$27\.75.*\+\s*2L\s*extra\s*\(\$7\.45\s*c\/u\)\s*=\s*\$42\.65/i);
  assert.equal(hasBrokenLiterArithmetic(res.reply), false);
  assert.doesNotMatch(res.reply, /2\.215|3\.785|\$46\.50\s*el\s*litro/i);
  assert.ok(res.reply.includes("?"));

  // Guardrail check catches the original wa:****1764 LLM hallucination verbatim
  assert.equal(
    hasBrokenLiterArithmetic(
      "precio exacto $46.50 c/IVA (galón 3.785L + 2.215L adicionales a $46.50 el litro)"
    ),
    true
  );
});

test("B->C Fix 3 (wa:****1745 & wa:****1501): >=100Ah maps to 31 SHD 105Ah with CTA; N40/NS60/66Ap C4 map directly with zero reset and pure ASCII URLs", () => {
  // (a) 100Ah deep discharge -> must quote 31 SHD 105Ah, NOT 85Ah without 105Ah, and MUST have a CTA question
  const res100 = runMiloHumanizerTurn({
    sessionId: "wa:593990001745",
    userText: "Necesito una batería de 100 Ah con soporte de descarga profunda",
    catalog: privatePricing,
  });
  assert.match(res100.reply, /31 SHD 105Ah/i);
  assert.ok(res100.skusUsed.includes("03031-SHD"));
  assert.doesNotMatch(res100.reply, /\b85\s*Ah\b/i);
  assert.ok(res100.reply.includes("?"), "100Ah quote must NOT end in a dead period");

  // (b) 66Ap C4 after AD-B14 -> must map directly without resetting to "¿Para qué modelo y año la buscas?"
  const prev1501 = createEmptyHumanizerState({
    ad_tag: "AD-B14",
    wants_battery: true,
    turn_count: 1,
  });
  const res66 = runMiloHumanizerTurn({
    sessionId: "wa:593990001501",
    userText: "Mi batería que está puesta es 66Ap C4",
    catalog: privatePricing,
    prevState: prev1501,
  });
  assert.match(res66.reply, /65Ah|64Ah/i);
  assert.doesNotMatch(res66.reply, /para\s+qu[eé]\s+modelo\s+y\s+a[ñn]o\s+la\s+buscas/i);
  assert.ok(res66.reply.includes("?"));

  // (c) NS60 direct mapping without reset
  const resNs60 = runMiloHumanizerTurn({
    sessionId: "wa:593990001502",
    userText: "Tienes batería NS60?",
    catalog: privatePricing,
  });
  assert.match(resNs60.reply, /NS60/i);
  assert.match(resNs60.reply, /N40 HP 50Ah|42 HP 62Ah/i);
  assert.ok(resNs60.reply.includes("?"));

  // (d) Pure ASCII URLs: zero `baterías` accents in emitted URLs
  assert.ok(res100.webUrl, "Expected webUrl for 03031-SHD");
  assert.doesNotMatch(res100.webUrl, /[^\x00-\x7F]|%C3%/i);
  assert.match(res100.webUrl, /\/productos\/baterias-ecuador-/);
  assert.equal(
    toAsciiSlugSegment("baterías-ecuador-bateria-ecuador-31-shd-105-amp-03031-shd"),
    "baterias-ecuador-bateria-ecuador-31-shd-105-amp-03031-shd"
  );
  assert.equal(
    sanitizeWebUrlsAscii("Ficha: https://www.liderpropedernales.com/productos/baterías-ecuador-n40-hp"),
    "Ficha: https://www.liderpropedernales.com/productos/baterias-ecuador-n40-hp"
  );
  const idxCode = fs.readFileSync(path.join(__dirname, "../src/lib/miloCatalogIndex.ts"), "utf8");
  assert.match(idxCode, /export function toAsciiWebSlug/);
  assert.match(idxCode, /const cleanSlug = toAsciiWebSlug/);
  const pageCode = fs.readFileSync(path.join(__dirname, "../src/app/productos/[slug]/page.tsx"), "utf8");
  assert.match(pageCode, /stripSlugAccents/);
});

test("B->C Fix 4 (wa:****3703): Anti-loop post-thanks never repeats prices & quote replies never end in dead period without CTA", () => {
  // Turn 1: Quote Chevrolet Sail 1.4
  const t1 = runMiloHumanizerTurn({
    sessionId: "wa:593990003703",
    userText: "Aceite 10W-30 para Chevrolet Sail 1.4 en Pedernales",
    catalog: privatePricing,
  });
  assert.match(t1.reply, /\$\d+\.\d{2}/);

  // Turn 2: Polite thanks -> must NOT repeat the price quote, max 2 lines offering reservation/delivery/pickup
  const t2 = runMiloHumanizerTurn({
    sessionId: "wa:593990003703",
    userText: "Oki gracias por la información",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(t2.intentTag, "cierre_cortes_post_gracias");
  assert.notEqual(t2.reply, t1.reply);
  assert.doesNotMatch(t2.reply, new RegExp(`\\$${t1.quotedTotalUsd.toFixed(2).replace(".", "\\.")}`));
  assert.match(t2.reply, /separado|separamos/i);
  assert.ok(t2.reply.includes("?"));

  // Dead-period quote guardrail in validateAndRepairClosingReply
  const repaired = validateAndRepairClosingReply({
    reply: "La batería Grupo 31 SHD 105Ah sale $168.25 c/IVA con factura SRI.",
    userMessage: "Precio batería 100Ah",
    turnCount: 1,
    isPedernalesLocal: false,
    quotedTotalUsd: 168.25,
  });
  assert.equal(repaired.repaired, true);
  assert.ok(repaired.reasons.includes("injected_missing_quote_cta_question"));
  assert.ok(repaired.reply.includes("?"), "Dead-period quote must gain an advancing CTA question");
});

test("V2.2 Fix 5 (wa:****4406): City-only battery reply ('Ambato') saves city, confirms free shipping, asks vehicle/photo WITHOUT blind 62Ah/55Ah menu; CTA guard skips terminal states", () => {
  assert.equal(detectCityOnlyMessage("Ambato"), "Ambato");
  assert.equal(detectCityOnlyMessage("En Santo Domingo"), "Santo Domingo");
  assert.equal(detectCityOnlyMessage("Pedernales"), "Pedernales");
  assert.equal(detectCityOnlyMessage("Ambato para Hilux 2018"), null);

  const prev4406 = createEmptyHumanizerState({
    ad_tag: "AD-B14",
    wants_battery: true,
    turn_count: 1,
  });
  const resAmbato = runMiloHumanizerTurn({
    sessionId: "wa:593990004406",
    userText: "Ambato",
    catalog: privatePricing,
    prevState: prev4406,
  });
  assert.equal(resAmbato.intentTag, "bateria_ciudad_sin_vehiculo");
  assert.equal(resAmbato.state.ciudad_entrega, "Ambato");
  assert.equal(resAmbato.quotedTotalUsd, null);
  assert.equal(resAmbato.skusUsed.length, 0);
  assert.match(resAmbato.reply, /Ambato/i);
  assert.match(resAmbato.reply, /env[ií]o gratis/i);
  assert.match(resAmbato.reply, /marca, modelo y a[ñn]o.*foto de tu bater[ií]a/i);
  assert.doesNotMatch(resAmbato.reply, /62\s*Ah|55\s*Ah|\$112\.38|\$124\.82/i);

  // Guardia CTA: NO inyectar pregunta de cierre en comprobante en revisión, orden cerrada ni escalamiento humano
  const escNoCta = validateAndRepairClosingReply({
    reply: "Recibido el monto de $112.38 c/IVA, tu caso quedó escalado con el asesor.",
    userMessage: "Hablar con asesor",
    turnCount: 2,
    escalatedToHuman: true,
    quotedTotalUsd: 112.38,
  });
  assert.equal(escNoCta.reasons.includes("injected_missing_quote_cta_question"), false);
  assert.equal(escNoCta.reply.includes("?"), false);

  const receiptNoCta = validateAndRepairClosingReply({
    reply: "Comprobante por $112.38 en revisión con tesorería.",
    userMessage: "adjunto",
    turnCount: 3,
    comprobanteRecibido: true,
    quotedTotalUsd: 112.38,
  });
  assert.equal(receiptNoCta.reasons.includes("injected_missing_quote_cta_question"), false);

  const closedOrderNoCta = validateAndRepairClosingReply({
    reply: "Tu orden #104 por $112.38 c/IVA quedó confirmada con factura SRI.",
    userMessage: "listo",
    turnCount: 4,
    orderCreated: true,
    quotedTotalUsd: 112.38,
  });
  assert.equal(closedOrderNoCta.reasons.includes("injected_missing_quote_cta_question"), false);
});

test("V2.3 Fix 6 (wa:****9641): Changing amperage/code (65 H, 65Ah, N40, 55Ah, 75Ah) overwrites stuck G31_SHD and quotes 03065-HP; 'no tiene gracias' closes softly", () => {
  // Turn 1: entra por [AD-B14] 31 SHD 105A -> fija G31_SHD
  const t1 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641",
    userText: "[AD-B14] Cotizar Batería Ecuador 31 SHD 105A trabajo pesado",
    catalog: privatePricing,
  });
  assert.equal(t1.state.battery_group_code, "G31_SHD");
  assert.match(t1.reply, /31 SHD 105Ah/i);

  // Turn 2: cambia a "65 H" -> DEBE sobreescribir G31_SHD -> G65 y cotizar 03065-HP (65Ah), CERO 31 SHD / 105Ah
  const t2 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641",
    userText: "Buenos días de repente tienen batería Ecuador de 65 H ?",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(t2.state.battery_group_code, "G65");
  assert.equal(t2.state.battery_amp_requested, 65);
  assert.ok(t2.skusUsed.includes("03065-HP"), `Expected 03065-HP in ${JSON.stringify(t2.skusUsed)}`);
  assert.match(t2.reply, /65\s*HP\s*65Ah|65Ah/i);
  assert.doesNotMatch(t2.reply, /31\s*SHD|105\s*Ah|104\s*Ah/i);

  // Turn 3: pide "65 amperios" para JAC S2 -> mantiene G65 / 03065-HP
  const t3 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641",
    userText: "Qué precio tiene la batería Ecuador de 65 amperios para el JAC S2?",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(t3.state.battery_group_code, "G65");
  assert.ok(t3.skusUsed.includes("03065-HP"));
  assert.doesNotMatch(t3.reply, /31\s*SHD|105\s*Ah/i);

  // Cambios desde G31_SHD hacia N40, 55Ah y 75Ah siempre sobreescriben battery_group_code
  const toN40 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641_n40",
    userText: "Mejor la N40 cuánto cuesta?",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(toN40.state.battery_group_code, "N40");
  assert.ok(toN40.skusUsed.includes("030N40-HP"));
  assert.doesNotMatch(toN40.reply, /31\s*SHD|105\s*Ah/i);

  const to55 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641_55",
    userText: "Y una de 55Ah?",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(to55.state.battery_group_code, "G42");
  assert.equal(to55.state.battery_amp_requested, 55);
  assert.doesNotMatch(to55.reply, /31\s*SHD|105\s*Ah/i);

  const to75 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641_75",
    userText: "Tienes de 75Ah?",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(to75.state.battery_group_code, "G24");
  assert.equal(to75.state.battery_amp_requested, 75);
  assert.doesNotMatch(to75.reply, /31\s*SHD|105\s*Ah/i);

  // Turn 4: Rechazo suave "No tiene gracias" -> cierre cortés, CERO repetición de 31 SHD ni precios
  assert.equal(isSoftDeclineMessage("No tiene gracias"), true);
  assert.equal(isSoftDeclineMessage("No tienen gracias"), true);
  const t4 = runMiloHumanizerTurn({
    sessionId: "wa:593990009641",
    userText: "No tiene gracias",
    catalog: privatePricing,
    prevState: t1.state,
  });
  assert.equal(t4.intentTag, "rechazo_suave_cierre");
  assert.equal(t4.skusUsed.length, 0);
  assert.doesNotMatch(t4.reply, /31\s*SHD|105\s*Ah|\$173/i);
  assert.match(t4.reply, /no te enviaremos m[aá]s recordatorios/i);
});
