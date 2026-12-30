// node --test tests/miloV31FrontierVisionAndCashier.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import zlib from "node:zlib";
import {
  MILO_VISION_V31_CONFIG,
  MILO_VISION_V34_CONFIG,
  STRUCTURED_VISION_PROMPT,
  analyzeAutomotiveImageWithVision,
  extractPdfVisualAndTextFallback,
  getAutoProCircuitBreakerSnapshot,
  getMiloVisionRuntimeConfig,
  getNimImageCircuitBreakerSnapshot,
  getOpenRouterProCircuitBreakerSnapshot,
  getVisionModelFamily,
  getVisionProviderVendor,
  isAutoProCircuitOpen,
  isLikelyPaymentReceiptInput,
  isNimImageCircuitOpen,
  isOpenRouterProCircuitOpen,
  isOpenRouterVisionEnabled,
  normalizeImageBufferForNimGroq,
  reconcilePaymentDualJudge,
  recordAutoProCircuitOutcome,
  recordNimImageCircuitOutcome,
  recordOpenRouterProCircuitOutcome,
  resetAutoProCircuitBreakerForTests,
  resetNimImageCircuitBreakerForTests,
  resetOpenRouterProCircuitBreakerForTests,
  resolveOrderedGeminiVisionModels,
  resolveOrderedGroqVisionModels,
  resolveOrderedNvidiaNimVisionModels,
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

test("V3.1-01: miloVisionEngine retira thinkingBudget:0, gpt-4o-mini, nemotron-nano-vl-8b y flash-lite y activa MEDIA_RESOLUTION_HIGH + thinking 1024/2048", () => {
  assert.doesNotMatch(visionSrc, /thinkingConfig\s*:\s*\{\s*thinkingBudget\s*:\s*0\b/, "PROHIBIDO thinkingBudget: 0");
  assert.doesNotMatch(visionSrc, /llama-3\.1-nemotron-nano-vl-8b/i, "PROHIBIDO nemotron-nano-vl-8b en Vision");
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
  assert.match(hermesAuditSrc, /version:\s*"MILO_V3_[4567]"/);
  assert.match(hermesAuditSrc, /getMiloVisionRuntimeConfig\(/);
});

// ============================================================================
// BLOQUE 3 (V3.2): CIRCUIT-BREAKER AUTO-PRO 15m + DOBLE JUEZ PARALELO Promise.all
// ============================================================================

test("V3.2-01: Circuit-Breaker Auto-Pro (15 min TTL) promueve gemini-3.1-pro-preview en 200 OK y salta con 0ms tras 429/403", () => {
  const prevOrKey = process.env.OPENROUTER_API_KEY;
  const prevOrEn = process.env.MILO_ENABLE_OPENROUTER;
  const prevNv1 = process.env.NVIDIA_API_KEY;
  const prevGroq = process.env.GROQ_API_KEY;
  const prevGem = process.env.GEMINI_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.MILO_ENABLE_OPENROUTER;
  delete process.env.NVIDIA_API_KEY;
  delete process.env.GROQ_API_KEY;
  process.env.GEMINI_API_KEY = "AIzaSyTestAutoProUnitKey1234567890";
  try {
    resetAutoProCircuitBreakerForTests({ forceClosed: true });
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
    if (prevOrEn !== undefined) process.env.MILO_ENABLE_OPENROUTER = prevOrEn;
    if (prevNv1 !== undefined) process.env.NVIDIA_API_KEY = prevNv1;
    if (prevGroq !== undefined) process.env.GROQ_API_KEY = prevGroq;
    if (prevGem !== undefined) process.env.GEMINI_API_KEY = prevGem;
    else delete process.env.GEMINI_API_KEY;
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
// BLOQUE 4 (V3.4): NVIDIA NIM + GROQ FREE FLAGSHIP CASCADE + OPENROUTER OFF BY DEFAULT
// ============================================================================

test("V3.4-01: OpenRouter está suspendido por defecto (0 llamadas HTTP 402) y solo se activa con MILO_ENABLE_OPENROUTER=true", () => {
  const saved = {
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    MILO_ENABLE_OPENROUTER: process.env.MILO_ENABLE_OPENROUTER,
    NVIDIA_API_KEY: process.env.NVIDIA_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  };
  process.env.OPENROUTER_API_KEY = "sk-or-v1-test-suspended-key-1234567890";
  delete process.env.MILO_ENABLE_OPENROUTER;
  process.env.NVIDIA_API_KEY = "nvapi-test-flagship-key-1234567890abcdef";
  process.env.GROQ_API_KEY = "gsk_test_flagship_groq_key_1234567890abcdef";
  process.env.GEMINI_API_KEY = "AIzaSyTestStandbyKey1234567890abcdef";

  try {
    const t0 = 1_766_900_000_000;
    resetAutoProCircuitBreakerForTests({ nowMs: t0 });
    resetNimImageCircuitBreakerForTests();
    resetOpenRouterProCircuitBreakerForTests();

    // 1. Por defecto OpenRouter OFF -> cascada gratuita NIM + Groq activa y Auto-Pro en standby OPEN (15m)
    assert.equal(isOpenRouterVisionEnabled(), false);
    const cfgFree = getMiloVisionRuntimeConfig(t0);
    assert.equal(cfgFree.version, "MILO_VISION_V3_4");
    assert.equal(MILO_VISION_V34_CONFIG.version, "MILO_VISION_V3_4");
    assert.equal(cfgFree.openrouterEnabled, false);
    assert.equal(cfgFree.providersConfigured.openrouter, false);
    assert.equal(cfgFree.providersConfigured.openrouterKeyPresent, true);
    assert.equal(cfgFree.providersConfigured.nvidiaNim, true);
    assert.equal(cfgFree.providersConfigured.groq, true);
    assert.equal(cfgFree.quotaShieldProvider, "nvidia_nim_groq_free");
    assert.equal(cfgFree.autoProCircuitBreaker.state, "OPEN");
    assert.equal(cfgFree.effectiveActivePrimaryModel, "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b");
    assert.equal(cfgFree.secondaryJudgeProvider, "groq:qwen/qwen3.8-27b");
    assert.equal(cfgFree.dualJudgeCrossFamilyIndependent, true);
    assert.equal(cfgFree.dualJudgeCrossProviderIndependent, true);
    assert.equal(cfgFree.opticalNormalizer.maxDimensionPx, 1536);
    assert.equal(cfgFree.opticalNormalizer.maxBytes, 750 * 1024);

    // Si NIM image safety devuelve 503 -> abre breaker 5m y pivota primario activo a Groq qwen/qwen3.8-27b con 0ms
    recordNimImageCircuitOutcome({ ok: false, httpStatus: 503, reason: "nim_image_safety_503", nowMs: t0 });
    assert.equal(isNimImageCircuitOpen(t0 + 1000), true);
    assert.equal(getNimImageCircuitBreakerSnapshot(t0 + 1000).state, "OPEN");
    assert.equal(getMiloVisionRuntimeConfig(t0 + 1000).effectiveActivePrimaryModel, "groq:qwen/qwen3.8-27b");
    assert.equal(getMiloVisionRuntimeConfig(t0 + 1000).secondaryJudgeProvider, "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b");

    // Al vencer 15m -> Auto-Pro entra en HALF_OPEN_PROBE_READY para auto-activarse si Google Cloud ya tiene tarjeta
    const tAfter15m = t0 + 15 * 60_000 + 5;
    assert.equal(getAutoProCircuitBreakerSnapshot(tAfter15m).state, "HALF_OPEN_PROBE_READY");

    // 2. Solo si MILO_ENABLE_OPENROUTER=true se reactiva la ruta OpenRouter
    process.env.MILO_ENABLE_OPENROUTER = "true";
    assert.equal(isOpenRouterVisionEnabled(), true);
    const cfgOr = getMiloVisionRuntimeConfig(t0);
    assert.equal(cfgOr.openrouterEnabled, true);
    assert.equal(cfgOr.quotaShieldProvider, "openrouter");
    assert.equal(cfgOr.effectiveActivePrimaryModel, "openrouter:google/gemini-3.1-pro-preview");
    assert.deepEqual(resolveOrderedOpenRouterVisionModels(t0), [
      "google/gemini-3.1-pro-preview",
      "anthropic/claude-sonnet-4.5",
      "google/gemini-3-flash-preview",
      "openai/gpt-4.1",
    ]);
    recordOpenRouterProCircuitOutcome({ ok: false, httpStatus: 429, reason: "http_429", nowMs: t0 });
    assert.equal(isOpenRouterProCircuitOpen(t0 + 1000), true);
    assert.equal(getOpenRouterProCircuitBreakerSnapshot(t0 + 1000).state, "OPEN");
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    resetAutoProCircuitBreakerForTests();
  }
});

test("V3.4-02: Doble Juez Cross-Provider & Cross-Family distingue NVIDIA NIM vs Groq vs Gemini y persiste auditoría en miloPayments", () => {
  assert.equal(getVisionModelFamily("nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"), "nvidia");
  assert.equal(getVisionModelFamily("groq:qwen/qwen3.8-27b"), "qwen");
  assert.equal(getVisionModelFamily("groq:openai/gpt-oss-120b"), "openai");
  assert.equal(getVisionModelFamily("gemini:gemini-3.1-pro-preview"), "google");
  assert.equal(getVisionProviderVendor("nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"), "nvidia");
  assert.equal(getVisionProviderVendor("groq:qwen/qwen3.8-27b"), "groq");
  assert.equal(resolveOrderedNvidiaNimVisionModels({ pdfTextOnly: true })[0], "nvidia/nemotron-3.5-super-vl-120b-a12b");
  assert.deepEqual(resolveOrderedGroqVisionModels({ pdfTextOnly: true }), [
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-120b",
  ]);

  const crossFree = reconcilePaymentDualJudge({
    primary: {
      category: "PAYMENT_RECEIPT",
      confidence: 0.96,
      summary: "Comprobante Pichincha $118.50",
      provider: "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b",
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
      summary: "Consenso forense Groq Qwen 3.8 27B",
      provider: "groq:qwen/qwen3.8-27b",
      extracted: {
        destinationAcctLast4: "0525",
        receiptAmountUsd: 118.5,
        receiptReference: "88941275",
        tamperWarning: false,
      },
    },
    triggerReason: "high_value_gt_80_usd",
    executionMode: "parallel_promise_all",
    elapsedMs: 1480,
  });

  assert.equal(crossFree.extracted.dualJudge?.agreed, true);
  assert.equal(crossFree.extracted.dualJudge?.primaryFamily, "nvidia");
  assert.equal(crossFree.extracted.dualJudge?.secondaryFamily, "qwen");
  assert.equal(crossFree.extracted.dualJudge?.crossFamilyIndependent, true);
  assert.equal(crossFree.extracted.dualJudge?.crossProviderIndependent, true);
  assert.equal(crossFree.extracted.dualJudge?.elapsedMs, 1480);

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
  assert.equal(sameFamily.extracted.dualJudge?.crossProviderIndependent, false);

  const paymentsSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloPayments.ts"), "utf8");
  assert.match(paymentsSrc, /crossFamilyIndependent/);
  assert.match(paymentsSrc, /crossProviderIndependent/);
  assert.match(paymentsSrc, /MILO_V3_4/);
});

test("V3.4-03: Normalizador Óptico NIM/Groq convierte imagen grande (>1536px) a JPEG nítido <=1536px y <=750KB", async () => {
  const { default: sharp } = await import("sharp");
  // Crear imagen sintética de 2400x1800 con gradiente/ruido ligero para validar compresión y resize
  const width = 2400;
  const height = 1800;
  const rawPixels = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      rawPixels[idx] = (x * 7 + y) & 255;
      rawPixels[idx + 1] = (y * 5) & 255;
      rawPixels[idx + 2] = ((x ^ y) * 3) & 255;
    }
  }
  const bigPng = await sharp(rawPixels, { raw: { width, height, channels: 3 } }).png().toBuffer();
  const norm = await normalizeImageBufferForNimGroq(bigPng, "image/png");
  assert.equal(norm.normalized, true);
  assert.equal(norm.mimeType, "image/jpeg");
  assert.ok(norm.width !== null && norm.width <= 1536, `width ${norm.width} debe ser <= 1536`);
  assert.ok(norm.height !== null && norm.height <= 1536, `height ${norm.height} debe ser <= 1536`);
  assert.ok(norm.normalizedBytes <= 750 * 1024, `bytes ${norm.normalizedBytes} debe ser <= 750KB`);
  assert.equal(norm.buffer[0], 0xff);
  assert.equal(norm.buffer[1], 0xd8);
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
