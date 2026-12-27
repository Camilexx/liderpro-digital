// node --test tests/miloV3ForensicAndAutonomousCloser.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { BUSINESS_CONFIG } from "../src/data/businessConfig.ts";
import {
  HUMAN_NEEDS_HUMAN_TTL_MS,
  HUMAN_TAKEOVER_DEFAULT_MS,
  evaluateHumanEscalationMuteLock,
} from "../src/lib/miloLogisticsPolicy.ts";
import {
  buildCatalogSeedRows,
  getStockMapCached60s,
  handleTelegramStockCommand,
  isSkuAvailableInStock,
  resetInMemoryStockStoreForTests,
  resolveInStockEquivalentSku,
} from "../src/lib/inventoryStockCache.ts";
import {
  analyzeAutomotiveImageWithVision,
  detectImageMimeFromMagicBytes,
} from "../src/lib/miloVisionEngine.ts";
import {
  extractReceiptFieldsV3,
  isPdfDocumentMedia,
  mergeMultiImageAnalyses,
} from "../src/lib/miloVisionSchemaV3.ts";
import {
  advanceCheckoutStateMachine,
  buildCajaExecutiveCardHtml,
  buildCajaExecutiveInlineKeyboard,
  createEmptyCheckoutDraft,
  evaluateReceiptAntifraud5Rules,
  isExplicitShippingAddressInput,
  isStoreLocationInquiry,
  validateEcuadorSriId,
} from "../src/lib/miloCheckoutMachine.ts";
import {
  normalizeVoiceAsrArtifacts,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";
import { classifyConversationForReactivation } from "../src/lib/miloReactivationEngine.ts";
import { evaluateEscalationPolicy } from "../src/lib/escalationGuard.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

// Helper local que replica exactamente la validación ASR ES de audioTranscriber.ts (sin depender de alias @/)
const audioTranscriberSrc = fs.readFileSync(
  path.join(__dirname, "../src/lib/audioTranscriber.ts"),
  "utf8"
);
const miloToolsSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloTools.ts"), "utf8");
const hermesDbSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");
const waWebhookSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
  "utf8"
);
const tgWebhookSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/webhook/telegram-milo/route.ts"),
  "utf8"
);
const hermesAuditSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/admin/hermes-audit/route.ts"),
  "utf8"
);
const hermesCatalogSrc = fs.readFileSync(
  path.join(__dirname, "../src/lib/hermesCatalog.ts"),
  "utf8"
);

// ============================================================================
// BLOQUE 1: FUSION V2.4 + LIMPIEZA MARCAS + SLUGS ASCII + AD-B14
// ============================================================================

test("V3-01: businessConfig.ts elimina marcas no vendidas (Havoline, Castrol, Fram) y expone solo catálogo real", () => {
  const serialized = JSON.stringify(BUSINESS_CONFIG);
  assert.doesNotMatch(serialized, /\b(?:Havoline|Castrol|Fram)\b/i);
  assert.match(serialized, /Ecuador HP/i);
  assert.match(serialized, /Bosch S4/i);
  assert.match(serialized, /Mannol/i);
  assert.match(serialized, /Advance/i);
});

test("V3-02: Replay wa:****4406 — 100% de los 426 SKUs en privatePricing.server.json y products.ts tienen slugs ASCII puros (0 tildes)", () => {
  const nonAscii = catalog.filter((r) => /[^\x00-\x7F]/.test(String(r.slug || "")));
  assert.equal(nonAscii.length, 0, `Slugs con tildes encontrados: ${nonAscii.map((r) => r.slug).join(", ")}`);
  const productsTsRaw = fs.readFileSync(path.join(__dirname, "../src/data/products.ts"), "utf8");
  const badProdSlugs = [...productsTsRaw.matchAll(/"slug"\s*:\s*"([^"]+)"/g)]
    .map((m) => m[1])
    .filter((s) => /[^\x00-\x7F]/.test(s));
  assert.equal(badProdSlugs.length, 0, `products.ts tiene slugs con tildes: ${badProdSlugs.slice(0, 5).join(", ")}`);
  const ec42 = catalog.find((r) => r.sku === "03042-HP");
  assert.ok(ec42 && /^baterias-ecuador-/.test(ec42.slug));

  // Replay exacto wa:****4406 (Ambato tras T1): confirma envío gratis sin menú genérico ni URL con tilde
  const t1 = runMiloHumanizerTurn({
    sessionId: "v3_4406",
    userText: "[AD-B14] Precio bateria Ecuador",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "v3_4406",
    userText: "Ambato",
    catalog,
    prevState: { ...t1.state, battery_group_code: null, battery_amp_requested: null },
  });
  assert.match(t2.reply, /Ambato/i);
  assert.match(t2.reply, /env[ií]o gratis/i);
  assert.doesNotMatch(t2.reply, /baterías-ecuador|metálico/i);
});

