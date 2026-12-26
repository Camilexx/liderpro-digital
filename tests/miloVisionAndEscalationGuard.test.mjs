import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { VEHICLE_DATABASE } from "../src/data/vehicles.ts";
import {
  analyzeAutomotiveImageWithVision,
  detectImageMimeFromMagicBytes,
  downloadMetaWhatsAppMediaHighRes,
  fuseVisualContextIntoTurn,
  matchBatteryUnderHoodInCatalog,
  matchFilterOrPartCodeInCatalog,
  matchLubricantOrFluidInCatalog,
  toPersistedMediaAnalysis,
} from "../src/lib/miloVisionEngine.ts";
import {
  buildLocalCounterReservationReply,
  evaluateEscalationPolicy,
  evaluateWarmQuoteAlertEligibility,
  LOCAL_COUNTER_RESERVATION_QUESTION,
} from "../src/lib/escalationGuard.ts";
import { runMiloHumanizerTurn } from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf-8")
);

// Minimal valid magic-byte fixtures for JPEG, PNG, WebP
const FAKE_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const FAKE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const FAKE_WEBP = Buffer.from("RIFF\x20\x00\x00\x00WEBP", "binary");

test("Vision 00: Meta Graph API high-res download supports JPEG/PNG/WebP with Bearer auth", async () => {
  assert.equal(detectImageMimeFromMagicBytes(FAKE_JPEG), "image/jpeg");
  assert.equal(detectImageMimeFromMagicBytes(FAKE_PNG), "image/png");
  assert.equal(detectImageMimeFromMagicBytes(FAKE_WEBP), "image/webp");

  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url: String(url), auth: init?.headers?.Authorization });
    if (String(url).includes("graph.facebook.com")) {
      return new Response(
        JSON.stringify({ url: "https://lookaside.fbsbx.com/media/highres.webp", mime_type: "image/webp", file_size: 12 }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(FAKE_WEBP, { status: 200, headers: { "Content-Type": "application/octet-stream" } });
  };

  const dl = await downloadMetaWhatsAppMediaHighRes("MEDIA_9988", "TOKEN_TEST", mockFetch);
  assert.equal(dl.ok, true);
  assert.equal(dl.mimeType, "image/webp");
  assert.equal(dl.bytes, 12);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].auth, "Bearer TOKEN_TEST");
  assert.equal(calls[1].auth, "Bearer TOKEN_TEST");
});

