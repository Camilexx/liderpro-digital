/**
 * MILO VISION SCHEMA V3 — Contratos JSON estrictos + Fusión Multi-Foto (2..4 adjuntos en ráfaga)
 * + Soporte PDF nativo (`application/pdf` en Gemini 2.5 Flash) para comprobantes bancarios / RUC SRI.
 *
 * Sin dependencias de Next.js: testeable directamente con `node --test`.
 */

import type {
  AutomotiveVisionAnalysis,
  AutomotiveVisionCategory,
  VisionExtractedFields,
} from "@/lib/miloVisionEngine";

export type BatteryTerminalType = "STD" | "STD_SAE" | "THIN_JIS" | "DIN_LN_RECESSED" | "STUD" | null;
export type BatteryPhysicalState = "OK" | "SULFATED" | "SWOLLEN" | "LEAKING" | "UNKNOWN";
export type BatteryVoltageSystem = "12V" | "24V_PAIR";
export type BatteryTechnologyV31 = "AGM" | "EFB" | "CALCIUM_HP" | "SHD" | "UNKNOWN";
export type BatteryCameraOrientationV31 =
  | "0_DEG_FRONT_LABEL"
  | "180_DEG_BUMPER_INVERTED"
  | "TOP_DOWN"
  | "SIDE_ANGLE"
  | "UNKNOWN";

export interface VisionReceiptFieldsV3 {
  bankOrigin: string | null;
  bankDestination: string | null;
  destinationAcctLast4: string | null;
  beneficiaryNameVisible: string | null;
  amountUsd: number | null;
  referenceNumber: string | null;
  txDatetimeRaw: string | null;
  currency: string;
  tamperWarning: boolean;
  confidence: number;
}

export interface VisionBatteryFieldsV3 {
  brand: string | null;
  bciJisGroup: string | null;
  ampHours: number | null;
  cca: number | null;
  polarity: "D" | "I" | null;
  terminalType: BatteryTerminalType;
  physicalState: BatteryPhysicalState;
  voltageSystem: BatteryVoltageSystem;
  confidence: number;
}

export function isSupportedMultimodalMimeV3(mime: string, filename?: string): boolean {
  const m = (mime || "").toLowerCase();
  const f = (filename || "").toLowerCase();
  return (
    m.includes("image/jpeg") ||
    m.includes("image/jpg") ||
    m.includes("image/png") ||
    m.includes("image/webp") ||
    m.includes("application/pdf") ||
    f.endsWith(".pdf")
  );
}

export function isPdfDocumentMedia(mime?: string | null, filename?: string | null): boolean {
  const m = (mime || "").toLowerCase();
  const f = (filename || "").toLowerCase();
  return m.includes("application/pdf") || f.endsWith(".pdf");
}

const CATEGORY_PRIORITY: Record<AutomotiveVisionCategory, number> = {
  PAYMENT_RECEIPT: 100,
  ECUADOR_ANT_MATRICULA: 85,
  BATTERY_UNDER_HOOD: 80,
  FILTER_OR_PART_CODE: 75,
  LUBRICANT_OR_FLUID: 70,
  VEHICLE_OR_DASHBOARD: 50,
  LOW_CLARITY_NEEDS_GUIDED_RETRY: 10,
};

function pickBestString(...vals: Array<string | null | undefined>): string | null {
  for (const v of vals) {
    const clean = (v || "").trim();
    if (clean.length > 0) return clean;
  }
  return null;
}