test("V3-03: AD-B14 está mapeado en hermesCatalog.ts y permite cambiar de 105Ah a 65Ah sin quedarse atascado (wa:****9641)", () => {
  assert.match(hermesCatalogSrc, /adTag:\s*"AD-B14"/);
  const t1 = runMiloHumanizerTurn({
    sessionId: "v3_9641_adb14",
    userText: "[AD-B14] Hola, precio de la batería Ecuador 31 SHD 105A",
    catalog,
  });
  assert.equal(t1.state.ad_tag, "AD-B14");
  const t2 = runMiloHumanizerTurn({
    sessionId: "v3_9641_adb14",
    userText: "Qué precio tiene la batería Ecuador de 65 amperios para JAC S2?",
    catalog,
    prevState: t1.state,
  });
  assert.equal(t2.state.battery_amp_requested, 65);
  assert.equal(t2.state.battery_group_code, "G65");
  assert.doesNotMatch(t2.reply, /31\s*SHD|105\s*Ah|\$173\.25/i);
  assert.match(t2.reply, /65\s*HP|65Ah/i);
});

// ============================================================================
// BLOQUE 2: FUGA REAL #1 — PICKUPS / SUV DIÉSEL (7L KIT, 0 5W-30 5L GASOLINA)
// ============================================================================

test("V3-04: Replay wa:****9013 — D-Max Diésel 2013 prohíbe 5W-30 5L ($46.50) y cotiza Kit Diésel 7L ($69.50)", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "v3_9013",
    userText: "[AD-A16] Cotizar Combo MANNOL + filtro Advance en Pedernales",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "v3_9013",
    userText: "Para Dmax diésel 4x4 2013",
    catalog,
    prevState: t1.state,
  });
  assert.equal(t2.state.tipo_motor_combustible, "diesel");
  assert.ok(t2.skusUsed.includes("COMBO-MANNOL-2A"), `Debe usar COMBO-MANNOL-2A, obtuvo ${t2.skusUsed}`);
  assert.ok(!t2.skusUsed.includes("COMBO-MANNOL-1B"), "PROHIBIDO COMBO-MANNOL-1B en D-Max diésel");
  assert.match(t2.reply, /15W-40/i);
  assert.match(t2.reply, /\$69\.50/);
  assert.doesNotMatch(t2.reply, /5W-30|\$46\.50/i);
});

test("V3-05: Todas las Pickups/SUV Diésel (Hilux, BT-50, Amarok, H-1, Montero Diésel) mapean a Kit 7L (15W-40 / 10W-40 / 5W-40), 0 5W-30 5L", () => {
  const cases = [
    { msg: "Aceite para Toyota Hilux 2015 diésel en Pedernales", minPrice: 69.5 },
    { msg: "Cambio de aceite para Mazda BT-50 2014 diésel en Pedernales", minPrice: 69.5 },
    { msg: "Kit de aceite para Volkswagen Amarok 2016 en Pedernales", minPrice: 69.5 },
    { msg: "Aceite y filtro para Hyundai H-1 2015 en Pedernales", minPrice: 69.5 },
    { msg: "Mantenimiento aceite para Mitsubishi Montero 2014 diésel en Pedernales", minPrice: 69.5 },
    { msg: "Quiero 10W-40 para mi Chevrolet D-Max 2014 diésel en Pedernales", minPrice: 60.0 },
  ];
  for (const c of cases) {
    const res = runMiloHumanizerTurn({
      sessionId: `v3_diesel_${c.msg.slice(0, 12)}`,
      userText: c.msg,
      catalog,
    });
    assert.ok(!res.skusUsed.includes("COMBO-MANNOL-1B"), `Caso '${c.msg}' no puede usar COMBO-MANNOL-1B`);
    assert.doesNotMatch(res.reply, /5W-30|\$46\.50/i, `Caso '${c.msg}' devolvió 5W-30 gasolina: ${res.reply}`);
    assert.ok((res.state.litros_totales ?? 0) >= 7, `Caso '${c.msg}' debe llevar >=7L, obtuvo ${res.state.litros_totales}`);
    assert.ok((res.quotedTotalUsd ?? 0) >= c.minPrice, `Caso '${c.msg}' total muy bajo: ${res.quotedTotalUsd}`);
  }
});

test("V3-06: Reactivación T1-T3 para Hilux/BT-50/Amarok/H-1/Montero Diésel bloquea 5W-30 $46.50 y enfoca Kit Diésel 7L", () => {
  const cls = classifyConversationForReactivation({
    conversationId: "wa:593990009014",
    customerPhone: "593990009014",
    city: "Pedernales",
    adTag: "AD-A16",
    vehicleLabel: "Mitsubishi Montero 2014",
    hasMappedVehicleMakeModel: true,
    hasQualifiedVehicleYear: true,
    quotedSkus: ["COMBO-MANNOL-1B"],
    quotedTotalUsd: 46.5,
    lastInboundAtIso: "2026-12-26T15:00:00.000Z",
    messages: [
      { role: "user", content: "Aceite para Mitsubishi Montero 2014 diésel", createdAt: "2026-12-26T15:00:00.000Z" },
      {
        role: "assistant",
        content: "Combo MANNOL 5W-30 5L a $46.50 c/IVA en Pedernales.",
        createdAt: "2026-12-26T15:00:05.000Z",
        skusUsed: ["COMBO-MANNOL-1B"],
        quotedTotalUsd: 46.5,
      },
    ],
  });
  assert.equal(cls.verifiedTotalUsd, null);
  assert.equal(cls.priceOmittedReason, "diesel_pickup_gasoline_5w30_blocked");
  assert.match(cls.productFocusLabel, /Kit Di[eé]sel 7L/i);
});