test("Vision Cat 1 (LUBRICANT_OR_FLUID): matches 15W-40 Mobil/Mannol stock & rejects 2T JASO FD honestly (0 5W-40 hallucination)", async () => {
  const analysis15w40 = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "¿tienen este para mi D-Max?",
    catalog,
    visionExtractorOverride: async () => ({
      category: "LUBRICANT_OR_FLUID",
      confidence: 0.94,
      summary: "Envase Mannol TS-4 15W-40 SHPD Diésel 5L",
      extracted: {
        brand: "MANNOL",
        viscosity: "15W-40",
        apiNorm: "API CI-4",
        fuelType: "diesel",
        presentation: "5L",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis15w40.category, "LUBRICANT_OR_FLUID");
  assert.ok(analysis15w40.catalogMatches.length >= 1);
  assert.ok(analysis15w40.quotedTotalUsd && analysis15w40.quotedTotalUsd > 0);
  assert.match(analysis15w40.recommendedReply, /15W-40/i);

  // Caso real Bean (wa:****1401): aceite 2T JASO FD guadaña Husqvarna -> respuesta honesta sin alucinar 5W-40
  const analysis2T = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "Aceite 2t jaso fd guadaña husqvarna",
    catalog,
    visionExtractorOverride: async () => ({
      category: "LUBRICANT_OR_FLUID",
      confidence: 0.92,
      summary: "Botella aceite 2 tiempos JASO FD para guadaña",
      extracted: {
        brand: "Husqvarna",
        viscosity: "2T",
        apiNorm: "JASO FD",
        fuelType: "moto_2t",
        presentation: "1L",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis2T.category, "LUBRICANT_OR_FLUID");
  assert.equal(analysis2T.catalogMatches.length, 0);
  assert.ok(analysis2T.outOfStockNotice);
  assert.doesNotMatch(analysis2T.recommendedReply, /5W-40|\$14\.15|\$92\.50/i);
  assert.match(analysis2T.recommendedReply, /2T/i);
});

test("Vision Cat 2 (FILTER_OR_PART_CODE): normalizes stamped code AA-10891 / 080AA 10891 and matches catalog SKU", async () => {
  const directMatches = matchFilterOrPartCodeInCatalog(["080AA 10891"], catalog);
  assert.ok(directMatches.length >= 1);
  assert.equal(directMatches[0].sku, "AA-10891");

  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_PNG,
    mimeType: "image/png",
    caption: "Este filtro busco",
    catalog,
    visionExtractorOverride: async () => ({
      category: "FILTER_OR_PART_CODE",
      confidence: 0.96,
      summary: "Filtro de aire Advance código AA-10891",
      extracted: { partCodes: ["AA-10891"] },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "FILTER_OR_PART_CODE");
  assert.ok(analysis.matchedSkus.includes("AA-10891"));
  assert.ok(analysis.quotedTotalUsd && analysis.quotedTotalUsd > 0);
  assert.match(analysis.recommendedReply, /\$4\.60|stock/i);
});

test("Vision Cat 3 (BATTERY_UNDER_HOOD): extracts Group 27/31/24 HP/SHD and returns 0 FE SKUs", async () => {
  const batMatches = matchBatteryUnderHoodInCatalog(
    { batteryGroup: "27", batteryAh: 95, batteryPolarity: "D" },
    catalog
  );
  assert.ok(batMatches.length >= 1);
  for (const m of batMatches) {
    assert.doesNotMatch(m.sku, /FE/i, "Must NEVER return retired FE battery SKUs");
  }

  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "",
    isPedernales: true,
    catalog,
    vehicleDb: VEHICLE_DATABASE,
    visionExtractorOverride: async () => ({
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.91,
      summary: "Batería bajo capó Grupo 27 95Ah",
      extracted: { batteryGroup: "27", batteryAh: 95, batteryCca: 720, batteryPolarity: "D" },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "BATTERY_UNDER_HOOD");
  assert.ok(analysis.matchedSkus.length >= 1);
  assert.match(analysis.recommendedReply, /Bosch S4|Ecuador HP/i);
  assert.match(analysis.recommendedReply, /mostrador de V[ií]a al Carmen/i);
});

test("Vision Cat 4 (ECUADOR_ANT_MATRICULA): crosses ANT matricula with vehicles.ts to quote kit + HP battery", async () => {
  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "Aquí está la matrícula de mi camioneta",
    isPedernales: true,
    catalog,
    vehicleDb: VEHICLE_DATABASE,
    visionExtractorOverride: async () => ({
      category: "ECUADOR_ANT_MATRICULA",
      confidence: 0.95,
      summary: "Matrícula ANT Chevrolet D-Max 2020 3.0 Diésel",
      extracted: {
        vehicleMake: "Chevrolet",
        vehicleModel: "D-Max",
        vehicleYear: 2020,
        vehicleEngine: "3.0L Turbo Diésel",
        fuelType: "diesel",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "ECUADOR_ANT_MATRICULA");
  assert.ok(analysis.vehicleMatch);
  assert.equal(analysis.vehicleMatch.make, "Chevrolet");
  assert.match(analysis.vehicleMatch.model, /D-Max/i);
  assert.ok(analysis.matchedSkus.length >= 2);
  assert.doesNotMatch(analysis.matchedSkus.join(","), /FE/i);
  assert.match(analysis.recommendedReply, /matr[ií]cula/i);
});

test("Vision Cat 5 (VEHICLE_OR_DASHBOARD): identifies visible vehicle/warning light and asks ONLY missing year/engine", async () => {
  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "Se me prendió esta luz",
    catalog,
    visionExtractorOverride: async () => ({
      category: "VEHICLE_OR_DASHBOARD",
      confidence: 0.88,
      summary: "Tablero Toyota Hilux con testigo de batería",
      extracted: {
        vehicleMake: "Toyota",
        vehicleModel: "Hilux",
        dashboardWarning: "batería/alternador",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "VEHICLE_OR_DASHBOARD");
  assert.match(analysis.recommendedReply, /Toyota Hilux/i);
  assert.match(analysis.recommendedReply, /a[ñn]o/i);
});

test("Vision Cat 6 (PAYMENT_RECEIPT): detects Pichincha/Deuna receipt and routes strictly to payment verification", async () => {
  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_PNG,
    mimeType: "image/png",
    caption: "Ya transferí",
    hasPendingPaymentOrder: true,
    catalog,
    visionExtractorOverride: async () => ({
      category: "PAYMENT_RECEIPT",
      confidence: 0.98,
      summary: "Comprobante Banco Pichincha $120.88 Ref 884210",
      extracted: {
        bankName: "Banco Pichincha",
        receiptAmountUsd: 120.88,
        receiptReference: "884210",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "PAYMENT_RECEIPT");
  assert.equal(analysis.routeToPaymentVerification, true);
  assert.match(analysis.recommendedReply, /Banco Pichincha/i);
  assert.match(analysis.recommendedReply, /120\.88/);
  assert.match(analysis.recommendedReply, /884210/);
});

test("Vision Cat 7 (LOW_CLARITY_NEEDS_GUIDED_RETRY): NEVER escalates to store and NEVER hallucinates 5W-40", async () => {
  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "",
    catalog,
    visionExtractorOverride: async () => ({
      category: "LOW_CLARITY_NEEDS_GUIDED_RETRY",
      confidence: 0.35,
      summary: "Foto movida de un filtro",
      extracted: {
        blurrySubjectHint: "tu filtro/aceite",
        missingVisualDetail: "el código del costado",
      },
      provider: "test_fixture",
    }),
  });
  assert.equal(analysis.category, "LOW_CLARITY_NEEDS_GUIDED_RETRY");
  assert.ok(analysis.guidedRetryReply);
  assert.doesNotMatch(analysis.recommendedReply, /5W-40|\$14\.15|\$92\.50|ac[eé]rcate/i);
  assert.match(analysis.recommendedReply, /foto m[aá]s cerquita|modelo y a[ñn]o/i);

  const escVerdict = evaluateEscalationPolicy({
    turnCount: 3,
    userText: "[Foto borrosa]",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
    visionCategory: analysis.category,
  });
  assert.equal(escVerdict.allowEscalation, false);
  assert.equal(escVerdict.blockedReason, "low_clarity_photo_guided_retry_only");

  // Also test fallback inside runMiloHumanizerTurn when visionAnalysis is omitted and no viscosity detected
  const humanizerTurn = runMiloHumanizerTurn({
    sessionId: "test_blurry_fallback",
    userText: "[Foto de envase/producto adjunta]",
    catalog,
    isImageAttachment: true,
  });
  assert.equal(humanizerTurn.intentTag, "low_clarity_guided_retry");
  assert.doesNotMatch(humanizerTurn.reply, /5W-40|\$14\.15|\$92\.50/i);
});

test("Multi-turn Visual Context Persistence: photo followed 5s later by '¿tienen este?' fuses seamlessly", async () => {
  const analysis = await analyzeAutomotiveImageWithVision({
    buffer: FAKE_JPEG,
    mimeType: "image/jpeg",
    caption: "",
    mediaId: "MEDIA_123",
    catalog,
    visionExtractorOverride: async () => ({
      category: "LUBRICANT_OR_FLUID",
      confidence: 0.95,
      summary: "Galón MANNOL 10W-40 Classic 5L",
      extracted: { brand: "MANNOL", viscosity: "10W-40", presentation: "5L" },
      provider: "test_fixture",
    }),
  });
  const persisted = toPersistedMediaAnalysis(analysis);
  const fusion = fuseVisualContextIntoTurn({
    userText: "¿tienen este? es para mi D-Max",
    lastMediaAnalysis: persisted,
    nowMs: Date.parse(persisted.analyzedAt) + 5000,
  });
  assert.equal(fusion.fused, true);
  assert.match(fusion.enrichedPrompt, /viscosidad=10W-40/i);
  assert.match(fusion.enrichedPrompt, /LUBRICANT_OR_FLUID/);
});

test("EscalationGuard: blocks premature escalation on Turns 1-2, location/install queries, and Turn-1 Warm-Quote alerts", () => {
  // Turn 1 AD-B10 (reproduces wa:****0794 bug) -> MUST NOT escalate & Warm-Quote MUST BE BLOCKED
  const t1Esc = evaluateEscalationPolicy({
    turnCount: 1,
    userText: "[AD-B10] Cotizar Batería Bosch S4 / Ecuador 27 HP (envío gratis)",
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: false,
    quotedTotalUsd: 136.02,
    matchedSkusCount: 2,
  });
  assert.equal(t1Esc.allowEscalation, false);
  assert.equal(t1Esc.blockedReason, "turn_1_hard_block");

  const t1Warm = evaluateWarmQuoteAlertEligibility({
    turnCount: 1,
    customerPhone: "593991230794",
    hasVehicleMakeOrModel: false,
    hasVehicleYear: false,
    modalityConfirmed: false,
    quotedTotalUsd: 136.02,
    matchedSkusCount: 2,
    escalatedToHuman: false,
    orderCreated: false,
    intentTag: "cotizacion_bateria",
  });
  assert.equal(t1Warm.eligible, false);
  assert.equal(t1Warm.reason, "blocked_turn_1_premature_warm_quote");

  // Location / installation query ("En donde estan ubicados" wa:****8539) -> MUST NOT escalate, MUST qualify + offer counter slot
  const locEsc = evaluateEscalationPolicy({
    turnCount: 2,
    userText: "En donde estan ubicados, instalan en el local?",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
  });
  assert.equal(locEsc.allowEscalation, false);
  assert.equal(locEsc.isLocationOrInstallQuery, true);

  const localReply = buildLocalCounterReservationReply({
    vehicleLabel: "Chevrolet D-Max 2020",
    productLabel: "Batería Bosch S4 24 HP",
    quotedTotalUsd: 136.02,
  });
  assert.match(localReply, /136\.02/);
  assert.match(localReply, /chequeo de alternador e instalaci[oó]n gratis/i);
  assert.ok(localReply.includes(LOCAL_COUNTER_RESERVATION_QUESTION));

  // Local client confirms counter reservation -> ALLOW PRESENCIAL_RESERVATION
  const commitLocal = evaluateEscalationPolicy({
    turnCount: 3,
    userText: "Sí sepáramelo a mi nombre, paso hoy a las 4 pm",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: true,
    quotedTotalUsd: 136.02,
    matchedSkusCount: 1,
  });
  assert.equal(commitLocal.allowEscalation, true);
  assert.equal(commitLocal.handoffKind, "PRESENCIAL_RESERVATION");
  assert.equal(commitLocal.preOrderType, "PRESENCIAL_RESERVATION");

  // National client confirms transfer -> ALLOW NATIONAL_DISPATCH_READY
  const commitNat = evaluateEscalationPolicy({
    turnCount: 3,
    userText: "Sí lo quiero, pásame la cuenta para transferir y envíamelo a Quito",
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: true,
    quotedTotalUsd: 141.02,
    matchedSkusCount: 1,
  });
  assert.equal(commitNat.allowEscalation, true);
  assert.equal(commitNat.handoffKind, "NATIONAL_DISPATCH_READY");
  assert.equal(commitNat.preOrderType, "NATIONAL_DISPATCH_READY");

  // Unmapped vehicle: blocked on attempt 1 & 2, allowed ONLY on attempt > 2 (attempt 3)
  const unmapped2 = evaluateEscalationPolicy({
    turnCount: 3,
    userText: "Es un Sinotruk Howo 2021",
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
    unmappedVehicleDetected: true,
    unmappedDiagnosticAttempts: 1,
  });
  assert.equal(unmapped2.allowEscalation, false);
  assert.equal(unmapped2.nextUnmappedDiagnosticAttempts, 2);

  const unmapped3 = evaluateEscalationPolicy({
    turnCount: 4,
    userText: "No sé el código del filtro del Sinotruk",
    isPedernalesLocal: false,
    isNationalLead: true,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
    unmappedVehicleDetected: true,
    unmappedDiagnosticAttempts: 2,
  });
  assert.equal(unmapped3.allowEscalation, true);
  assert.equal(unmapped3.handoffKind, "UNMAPPED_DIAGNOSTIC_LIMIT");

  // Explicit human request allowed even in Turn 1
  const humanReq = evaluateEscalationPolicy({
    turnCount: 1,
    userText: "Quiero hablar con un asesor humano por favor",
    isPedernalesLocal: true,
    isNationalLead: false,
    hasQualifiedVehicle: false,
    quotedTotalUsd: null,
    matchedSkusCount: 0,
  });
  assert.equal(humanReq.allowEscalation, true);
  assert.equal(humanReq.handoffKind, "EXPLICIT_HUMAN_REQUEST");

  // Qualified Warm-Quote Alert in Turn 2 WITH vehicle+year AND modality -> ELIGIBLE
  const t2Warm = evaluateWarmQuoteAlertEligibility({
    turnCount: 2,
    customerPhone: "593991230794",
    hasVehicleMakeOrModel: true,
    hasVehicleYear: true,
    modalityConfirmed: true,
    quotedTotalUsd: 141.02,
    matchedSkusCount: 1,
    escalatedToHuman: false,
    orderCreated: false,
    intentTag: "cotizacion_bateria",
  });
  assert.equal(t2Warm.eligible, true);
});

test("Humanizer Frank AD-B bug fix: national dual oil+battery lead NEVER gets asked '¿Pasas hoy por Vía al Carmen en Pedernales?'", () => {
  const turn = runMiloHumanizerTurn({
    sessionId: "test_frank_adb",
    userText: "[AD-B] Necesito cambio de aceite 15W-40 y revisar batería para mi Mazda BT-50 diesel 2011",
    catalog,
    referral: { adTag: "AD-B" },
  });
  assert.doesNotMatch(turn.reply, /Pasas hoy por V[ií]a al Carmen/i);
  assert.match(turn.reply, /env[ií]o gratis nacional|ciudad/i);
});