function pickBestNumber(...vals: Array<number | null | undefined>): number | null {
  for (const v of vals) {
    if (typeof v === "number" && Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

/**
 * Fusiona determinísticamente `2..4` análisis visuales consecutivos del mismo burst PG
 * (ej. Foto #1 batería bajo capó borrosa + Foto #2 etiqueta cercana con `NS60 / 65Ah / Polaridad D`):
 * - Prioriza categoría más específica y mayor confianza (jamás degrada Foto #2 legible por Foto #1 borrosa).
 * - Consolida todos los campos extraídos sin perder ningún dato útil (`batteryGroup`, `batteryAh`,
 *   `batteryPolarity`, `partCodes`, `viscosity`, `vehicleMake/Model/Year`, `receiptReference`).
 */
export function mergeMultiImageAnalyses(
  analyses: AutomotiveVisionAnalysis[]
): AutomotiveVisionAnalysis | null {
  if (!Array.isArray(analyses) || analyses.length === 0) return null;
  if (analyses.length === 1) return analyses[0];

  // Ordenar de más útil/específica y reciente a menos útil (en empate, la foto más reciente gana porque el cliente suele acercar la cámara en Foto #2)
  const ranked = [...analyses].map((a, idx) => ({ a, idx })).sort((x, y) => {
    const pDiff = (CATEGORY_PRIORITY[y.a.category] || 0) - (CATEGORY_PRIORITY[x.a.category] || 0);
    if (pDiff !== 0) return pDiff;
    const cDiff = (y.a.confidence || 0) - (x.a.confidence || 0);
    if (Math.abs(cDiff) > 0.05) return cDiff;
    return y.idx - x.idx;
  });

  const primary = ranked[0].a;
  const orderedExtracted = ranked.map((r) => r.a.extracted || {});
  const allPartCodes = Array.from(
    new Set(
      orderedExtracted
        .flatMap((e) => (Array.isArray(e.partCodes) ? e.partCodes : []))
        .map((c) => c.trim())
        .filter(Boolean)
    )
  ).slice(0, 10);

  const mergedExtracted: VisionExtractedFields = {
    brand: pickBestString(...orderedExtracted.map((e) => e.brand)),
    productName: pickBestString(...orderedExtracted.map((e) => e.productName)),
    viscosity: pickBestString(...orderedExtracted.map((e) => e.viscosity)),
    apiNorm: pickBestString(...orderedExtracted.map((e) => e.apiNorm)),
    fuelType: (pickBestString(...orderedExtracted.map((e) => e.fuelType)) as VisionExtractedFields["fuelType"]) ?? null,
    presentation: pickBestString(...orderedExtracted.map((e) => e.presentation)),
    partCodes: allPartCodes,
    batteryGroup: pickBestString(...orderedExtracted.map((e) => e.batteryGroup)),
    batteryAh: pickBestNumber(...orderedExtracted.map((e) => e.batteryAh)),
    batteryCca: pickBestNumber(...orderedExtracted.map((e) => e.batteryCca)),
    batteryPolarity: (pickBestString(...orderedExtracted.map((e) => e.batteryPolarity)) as "I" | "D" | null) ?? null,
    vehicleMake: pickBestString(...orderedExtracted.map((e) => e.vehicleMake)),
    vehicleModel: pickBestString(...orderedExtracted.map((e) => e.vehicleModel)),
    vehicleYear: pickBestNumber(...orderedExtracted.map((e) => e.vehicleYear)),
    vehicleEngine: pickBestString(...orderedExtracted.map((e) => e.vehicleEngine)),
    dashboardWarning: pickBestString(...orderedExtracted.map((e) => e.dashboardWarning)),
    bankName: pickBestString(...orderedExtracted.map((e) => e.bankName)),
    bankDestination: pickBestString(...orderedExtracted.map((e) => e.bankDestination)),
    destinationAcctLast4: pickBestString(...orderedExtracted.map((e) => e.destinationAcctLast4)),
    beneficiaryNameVisible: pickBestString(...orderedExtracted.map((e) => e.beneficiaryNameVisible)),
    txDatetimeRaw: pickBestString(...orderedExtracted.map((e) => e.txDatetimeRaw)),
    receiptAmountUsd: pickBestNumber(...orderedExtracted.map((e) => e.receiptAmountUsd)),
    receiptReference: pickBestString(...orderedExtracted.map((e) => e.receiptReference)),
    tamperWarning: orderedExtracted.some((e) => e.tamperWarning === true),
    terminalType: (pickBestString(...orderedExtracted.map((e) => e.terminalType)) as BatteryTerminalType) ?? null,
    batteryTechnology: (pickBestString(...orderedExtracted.map((e) => e.batteryTechnology)) as BatteryTechnologyV31) ?? undefined,
    cameraOrientation: (pickBestString(...orderedExtracted.map((e) => e.cameraOrientation)) as BatteryCameraOrientationV31) ?? undefined,
    spatialReasoningNote: pickBestString(...orderedExtracted.map((e) => e.spatialReasoningNote)),
    physicalState: (pickBestString(...orderedExtracted.map((e) => e.physicalState)) as BatteryPhysicalState) ?? undefined,
    voltageSystem: (pickBestString(...orderedExtracted.map((e) => e.voltageSystem)) as BatteryVoltageSystem) ?? undefined,
    dualJudge: ranked.find((r) => Boolean(r.a.extracted?.dualJudge))?.a.extracted?.dualJudge ?? null,
    blurrySubjectHint: pickBestString(...orderedExtracted.map((e) => e.blurrySubjectHint)),
    missingVisualDetail: pickBestString(...orderedExtracted.map((e) => e.missingVisualDetail)),
  };

  const mergedCaptions = Array.from(new Set(analyses.map((a) => (a.caption || "").trim()).filter(Boolean))).join(" | ");
  const mergedSummaries = Array.from(new Set(ranked.map((r) => (r.a.summary || "").trim()).filter(Boolean)))
    .slice(0, 2)
    .join(" + ");

  const allMatches = ranked.flatMap((r) => r.a.catalogMatches || []);
  const dedupMatches: AutomotiveVisionAnalysis["catalogMatches"] = [];
  const seenSku = new Set<string>();
  for (const m of allMatches) {
    if (!seenSku.has(m.sku)) {
      seenSku.add(m.sku);
      dedupMatches.push(m);
    }
  }

  return {
    ...primary,
    confidence: Math.max(...analyses.map((a) => a.confidence || 0)),
    caption: mergedCaptions,
    summary: mergedSummaries || primary.summary,
    extracted: mergedExtracted,
    catalogMatches: dedupMatches.slice(0, 4),
    vehicleMatch: ranked.find((r) => Boolean(r.a.vehicleMatch))?.a.vehicleMatch ?? null,
    outOfStockNotice: ranked.find((r) => Boolean(r.a.outOfStockNotice))?.a.outOfStockNotice ?? null,
    routeToPaymentVerification: analyses.some((a) => a.routeToPaymentVerification),
    matchedSkus: Array.from(new Set(ranked.flatMap((r) => r.a.matchedSkus || []))),
    quotedTotalUsd: ranked.find((r) => typeof r.a.quotedTotalUsd === "number" && r.a.quotedTotalUsd > 0)?.a.quotedTotalUsd ?? primary.quotedTotalUsd,
    analyzedAt: analyses[analyses.length - 1].analyzedAt,
    mediaId: analyses[analyses.length - 1].mediaId ?? primary.mediaId ?? null,
  };
}

export function extractReceiptFieldsV3(analysis: AutomotiveVisionAnalysis): VisionReceiptFieldsV3 {
  const ext = analysis.extracted || {};
  return {
    bankOrigin: ext.bankName || null,
    bankDestination: ext.bankDestination || null,
    destinationAcctLast4: ext.destinationAcctLast4 || null,
    beneficiaryNameVisible: ext.beneficiaryNameVisible || null,
    amountUsd: typeof ext.receiptAmountUsd === "number" && ext.receiptAmountUsd > 0 ? ext.receiptAmountUsd : null,
    referenceNumber: ext.receiptReference || null,
    txDatetimeRaw: ext.txDatetimeRaw || null,
    currency: "USD",
    tamperWarning: Boolean(ext.tamperWarning),
    confidence: Number(analysis.confidence || 0),
  };
}