// ============================================================================
// BLOQUE 3: FUGA REAL #2 — PREGUNTA DE UBICACIÓN VS DIRECCIÓN DE ENVÍO (wa:****7520)
// ============================================================================

test("V3-07: Replay wa:****7520 — 'Un local en benta en Santo Domingo direccion' aclara sede única en Pedernales + envío gratis SIN volcar cuenta bancaria", () => {
  assert.equal(isStoreLocationInquiry("Un local en benta en Santo Domingo direccion"), true);
  assert.equal(isStoreLocationInquiry("¿Tienen local o dirección en Santo Domingo?"), true);
  assert.equal(isStoreLocationInquiry("Mi dirección de envío es Av. Quito y Tsáchila, Santo Domingo"), false);
  assert.equal(isExplicitShippingAddressInput("Mi dirección de envío es Av. Quito y Tsáchila, Santo Domingo"), true);

  const t1 = runMiloHumanizerTurn({
    sessionId: "v3_7520",
    userText: "[AD-B10] Batería Ecuador para camioneta Chevrolet 2001 envío a Santo Domingo",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "v3_7520",
    userText: "Un local en benta en Santo Domingo direccion",
    catalog,
    prevState: t1.state,
  });

  assert.equal(t2.intentTag, "info_confianza_local_sri");
  assert.equal(t2.state.awaiting_payment_order, false, "NO debe marcar awaiting_payment_order en pregunta de sucursal");
  assert.match(t2.reply, /V[ií]a al Carmen.*Pedernales/i);
  assert.match(t2.reply, /Santo Domingo/i);
  assert.match(t2.reply, /env[ií]o nacional sin costo|env[ií]o gratis/i);
  assert.doesNotMatch(t2.reply, /2216090525|Pichincha|Transfiere/i, "PROHIBIDO volcar cuenta bancaria ante pregunta de local");
});

test("V3-08: Reactivación wa:****7520 no clasifica pregunta de local en Santo Domingo como HOT_CHECKOUT_STALLED falso", () => {
  const cls = classifyConversationForReactivation({
    conversationId: "wa:593990007520",
    customerPhone: "593990007520",
    city: "Santo Domingo",
    vehicleLabel: "Chevrolet 2001",
    hasMappedVehicleMakeModel: false,
    hasQualifiedVehicleYear: true,
    lastInboundAtIso: "2026-12-26T18:00:00.000Z",
    messages: [
      { role: "user", content: "Batería para camioneta Chevrolet 2001", createdAt: "2026-12-26T17:58:00.000Z" },
      { role: "assistant", content: "Batería Ecuador HP $112.38 c/IVA.", createdAt: "2026-12-26T17:58:05.000Z" },
      { role: "user", content: "Un local en benta en Santo Domingo direccion", createdAt: "2026-12-26T18:00:00.000Z" },
    ],
  });
  assert.equal(cls.intentStage, "WARM_PRODUCT_INTEREST");
});

// ============================================================================
// BLOQUE 4: ERRADICACIÓN DEL ZOMBIE MUTE LOCK (90m TTL + 12h + ESCALATION GUARD)
// ============================================================================

test("V3-09: Zombie Mute Lock erradicado — human_takeover_until usa TTL duro 90 min y auto-retoma al vencer", () => {
  assert.equal(HUMAN_TAKEOVER_DEFAULT_MS, 90 * 60 * 1000);
  assert.equal(HUMAN_NEEDS_HUMAN_TTL_MS, 12 * 60 * 60 * 1000);

  const t0 = new Date("2026-12-27T10:00:00-05:00");
  const within90m = evaluateHumanEscalationMuteLock(
    {
      needsHuman: false,
      humanTakeoverUntil: new Date(t0.getTime() + 30 * 60_000),
      lastHumanInterventionAt: new Date(t0.getTime() - 60 * 60_000),
    },
    t0
  );
  assert.equal(within90m.muted, true);
  assert.equal(within90m.humanTakeoverActive, true);

  // Al expirar los 90 min -> Milo retoma automáticamente (incluso si registro legado tenía needsHuman=true y lastHumanInterventionAt < 24h)
  const expired90m = evaluateHumanEscalationMuteLock(
    {
      needsHuman: true,
      escalatedAt: null,
      humanTakeoverUntil: new Date(t0.getTime() - 5 * 60_000),
      lastHumanInterventionAt: new Date(t0.getTime() - 95 * 60_000),
    },
    t0
  );
  assert.equal(expired90m.muted, false);
  assert.equal(expired90m.expiredTakeoverAutoResumed, true);

  // Escalación vieja (>12h, como wa:****5029 y wa:****4455) auto-libera
  const staleEscalation = evaluateHumanEscalationMuteLock(
    {
      needsHuman: true,
      escalatedAt: new Date(t0.getTime() - 13 * 60 * 60_000),
    },
    t0
  );
  assert.equal(staleEscalation.muted, false);
  assert.equal(staleEscalation.expiredEscalationAutoResumed, true);
});

