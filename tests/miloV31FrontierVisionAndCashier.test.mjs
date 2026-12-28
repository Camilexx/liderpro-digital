// node --test tests/miloV31FrontierVisionAndCashier.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import zlib from "node:zlib";
import {
  MILO_VISION_V31_CONFIG,
  STRUCTURED_VISION_PROMPT,
  analyzeAutomotiveImageWithVision,
  extractPdfVisualAndTextFallback,
  getAutoProCircuitBreakerSnapshot,
  getMiloVisionRuntimeConfig,
  getOpenRouterProCircuitBreakerSnapshot,
  getVisionModelFamily,
  isAutoProCircuitOpen,
  isLikelyPaymentReceiptInput,
  isOpenRouterProCircuitOpen,
  reconcilePaymentDualJudge,
  recordAutoProCircuitOutcome,
  recordOpenRouterProCircuitOutcome,
  resetAutoProCircuitBreakerForTests,
  resetOpenRouterProCircuitBreakerForTests,
  resolveOrderedGeminiVisionModels,
  resolveOrderedOpenRouterVisionModels,
  resolveVisionThinkingBudget,
  shouldTriggerPaymentDualJudge,
} from "../src/lib/miloVisionEngine.ts";
import {
  buildCajaExecutiveCardHtml,
  evaluateReceiptAntifraud5Rules,
  verifyCheckoutItemsAgainstFreshStock,
} from "../src/lib/miloCheckoutMachine.ts";
import {
  SKU_EQUIVALENCE_FALLBACKS,
  buildCatalogSeedRows,
  fetchFreshStockBySkusDirect,
  handleTelegramStockCommand,
  resetInMemoryStockStoreForTests,
} from "../src/lib/inventoryStockCache.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

const visionSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloVisionEngine.ts"), "utf8");
const audioSrc = fs.readFileSync(path.join(__dirname, "../src/lib/audioTranscriber.ts"), "utf8");
const waWebhookSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
  "utf8"
);
const hermesEngineSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesEngine.ts"), "utf8");
const hermesDbSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");
const tgWebhookSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/webhook/telegram-milo/route.ts"),
  "utf8"
);
const hermesAuditSrc = fs.readFileSync(
  path.join(__dirname, "../src/app/api/admin/hermes-audit/route.ts"),
  "utf8"
);

// ============================================================================
// BLOQUE 1: RETIRO DEFINITIVO DE MODELOS MINI / THINKING 0 / NEMOTRON-VL
// ============================================================================