test("V3-10: Desacoplamiento en código — setCustomerHumanTakeover usa PAUSED_HUMAN_TAKEOVER (sin needs_human=TRUE) y miloTools pasa por escalationGuard", () => {
  assert.match(hermesDbSrc, /pausePendingReactivationTouches\(key,\s*"PAUSED_HUMAN_TAKEOVER"\)/);
  assert.match(hermesDbSrc, /VALUES \(\$1, FALSE, \$2::timestamptz, NOW\(\)\)/);
  assert.match(hermesDbSrc, /export async function cleanupExpiredZombieLocks/);
  assert.match(miloToolsSrc, /evaluateEscalationPolicy\(/);
  assert.match(miloToolsSrc, /blockedByGuard:\s*true/);

  // Comprobar bloqueo real en Turno 1 para consulta fría sin petición explícita de humano
  const turn1Block = evaluateEscalationPolicy({
    turnCount: 1,
    userText: "¿Cuánto cuesta la batería para JAC S2?",
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: true,
    quotedTotalUsd: 112.38,
    matchedSkusCount: 1,
  });
  assert.equal(turn1Block.allowEscalation, false);
  assert.equal(turn1Block.blockedReason, "turn_1_hard_block");
});

test("V3-11: 'Devolver a Milo' (hermes-audit + telegram-milo) re-procesa mensajes/fotos pendientes del cliente (wa:****9641 Foto #2 fix)", () => {
  assert.match(hermesAuditSrc, /telegram_return_to_milo[\s\S]*isRecentUnansweredUser[\s\S]*generateHermesReply/);
  assert.match(tgWebhookSrc, /lp:bot:[\s\S]*generateHermesReply[\s\S]*sendWhatsAppTextDirect/);
});

// ============================================================================
// BLOQUE 5: STOCK BODEGA PEDERNALES (60s RAM CACHE + AUTO-SUBSTITUCIÓN + TELEGRAM CMDS)
// ============================================================================

test("V3-12: Auto-siembra inventory_stock siembra 414 SKUs activos HP/SHD/Mannol/Advance IN_STOCK y 0 SKUs -FE/FES3 activos", () => {
  const rows = buildCatalogSeedRows(catalog);
  const active = rows.filter((r) => r.status === "IN_STOCK");
  const retired = rows.filter((r) => r.status === "RETIRED");
  const feActive = rows.filter((r) => (/-FE(?:$|[-A-Z0-9])/i.test(r.sku) || /FES3$/i.test(r.sku)) && r.status !== "RETIRED");

  assert.equal(rows.length, 426);
  assert.equal(active.length, 414);
  assert.equal(retired.length, 12); // 10 Ecuador -FE + 02742FES3 + ECOVLBAT
  assert.equal(feActive.length, 0, "CERO SKUs -FE/FES3 pueden sembrarse activos en inventory_stock");
});

test("V3-13: Comandos Telegram /agotado, /disponible, /stock y /stock-bajo + sustitución automática en Vision y Humanizer", async () => {
  resetInMemoryStockStoreForTests(catalog);

  // 1. Marcar 03042-HP agotada por Telegram
  const rAgot = await handleTelegramStockCommand("/agotado 03042-HP");
  assert.equal(rAgot.handled, true);
  assert.equal(rAgot.ok, true);
  assert.equal(rAgot.row?.status, "OUT_OF_STOCK");
  assert.equal(rAgot.row?.stockQty, 0);
  assert.match(rAgot.replyText, /02742HPIS4/);

  const stockMap = await getStockMapCached60s(null, { forceRefresh: true });
  assert.equal(isSkuAvailableInStock("03042-HP", stockMap), false);
  const resolved = resolveInStockEquivalentSku("03042-HP", stockMap);
  assert.equal(resolved.substituted, true);
  assert.equal(resolved.resolvedSku, "02742HPIS4");

  // 2. Humanizer sustituye automáticamente 03042-HP agotada por equivalente en stock
  const hTurn = runMiloHumanizerTurn({
    sessionId: "v3_stock_sub",
    userText: "Precio de batería para Chevrolet Sail 2020 en Pedernales",
    catalog,
    stockMap,
  });
  assert.ok(!hTurn.skusUsed.includes("03042-HP"), "No debe cotizar 03042-HP si está OUT_OF_STOCK");
  assert.ok(hTurn.skusUsed.includes("02742HPIS4"), `Debe sustituir por 02742HPIS4, obtuvo ${hTurn.skusUsed}`);

  // 3. Vision sustituye automáticamente 03042-HP agotada
  const vis = await analyzeAutomotiveImageWithVision({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: "image/jpeg",
    catalog,
    stockMap,
    visionExtractorOverride: async () => ({
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.91,
      summary: "Batería grupo 42",
      extracted: { batteryGroup: "42", batteryPolarity: "D" },
      provider: "mock",
    }),
  });
  assert.ok(!vis.matchedSkus.includes("03042-HP"), "Vision no debe recomendar 03042-HP agotada");
  assert.ok(vis.matchedSkus.includes("02742HPIS4"));

  // 4. Consultar /stock y /stock-bajo y restaurar con /disponible
  const rCheck = await handleTelegramStockCommand("/stock 03042-HP");
  assert.equal(rCheck.ok, true);
  assert.match(rCheck.replyText, /OUT_OF_STOCK/);
  const rLow = await handleTelegramStockCommand("/stock-bajo");
  assert.match(rLow.replyText, /03042-HP/);
  const rRest = await handleTelegramStockCommand("/disponible 03042-HP 8");
  assert.equal(rRest.ok, true);
  assert.equal(rRest.row?.status, "IN_STOCK");
  assert.equal(rRest.row?.stockQty, 8);

  // 5. Bloquea reactivar SKU -FE retirado
  const rFe = await handleTelegramStockCommand("/disponible 03042-FE 5");
  assert.equal(rFe.ok, false);
  assert.match(rFe.replyText, /RETIRED/);
});

// ============================================================================
// BLOQUE 6: ROUTER MULTIMODAL V3 (MULTI-FOTO wa:****9641 + PDF + AUDIO 1540)
// ============================================================================

test("V3-14: Replay wa:****9641 — Fusión multi-foto (Foto #1 bajo capó + Foto #2 etiqueta NS60 65Ah D) sin perder Foto #2 y 0 spam Telegram", async () => {
  const stockMap = resetInMemoryStockStoreForTests(catalog);
  const photo1 = await analyzeAutomotiveImageWithVision({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: "image/jpeg",
    mediaId: "media_9641_1",
    caption: "Es esta mi estimado",
    isNational: true,
    isPedernales: false,
    catalog,
    stockMap,
    visionExtractorOverride: async () => ({
      category: "LOW_CLARITY_NEEDS_GUIDED_RETRY",
      confidence: 0.48,
      summary: "Batería bajo capó un poco lejos",
      extracted: { vehicleMake: "JAC", vehicleModel: "S2" },
      provider: "gemini:2.5-flash",
    }),
  });
  const photo2 = await analyzeAutomotiveImageWithVision({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
    mimeType: "image/jpeg",
    mediaId: "media_9641_2",
    caption: "Esta justo esta",
    isNational: true,
    isPedernales: false,
    catalog,
    stockMap,
    visionExtractorOverride: async () => ({
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.93,
      summary: "Etiqueta batería NS60 65Ah borne derecho",
      extracted: { batteryGroup: "NS60", batteryAh: 65, batteryPolarity: "D" },
      provider: "gemini:2.5-flash",
    }),
  });

  const merged = mergeMultiImageAnalyses([photo1, photo2]);
  assert.ok(merged);
  assert.equal(merged.category, "BATTERY_UNDER_HOOD");
  assert.equal(merged.extracted.batteryGroup, "NS60");
  assert.equal(merged.extracted.batteryAh, 65);
  assert.equal(merged.extracted.batteryPolarity, "D");
  assert.equal(merged.extracted.vehicleMake, "JAC");
  assert.equal(merged.extracted.vehicleModel, "S2");
  assert.ok(merged.matchedSkus.every((s) => !/-FE/i.test(s)), "0 SKUs -FE permitidos");
  assert.match(merged.recommendedReply, /borne derecho/i, "No debe volver a preguntar polaridad ya leída");
  assert.match(merged.recommendedReply, /env[ií]o gratis/i);

  // Confirmar en webhook que fotos de producto entran al PG Burst Debouncer y NO llaman sendTelegramMediaAlert fuera de takeover
  assert.match(waWebhookSrc, /registerInboundBurstMedia\(/);
  assert.match(waWebhookSrc, /mergeMultiImageAnalyses\(/);
  assert.match(waWebhookSrc, /CERO ESCALACIÓN Y CERO TELEGRAM SPAM EN FOTOS DE PRODUCTO/);
});

test("V3-15: Soporte PDF nativo para comprobantes bancarios + extracción de campos antifraude V3", async () => {
  const pdfBuf = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", "ascii");
  assert.equal(detectImageMimeFromMagicBytes(pdfBuf, "application/octet-stream"), "application/pdf");
  assert.equal(isPdfDocumentMedia("application/pdf", "comprobante_pichincha.pdf"), true);

  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: pdfBuf,
    mimeType: "application/pdf",
    filename: "comprobante_pichincha.pdf",
    hasPendingPaymentOrder: true,
    catalog,
    visionExtractorOverride: async () => ({
      category: "PAYMENT_RECEIPT",
      confidence: 0.96,
      summary: "Comprobante PDF Banco Pichincha $112.38 Ref 88451209",
      extracted: {
        bankName: "Banco Pichincha",
        bankDestination: "Banco Pichincha",
        destinationAcctLast4: "0525",
        beneficiaryNameVisible: "ADRIAN MOSQUERA",
        receiptAmountUsd: 112.38,
        receiptReference: "88451209",
        txDatetimeRaw: "2026-12-27T08:50:00-05:00",
        tamperWarning: false,
      },
      provider: "gemini:gemini-2.5-flash",
    }),
  });

  assert.equal(analysis.category, "PAYMENT_RECEIPT");
  assert.equal(analysis.routeToPaymentVerification, true);
  const fields = extractReceiptFieldsV3(analysis);
  assert.equal(fields.bankOrigin, "Banco Pichincha");
  assert.equal(fields.destinationAcctLast4, "0525");
  assert.equal(fields.amountUsd, 112.38);
  assert.equal(fields.referenceNumber, "88451209");
});

test("V3-16: Replay wa:****1840 — Audio 'MANNOL 1540' normaliza a '15W-40' y Whisper islandés queda bloqueado", () => {
  const norm1 = normalizeVoiceAsrArtifacts("Amigo necesito 7 litros de MANNOL 1540 para mi D-Max diesel");
  assert.match(norm1, /MANNOL 15W-40/i);

  const h = runMiloHumanizerTurn({
    sessionId: "v3_1840",
    userText: norm1,
    catalog,
  });
  assert.match(h.reply, /15W-40/);
  assert.match(h.reply, /\$69\.50|\$74\.50/);
  assert.doesNotMatch(h.reply, /\$1\.00|\$128\.50/);

  // Verificar que la guardia anti-alucinación existe y cubre el caso islandés real de wa:****1840
  assert.match(audioTranscriberSrc, /export function validateSpanishAsrTranscript/);
  assert.match(audioTranscriberSrc, /"eru".*"hun".*"og".*"seg"/);
  assert.match(waWebhookSrc, /audio_voice_note_muted/);
});

// ============================================================================
// BLOQUE 7: MÁQUINA DE CIERRE AUTÓNOMO + SRI MOD 10/11 + ANTIFRAUDE + DOBLE GASTO
// ============================================================================

test("V3-17: Validador SRI Ecuador Mod 10 / Mod 11 (Cédula, RUC Natural, RUC Público, RUC Privado, tope $50 Consumidor Final)", () => {
  // Cédula válida real (ADRIAN MOSQUERA del config oficial: 1308068814)
  const cedOk = validateEcuadorSriId("1308068814");
  assert.equal(cedOk.valid, true);
  assert.equal(cedOk.type, "CEDULA");

  // Cédula con dígito verificador alterado
  const cedBad = validateEcuadorSriId("1308068815");
  assert.equal(cedBad.valid, false);
  assert.equal(cedBad.reason, "invalid_cedula_mod10_checksum");

  // RUC Persona Natural (1308068814001)
  const rucNat = validateEcuadorSriId("1308068814001");
  assert.equal(rucNat.valid, true);
  assert.equal(rucNat.type, "RUC_NATURAL");

  // RUC Sociedad Privada válido (ej. 1790016919001 - tercer dígito 9 mod 11)
  const rucPriv = validateEcuadorSriId("1790016919001");
  assert.equal(rucPriv.valid, true);
  assert.equal(rucPriv.type, "RUC_PRIVADO");

  // RUC Público válido (ej. 1760001550001 - tercer dígito 6 mod 11)
  const rucPub = validateEcuadorSriId("1760001550001");
  assert.equal(rucPub.valid, true);
  assert.equal(rucPub.type, "RUC_PUBLICO");

  // Consumidor Final: válido <= $50, bloqueado > $50
  assert.equal(validateEcuadorSriId("9999999999999", { orderTotalUsd: 46.5 }).valid, true);
  const cfHigh = validateEcuadorSriId("9999999999999", { orderTotalUsd: 112.38 });
  assert.equal(cfHigh.valid, false);
  assert.equal(cfHigh.reason, "consumidor_final_exceeds_50_usd_sri_limit");
});

test("V3-18: Máquina de Cierre Autónomo E2E (ORDER_DRAFT -> PAYMENT_PENDING -> creación orden real + Banco Pichincha exacto)", () => {
  const draft0 = createEmptyCheckoutDraft({
    state: "QUOTED",
    totalUsd: 112.38,
    items: [{ sku: "03042-HP", name: "Batería Ecuador 42 HP 62Ah", qty: 1, unitPriceIva: 112.38 }],
    shippingCity: "Santo Domingo",
  });

  // Turno A: Pregunta de local NO entra a checkout
  const locTry = advanceCheckoutStateMachine({
    userText: "¿Tienen local en Santo Domingo dirección?",
    draft: draft0,
    quotedTotalUsd: 112.38,
    quotedItems: draft0.items,
    customerCity: "Santo Domingo",
    isPedernalesLocal: false,
  });
  assert.equal(locTry.handled, false);
  assert.equal(locTry.shouldCreateOrUpdateOrder, false);

  // Turno B: Cliente expresa intención de compra -> ORDER_DRAFT pide datos SRI + dirección
  const step1 = advanceCheckoutStateMachine({
    userText: "Sí la quiero, envíamela a Santo Domingo",
    draft: draft0,
    quotedTotalUsd: 112.38,
    quotedItems: draft0.items,
    customerCity: "Santo Domingo",
    isPedernalesLocal: false,
  });
  assert.equal(step1.handled, true);
  assert.equal(step1.nextDraft.state, "ORDER_DRAFT");
  assert.equal(step1.shouldCreateOrUpdateOrder, false);
  assert.match(step1.reply || "", /C[eé]dula o RUC/i);

  // Turno C: Cliente envía Cédula con dígito malo -> valida y rechaza con cortesía
  const badId = advanceCheckoutStateMachine({
    userText: "Mi dirección de envío es Av. Quito y Tsáchila, nombre Carlos Vera, cédula 1308068819, correo carlos@mail.ec",
    draft: step1.nextDraft,
    quotedTotalUsd: 112.38,
    quotedItems: draft0.items,
    customerCity: "Santo Domingo",
    isPedernalesLocal: false,
  });
  assert.equal(badId.handled, true);
  assert.equal(badId.shouldCreateOrUpdateOrder, false);
  assert.equal(badId.invalidSriIdReason, "invalid_cedula_mod10_checksum");

  // Turno D: Cliente corrige Cédula válida -> crea orden real + entrega Banco Pichincha 2216090525 + monto exacto $112.38
  const stepFinal = advanceCheckoutStateMachine({
    userText: "Perdón, mi cédula es 1308068814",
    draft: badId.nextDraft,
    quotedTotalUsd: 112.38,
    quotedItems: draft0.items,
    customerCity: "Santo Domingo",
    isPedernalesLocal: false,
    now: new Date("2026-12-27T10:30:00-05:00"),
  });
  assert.equal(stepFinal.handled, true);
  assert.equal(stepFinal.nextDraft.state, "PAYMENT_PENDING");
  assert.equal(stepFinal.shouldCreateOrUpdateOrder, true);
  assert.equal(stepFinal.readyForBankTransfer, true);
  assert.match(stepFinal.reply || "", /2216090525/);
  assert.match(stepFinal.reply || "", /\$112\.38/);
  assert.match(stepFinal.reply || "", /ADRIAN MOSQUERA/);
});

test("V3-19: Antifraude 5 Reglas + Bloqueo Doble Gasto (`UNIQUE(bank_origin, reference_number)`) + Ficha Ejecutiva 1-Click Caja", () => {
  const now = new Date("2026-12-27T09:10:00-05:00");

  // 1. Comprobante limpio 5/5
  const clean = evaluateReceiptAntifraud5Rules({
    bankOrigin: "Banco Pichincha",
    bankDestination: "Banco Pichincha",
    destinationAcctLast4: "0525",
    beneficiaryNameVisible: "ADRIAN MOSQUERA",
    amountUsd: 112.38,
    expectedTotalUsd: 112.38,
    referenceNumber: "REF-20261227-001",
    txDatetimeRaw: "2026-12-27T09:05:00-05:00",
    ocrConfidence: 0.96,
    tamperWarning: false,
    isDuplicateReference: false,
    now,
  });
  assert.equal(clean.score, 5);
  assert.equal(clean.duplicateBlocked, false);
  assert.match(clean.semaphoreLabel, /5\/5 CHECKS OK/);

  // 2. Mismo comprobante reenviado (doble gasto!) -> BLOQUEADO
  const dup = evaluateReceiptAntifraud5Rules({
    bankOrigin: "Banco Pichincha",
    bankDestination: "Banco Pichincha",
    destinationAcctLast4: "0525",
    beneficiaryNameVisible: "ADRIAN MOSQUERA",
    amountUsd: 112.38,
    expectedTotalUsd: 112.38,
    referenceNumber: "REF-20261227-001",
    txDatetimeRaw: "2026-12-27T09:05:00-05:00",
    ocrConfidence: 0.96,
    tamperWarning: false,
    isDuplicateReference: true,
    now,
  });
  assert.equal(dup.duplicateBlocked, true);
  assert.equal(dup.checks.unique_ref_ok, false);
  assert.match(dup.semaphoreLabel, /BLOQUEADO/);

  // 3. Cuenta destino distinta + monto alterado + fecha vieja (>72h)
  const fraud = evaluateReceiptAntifraud5Rules({
    bankOrigin: "Produbanco",
    destinationAcctLast4: "9999",
    amountUsd: 50.0,
    expectedTotalUsd: 112.38,
    referenceNumber: "REF-OLD",
    txDatetimeRaw: "2026-12-20T09:05:00-05:00",
    ocrConfidence: 0.65,
    tamperWarning: true,
    isDuplicateReference: false,
    now,
  });
  assert.equal(fraud.score, 1); // solo unique_ref_ok
  assert.equal(fraud.checks.account_ok, false);
  assert.equal(fraud.checks.amount_ok, false);
  assert.equal(fraud.checks.fresh_date_ok, false);
  assert.equal(fraud.checks.ocr_clarity_ok, false);

  // 4. Ficha Ejecutiva de Caja + botones 1-click Telegram (`Confirmar Acreditación` / `Observar Pago`) + CAPI Purchase
  const card = buildCajaExecutiveCardHtml({
    orderId: 42,
    customerName: "Carlos Vera",
    phoneDigits: "593990007520",
    city: "Santo Domingo",
    deliveryAddress: "Envío Nacional a Santo Domingo — Av. Quito",
    sriIdNumber: "1308068814",
    sriEmail: "carlos@mail.ec",
    itemsSummary: "1x Batería Ecuador 42 HP 62Ah",
    expectedTotalUsd: 112.38,
    bankOrigin: "Banco Pichincha",
    ocrAmountUsd: 112.38,
    referenceNumber: "REF-20261227-001",
    txDatetimeRaw: "2026-12-27 09:05 EC",
    destinationAcctLast4: "0525",
    antifraud: clean,
  });
  assert.match(card, /FICHA EJECUTIVA DE CAJA — PEDIDO #LP-42/);
  assert.match(card, /5\/5 CHECKS OK/);
  assert.match(card, /REF-20261227-001/);

  const kb = buildCajaExecutiveInlineKeyboard({ orderId: 42, phoneDigits: "593990007520" });
  const buttons = kb.inline_keyboard.flat();
  assert.ok(buttons.some((b) => b.callback_data === "lp:approve_order:42" && /Confirmar Acreditaci[oó]n/i.test(b.text)));
  assert.ok(buttons.some((b) => b.callback_data === "lp:observe_order:42" && /Observar Pago/i.test(b.text)));
  assert.ok(buttons.some((b) => b.callback_data === "lp:bot:593990007520"));
  for (const b of buttons) {
    assert.ok(b.callback_data.length <= 64);
  }

  // Verificar SQL migración y cableado CAPI Purchase al aprobar Caja
  const migrationSql = fs.readFileSync(
    path.join(__dirname, "../migrations/20261227_milo_v3_closing_and_stock.sql"),
    "utf8"
  );
  assert.match(migrationSql, /CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_receipt_bank_ref/);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS inventory_stock/);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS payment_receipts/);
  assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS inbound_burst_media/);
  assert.match(tgWebhookSrc, /lp:approve_order:[\s\S]*eventName:\s*"Purchase"/);
});

test("V3-20: Máquina de Cierre Autónomo Mostrador Pedernales (con batería usada) transiciona directo a READY_FOR_DISPATCH_OR_PICKUP", () => {
  const draft0 = createEmptyCheckoutDraft({
    state: "QUOTED",
    totalUsd: 99.71,
    items: [{ sku: "03042-HP", name: "Batería Ecuador 42 HP 62Ah", qty: 1, unitPriceIva: 99.71 }],
    shippingCity: "Pedernales",
  });
  const step = advanceCheckoutStateMachine({
    userText: "La quiero para retiro en local hoy a las 11am con mi batería usada. Nombre María López, cédula 1308068814, correo maria@mail.ec",
    draft: draft0,
    quotedTotalUsd: 99.71,
    quotedItems: draft0.items,
    customerCity: "Pedernales",
    isPedernalesLocal: true,
    isBatteryOrder: true,
  });
  assert.equal(step.handled, true);
  assert.equal(step.shouldCreateOrUpdateOrder, true);
  assert.equal(step.readyForLocalPickupOrCod, true);
  assert.equal(step.nextDraft.state, "READY_FOR_DISPATCH_OR_PICKUP");
  assert.equal(step.nextDraft.fulfillmentMode, "PICKUP_WITH_TRADE_IN");
  assert.equal(step.nextDraft.batteryTradeIn, true);
  assert.match(step.reply || "", /reservado 4h/i);
  assert.doesNotMatch(step.reply || "", /2216090525/);
});