test("V3.1-01: miloVisionEngine retira thinkingBudget:0, gpt-4o-mini, nemotron-vl y flash-lite y activa MEDIA_RESOLUTION_HIGH + thinking 1024/2048", () => {
  assert.doesNotMatch(visionSrc, /thinkingConfig\s*:\s*\{\s*thinkingBudget\s*:\s*0\b/, "PROHIBIDO thinkingBudget: 0");
  assert.doesNotMatch(visionSrc, /nvidia\/nemotron/i, "PROHIBIDO nemotron-vl en Vision");
  assert.doesNotMatch(visionSrc, /model:\s*["']gpt-4o-mini["']|\|\|\s*["']gpt-4o-mini["']/i, "PROHIBIDO gpt-4o-mini");
  assert.doesNotMatch(visionSrc, /["']gemini-2\.5-flash-lite["']\s*\)/i, "PROHIBIDO flash-lite en cascada Vision");
  assert.match(visionSrc, /MEDIA_RESOLUTION_HIGH/);
  assert.match(visionSrc, /claude-sonnet-4-5/);
  assert.match(visionSrc, /gpt-4\.1/);

  assert.equal(MILO_VISION_V31_CONFIG.mediaResolution, "MEDIA_RESOLUTION_HIGH");
  assert.equal(MILO_VISION_V31_CONFIG.thinkingBudgetStandard, 1024);
  assert.equal(MILO_VISION_V31_CONFIG.thinkingBudgetComplex, 2048);

  assert.equal(resolveVisionThinkingBudget({ mimeType: "image/jpeg", caption: "foto filtro" }), 1024);
  assert.equal(resolveVisionThinkingBudget({ mimeType: "application/pdf", filename: "comp.pdf" }), 2048);
  assert.equal(resolveVisionThinkingBudget({ mimeType: "image/jpeg", hasPendingPaymentOrder: true }), 2048);
  assert.equal(resolveVisionThinkingBudget({ mimeType: "image/jpeg", caption: "ya transferi comprobante" }), 2048);
  assert.equal(resolveVisionThinkingBudget({ mimeType: "image/jpeg", isComplexRetry: true }), 2048);

  const cfg = getMiloVisionRuntimeConfig();
  assert.equal(cfg.mediaResolution, "MEDIA_RESOLUTION_HIGH");
  assert.equal(cfg.thinkingBudgetStandard, 1024);
  assert.equal(cfg.thinkingBudgetComplex, 2048);
});

test("V3.1-02: Protocolo de Razonamiento Espacial Automotriz (0° vs 180°, JIS/SAE/DIN-LN, AGM/EFB/HP/SHD)", async () => {
  assert.match(STRUCTURED_VISION_PROMPT, /180_DEG_BUMPER_INVERTED/);
  assert.match(STRUCTURED_VISION_PROMPT, /0_DEG_FRONT_LABEL/);
  assert.match(STRUCTURED_VISION_PROMPT, /THIN_JIS/);
  assert.match(STRUCTURED_VISION_PROMPT, /STD_SAE/);
  assert.match(STRUCTURED_VISION_PROMPT, /DIN_LN_RECESSED/);
  assert.match(STRUCTURED_VISION_PROMPT, /AGM/);
  assert.match(STRUCTURED_VISION_PROMPT, /EFB/);
  assert.match(STRUCTURED_VISION_PROMPT, /CALCIUM_HP/);

  // Batería invertida 180° desde parachoques -> polaridad D + grupo 65 HP (0 -FE)
  const stockMap = resetInMemoryStockStoreForTests(catalog);
  const res = await analyzeAutomotiveImageWithVision({
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    mimeType: "image/png",
    isPedernales: true,
    catalog,
    stockMap,
    visionExtractorOverride: async () => ({
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.94,
      summary: "Batería Ecuador 65 HP 65Ah fotografiada invertida 180° desde parachoques",
      extracted: {
        brand: "Baterías Ecuador",
        batteryGroup: "65",
        batteryAh: 65,
        batteryCca: 600,
        batteryPolarity: "D",
        terminalType: "STD_SAE",
        batteryTechnology: "CALCIUM_HP",
        cameraOrientation: "180_DEG_BUMPER_INVERTED",
        spatialReasoningNote: "Etiqueta invertida 180°; + rojo arriba-izquierda equivale a + Derecho al frente",
      },
      provider: "gemini:gemini-3-flash-preview",
    }),
  });

  assert.equal(res.category, "BATTERY_UNDER_HOOD");
  assert.equal(res.extracted.cameraOrientation, "180_DEG_BUMPER_INVERTED");
  assert.equal(res.extracted.batteryPolarity, "D");
  assert.equal(res.extracted.batteryTechnology, "CALCIUM_HP");
  assert.ok(res.matchedSkus.includes("03065-HP"), `Debe matchear 03065-HP, obtuvo ${res.matchedSkus}`);
  assert.ok(res.matchedSkus.every((s) => !/-FE/i.test(s)), "0 SKUs -FE");
  assert.match(res.recommendedReply, /borne derecho/i);

  // Batería Start-Stop AGM -> advierte compatibilidad AGM antes de instalar calcio HP
  const agmRes = await analyzeAutomotiveImageWithVision({
    buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]),
    mimeType: "image/png",
    isPedernales: true,
    catalog,
    stockMap,
    visionExtractorOverride: async () => ({
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.92,
      summary: "Batería europea DIN LN3 AGM Start-Stop",
      extracted: {
        batteryGroup: "LN3",
        batteryAh: 70,
        batteryPolarity: "D",
        terminalType: "DIN_LN_RECESSED",
        batteryTechnology: "AGM",
        cameraOrientation: "0_DEG_FRONT_LABEL",
      },
      provider: "gemini:gemini-3-flash-preview",
    }),
  });
  assert.match(agmRes.recommendedReply, /AGM Start-Stop/i);
});

test("V3.1-03: Doble Juez en Pagos (>$80 o confidence <0.88) — consenso pasa 5/5 y discrepancia falla cerrado", () => {
  // No dispara en <= $80 y confidence >= 0.88
  const lowVal = shouldTriggerPaymentDualJudge({
    category: "PAYMENT_RECEIPT",
    confidence: 0.94,
    summary: "Comprobante $46.50",
    extracted: { receiptAmountUsd: 46.5, destinationAcctLast4: "0525", receiptReference: "123456" },
  });
  assert.equal(lowVal.trigger, false);

  // Dispara en > $80
  const highVal = shouldTriggerPaymentDualJudge({
    category: "PAYMENT_RECEIPT",
    confidence: 0.95,
    summary: "Comprobante $118.50",
    extracted: { receiptAmountUsd: 118.5, destinationAcctLast4: "0525", receiptReference: "88941275" },
  });
  assert.equal(highVal.trigger, true);
  assert.match(highVal.reason || "", /high_value_gt_80/);

  // Dispara en confidence < 0.88
  const lowConf = shouldTriggerPaymentDualJudge({
    category: "PAYMENT_RECEIPT",
    confidence: 0.82,
    summary: "Comprobante $46.50",
    extracted: { receiptAmountUsd: 46.5 },
  });
  assert.equal(lowConf.trigger, true);
  assert.match(lowConf.reason || "", /low_confidence_lt_0\.88/);

  // Reconciliación con CONSENSO
  const primary = {
    category: "PAYMENT_RECEIPT",
    confidence: 0.94,
    summary: "Comprobante $118.50 Ref 88941275",
    provider: "gemini:gemini-3-flash-preview",
    extracted: {
      bankName: "Banco Pichincha",
      destinationAcctLast4: "0525",
      receiptAmountUsd: 118.5,
      receiptReference: "88941275",
      tamperWarning: false,
    },
  };
  const consensus = reconcilePaymentDualJudge({
    primary,
    secondary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.96,
      summary: "OK",
      provider: "anthropic:claude-sonnet-4-5",
      extracted: {
        destinationAcctLast4: "0525",
        receiptAmountUsd: 118.5,
        receiptReference: "88941275",
        tamperWarning: false,
      },
    },
    triggerReason: "high_value_gt_80_usd",
  });
  assert.equal(consensus.extracted.dualJudge?.agreed, true);
  assert.equal(consensus.extracted.tamperWarning, false);

  // Reconciliación con DISCREPANCIA (monto diferente -> falla cerrado!)
  const mismatch = reconcilePaymentDualJudge({
    primary,
    secondary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.91,
      summary: "Monto alterado",
      provider: "openai:gpt-4.1",
      extracted: {
        destinationAcctLast4: "0525",
        receiptAmountUsd: 18.5,
        receiptReference: "88941275",
        tamperWarning: true,
      },
    },
    triggerReason: "high_value_gt_80_usd",
  });
  assert.equal(mismatch.extracted.dualJudge?.agreed, false);
  assert.equal(mismatch.extracted.tamperWarning, true);
  assert.ok(mismatch.confidence <= 0.72);

  const af = evaluateReceiptAntifraud5Rules({
    bankOrigin: "Banco Pichincha",
    destinationAcctLast4: "0525",
    amountUsd: 118.5,
    expectedTotalUsd: 118.5,
    referenceNumber: "88941275",
    txDatetimeRaw: "2026-12-27T10:00:00-05:00",
    ocrConfidence: mismatch.confidence,
    tamperWarning: mismatch.extracted.tamperWarning,
    isDuplicateReference: false,
    dualJudgeAgreed: false,
    dualJudgeDiscrepancies: mismatch.extracted.dualJudge?.discrepancies,
    now: new Date("2026-12-27T10:15:00-05:00"),
  });
  assert.equal(af.checks.ocr_clarity_ok, false);
  assert.ok(af.flags.some((f) => f.includes("DOBLE_JUEZ_DISCREPANCIA")));

  const cardHtml = buildCajaExecutiveCardHtml({
    orderId: 99,
    customerName: "Prueba Caja",
    phoneDigits: "593990001122",
    city: "Quito",
    deliveryAddress: "Quito",
    itemsSummary: "1x Batería Ecuador 65 HP",
    expectedTotalUsd: 118.5,
    bankOrigin: "Banco Pichincha",
    ocrAmountUsd: 118.5,
    referenceNumber: "88941275",
    txDatetimeRaw: "27/12/2026 10:00",
    destinationAcctLast4: "0525",
    dualJudgeSummary: "⚠️ Discrepancia (amount_mismatch:118.50_vs_18.50)",
    antifraud: af,
  });
  assert.match(cardHtml, /Doble Juez Pagos:/);
});

// ============================================================================
// BLOQUE 2: AUDIO AUTOMOTRIZ EC + UX INSTANTÁNEA WHATSAPP + NEON DIRECT BYPASS
// ============================================================================

test("V3.1-04: AudioTranscriber usa gpt-4o-transcribe / Gemini nativo e inyecta vocabulario automotriz ecuatoriano completo", () => {
  assert.match(audioSrc, /gpt-4o-transcribe/);
  assert.match(audioSrc, /gemini-3\.5-transcribe/);
  assert.match(audioSrc, /transcribeWithGeminiNativeAudio/);
  for (const term of [
    "Mannol",
    "Baterías Ecuador",
    "Bosch S4",
    "15W-40",
    "10W-40",
    "5W-30",
    "65 HP",
    "31 SHD",
    "D-Max",
    "Hilux",
    "Pedernales",
    "Servientrega",
    "Banco Pichincha",
    "Deuna",
  ]) {
    assert.ok(audioSrc.includes(term), `Falta vocabulario EC obligatorio en audioTranscriber.ts: ${term}`);
  }
});

test("V3.1-05: WhatsApp webhook mantiene maxDuration=60 y dispara status:read + typing_indicator inmediato (<300ms) en audio/image/document", () => {
  assert.match(waWebhookSrc, /export const maxDuration = 60;/);
  assert.match(waWebhookSrc, /status:\s*"read"[\s\S]*typing_indicator:\s*\{\s*type:\s*"text"\s*\}/);
  // Verificar que tanto el bloque audio como image/document disparan sendWhatsAppTypingIndicator ANTES del debounce/descarga
  const audioBlock = waWebhookSrc.match(/if \(msg\.type === "audio"\)[\s\S]{0,600}/)?.[0] || "";
  assert.match(audioBlock, /sendWhatsAppTypingIndicator\(targetPhoneId,\s*msg\.id,\s*waToken\)/);
  const mediaBlock = waWebhookSrc.match(/if \(msg\.type === "image" \|\| msg\.type === "document"\)[\s\S]{0,1000}/)?.[0] || "";
  assert.match(mediaBlock, /sendWhatsAppTypingIndicator\(targetPhoneId,\s*msg\.id,\s*waToken\)/);
});

test("V3.1-06: Bypass directo a Neon en Checkout (PAYMENT_PENDING) y /agotado + liberación automática de reservas vencidas", async () => {
  const rows = buildCatalogSeedRows(catalog);
  const bySku = new Map(rows.map((r) => [r.sku, { ...r }]));
  let releasedCalled = 0;
  let fetchBySkusCalls = 0;
  let fetchAllCalls = 0;

  const mockAdapter = {
    async fetchAll() {
      fetchAllCalls += 1;
      return Array.from(bySku.values());
    },
    async fetchBySkus(skus) {
      fetchBySkusCalls += 1;
      return skus.map((s) => bySku.get(s.toUpperCase())).filter(Boolean);
    },
    async releaseExpiredReservations() {
      releasedCalled += 1;
      // Simular liberación de 1 reserva vencida en 03065-HP
      const r = bySku.get("03065-HP");
      if (r && r.reservedQty > 0) {
        r.reservedQty = 0;
        r.status = "IN_STOCK";
      }
      return 1;
    },
    async upsertMany() {
      return bySku.size;
    },
    async updateSingle({ sku, stockQty, status, updatedBy, source }) {
      const existing = bySku.get(sku.toUpperCase());
      if (!existing) return null;
      existing.stockQty = stockQty;
      existing.status = status;
      existing.updatedBy = updatedBy;
      existing.source = source;
      return { ...existing };
    },
  };

  // Simular otra lambda que marcó 03042-HP agotado en DB mientras esta lambda aún tenía RAM cache vieja
  bySku.get("03042-HP").stockQty = 0;
  bySku.get("03042-HP").status = "OUT_OF_STOCK";

  const direct = await fetchFreshStockBySkusDirect(["03042-HP"], mockAdapter, { releaseExpired: true });
  assert.equal(releasedCalled, 1, "Debe liberar reservas vencidas automáticamente");
  assert.equal(fetchBySkusCalls, 1, "Debe consultar directo indexado por SKUs");
  assert.equal(fetchAllCalls, 0, "NO debe depender de fetchAll ni caché RAM");
  assert.equal(direct.bypassedRamCache, true);
  assert.equal(direct.releasedExpiredCount, 1);
  assert.equal(direct.stockMap.get("03042-HP")?.status, "OUT_OF_STOCK");

  const verify = verifyCheckoutItemsAgainstFreshStock(
    [{ sku: "03042-HP", name: "Batería Ecuador 42 HP", qty: 1, unitPriceIva: 112.38 }],
    direct.stockMap,
    SKU_EQUIVALENCE_FALLBACKS
  );
  assert.equal(verify.allAvailable, false);
  assert.equal(verify.substitutions.length, 1);
  assert.equal(verify.substitutions[0].resolvedSku, "02742HPIS4");

  // Comando /agotado también libera reservas vencidas y usa lectura directa
  const tgRes = await handleTelegramStockCommand("/agotado 03065-HP", mockAdapter, "caja_test");
  assert.equal(tgRes.ok, true);
  assert.equal(releasedCalled, 2);
  assert.ok(fetchBySkusCalls >= 3);

  // Cableado real en hermesDb.ts, hermesEngine.ts, telegram-milo y health_v3
  assert.match(hermesDbSrc, /WHERE sku = ANY\(\$1::text\[\]\)/);
  assert.match(hermesDbSrc, /export async function getLiveInventoryStockDirectForCheckout/);
  assert.match(hermesEngineSrc, /getLiveInventoryStockDirectForCheckout\(/);
  assert.match(hermesEngineSrc, /verifyCheckoutItemsAgainstFreshStock\(/);
  assert.match(tgWebhookSrc, /timingSafeEqual/);
  assert.match(hermesAuditSrc, /version:\s*"MILO_V3_3"/);
  assert.match(hermesAuditSrc, /getMiloVisionRuntimeConfig\(/);
});

// ============================================================================
// BLOQUE 3 (V3.2): CIRCUIT-BREAKER AUTO-PRO 15m + DOBLE JUEZ PARALELO Promise.all
// ============================================================================

test("V3.2-01: Circuit-Breaker Auto-Pro (15 min TTL) promueve gemini-3.1-pro-preview en 200 OK y salta con 0ms tras 429/403", () => {
  const prevOrKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    resetAutoProCircuitBreakerForTests();
    const t0 = 1_766_850_000_000;

    // Estado inicial CLOSED -> Tier-0 es gemini-3.1-pro-preview
    assert.equal(isAutoProCircuitOpen(t0), false);
    const initialModels = resolveOrderedGeminiVisionModels(t0);
    assert.equal(initialModels[0], "gemini-3.1-pro-preview");
    assert.equal(initialModels[1], "gemini-3-flash-preview");

    // 503 transitorio NO abre el breaker de facturación de 15 min
    recordAutoProCircuitOutcome({ ok: false, httpStatus: 503, reason: "http_503", nowMs: t0 });
    assert.equal(isAutoProCircuitOpen(t0 + 1000), false);

    // 429 (cuota Free Tier) abre circuito exactamente 15 min (900,000 ms)
    recordAutoProCircuitOutcome({ ok: false, httpStatus: 429, reason: "http_429", nowMs: t0 });
    assert.equal(isAutoProCircuitOpen(t0 + 1000), true);
    assert.equal(isAutoProCircuitOpen(t0 + 14 * 60_000), true);
    const openModels = resolveOrderedGeminiVisionModels(t0 + 5 * 60_000);
    assert.equal(openModels[0], "gemini-3-flash-preview", "Con circuito abierto debe saltar 3.1-pro con 0ms");
    assert.ok(!openModels.includes("gemini-3.1-pro-preview"));

    const snapOpen = getAutoProCircuitBreakerSnapshot(t0 + 5 * 60_000);
    assert.equal(snapOpen.state, "OPEN");
    assert.equal(snapOpen.remainingCooldownSec, 600);

    // Al vencer los 15 min -> re-sondea gemini-3.1-pro-preview automáticamente sin redeploy
    const tAfter15m = t0 + 15 * 60_000 + 1;
    assert.equal(isAutoProCircuitOpen(tAfter15m), false);
    assert.equal(getAutoProCircuitBreakerSnapshot(tAfter15m).state, "HALF_OPEN_PROBE_READY");
    assert.equal(resolveOrderedGeminiVisionModels(tAfter15m)[0], "gemini-3.1-pro-preview");

    // Al responder 200 OK -> cierra circuito y queda operando como Tier-0
    recordAutoProCircuitOutcome({ ok: true, httpStatus: 200, nowMs: tAfter15m + 500 });
    const snapClosed = getAutoProCircuitBreakerSnapshot(tAfter15m + 1000);
    assert.equal(snapClosed.state, "CLOSED");
    assert.equal(snapClosed.consecutiveFailures, 0);
    assert.equal(getMiloVisionRuntimeConfig(tAfter15m + 1000).effectiveActivePrimaryModel, "gemini-3.1-pro-preview");
  } finally {
    if (prevOrKey !== undefined) process.env.OPENROUTER_API_KEY = prevOrKey;
    resetAutoProCircuitBreakerForTests();
  }
});

test("V3.2-02: Doble Juez Paralelo en Comprobantes usa Promise.all y clasifica adjuntos de pago correctamente", () => {
  assert.equal(isLikelyPaymentReceiptInput({ mimeType: "application/pdf" }), true);
  assert.equal(isLikelyPaymentReceiptInput({ mimeType: "image/jpeg", hasPendingPaymentOrder: true }), true);
  assert.equal(isLikelyPaymentReceiptInput({ mimeType: "image/jpeg", caption: "Comprobante Pichincha $118.50" }), true);
  assert.equal(isLikelyPaymentReceiptInput({ mimeType: "image/jpeg", caption: "Foto bateria 65 HP" }), false);
  assert.match(visionSrc, /const \[prim, sec\] = await Promise\.all\(\[/);
  assert.match(visionSrc, /executionMode:\s*"parallel_promise_all"/);
  assert.match(hermesAuditSrc, /mode:\s*"signed_pm2_forwarder_case_b"/);
});

// ============================================================================
// BLOQUE 4 (V3.3): OPENROUTER FRONTIER PRO QUOTA SHIELD + CROSS-FAMILY DUAL-JUDGE
// ============================================================================

test("V3.3-01: OpenRouter Quota Shield opera como Tier-0 Pro y activa Cross-Family Dual-Judge antes de tocar 20 RPD gratuitos", () => {
  const prevOrKey = process.env.OPENROUTER_API_KEY;
  process.env.OPENROUTER_API_KEY = "sk-or-v1-test-quota-shield-key-1234567890";
  try {
    resetAutoProCircuitBreakerForTests();
    resetOpenRouterProCircuitBreakerForTests();
    const t0 = 1_766_900_000_000;

    const cfg = getMiloVisionRuntimeConfig(t0);
    assert.equal(cfg.version, "MILO_VISION_V3_3");
    assert.equal(cfg.quotaShieldActive, true);
    assert.equal(cfg.quotaShieldProvider, "openrouter");
    assert.equal(cfg.providersConfigured.openrouter, true);
    assert.equal(cfg.effectiveActivePrimaryModel, "openrouter:google/gemini-3.1-pro-preview");
    assert.equal(cfg.secondaryJudgeProvider, "openrouter:anthropic/claude-sonnet-4.5");
    assert.equal(cfg.dualJudgeCrossFamilyIndependent, true);
    assert.deepEqual(resolveOrderedOpenRouterVisionModels(t0), [
      "google/gemini-3.1-pro-preview",
      "anthropic/claude-sonnet-4.5",
      "google/gemini-3-flash-preview",
      "openai/gpt-4.1",
    ]);

    // Si OpenRouter Pro recibe 429/402 -> abre breaker 15m y pivota a Claude Sonnet 4.5 -> Gemini 3 Flash -> GPT-4.1
    recordOpenRouterProCircuitOutcome({ ok: false, httpStatus: 429, reason: "http_429", nowMs: t0 });
    assert.equal(isOpenRouterProCircuitOpen(t0 + 1000), true);
    assert.equal(getOpenRouterProCircuitBreakerSnapshot(t0 + 1000).state, "OPEN");
    assert.deepEqual(resolveOrderedOpenRouterVisionModels(t0 + 1000), [
      "anthropic/claude-sonnet-4.5",
      "google/gemini-3-flash-preview",
      "openai/gpt-4.1",
    ]);
    assert.equal(
      getMiloVisionRuntimeConfig(t0 + 1000).effectiveActivePrimaryModel,
      "openrouter:anthropic/claude-sonnet-4.5"
    );

    // Recupera tras 15 min
    const tAfter = t0 + 15 * 60_000 + 5;
    assert.equal(isOpenRouterProCircuitOpen(tAfter), false);
    assert.equal(resolveOrderedOpenRouterVisionModels(tAfter)[0], "google/gemini-3.1-pro-preview");
  } finally {
    if (prevOrKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = prevOrKey;
    resetAutoProCircuitBreakerForTests();
  }
});

test("V3.3-02: Doble Juez Cross-Family distingue familias reales (google vs anthropic/openai) y persiste auditoría en miloPayments", () => {
  assert.equal(getVisionModelFamily("openrouter:google/gemini-3.1-pro-preview"), "google");
  assert.equal(getVisionModelFamily("openrouter:anthropic/claude-sonnet-4.5"), "anthropic");
  assert.equal(getVisionModelFamily("openrouter:openai/gpt-4.1"), "openai");

  const cross = reconcilePaymentDualJudge({
    primary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.96,
      summary: "Comprobante Pichincha $118.50",
      provider: "openrouter:google/gemini-3.1-pro-preview",
      extracted: {
        bankName: "Banco Pichincha",
        destinationAcctLast4: "0525",
        receiptAmountUsd: 118.5,
        receiptReference: "88941275",
        tamperWarning: false,
      },
    },
    secondary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.95,
      summary: "Consenso forense Claude Sonnet 4.5",
      provider: "openrouter:anthropic/claude-sonnet-4.5",
      extracted: {
        destinationAcctLast4: "0525",
        receiptAmountUsd: 118.5,
        receiptReference: "88941275",
        tamperWarning: false,
      },
    },
    triggerReason: "high_value_gt_80_usd",
    executionMode: "parallel_promise_all",
    elapsedMs: 2850,
  });

  assert.equal(cross.extracted.dualJudge?.agreed, true);
  assert.equal(cross.extracted.dualJudge?.primaryFamily, "google");
  assert.equal(cross.extracted.dualJudge?.secondaryFamily, "anthropic");
  assert.equal(cross.extracted.dualJudge?.crossFamilyIndependent, true);
  assert.equal(cross.extracted.dualJudge?.elapsedMs, 2850);

  const sameFamily = reconcilePaymentDualJudge({
    primary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.94,
      summary: "Comprobante",
      provider: "gemini:gemini-3-flash-preview",
      extracted: { receiptAmountUsd: 118.5, destinationAcctLast4: "0525", receiptReference: "88941275" },
    },
    secondary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.94,
      summary: "Comprobante",
      provider: "gemini:gemini-2.5-flash",
      extracted: { receiptAmountUsd: 118.5, destinationAcctLast4: "0525", receiptReference: "88941275" },
    },
    triggerReason: "high_value_gt_80_usd",
  });
  assert.equal(sameFamily.extracted.dualJudge?.crossFamilyIndependent, false);

  const paymentsSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloPayments.ts"), "utf8");
  assert.match(paymentsSrc, /crossFamilyIndependent/);
  assert.match(paymentsSrc, /Cross-Family/);
});

test("V3.3-03: Extractor PDF puro Node decodifica FlateDecode y texto de comprobantes bancarios para OpenRouter", () => {
  const flateStream = zlib.deflateSync(
    Buffer.from("BT /F1 12 Tf (BANCO PICHINCHA CTA 0525 ADRIAN MOSQUERA) Tj (MONTO $118.50 REF 88941275) Tj ET", "latin1")
  );
  const pdfBuf = Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj << /Filter /FlateDecode /Length " + flateStream.length + " >>\nstream\n", "latin1"),
    flateStream,
    Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1"),
  ]);

  const parsed = extractPdfVisualAndTextFallback(pdfBuf);
  assert.match(parsed.extractedText, /BANCO PICHINCHA/);
  assert.match(parsed.extractedText, /0525/);
  assert.match(parsed.extractedText, /118\.50/);
  assert.match(parsed.extractedText, /88941275/);
});