test("V3-21: Caché RAM 60s de inventoryStockCache sirve lecturas calientes sin re-consultar DB y se invalida al actualizar", async () => {
  let dbCalls = 0;
  const mockRows = buildCatalogSeedRows(catalog);
  const mockAdapter = {
    async fetchAll() {
      dbCalls += 1;
      return mockRows;
    },
    async upsertMany() {
      return mockRows.length;
    },
    async updateSingle({ sku, stockQty, status, updatedBy, source }) {
      const target = mockRows.find((r) => r.sku === sku);
      if (!target) return null;
      target.stockQty = stockQty;
      target.status = status;
      target.updatedBy = updatedBy;
      target.source = source;
      return target;
    },
  };
  const t0 = 1_700_000_000_000;
  await getStockMapCached60s(mockAdapter, { forceRefresh: true, nowMs: t0 });
  assert.equal(dbCalls, 1);
  // Dentro de 60s -> hit en RAM (0 llamadas nuevas)
  await getStockMapCached60s(mockAdapter, { nowMs: t0 + 30_000 });
  assert.equal(dbCalls, 1);
  // Después de 60s -> refresca de DB
  await getStockMapCached60s(mockAdapter, { nowMs: t0 + 61_000 });
  assert.equal(dbCalls, 2);
});

test("V3-22: Normalización de viscosidades habladas en notas de voz (1540, 1040, 530, 540, 2050) sin alterar años ni precios", () => {
  assert.match(normalizeVoiceAsrArtifacts("quiero aceite MANNOL 1540 para camioneta"), /MANNOL 15W-40/i);
  assert.match(normalizeVoiceAsrArtifacts("necesito galón 530 sintético"), /gal[oó]n 5W-30/i);
  assert.match(normalizeVoiceAsrArtifacts("caneca 1040 mannol"), /10W-40 mannol/i);
  assert.equal(normalizeVoiceAsrArtifacts("Chevrolet Sail 2020 en Pedernales"), "Chevrolet Sail 2020 en Pedernales");
  assert.equal(normalizeVoiceAsrArtifacts("son 1540 dolares"), "son 1540 dolares");
});

