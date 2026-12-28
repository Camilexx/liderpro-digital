/**
 * MILO VISION ENGINE V3.3 — Motor Multimodal Automotriz Frontier + OpenRouter Quota Shield (WhatsApp Cloud API).
 *
 * - Descarga binaria íntegra en alta resolución desde Meta Graph API (`GET /{media_id}` -> `GET {url}` Bearer)
 *   con soporte `image/jpeg`, `image/png`, `image/webp` y `application/pdf` (texto/JPEG embebido + PDF nativo).
 * - Quota Shield Tier-0 vía OpenRouter (`OPENROUTER_API_KEY`): ejecuta Frontier Pro real
 *   (`google/gemini-3.1-pro-preview`) con respaldo cruzado multi-familia (`anthropic/claude-sonnet-4.5` ->
 *   `google/gemini-3-flash-preview` -> `openai/gpt-4.1`) ANTES de tocar los `20 RPD` gratuitos de `GEMINI_API_KEY`.
 * - Cerebro Google Directo con Circuit-Breaker Auto-Pro 15m (`gemini-3.1-pro-preview` -> `gemini-3-flash-preview` ->
 *   `gemini-2.5-flash`), `mediaResolution: "MEDIA_RESOLUTION_HIGH"` y `thinkingBudget: 1024/2048`.
 *   Retirados definitivamente: `thinkingBudget: 0`, `gemini-2.5-flash-lite`, `gpt-4o-mini` y `nemotron-vl`.
 * - Doble Juez Paralelo Cross-Family (`Promise.all`, `< 4.5s`) en Pagos (`>$80` USD o `confidence < 0.88` o `tamperWarning`):
 *   dos familias independientes reales (`Google Gemini 3.1 Pro / 3 Flash` || `Anthropic Claude Sonnet 4.5 / OpenAI GPT-4.1`).
 * - Protocolo de Razonamiento Espacial Automotriz (orientación de cámara 0° vs 180° desde el parachoques antes de
 *   deducir polaridad +D/+I, borne JIS/SAE/DIN-LN, tecnología AGM/EFB/Calcio HP/SHD y cruce real contra `inventory_stock`).
 *
 * Sin dependencias de Next.js: 100% testeable directamente con `node --test`.
 */

import zlib from "node:zlib";
import type { VehicleMake, VehicleModelItem } from "@/data/vehicles";
import type { InventoryStockRow } from "@/lib/inventoryStockCache";

const VISION_SKU_EQUIVALENTS: Record<string, string[]> = {
  "03042-HP": ["02742HPIS4", "42HPS4", "03065-HP", "03042-HP-I"],
  "03042-HP-I": ["02742HPIS4", "03042-HP", "03065-HP"],
  "02742HPIS4": ["03042-HP", "03042-HP-I", "42HPS4"],
  "03065-HP": ["02724HPS4", "03042-HP", "03066-HP"],
  "03024-HP-I": ["02724HPIS4", "02724HPS4", "03027-HP-I"],
  "02724HPS4": ["03024-HP-I", "02724HPIS4", "03065-HP"],
  "03027-HP": ["02727HPS4", "03027-HP-I", "03031-SHD"],
  "03031-SHD": ["030N100-SHD-I", "03027-HP"],
  "030N40-HP": ["030N40-HP-I", "030NS40-HP", "03042-HP"],
};

function isSkuAvailableLocal(sku: string, stockMap?: Map<string, InventoryStockRow> | null): boolean {
  if (!stockMap) return true;
  const r = stockMap.get((sku || "").toUpperCase());
  if (!r) return true;
  return r.status !== "OUT_OF_STOCK" && r.status !== "RETIRED" && Math.max(0, r.stockQty - r.reservedQty) > 0;
}

function resolveVisionStockSku(sku: string, stockMap?: Map<string, InventoryStockRow> | null): string {
  const clean = (sku || "").toUpperCase();
  if (!stockMap || isSkuAvailableLocal(clean, stockMap)) return clean;
  for (const alt of VISION_SKU_EQUIVALENTS[clean] || []) {
    if (isSkuAvailableLocal(alt, stockMap)) return alt;
  }
  return clean;
}

function computeExactSriPriceLocal(row: VisionCatalogRow): number {
  if (typeof row.base_price_no_iva === "number" && Number.isFinite(row.base_price_no_iva) && row.base_price_no_iva > 0) {
    return Number((Math.round(row.base_price_no_iva * 100 * 1.15) / 100).toFixed(2));
  }
  if (typeof row.price_with_iva_raw === "number" && Number.isFinite(row.price_with_iva_raw) && row.price_with_iva_raw > 0) {
    return Number(row.price_with_iva_raw.toFixed(2));
  }
  return Number((row.quoted_pvp_iva ?? 0).toFixed(2));
}

function computeBatteryBillingLocal(row: VisionCatalogRow, isBosch: boolean): { priceWithTradeIn: number; priceWithoutTradeIn: number } {
  const baseNoIva =
    typeof row.base_price_no_iva === "number" && row.base_price_no_iva > 0
      ? row.base_price_no_iva
      : Number((((row.price_with_iva_raw || row.quoted_pvp_iva || 0) / 1.15)).toFixed(2));
  const baseCents = Math.round(baseNoIva * 100);
  const dCon = isBosch ? 25 : 35;
  const dSin = isBosch ? 20 : 30;
  return {
    priceWithTradeIn: Math.round((baseCents * (100 - dCon) * 115) / 10000) / 100,
    priceWithoutTradeIn: Math.round((baseCents * (100 - dSin) * 115) / 10000) / 100,
  };
}

export const VISION_CONTEXT_TTL_MS = 30 * 60 * 1000; // 30 minutos de memoria visual activa
export const MAX_VISION_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB alta resolución

export type AutomotiveVisionCategory =
  | "LUBRICANT_OR_FLUID"
  | "FILTER_OR_PART_CODE"
  | "BATTERY_UNDER_HOOD"
  | "ECUADOR_ANT_MATRICULA"
  | "VEHICLE_OR_DASHBOARD"
  | "PAYMENT_RECEIPT"
  | "LOW_CLARITY_NEEDS_GUIDED_RETRY";

export interface VisionCatalogRow {
  sku: string;
  parent_sku?: string;
  slug?: string;
  brand?: string;
  category?: string;
  name: string;
  presentation?: string;
  base_price_no_iva?: number;
  price_with_iva_raw?: number;
  quoted_pvp_iva?: number;
  excel_code?: string;
  retail_hidden?: boolean;
}

export const MILO_VISION_V31_CONFIG = {
  version: "MILO_VISION_V3_3",
  quotaShieldEnabled: true,
  openrouterBaseUrl: "https://openrouter.ai/api/v1",
  openrouterTier0ProModel: "google/gemini-3.1-pro-preview",
  openrouterCrossFamilyModel: "anthropic/claude-sonnet-4.5",
  openrouterFastFallbackModel: "google/gemini-3-flash-preview",
  openrouterOpenAiModel: "openai/gpt-4.1",
  openrouterProCircuitBreakerTtlMs: 15 * 60 * 1000, // 15 min TTL
  tier0AutoProModel: "gemini-3.1-pro-preview",
  autoProCircuitBreakerTtlMs: 15 * 60 * 1000, // 15 min TTL
  defaultPrimaryModel: "gemini-3-flash-preview",
  defaultFallbackModel: "gemini-2.5-flash",
  defaultAnthropicModel: "claude-sonnet-4-5",
  defaultOpenAiModel: "gpt-4.1",
  mediaResolution: "MEDIA_RESOLUTION_HIGH" as const,
  thinkingBudgetStandard: 1024,
  thinkingBudgetComplex: 2048,
  dualJudgeAmountThresholdUsd: 80,
  dualJudgeConfidenceFloor: 0.88,
  dualJudgeExecutionMode: "parallel_promise_all" as const,
  retiredModelsRemoved: [
    "thinkingBudget:0",
    "gpt-4o-mini",
    "nemotron-vl",
    "gemini-2.5-flash-lite",
  ] as const,
};

export const MILO_VISION_V33_CONFIG = MILO_VISION_V31_CONFIG;

export type VisionModelFamily = "google" | "anthropic" | "openai" | "other";

export function getVisionModelFamily(provider: string | null | undefined): VisionModelFamily {
  const p = (provider || "").toLowerCase();
  if (/gemini|google\//.test(p)) return "google";
  if (/claude|anthropic/.test(p)) return "anthropic";
  if (/gpt-|openai/.test(p)) return "openai";
  return "other";
}

export interface AutoProCircuitBreakerState {
  model: string;
  state: "CLOSED" | "OPEN";
  openedAtMs: number | null;
  nextProbeAtMs: number | null;
  lastStatus: number | null;
  lastReason: string | null;
  consecutiveFailures: number;
  lastSuccessAtMs: number | null;
  ttlMs: number;
}

export interface VisionDualJudgeVerdict {
  triggered: boolean;
  triggerReason: string | null;
  executionMode?: "parallel_promise_all" | "sequential_fallback";
  primaryProvider: string;
  secondaryProvider: string | null;
  primaryFamily?: VisionModelFamily;
  secondaryFamily?: VisionModelFamily | null;
  crossFamilyIndependent?: boolean;
  elapsedMs?: number | null;
  agreed: boolean;
  discrepancies: string[];
  secondaryAmountUsd?: number | null;
  secondaryAcctLast4?: string | null;
  secondaryReference?: string | null;
  secondaryConfidence?: number | null;
}

export type BatteryCameraOrientation =
  | "0_DEG_FRONT_LABEL"
  | "180_DEG_BUMPER_INVERTED"
  | "TOP_DOWN"
  | "SIDE_ANGLE"
  | "UNKNOWN";

export type BatteryTechnologyType = "AGM" | "EFB" | "CALCIUM_HP" | "SHD" | "UNKNOWN";

export interface VisionExtractedFields {
  brand?: string | null;
  productName?: string | null;
  viscosity?: string | null;
  apiNorm?: string | null;
  fuelType?: "gasolina" | "diesel" | "moto_2t" | "moto_4t" | "hidraulico" | "refrigerante" | "transmision" | null;
  presentation?: string | null;
  partCodes?: string[];
  batteryGroup?: string | null;
  batteryAh?: number | null;
  batteryCca?: number | null;
  batteryPolarity?: "I" | "D" | null;
  terminalType?: "STD" | "STD_SAE" | "THIN_JIS" | "DIN_LN_RECESSED" | "STUD" | null;
  batteryTechnology?: BatteryTechnologyType | null;
  cameraOrientation?: BatteryCameraOrientation | null;
  spatialReasoningNote?: string | null;
  physicalState?: "OK" | "SULFATED" | "SWOLLEN" | "LEAKING" | "UNKNOWN" | null;
  voltageSystem?: "12V" | "24V_PAIR" | null;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  vehicleYear?: number | null;
  vehicleEngine?: string | null;
  dashboardWarning?: string | null;
  bankName?: string | null;
  bankDestination?: string | null;
  destinationAcctLast4?: string | null;
  beneficiaryNameVisible?: string | null;
  txDatetimeRaw?: string | null;
  receiptAmountUsd?: number | null;
  receiptReference?: string | null;
  tamperWarning?: boolean;
  dualJudge?: VisionDualJudgeVerdict | null;
  blurrySubjectHint?: string | null;
  missingVisualDetail?: string | null;
}

export interface VisionCatalogMatch {
  sku: string;
  name: string;
  brand: string;
  presentation: string;
  priceIva: number;
  matchType: "exact_code" | "equivalence" | "viscosity_brand" | "battery_group" | "vehicle_kit";
  batteryConUsadaUsd?: number | null;
  batterySinUsadaUsd?: number | null;
  inStock: boolean;
}

export interface VisionVehicleMatch {
  make: string;
  model: string;
  year: number | null;
  engine: string | null;
  fuel: "diésel" | "gasolina" | "moto" | "híbrido" | null;
  recommendedKitSku: string | null;
  recommendedKitPriceUsd: number | null;
  recommendedBatterySku: string | null;
  recommendedBatteryConUsadaUsd: number | null;
  recommendedBatterySinUsadaUsd: number | null;
}

export interface AutomotiveVisionAnalysis {
  ok: boolean;
  provider: string;
  category: AutomotiveVisionCategory;
  confidence: number;
  caption: string;
  summary: string;
  extracted: VisionExtractedFields;
  catalogMatches: VisionCatalogMatch[];
  vehicleMatch: VisionVehicleMatch | null;
  outOfStockNotice: string | null;
  routeToPaymentVerification: boolean;
  guidedRetryReply: string | null;
  recommendedReply: string;
  quotedTotalUsd: number | null;
  matchedSkus: string[];
  analyzedAt: string;
  mediaId?: string | null;
}

export interface PersistedMediaAnalysis {
  analyzedAt: string;
  mediaId: string | null;
  category: AutomotiveVisionCategory;
  confidence: number;
  caption: string;
  summary: string;
  extracted: VisionExtractedFields;
  matchedSkus: string[];
  quotedTotalUsd: number | null;
  outOfStockNotice: string | null;
  routeToPaymentVerification: boolean;
}

export interface HighResMediaDownloadResult {
  ok: boolean;
  buffer?: Buffer;
  mimeType?: string;
  bytes?: number;
  error?: string;
}

export interface RawVisionModelPayload {
  category: AutomotiveVisionCategory;
  confidence: number;
  summary: string;
  extracted: VisionExtractedFields;
  provider?: string;
}

export type VisionModelExtractorFn = (params: {
  buffer: Buffer;
  mimeType: string;
  caption?: string;
  filename?: string;
}) => Promise<RawVisionModelPayload | null>;

const VALID_CATEGORIES = new Set<AutomotiveVisionCategory>([
  "LUBRICANT_OR_FLUID",
  "FILTER_OR_PART_CODE",
  "BATTERY_UNDER_HOOD",
  "ECUADOR_ANT_MATRICULA",
  "VEHICLE_OR_DASHBOARD",
  "PAYMENT_RECEIPT",
  "LOW_CLARITY_NEEDS_GUIDED_RETRY",
]);

function normalizeAscii(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function normalizePartCode(raw: string): string {
  return (raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

export function detectImageMimeFromMagicBytes(buffer: Buffer, fallbackMime = "image/jpeg"): string {
  if (buffer.length >= 4 && buffer.subarray(0, 4).toString("ascii") === "%PDF") {
    return "application/pdf";
  }
  if (buffer.length >= 12) {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return "image/png";
    }
    if (
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP"
    ) {
      return "image/webp";
    }
  }
  const low = (fallbackMime || "").toLowerCase();
  if (low.includes("pdf")) return "application/pdf";
  if (low.includes("png")) return "image/png";
  if (low.includes("webp")) return "image/webp";
  return "image/jpeg";
}

function isSupportedVisionMime(mime: string): boolean {
  const m = (mime || "").toLowerCase();
  return (
    m.includes("image/jpeg") ||
    m.includes("image/jpg") ||
    m.includes("image/png") ||
    m.includes("image/webp") ||
    m.includes("application/pdf")
  );
}

/**
 * Descarga binaria íntegra en alta resolución desde Meta Graph API:
 * `GET /{media_id}` -> `GET {url}` con Bearer token (jpeg/png/webp).
 */
export async function downloadMetaWhatsAppMediaHighRes(
  mediaId: string,
  accessToken: string,
  fetchImpl: typeof fetch = fetch
): Promise<HighResMediaDownloadResult> {
  const cleanId = (mediaId || "").trim();
  const cleanToken = (accessToken || "").trim();
  if (!cleanId || !cleanToken) {
    return { ok: false, error: "missing_media_id_or_token" };
  }

  try {
    const metaRes = await fetchImpl(`https://graph.facebook.com/v22.0/${encodeURIComponent(cleanId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!metaRes.ok) {
      return { ok: false, error: `meta_lookup_http_${metaRes.status}` };
    }
    const metaJson = (await metaRes.json()) as {
      url?: string;
      mime_type?: string;
      file_size?: number;
    };
    if (!metaJson.url) {
      return { ok: false, error: "meta_missing_media_url" };
    }
    if (typeof metaJson.file_size === "number" && metaJson.file_size > MAX_VISION_IMAGE_BYTES) {
      return { ok: false, error: `media_too_large_${metaJson.file_size}` };
    }

    const binRes = await fetchImpl(metaJson.url, {
      method: "GET",
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: AbortSignal.timeout(12000),
    });
    if (!binRes.ok) {
      return { ok: false, error: `media_download_http_${binRes.status}` };
    }

    const arrBuf = await binRes.arrayBuffer();
    const buffer = Buffer.from(arrBuf);
    if (buffer.length === 0) {
      return { ok: false, error: "empty_media_buffer" };
    }
    if (buffer.length > MAX_VISION_IMAGE_BYTES) {
      return { ok: false, error: `downloaded_too_large_${buffer.length}` };
    }

    const headerMime = (metaJson.mime_type || binRes.headers.get("content-type") || "image/jpeg")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const mimeType = isSupportedVisionMime(headerMime)
      ? detectImageMimeFromMagicBytes(buffer, headerMime)
      : headerMime;

    return { ok: true, buffer, mimeType, bytes: buffer.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export const STRUCTURED_VISION_PROMPT = `Eres el motor Frontier Vision Automotriz y Auditor Forense de Pagos de LíderPro Pedernales (Ecuador).
Analiza la imagen o PDF en ALTA RESOLUCIÓN (junto con el caption del cliente si existe) y devuelve EXCLUSIVAMENTE un objeto JSON válido sin markdown con esta estructura exacta:
{
  "category": "LUBRICANT_OR_FLUID" | "FILTER_OR_PART_CODE" | "BATTERY_UNDER_HOOD" | "ECUADOR_ANT_MATRICULA" | "VEHICLE_OR_DASHBOARD" | "PAYMENT_RECEIPT" | "LOW_CLARITY_NEEDS_GUIDED_RETRY",
  "confidence": 0.0-1.0,
  "summary": "resumen técnico breve en español (máx 22 palabras)",
  "extracted": {
    "brand": string|null,
    "productName": string|null,
    "viscosity": "5W-30"|"5W-40"|"10W-40"|"15W-40"|"20W-50"|"75W-90"|"80W-90"|"ISO 68"|"G11"|"G12+"|"AG13"|"2T"|string|null,
    "apiNorm": string|null,
    "fuelType": "gasolina"|"diesel"|"moto_2t"|"moto_4t"|"hidraulico"|"refrigerante"|"transmision"|null,
    "presentation": "1L"|"4L"|"5L"|"20L"|string|null,
    "partCodes": string[],
    "batteryGroup": "24"|"27"|"31"|"34"|"42"|"48"|"65"|"N40"|"NS40"|"NS60"|"N100"|"LN2"|"LN3"|string|null,
    "batteryAh": number|null,
    "batteryCca": number|null,
    "batteryPolarity": "I"|"D"|null,
    "terminalType": "STD_SAE"|"THIN_JIS"|"DIN_LN_RECESSED"|"STUD"|null,
    "batteryTechnology": "AGM"|"EFB"|"CALCIUM_HP"|"SHD"|"UNKNOWN",
    "cameraOrientation": "0_DEG_FRONT_LABEL"|"180_DEG_BUMPER_INVERTED"|"TOP_DOWN"|"SIDE_ANGLE"|"UNKNOWN",
    "spatialReasoningNote": string|null,
    "physicalState": "OK"|"SULFATED"|"SWOLLEN"|"LEAKING"|"UNKNOWN",
    "voltageSystem": "12V"|"24V_PAIR",
    "vehicleMake": string|null,
    "vehicleModel": string|null,
    "vehicleYear": number|null,
    "vehicleEngine": string|null,
    "dashboardWarning": string|null,
    "bankName": string|null,
    "bankDestination": string|null,
    "destinationAcctLast4": string|null,
    "beneficiaryNameVisible": string|null,
    "txDatetimeRaw": string|null,
    "receiptAmountUsd": number|null,
    "receiptReference": string|null,
    "tamperWarning": boolean,
    "blurrySubjectHint": string|null,
    "missingVisualDetail": string|null
  }
}

PROTOCOLO OBLIGATORIO DE RAZONAMIENTO ESPACIAL AUTOMOTRIZ (BATERÍAS):
Antes de emitir "batteryPolarity" ("D" = Positivo Derecho, "I" = Positivo Izquierdo), DEBES razonar paso a paso la orientación real de la cámara:
- Paso 1 (Orientación de cámara): Verifica si las letras de la etiqueta frontal y/o los símbolos "+" / "-" están al derecho ("0_DEG_FRONT_LABEL", cámara frente a la etiqueta) o si la foto fue tomada desde el parachoques delantero mirando hacia el motor con la etiqueta invertida/de cabeza ("180_DEG_BUMPER_INVERTED").
- Paso 2 (Regla geométrica estándar BCI/JIS): La polaridad oficial SIEMPRE se define mirando la batería con la etiqueta frontal al derecho y los bornes en el borde MÁS CERCANO al observador (o rotando mentalmente la imagen 180° hasta dejar la etiqueta al derecho y los bornes abajo/al frente).
  * Si la foto está invertida 180° ("180_DEG_BUMPER_INVERTED": texto de cabeza, bornes en el borde superior de la foto): el lado IZQUIERDO de la foto corresponde al lado DERECHO ("D") de la batería al derecho, y el lado DERECHO de la foto corresponde al lado IZQUIERDO ("I")!
  * Ejemplo crítico: Si el texto está de cabeza (180°) y ves el borne positivo "+" rojo en la esquina superior izquierda de la foto, al girar mentalmente 180° queda en la esquina inferior DERECHA -> "batteryPolarity": "D"!
  * Anota tu deducción en "spatialReasoningNote" (ej. "Foto invertida 180° desde parachoques; + rojo arriba-izquierda en foto => + Derecho al frente de etiqueta").
- Paso 3 (Tipo de borne/caja): Distingue "THIN_JIS" (poste delgado/alto asiático NS40/N40/NS60), "STD_SAE" (poste grueso estándar americano/BCI 24/27/34/42/65), "DIN_LN_RECESSED" (caja europea DIN/LN con bornes hundidos a ras de tapa) o "STUD" (bornes de tornillo/tuerca Grupo 31 SHD).
- Paso 4 (Tecnología): Identifica "AGM" o "EFB" (Start-Stop, vehículos modernos/europeos), "SHD" (servicio pesado camiones/diésel 31 SHD / N100) o "CALCIUM_HP" (calcio High Power estándar Ecuador HP / Bosch S4).
- Paso 5 (Código grabado/amperaje): Lee el código exacto de grupo, amperios-hora (Ah) y CCA grabados en la tapa o etiqueta.

REGLAS ESTRICTAS POR CATEGORÍA:
1. PAYMENT_RECEIPT: Captura, foto o PDF de transferencia/depósito bancario (Banco Pichincha, Pacífico, Guayaquil, Produbanco, Deuna, comprobante). Extrae con precisión forense: bankName (banco origen), bankDestination (banco destino), destinationAcctLast4 (últimos 4 dígitos cuenta destino, ej. "0525"), beneficiaryNameVisible (ej. "ADRIAN MOSQUERA"), receiptAmountUsd (número decimal exacto), receiptReference (número de comprobante/documento/operación), txDatetimeRaw (fecha y hora exacta visible) y tamperWarning (true si detectas fuentes inconsistentes, recorte burdo, alineación adulterada o alteración digital).
2. ECUADOR_ANT_MATRICULA: Especie/matrícula vehicular ANT de Ecuador. Extrae marca, modelo, año, cilindraje y combustible.
3. FILTER_OR_PART_CODE: Filtro de aceite/aire/combustible o caja con código estampado (ej. AA-10891, 080AO-2841, 90915-YZZD1, LF16015, PH3593A). Lista TODOS los códigos legibles en partCodes.
4. BATTERY_UNDER_HOOD: Batería bajo capó o etiqueta de batería. Aplica el Protocolo de Razonamiento Espacial completo.
5. LUBRICANT_OR_FLUID: Aceite de motor/transmisión, refrigerante (G11/G12+/AF12+/AG13), hidráulico ISO 68, grasa o aditivo. Extrae marca exacta, viscosidad (15W-40, 10W-40, 5W-30, etc.), norma exacta (API SP/CK-4/CI-4/ACEA E7/JASO FD/MA2), combustible (diesel/gasolina/moto_4t/moto_2t) y presentación (1L/4L/5L/20L).
6. VEHICLE_OR_DASHBOARD: Exterior del vehículo o tablero con testigo encendido.
7. LOW_CLARITY_NEEDS_GUIDED_RETRY: Si está borrosa, oscura o no se lee el código/viscosidad clave, indica blurrySubjectHint y missingVisualDetail. JAMÁS inventes códigos, montos, referencias ni viscosidades no visibles.`;

const DUAL_JUDGE_PAYMENT_PROMPT = `Eres el SEGUNDO JUEZ FORENSE INDEPENDIENTE de Caja de LíderPro Pedernales (Ecuador).
Tu misión es auditar con máximo escepticismo este comprobante de pago (imagen o PDF) para prevenir fraude o errores de lectura.
Cuenta oficial esperada: Banco Pichincha, últimos 4 dígitos "0525", titular "ADRIAN MOSQUERA".
Devuelve EXCLUSIVAMENTE un objeto JSON válido sin markdown:
{
  "category": "PAYMENT_RECEIPT" | "LOW_CLARITY_NEEDS_GUIDED_RETRY",
  "confidence": 0.0-1.0,
  "summary": "veredicto forense breve",
  "extracted": {
    "bankName": string|null,
    "bankDestination": string|null,
    "destinationAcctLast4": string|null,
    "beneficiaryNameVisible": string|null,
    "txDatetimeRaw": string|null,
    "receiptAmountUsd": number|null,
    "receiptReference": string|null,
    "tamperWarning": boolean
  }
}
REGLAS: Lee cada dígito del monto, número de comprobante y los últimos 4 dígitos de la cuenta destino directamente de la imagen/PDF. Marca tamperWarning: true SOLO si observas evidencia concreta de alteración digital (fuentes o tamaños mezclados en el monto/fecha, borrones, parches de fondo o alineación rota); un PDF digital o captura bancaria limpia con tipografía uniforme NO es manipulación (tamperWarning: false). JAMÁS adivines dígitos ilegibles.`;

function parseStructuredVisionJson(rawText: string, provider: string): RawVisionModelPayload | null {
  const trimmed = (rawText || "").trim();
  if (!trimmed) return null;
  const cleaned = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const rawCat = String(parsed.category || "").toUpperCase().trim() as AutomotiveVisionCategory;
    const category: AutomotiveVisionCategory = VALID_CATEGORIES.has(rawCat)
      ? rawCat
      : "LOW_CLARITY_NEEDS_GUIDED_RETRY";
    const confidence = Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.75) || 0.75));
    const summary = String(parsed.summary || "").trim().slice(0, 220);
    const ext = (parsed.extracted && typeof parsed.extracted === "object"
      ? parsed.extracted
      : {}) as Record<string, unknown>;
    const partCodes = Array.isArray(ext.partCodes)
      ? ext.partCodes
          .map((c) => String(c || "").trim())
          .filter((c) => c.length >= 3 && c.length <= 24)
          .slice(0, 8)
      : [];
    const extracted: VisionExtractedFields = {
      brand: ext.brand ? String(ext.brand).trim() : null,
      productName: ext.productName ? String(ext.productName).trim() : null,
      viscosity: ext.viscosity ? String(ext.viscosity).trim().toUpperCase() : null,
      apiNorm: ext.apiNorm ? String(ext.apiNorm).trim() : null,
      fuelType: (ext.fuelType as VisionExtractedFields["fuelType"]) ?? null,
      presentation: ext.presentation ? String(ext.presentation).trim() : null,
      partCodes,
      batteryGroup: ext.batteryGroup ? String(ext.batteryGroup).trim().toUpperCase() : null,
      batteryAh: Number.isFinite(Number(ext.batteryAh)) && Number(ext.batteryAh) > 0 ? Number(ext.batteryAh) : null,
      batteryCca: Number.isFinite(Number(ext.batteryCca)) && Number(ext.batteryCca) > 0 ? Number(ext.batteryCca) : null,
      batteryPolarity: ext.batteryPolarity === "I" || ext.batteryPolarity === "D" ? ext.batteryPolarity : null,
      terminalType:
        ext.terminalType === "STD" ||
        ext.terminalType === "STD_SAE" ||
        ext.terminalType === "THIN_JIS" ||
        ext.terminalType === "DIN_LN_RECESSED" ||
        ext.terminalType === "STUD"
          ? ext.terminalType
          : null,
      batteryTechnology:
        ext.batteryTechnology === "AGM" ||
        ext.batteryTechnology === "EFB" ||
        ext.batteryTechnology === "CALCIUM_HP" ||
        ext.batteryTechnology === "SHD" ||
        ext.batteryTechnology === "UNKNOWN"
          ? ext.batteryTechnology
          : "UNKNOWN",
      cameraOrientation:
        ext.cameraOrientation === "0_DEG_FRONT_LABEL" ||
        ext.cameraOrientation === "180_DEG_BUMPER_INVERTED" ||
        ext.cameraOrientation === "TOP_DOWN" ||
        ext.cameraOrientation === "SIDE_ANGLE" ||
        ext.cameraOrientation === "UNKNOWN"
          ? ext.cameraOrientation
          : "UNKNOWN",
      spatialReasoningNote: ext.spatialReasoningNote ? String(ext.spatialReasoningNote).trim().slice(0, 240) : null,
      physicalState:
        ext.physicalState === "OK" ||
        ext.physicalState === "SULFATED" ||
        ext.physicalState === "SWOLLEN" ||
        ext.physicalState === "LEAKING" ||
        ext.physicalState === "UNKNOWN"
          ? ext.physicalState
          : "UNKNOWN",
      voltageSystem: ext.voltageSystem === "24V_PAIR" ? "24V_PAIR" : "12V",
      vehicleMake: ext.vehicleMake ? String(ext.vehicleMake).trim() : null,
      vehicleModel: ext.vehicleModel ? String(ext.vehicleModel).trim() : null,
      vehicleYear:
        Number.isFinite(Number(ext.vehicleYear)) && Number(ext.vehicleYear) >= 1980 && Number(ext.vehicleYear) <= 2030
          ? Number(ext.vehicleYear)
          : null,
      vehicleEngine: ext.vehicleEngine ? String(ext.vehicleEngine).trim() : null,
      dashboardWarning: ext.dashboardWarning ? String(ext.dashboardWarning).trim() : null,
      bankName: ext.bankName ? String(ext.bankName).trim() : null,
      bankDestination: ext.bankDestination ? String(ext.bankDestination).trim() : null,
      destinationAcctLast4: ext.destinationAcctLast4
        ? String(ext.destinationAcctLast4).replace(/\D/g, "").slice(-4) || null
        : null,
      beneficiaryNameVisible: ext.beneficiaryNameVisible ? String(ext.beneficiaryNameVisible).trim() : null,
      txDatetimeRaw: ext.txDatetimeRaw ? String(ext.txDatetimeRaw).trim() : null,
      receiptAmountUsd:
        Number.isFinite(Number(ext.receiptAmountUsd)) && Number(ext.receiptAmountUsd) > 0
          ? Number(Number(ext.receiptAmountUsd).toFixed(2))
          : null,
      receiptReference: ext.receiptReference ? String(ext.receiptReference).trim() : null,
      tamperWarning: Boolean(ext.tamperWarning),
      blurrySubjectHint: ext.blurrySubjectHint ? String(ext.blurrySubjectHint).trim() : null,
      missingVisualDetail: ext.missingVisualDetail ? String(ext.missingVisualDetail).trim() : null,
    };
    return { category, confidence, summary, extracted, provider };
  } catch {
    return null;
  }
}

function isUsableVisionApiKey(val: string | undefined, requiredPrefix?: string): boolean {
  const clean = (val || "").trim();
  if (!clean || clean.length < 16) return false;
  if (/your_|placeholder|changeme|example/i.test(clean)) return false;
  if (requiredPrefix && !clean.startsWith(requiredPrefix)) return false;
  return true;
}

const gVision = globalThis as unknown as {
  __miloAutoProBreaker?: AutoProCircuitBreakerState;
  __miloOpenRouterProBreaker?: AutoProCircuitBreakerState;
};

function getOrInitAutoProBreaker(): AutoProCircuitBreakerState {
  if (!gVision.__miloAutoProBreaker) {
    gVision.__miloAutoProBreaker = {
      model: (process.env.MILO_VISION_TIER0_MODEL || MILO_VISION_V31_CONFIG.tier0AutoProModel).trim(),
      state: "CLOSED",
      openedAtMs: null,
      nextProbeAtMs: null,
      lastStatus: null,
      lastReason: null,
      consecutiveFailures: 0,
      lastSuccessAtMs: null,
      ttlMs: MILO_VISION_V31_CONFIG.autoProCircuitBreakerTtlMs,
    };
  }
  return gVision.__miloAutoProBreaker;
}

function getOrInitOpenRouterProBreaker(): AutoProCircuitBreakerState {
  if (!gVision.__miloOpenRouterProBreaker) {
    gVision.__miloOpenRouterProBreaker = {
      model: (
        process.env.MILO_VISION_OPENROUTER_PRO_MODEL || MILO_VISION_V31_CONFIG.openrouterTier0ProModel
      ).trim(),
      state: "CLOSED",
      openedAtMs: null,
      nextProbeAtMs: null,
      lastStatus: null,
      lastReason: null,
      consecutiveFailures: 0,
      lastSuccessAtMs: null,
      ttlMs: MILO_VISION_V31_CONFIG.openrouterProCircuitBreakerTtlMs,
    };
  }
  return gVision.__miloOpenRouterProBreaker;
}

export function resetOpenRouterProCircuitBreakerForTests(): AutoProCircuitBreakerState {
  gVision.__miloOpenRouterProBreaker = undefined;
  return getOrInitOpenRouterProBreaker();
}

export function resetAutoProCircuitBreakerForTests(): AutoProCircuitBreakerState {
  gVision.__miloAutoProBreaker = undefined;
  gVision.__miloOpenRouterProBreaker = undefined;
  return getOrInitAutoProBreaker();
}

export function isAutoProCircuitOpen(nowMs: number = Date.now()): boolean {
  const b = getOrInitAutoProBreaker();
  if (b.state !== "OPEN" || b.nextProbeAtMs === null) return false;
  if (nowMs >= b.nextProbeAtMs) {
    // TTL de 15 min vencido -> permite re-sondeo automático a gemini-3.1-pro-preview
    return false;
  }
  return true;
}

export function isOpenRouterProCircuitOpen(nowMs: number = Date.now()): boolean {
  const b = getOrInitOpenRouterProBreaker();
  if (b.state !== "OPEN" || b.nextProbeAtMs === null) return false;
  if (nowMs >= b.nextProbeAtMs) {
    return false;
  }
  return true;
}

export function recordAutoProCircuitOutcome(params: {
  ok: boolean;
  httpStatus?: number | null;
  reason?: string | null;
  nowMs?: number;
}): AutoProCircuitBreakerState {
  const nowMs = params.nowMs ?? Date.now();
  const b = getOrInitAutoProBreaker();
  if (params.ok) {
    b.state = "CLOSED";
    b.openedAtMs = null;
    b.nextProbeAtMs = null;
    b.lastStatus = params.httpStatus ?? 200;
    b.lastReason = null;
    b.consecutiveFailures = 0;
    b.lastSuccessAtMs = nowMs;
    return { ...b };
  }
  if (params.httpStatus === 429 || params.httpStatus === 403) {
    b.state = "OPEN";
    b.openedAtMs = nowMs;
    b.nextProbeAtMs = nowMs + b.ttlMs;
    b.lastStatus = params.httpStatus;
    b.lastReason = params.reason || `http_${params.httpStatus}`;
    b.consecutiveFailures += 1;
  }
  return { ...b };
}

export function recordOpenRouterProCircuitOutcome(params: {
  ok: boolean;
  httpStatus?: number | null;
  reason?: string | null;
  nowMs?: number;
}): AutoProCircuitBreakerState {
  const nowMs = params.nowMs ?? Date.now();
  const b = getOrInitOpenRouterProBreaker();
  if (params.ok) {
    b.state = "CLOSED";
    b.openedAtMs = null;
    b.nextProbeAtMs = null;
    b.lastStatus = params.httpStatus ?? 200;
    b.lastReason = null;
    b.consecutiveFailures = 0;
    b.lastSuccessAtMs = nowMs;
    return { ...b };
  }
  if (params.httpStatus === 429 || params.httpStatus === 402 || params.httpStatus === 403) {
    b.state = "OPEN";
    b.openedAtMs = nowMs;
    b.nextProbeAtMs = nowMs + b.ttlMs;
    b.lastStatus = params.httpStatus;
    b.lastReason = params.reason || `http_${params.httpStatus}`;
    b.consecutiveFailures += 1;
  }
  return { ...b };
}

export function getAutoProCircuitBreakerSnapshot(nowMs: number = Date.now()) {
  const b = getOrInitAutoProBreaker();
  const openNow = isAutoProCircuitOpen(nowMs);
  const remainingCooldownSec =
    openNow && b.nextProbeAtMs !== null ? Math.max(0, Math.ceil((b.nextProbeAtMs - nowMs) / 1000)) : 0;
  return {
    model: b.model,
    state: openNow ? ("OPEN" as const) : b.state === "OPEN" ? ("HALF_OPEN_PROBE_READY" as const) : ("CLOSED" as const),
    ttlMs: b.ttlMs,
    remainingCooldownSec,
    lastStatus: b.lastStatus,
    lastReason: b.lastReason,
    consecutiveFailures: b.consecutiveFailures,
    lastSuccessAtIso: b.lastSuccessAtMs ? new Date(b.lastSuccessAtMs).toISOString() : null,
    nextProbeAtIso: b.nextProbeAtMs ? new Date(b.nextProbeAtMs).toISOString() : null,
  };
}

export function getOpenRouterProCircuitBreakerSnapshot(nowMs: number = Date.now()) {
  const b = getOrInitOpenRouterProBreaker();
  const openNow = isOpenRouterProCircuitOpen(nowMs);
  const remainingCooldownSec =
    openNow && b.nextProbeAtMs !== null ? Math.max(0, Math.ceil((b.nextProbeAtMs - nowMs) / 1000)) : 0;
  return {
    model: b.model,
    state: openNow ? ("OPEN" as const) : b.state === "OPEN" ? ("HALF_OPEN_PROBE_READY" as const) : ("CLOSED" as const),
    ttlMs: b.ttlMs,
    remainingCooldownSec,
    lastStatus: b.lastStatus,
    lastReason: b.lastReason,
    consecutiveFailures: b.consecutiveFailures,
    lastSuccessAtIso: b.lastSuccessAtMs ? new Date(b.lastSuccessAtMs).toISOString() : null,
    nextProbeAtIso: b.nextProbeAtMs ? new Date(b.nextProbeAtMs).toISOString() : null,
  };
}

export function resolveOrderedOpenRouterVisionModels(
  nowMs: number = Date.now(),
  options?: { preferGoogleFirst?: boolean }
): string[] {
  const proModel = (
    process.env.MILO_VISION_OPENROUTER_PRO_MODEL || MILO_VISION_V31_CONFIG.openrouterTier0ProModel
  ).trim();
  const claudeModel = (
    process.env.MILO_VISION_OPENROUTER_CLAUDE_MODEL || MILO_VISION_V31_CONFIG.openrouterCrossFamilyModel
  ).trim();
  const flashModel = (
    process.env.MILO_VISION_OPENROUTER_FLASH_MODEL || MILO_VISION_V31_CONFIG.openrouterFastFallbackModel
  ).trim();
  const openaiModel = (
    process.env.MILO_VISION_OPENROUTER_OPENAI_MODEL || MILO_VISION_V31_CONFIG.openrouterOpenAiModel
  ).trim();

  const proOpen = isOpenRouterProCircuitOpen(nowMs);
  const rawList = options?.preferGoogleFirst
    ? proOpen
      ? [flashModel, claudeModel, openaiModel]
      : [proModel, flashModel, claudeModel, openaiModel]
    : proOpen
    ? [claudeModel, flashModel, openaiModel]
    : [proModel, claudeModel, flashModel, openaiModel];

  return Array.from(
    new Set(rawList.filter((m) => Boolean(m) && !/(?:^|[-/])mini(?:$|[-/])|nemotron|flash-lite/i.test(m)))
  );
}

export function resolveOrderedGeminiVisionModels(nowMs: number = Date.now()): string[] {
  const explicitOverride = (process.env.MILO_VISION_PRIMARY_MODEL || "").trim();
  const tier0Model = (process.env.MILO_VISION_TIER0_MODEL || MILO_VISION_V31_CONFIG.tier0AutoProModel).trim();
  const flashPrimary = explicitOverride || MILO_VISION_V31_CONFIG.defaultPrimaryModel;
  const fallbackModel = (
    process.env.MILO_VISION_FALLBACK_MODEL || MILO_VISION_V31_CONFIG.defaultFallbackModel
  ).trim();

  if (explicitOverride && explicitOverride !== tier0Model) {
    return Array.from(new Set([explicitOverride, fallbackModel]));
  }
  const list = isAutoProCircuitOpen(nowMs)
    ? [flashPrimary, fallbackModel]
    : [tier0Model, flashPrimary, fallbackModel];
  return Array.from(new Set(list.filter(Boolean)));
}

export function isLikelyPaymentReceiptInput(params: {
  mimeType?: string;
  caption?: string;
  filename?: string;
  hasPendingPaymentOrder?: boolean;
}): boolean {
  if (params.hasPendingPaymentOrder) return true;
  if ((params.mimeType || "").toLowerCase().includes("pdf")) return true;
  const cue = normalizeAscii(`${params.caption || ""} ${params.filename || ""}`);
  return /\b(comprobante|transferencia|deposito|pichincha|pacifico|guayaquil|produbanco|deuna|baucher|voucher|ya\s+pague|ya\s+transferi|recibo\s+de\s+pago)\b/i.test(
    cue
  );
}

export function getMiloVisionRuntimeConfig(nowMs: number = Date.now()) {
  const openrouterConfigured = isUsableVisionApiKey(process.env.OPENROUTER_API_KEY, "sk-or-");
  const geminiConfigured = isUsableVisionApiKey(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const anthropicConfigured = isUsableVisionApiKey(process.env.ANTHROPIC_API_KEY, "sk-ant-");
  const openaiConfigured = isUsableVisionApiKey(process.env.OPENAI_API_KEY, "sk-");

  const preferOpenRouter =
    openrouterConfigured &&
    (process.env.MILO_VISION_PREFER_OPENROUTER || "").trim().toLowerCase() !== "false";

  const openrouterProModel = (
    process.env.MILO_VISION_OPENROUTER_PRO_MODEL || MILO_VISION_V31_CONFIG.openrouterTier0ProModel
  ).trim();
  const openrouterClaudeModel = (
    process.env.MILO_VISION_OPENROUTER_CLAUDE_MODEL || MILO_VISION_V31_CONFIG.openrouterCrossFamilyModel
  ).trim();
  const openrouterFlashModel = (
    process.env.MILO_VISION_OPENROUTER_FLASH_MODEL || MILO_VISION_V31_CONFIG.openrouterFastFallbackModel
  ).trim();
  const openrouterOpenAiModel = (
    process.env.MILO_VISION_OPENROUTER_OPENAI_MODEL || MILO_VISION_V31_CONFIG.openrouterOpenAiModel
  ).trim();

  const tier0AutoProModel = (
    process.env.MILO_VISION_TIER0_MODEL || MILO_VISION_V31_CONFIG.tier0AutoProModel
  ).trim();
  const primaryModel = (
    process.env.MILO_VISION_PRIMARY_MODEL || MILO_VISION_V31_CONFIG.defaultPrimaryModel
  ).trim();
  const fallbackModel = (
    process.env.MILO_VISION_FALLBACK_MODEL || MILO_VISION_V31_CONFIG.defaultFallbackModel
  ).trim();
  const anthropicModel = (
    process.env.MILO_VISION_ANTHROPIC_MODEL || MILO_VISION_V31_CONFIG.defaultAnthropicModel
  ).trim();
  const openaiModelRaw = (
    process.env.MILO_VISION_OPENAI_MODEL || MILO_VISION_V31_CONFIG.defaultOpenAiModel
  ).trim();
  const openaiModel = /mini/i.test(openaiModelRaw) ? MILO_VISION_V31_CONFIG.defaultOpenAiModel : openaiModelRaw;

  const autoProCircuitBreaker = getAutoProCircuitBreakerSnapshot(nowMs);
  const openrouterProCircuitBreaker = getOpenRouterProCircuitBreakerSnapshot(nowMs);
  const openrouterCascade = resolveOrderedOpenRouterVisionModels(nowMs);

  const effectiveActivePrimaryModel = preferOpenRouter
    ? `openrouter:${openrouterCascade[0] || openrouterProModel}`
    : autoProCircuitBreaker.state === "OPEN"
    ? openrouterConfigured
      ? `openrouter:${openrouterCascade[0] || openrouterProModel}`
      : primaryModel
    : tier0AutoProModel;

  const secondaryJudgeProvider = openrouterConfigured
    ? `openrouter:${openrouterClaudeModel}`
    : anthropicConfigured
    ? `anthropic:${anthropicModel}`
    : openaiConfigured
    ? `openai:${openaiModel}`
    : geminiConfigured
    ? `gemini:${fallbackModel}`
    : "none";

  const primaryFamily = getVisionModelFamily(effectiveActivePrimaryModel);
  const secondaryFamily = getVisionModelFamily(secondaryJudgeProvider);
  const dualJudgeCrossFamilyIndependent =
    primaryFamily !== "other" && secondaryFamily !== "other" && primaryFamily !== secondaryFamily;

  return {
    version: MILO_VISION_V31_CONFIG.version,
    quotaShieldActive: preferOpenRouter,
    quotaShieldProvider: preferOpenRouter ? ("openrouter" as const) : ("none" as const),
    tier0AutoProModel,
    effectiveActivePrimaryModel,
    primaryModel,
    fallbackModel,
    openrouterProModel,
    openrouterClaudeModel,
    openrouterFlashModel,
    openrouterOpenAiModel,
    openrouterCascade,
    anthropicModel,
    openaiModel,
    mediaResolution: MILO_VISION_V31_CONFIG.mediaResolution,
    thinkingBudgetStandard: MILO_VISION_V31_CONFIG.thinkingBudgetStandard,
    thinkingBudgetComplex: MILO_VISION_V31_CONFIG.thinkingBudgetComplex,
    dualJudgeAmountThresholdUsd: MILO_VISION_V31_CONFIG.dualJudgeAmountThresholdUsd,
    dualJudgeConfidenceFloor: MILO_VISION_V31_CONFIG.dualJudgeConfidenceFloor,
    dualJudgeExecutionMode: MILO_VISION_V31_CONFIG.dualJudgeExecutionMode,
    dualJudgeCrossFamilyIndependent,
    secondaryJudgeProvider,
    autoProCircuitBreaker,
    openrouterProCircuitBreaker,
    retiredModelsRemoved: [...MILO_VISION_V31_CONFIG.retiredModelsRemoved],
    providersConfigured: {
      openrouter: openrouterConfigured,
      gemini: geminiConfigured,
      anthropic: anthropicConfigured,
      openai: openaiConfigured,
    },
  };
}

export function resolveVisionThinkingBudget(params: {
  mimeType?: string;
  caption?: string;
  filename?: string;
  hasPendingPaymentOrder?: boolean;
  isComplexRetry?: boolean;
}): number {
  if (params.isComplexRetry || params.hasPendingPaymentOrder) {
    return MILO_VISION_V31_CONFIG.thinkingBudgetComplex;
  }
  const lowMime = (params.mimeType || "").toLowerCase();
  const cueText = normalizeAscii(`${params.caption || ""} ${params.filename || ""}`);
  if (
    lowMime.includes("pdf") ||
    /\b(comprobante|transferencia|deposito|pichincha|pacifico|guayaquil|produbanco|deuna|baucher|voucher|pago|recibo|invertid|borros|etiqueta)\b/i.test(
      cueText
    )
  ) {
    return MILO_VISION_V31_CONFIG.thinkingBudgetComplex;
  }
  return MILO_VISION_V31_CONFIG.thinkingBudgetStandard;
}

export function shouldTriggerPaymentDualJudge(payload: RawVisionModelPayload): {
  trigger: boolean;
  reason: string | null;
} {
  if (payload.category !== "PAYMENT_RECEIPT") {
    return { trigger: false, reason: null };
  }
  const amt = payload.extracted?.receiptAmountUsd ?? 0;
  if (amt > MILO_VISION_V31_CONFIG.dualJudgeAmountThresholdUsd) {
    return { trigger: true, reason: `high_value_gt_${MILO_VISION_V31_CONFIG.dualJudgeAmountThresholdUsd}_usd` };
  }
  if ((payload.confidence ?? 0) < MILO_VISION_V31_CONFIG.dualJudgeConfidenceFloor) {
    return { trigger: true, reason: `low_confidence_lt_${MILO_VISION_V31_CONFIG.dualJudgeConfidenceFloor}` };
  }
  if (payload.extracted?.tamperWarning === true) {
    return { trigger: true, reason: "tamper_warning_flagged" };
  }
  return { trigger: false, reason: null };
}

export function reconcilePaymentDualJudge(params: {
  primary: RawVisionModelPayload;
  secondary: RawVisionModelPayload | null;
  triggerReason: string;
  executionMode?: "parallel_promise_all" | "sequential_fallback";
  elapsedMs?: number | null;
}): RawVisionModelPayload {
  const { primary, secondary, triggerReason } = params;
  const executionMode = params.executionMode || "parallel_promise_all";
  const primaryProvider = primary.provider || "openrouter:google/gemini-3.1-pro-preview";
  const primaryFamily = getVisionModelFamily(primaryProvider);
  if (!secondary) {
    return {
      ...primary,
      extracted: {
        ...primary.extracted,
        dualJudge: {
          triggered: true,
          triggerReason,
          executionMode,
          primaryProvider,
          secondaryProvider: null,
          primaryFamily,
          secondaryFamily: null,
          crossFamilyIndependent: false,
          elapsedMs: params.elapsedMs ?? null,
          agreed: false,
          discrepancies: ["secondary_judge_unavailable"],
        },
      },
    };
  }

  const discrepancies: string[] = [];
  const pExt = primary.extracted || {};
  const sExt = secondary.extracted || {};

  if (
    typeof pExt.receiptAmountUsd === "number" &&
    typeof sExt.receiptAmountUsd === "number" &&
    Math.abs(pExt.receiptAmountUsd - sExt.receiptAmountUsd) > 0.05
  ) {
    discrepancies.push(
      `amount_mismatch:${pExt.receiptAmountUsd.toFixed(2)}_vs_${sExt.receiptAmountUsd.toFixed(2)}`
    );
  }
  if (
    pExt.destinationAcctLast4 &&
    sExt.destinationAcctLast4 &&
    pExt.destinationAcctLast4 !== sExt.destinationAcctLast4
  ) {
    discrepancies.push(`acct_last4_mismatch:${pExt.destinationAcctLast4}_vs_${sExt.destinationAcctLast4}`);
  }
  const pRefNorm = normalizePartCode(pExt.receiptReference || "");
  const sRefNorm = normalizePartCode(sExt.receiptReference || "");
  if (pRefNorm.length >= 4 && sRefNorm.length >= 4 && pRefNorm !== sRefNorm) {
    discrepancies.push(`ref_mismatch:${pExt.receiptReference}_vs_${sExt.receiptReference}`);
  }
  if (sExt.tamperWarning && !pExt.tamperWarning) {
    discrepancies.push("secondary_judge_tamper_warning");
  }

  const agreed = discrepancies.length === 0;
  const secondaryProvider = secondary.provider || "secondary_judge";
  const secondaryFamily = getVisionModelFamily(secondaryProvider);
  const crossFamilyIndependent =
    primaryFamily !== "other" && secondaryFamily !== "other" && primaryFamily !== secondaryFamily;
  const mergedExtracted: VisionExtractedFields = {
    ...pExt,
    bankName: pExt.bankName || sExt.bankName || null,
    bankDestination: pExt.bankDestination || sExt.bankDestination || null,
    destinationAcctLast4: pExt.destinationAcctLast4 || sExt.destinationAcctLast4 || null,
    beneficiaryNameVisible: pExt.beneficiaryNameVisible || sExt.beneficiaryNameVisible || null,
    txDatetimeRaw: pExt.txDatetimeRaw || sExt.txDatetimeRaw || null,
    receiptAmountUsd: pExt.receiptAmountUsd ?? sExt.receiptAmountUsd ?? null,
    receiptReference: pExt.receiptReference || sExt.receiptReference || null,
    tamperWarning: Boolean(pExt.tamperWarning || sExt.tamperWarning || !agreed),
    dualJudge: {
      triggered: true,
      triggerReason,
      executionMode,
      primaryProvider,
      secondaryProvider,
      primaryFamily,
      secondaryFamily,
      crossFamilyIndependent,
      elapsedMs: params.elapsedMs ?? null,
      agreed,
      discrepancies,
      secondaryAmountUsd: sExt.receiptAmountUsd ?? null,
      secondaryAcctLast4: sExt.destinationAcctLast4 ?? null,
      secondaryReference: sExt.receiptReference ?? null,
      secondaryConfidence: secondary.confidence ?? null,
    },
  };

  return {
    ...primary,
    confidence: agreed
      ? Math.max(primary.confidence, Math.min(0.99, (primary.confidence + secondary.confidence) / 2))
      : Math.min(primary.confidence, 0.72),
    extracted: mergedExtracted,
  };
}

function decodePdfLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === "n") {
        out += "\n";
        i++;
      } else if (next === "r") {
        out += "\r";
        i++;
      } else if (next === "t") {
        out += "\t";
        i++;
      } else if (next === "(" || next === ")" || next === "\\") {
        out += next;
        i++;
      } else if (/[0-7]/.test(next)) {
        const oct = raw.slice(i + 1, i + 4).match(/^[0-7]{1,3}/)?.[0] || "";
        if (oct) {
          out += String.fromCharCode(parseInt(oct, 8));
          i += oct.length;
        }
      } else {
        i++;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function decodePdfHexString(hexRaw: string): string {
  const clean = hexRaw.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length < 2) return "";
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  const bytes = Buffer.from(padded, "hex");
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let utf16 = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code >= 32 || code === 10 || code === 9) utf16 += String.fromCharCode(code);
    }
    return utf16;
  }
  return bytes.toString("latin1");
}

function extractTextOperatorsFromPdfStream(streamText: string): string[] {
  const chunks: string[] = [];
  // Parenthesized strings followed by Tj / ' / "
  const litRe = /\(((?:\\.|[^\\()])*)\)\s*(?:Tj|'|")/g;
  let m: RegExpExecArray | null;
  while ((m = litRe.exec(streamText)) !== null) {
    const decoded = decodePdfLiteralString(m[1]).trim();
    if (decoded) chunks.push(decoded);
  }
  // TJ arrays: [(TEXT) -20 (MORE)] TJ
  const tjArrRe = /\[([^\]]{1,4000})\]\s*TJ/g;
  while ((m = tjArrRe.exec(streamText)) !== null) {
    const inner = m[1];
    let joined = "";
    const partRe = /\(((?:\\.|[^\\()])*)\)|<([0-9a-fA-F\s]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = partRe.exec(inner)) !== null) {
      if (p[1] !== undefined) joined += decodePdfLiteralString(p[1]);
      else if (p[2] !== undefined) joined += decodePdfHexString(p[2]);
    }
    if (joined.trim()) chunks.push(joined.trim());
  }
  // Hex strings followed by Tj
  const hexRe = /<([0-9a-fA-F\s]{4,2000})>\s*Tj/g;
  while ((m = hexRe.exec(streamText)) !== null) {
    const decoded = decodePdfHexString(m[1]).trim();
    if (decoded) chunks.push(decoded);
  }
  return chunks;
}

/**
 * Extractor puro Node.js (0 dependencias nativas, 100% Vercel Serverless) para comprobantes PDF:
 * 1) Detecta imagen JPEG raster embebida de alta resolución (capturas/escaneos guardados como PDF).
 * 2) Extrae texto estructurado de streams PDF (sin compresión o FlateDecode vía `node:zlib`),
 *    permitiendo auditoría Frontier Pro + Doble Juez Cross-Family vía OpenRouter sin bloqueo HTTP 402.
 */
export function extractPdfVisualAndTextFallback(buffer: Buffer): {
  embeddedJpegBase64: string | null;
  extractedText: string;
} {
  if (!buffer || buffer.length < 16) {
    return { embeddedJpegBase64: null, extractedText: "" };
  }

  // 1. Buscar la imagen JPEG embebida más grande dentro del PDF (>= 2 KB)
  let bestJpeg: Buffer | null = null;
  let searchPos = 0;
  while (searchPos < buffer.length - 4) {
    const soi = buffer.indexOf(Buffer.from([0xff, 0xd8, 0xff]), searchPos);
    if (soi < 0) break;
    const eoi = buffer.indexOf(Buffer.from([0xff, 0xd9]), soi + 4);
    if (eoi < 0) break;
    const len = eoi + 2 - soi;
    if (len >= 2048 && len <= 8 * 1024 * 1024) {
      if (!bestJpeg || len > bestJpeg.length) {
        bestJpeg = buffer.subarray(soi, eoi + 2);
      }
    }
    searchPos = eoi + 2;
  }

  // 2. Extraer streams de texto PDF (raw o FlateDecode)
  const textFragments: string[] = [];
  const streamToken = Buffer.from("stream");
  const endStreamToken = Buffer.from("endstream");
  let offset = 0;
  let streamsInspected = 0;

  while (offset < buffer.length && streamsInspected < 80) {
    const sIdx = buffer.indexOf(streamToken, offset);
    if (sIdx < 0) break;
    // Asegurar que "stream" no sea parte de "endstream"
    if (sIdx >= 3 && buffer.subarray(sIdx - 3, sIdx).toString("ascii") === "end") {
      offset = sIdx + 6;
      continue;
    }
    let dataStart = sIdx + 6;
    if (buffer[dataStart] === 0x0d && buffer[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buffer[dataStart] === 0x0a || buffer[dataStart] === 0x0d) dataStart += 1;
    else {
      offset = sIdx + 6;
      continue;
    }

    const eIdx = buffer.indexOf(endStreamToken, dataStart);
    if (eIdx < 0) break;
    streamsInspected += 1;
    offset = eIdx + 9;

    let dataEnd = eIdx;
    while (dataEnd > dataStart && (buffer[dataEnd - 1] === 0x0a || buffer[dataEnd - 1] === 0x0d)) {
      dataEnd--;
    }
    if (dataEnd <= dataStart || dataEnd - dataStart > 4 * 1024 * 1024) continue;

    const rawSlice = buffer.subarray(dataStart, dataEnd);
    // Ignorar streams binarios JPEG directamente
    if (rawSlice.length >= 3 && rawSlice[0] === 0xff && rawSlice[1] === 0xd8 && rawSlice[2] === 0xff) {
      continue;
    }

    let decodedBuf: Buffer = rawSlice;
    const looksZlib =
      rawSlice.length >= 2 &&
      rawSlice[0] === 0x78 &&
      (rawSlice[1] === 0x01 || rawSlice[1] === 0x5e || rawSlice[1] === 0x9c || rawSlice[1] === 0xda);
    if (looksZlib) {
      try {
        decodedBuf = zlib.inflateSync(rawSlice);
      } catch (inflateErr) {
        console.warn("[MiloVision] pdf_stream_inflate_skipped", {
          streamIndex: streamsInspected,
          error: inflateErr instanceof Error ? inflateErr.message : String(inflateErr),
        });
        continue;
      }
    }

    const asText = decodedBuf.toString("latin1");
    if (asText.includes("Tj") || asText.includes("TJ") || asText.includes("BT")) {
      const extracted = extractTextOperatorsFromPdfStream(asText);
      if (extracted.length > 0) textFragments.push(...extracted);
    }
  }

  const cleanedText = textFragments
    .join(" \n ")
    .replace(/[^\x20-\x7E\xA0-\xFF\n\t]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);

  return {
    embeddedJpegBase64: bestJpeg ? bestJpeg.toString("base64") : null,
    extractedText: cleanedText,
  };
}

async function callOpenRouterVisionExtractorDetailed(params: {
  apiKey: string;
  model: string;
  buffer: Buffer;
  base64: string;
  mimeType: string;
  caption?: string;
  filename?: string;
  systemPrompt?: string;
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<{ payload: RawVisionModelPayload | null; httpStatus: number | null; errorReason: string | null }> {
  const baseUrl = (process.env.OPENROUTER_BASE_URL || MILO_VISION_V31_CONFIG.openrouterBaseUrl)
    .trim()
    .replace(/\/+$/, "");
  const basePrompt = params.systemPrompt || STRUCTURED_VISION_PROMPT;
  const promptText = params.caption?.trim()
    ? `${basePrompt}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : basePrompt;

  const isPdf = params.mimeType === "application/pdf";
  const contentBlocks: Array<Record<string, unknown>> = [];
  let useNativePdfPlugin = false;

  if (isPdf) {
    const pdfFallback = extractPdfVisualAndTextFallback(params.buffer);
    if (pdfFallback.embeddedJpegBase64 || pdfFallback.extractedText.length >= 20) {
      const pdfPrompt = pdfFallback.extractedText
        ? `${promptText}\n\n[CONTENIDO TEXTUAL EXTRAÍDO DE COMPROBANTE PDF (${params.filename || "comprobante.pdf"})]:\n${pdfFallback.extractedText}`
        : `${promptText}\n\n[IMAGEN DE PÁGINA EXTRAÍDA DE PDF (${params.filename || "comprobante.pdf"})]`;
      contentBlocks.push({ type: "text", text: pdfPrompt });
      if (pdfFallback.embeddedJpegBase64) {
        contentBlocks.push({
          type: "image_url",
          image_url: {
            url: `data:image/jpeg;base64,${pdfFallback.embeddedJpegBase64}`,
            detail: "high",
          },
        });
      }
    } else {
      useNativePdfPlugin = true;
      contentBlocks.push({ type: "text", text: promptText });
      contentBlocks.push({
        type: "file",
        file: {
          filename: params.filename || "comprobante.pdf",
          file_data: `data:application/pdf;base64,${params.base64}`,
        },
      });
    }
  } else {
    contentBlocks.push({ type: "text", text: promptText });
    contentBlocks.push({
      type: "image_url",
      image_url: {
        url: `data:${params.mimeType};base64,${params.base64}`,
        detail: "high",
      },
    });
  }

  const isProThinkingModel = /gemini-3\.1-pro|gemini-2\.5-pro/i.test(params.model);
  const initialMaxTokens = params.maxTokens ?? (isProThinkingModel ? 850 : 650);

  const sendOpenRouterRequest = async (maxTokensToUse: number) => {
    const reqBody: Record<string, unknown> = {
      model: params.model,
      temperature: 0,
      max_tokens: maxTokensToUse,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: contentBlocks }],
    };
    if (isProThinkingModel) {
      reqBody.reasoning = { effort: "low" };
    }
    if (useNativePdfPlugin) {
      reqBody.plugins = [{ id: "file-parser", pdf: { engine: "native" } }];
    }
    return fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.apiKey}`,
        "HTTP-Referer": "https://www.liderpropedernales.com",
        "X-Title": "LiderPro Milo Vision V3.3",
      },
      body: JSON.stringify(reqBody),
      signal: AbortSignal.timeout(params.timeoutMs ?? 14000),
    });
  };

  try {
    let res = await sendOpenRouterRequest(initialMaxTokens);
    // Si OpenRouter reporta 402 por pre-reserva de max_tokens con saldo acotado, reintentar 1 vez con 450 tokens
    if (res.status === 402 && !useNativePdfPlugin && initialMaxTokens > 450) {
      res = await sendOpenRouterRequest(450);
    }

    if (!res.ok) {
      console.warn("[MiloVision] openrouter_http_error", {
        model: params.model,
        status: res.status,
        isPdf,
        useNativePdfPlugin,
      });
      return { payload: null, httpStatus: res.status, errorReason: `http_${res.status}` };
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: {
          content?: string | Array<{ type?: string; text?: string }>;
        };
      }>;
    };
    const rawContent = data.choices?.[0]?.message?.content;
    const text =
      typeof rawContent === "string"
        ? rawContent
        : Array.isArray(rawContent)
        ? rawContent
            .filter((part) => typeof part?.text === "string")
            .map((part) => part.text || "")
            .join("")
        : "";
    const parsed = parseStructuredVisionJson(text, `openrouter:${params.model}`);
    return {
      payload: parsed,
      httpStatus: res.status,
      errorReason: parsed ? null : "invalid_json_output",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[MiloVision] openrouter_call_exception", { model: params.model, error: msg });
    return { payload: null, httpStatus: null, errorReason: msg };
  }
}

async function callGeminiVisionExtractorDetailed(params: {
  apiKey: string;
  model: string;
  base64: string;
  mimeType: string;
  caption?: string;
  thinkingBudget: number;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<{ payload: RawVisionModelPayload | null; httpStatus: number | null; errorReason: string | null }> {
  const basePrompt = params.systemPrompt || STRUCTURED_VISION_PROMPT;
  const promptText = params.caption?.trim()
    ? `${basePrompt}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : basePrompt;

  const safeBudget = Math.max(
    MILO_VISION_V31_CONFIG.thinkingBudgetStandard,
    Math.min(MILO_VISION_V31_CONFIG.thinkingBudgetComplex, Math.floor(params.thinkingBudget))
  );

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: promptText },
                { inline_data: { mime_type: params.mimeType, data: params.base64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: Math.max(2048, safeBudget + 1024),
            responseMimeType: "application/json",
            mediaResolution: MILO_VISION_V31_CONFIG.mediaResolution,
            thinkingConfig: { thinkingBudget: safeBudget },
          },
        }),
        signal: AbortSignal.timeout(params.timeoutMs ?? 16000),
      }
    );
    if (!res.ok) {
      console.warn("[MiloVision] gemini_http_error", {
        model: params.model,
        status: res.status,
        thinkingBudget: safeBudget,
      });
      return { payload: null, httpStatus: res.status, errorReason: `http_${res.status}` };
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const text = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text || "")
      .join("");
    const parsed = parseStructuredVisionJson(text, `gemini:${params.model}`);
    return {
      payload: parsed,
      httpStatus: res.status,
      errorReason: parsed ? null : "invalid_json_output",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn("[MiloVision] gemini_call_exception", { model: params.model, error: msg });
    return { payload: null, httpStatus: null, errorReason: msg };
  }
}

async function callGeminiVisionExtractor(params: {
  apiKey: string;
  model: string;
  base64: string;
  mimeType: string;
  caption?: string;
  thinkingBudget: number;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<RawVisionModelPayload | null> {
  const out = await callGeminiVisionExtractorDetailed(params);
  return out.payload;
}

async function callAnthropicVisionExtractor(params: {
  apiKey: string;
  model: string;
  base64: string;
  mimeType: string;
  caption?: string;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<RawVisionModelPayload | null> {
  const basePrompt = params.systemPrompt || STRUCTURED_VISION_PROMPT;
  const promptText = params.caption?.trim()
    ? `${basePrompt}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : basePrompt;

  const isPdf = params.mimeType === "application/pdf";
  const mediaBlock = isPdf
    ? {
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: params.base64 },
      }
    : {
        type: "image",
        source: { type: "base64", media_type: params.mimeType, data: params.base64 },
      };

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": params.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: params.model,
      max_tokens: 1024,
      temperature: 0,
      messages: [
        {
          role: "user",
          content: [mediaBlock, { type: "text", text: promptText }],
        },
      ],
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 15000),
  });
  if (!res.ok) {
    console.warn("[MiloVision] anthropic_http_error", { model: params.model, status: res.status });
    return null;
  }
  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (data.content || [])
    .filter((b) => b.type === "text" && typeof b.text === "string")
    .map((b) => b.text || "")
    .join("");
  return parseStructuredVisionJson(text, `anthropic:${params.model}`);
}

async function callOpenAiFlagshipVisionExtractor(params: {
  apiKey: string;
  model: string;
  base64: string;
  mimeType: string;
  caption?: string;
  systemPrompt?: string;
  timeoutMs?: number;
}): Promise<RawVisionModelPayload | null> {
  if (params.mimeType === "application/pdf") return null;
  const basePrompt = params.systemPrompt || STRUCTURED_VISION_PROMPT;
  const promptText = params.caption?.trim()
    ? `${basePrompt}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : basePrompt;
  const dataUrl = `data:${params.mimeType};base64,${params.base64}`;
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0,
      max_tokens: 900,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: promptText },
            {
              type: "image_url",
              image_url: { url: dataUrl, detail: "high" },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(params.timeoutMs ?? 15000),
  });
  if (!res.ok) {
    console.warn("[MiloVision] openai_flagship_http_error", { model: params.model, status: res.status });
    return null;
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || "";
  return parseStructuredVisionJson(text, `openai:${params.model}`);
}

async function runPaymentDualJudgeExtractor(params: {
  primaryProvider: string;
  buffer: Buffer;
  base64: string;
  mimeType: string;
  caption?: string;
  filename?: string;
}): Promise<RawVisionModelPayload | null> {
  const cfg = getMiloVisionRuntimeConfig();
  const primaryFamily = getVisionModelFamily(params.primaryProvider);

  // 1. V3.3 Cross-Family Dual-Judge vía OpenRouter (dos familias independientes reales, 0 RPD gratis consumidos):
  //    Si primario es Google (Gemini 3.1 Pro / 3 Flash) -> Juez #2 corre Anthropic Claude Sonnet 4.5 -> OpenAI GPT-4.1.
  //    Si primario es Anthropic -> Juez #2 corre OpenAI GPT-4.1 -> Google Gemini 3 Flash.
  const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  if (isUsableVisionApiKey(openrouterKey, "sk-or-")) {
    const crossFamilyCandidates =
      primaryFamily === "google"
        ? [cfg.openrouterClaudeModel, cfg.openrouterOpenAiModel]
        : primaryFamily === "anthropic"
        ? [cfg.openrouterOpenAiModel, cfg.openrouterFlashModel]
        : primaryFamily === "openai"
        ? [cfg.openrouterClaudeModel, cfg.openrouterFlashModel]
        : [cfg.openrouterClaudeModel, cfg.openrouterOpenAiModel];

    for (const model of Array.from(new Set(crossFamilyCandidates.filter(Boolean)))) {
      const detailed = await callOpenRouterVisionExtractorDetailed({
        apiKey: openrouterKey,
        model,
        buffer: params.buffer,
        base64: params.base64,
        mimeType: params.mimeType,
        caption: params.caption,
        filename: params.filename,
        systemPrompt: DUAL_JUDGE_PAYMENT_PROMPT,
        timeoutMs: 10000,
        maxTokens: 480,
      });
      if (detailed.payload) return detailed.payload;
    }
  }

  // 2. Respaldo directo Anthropic / OpenAI si sus llaves dedicadas existen
  const anthropicKey = (process.env.ANTHROPIC_API_KEY || "").trim();
  if (isUsableVisionApiKey(anthropicKey, "sk-ant-") && primaryFamily !== "anthropic") {
    try {
      const res = await callAnthropicVisionExtractor({
        apiKey: anthropicKey,
        model: cfg.anthropicModel,
        base64: params.base64,
        mimeType: params.mimeType,
        caption: params.caption,
        systemPrompt: DUAL_JUDGE_PAYMENT_PROMPT,
      });
      if (res) return res;
    } catch (err) {
      console.warn("[MiloVision] dual_judge_anthropic_err", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (
    params.mimeType !== "application/pdf" &&
    isUsableVisionApiKey(openaiKey, "sk-") &&
    primaryFamily !== "openai"
  ) {
    try {
      const res = await callOpenAiFlagshipVisionExtractor({
        apiKey: openaiKey,
        model: cfg.openaiModel,
        base64: params.base64,
        mimeType: params.mimeType,
        caption: params.caption,
        systemPrompt: DUAL_JUDGE_PAYMENT_PROMPT,
      });
      if (res) return res;
    } catch (err) {
      console.warn("[MiloVision] dual_judge_openai_err", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // 3. Último recurso: Gemini Directo (solo si OpenRouter/Anthropic/OpenAI no están disponibles)
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (isUsableVisionApiKey(geminiKey)) {
    const secondaryGeminiModel =
      params.primaryProvider === `gemini:${cfg.fallbackModel}` ? cfg.primaryModel : cfg.fallbackModel;
    try {
      return await callGeminiVisionExtractor({
        apiKey: geminiKey,
        model: secondaryGeminiModel,
        base64: params.base64,
        mimeType: params.mimeType,
        caption: params.caption,
        thinkingBudget: MILO_VISION_V31_CONFIG.thinkingBudgetComplex,
        systemPrompt: DUAL_JUDGE_PAYMENT_PROMPT,
        timeoutMs: 14000,
      });
    } catch (err) {
      console.warn("[MiloVision] dual_judge_gemini_err", {
        model: secondaryGeminiModel,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return null;
}

async function runOpenRouterVisionCascadePass(params: {
  apiKey: string;
  buffer: Buffer;
  base64: string;
  safeMime: string;
  caption?: string;
  filename?: string;
  preferGoogleFirst?: boolean;
}): Promise<RawVisionModelPayload | null> {
  const cfg = getMiloVisionRuntimeConfig();
  const proModel = cfg.openrouterProModel;
  const models = resolveOrderedOpenRouterVisionModels(Date.now(), {
    preferGoogleFirst: params.preferGoogleFirst,
  });

  for (const model of models) {
    const detailed = await callOpenRouterVisionExtractorDetailed({
      apiKey: params.apiKey,
      model,
      buffer: params.buffer,
      base64: params.base64,
      mimeType: params.safeMime,
      caption: params.caption,
      filename: params.filename,
      timeoutMs: model === proModel ? 12000 : 10000,
      maxTokens: model === proModel ? 850 : 650,
    });
    if (model === proModel) {
      if (detailed.payload) {
        recordOpenRouterProCircuitOutcome({ ok: true, httpStatus: detailed.httpStatus ?? 200 });
      } else if (detailed.httpStatus === 429 || detailed.httpStatus === 402 || detailed.httpStatus === 403) {
        recordOpenRouterProCircuitOutcome({
          ok: false,
          httpStatus: detailed.httpStatus,
          reason: detailed.errorReason,
        });
      }
    }
    if (detailed.payload) {
      return detailed.payload;
    }
  }
  return null;
}

async function runPrimaryVisionExtractionPass(params: {
  buffer: Buffer;
  base64: string;
  safeMime: string;
  caption?: string;
  filename?: string;
  initialBudget: number;
  preferGoogleFirst?: boolean;
}): Promise<RawVisionModelPayload | null> {
  const cfg = getMiloVisionRuntimeConfig();
  const tier0Model = cfg.tier0AutoProModel;
  let primaryResult: RawVisionModelPayload | null = null;
  let openrouterAttempted = false;

  const openrouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const openrouterUsable = isUsableVisionApiKey(openrouterKey, "sk-or-");

  // 0. V3.3 QUOTA SHIELD TIER-0 (OpenRouter Frontier Pro ANTES de tocar los 20 RPD de GEMINI_API_KEY directa):
  //    Opera inmediatamente si `OPENROUTER_API_KEY` está activa (default) o si el circuit-breaker Auto-Pro de
  //    Google Directo está abierto por 429.
  if (openrouterUsable && (cfg.quotaShieldActive || isAutoProCircuitOpen())) {
    openrouterAttempted = true;
    primaryResult = await runOpenRouterVisionCascadePass({
      apiKey: openrouterKey,
      buffer: params.buffer,
      base64: params.base64,
      safeMime: params.safeMime,
      caption: params.caption,
      filename: params.filename,
      preferGoogleFirst: params.preferGoogleFirst,
    });
    if (primaryResult) {
      return primaryResult;
    }
  }

  // 1. Cerebro Google AI Directo con Circuit-Breaker Auto-Pro (15 min TTL)
  //    Solo se toca si OpenRouter no está configurado o falló completamente.
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (isUsableVisionApiKey(geminiKey)) {
    const geminiModels = resolveOrderedGeminiVisionModels();
    for (const model of geminiModels) {
      const detailed = await callGeminiVisionExtractorDetailed({
        apiKey: geminiKey,
        model,
        base64: params.base64,
        mimeType: params.safeMime,
        caption: params.caption,
        thinkingBudget: params.initialBudget,
      });
      if (model === tier0Model) {
        if (detailed.payload) {
          recordAutoProCircuitOutcome({ ok: true, httpStatus: detailed.httpStatus ?? 200 });
        } else if (detailed.httpStatus === 429 || detailed.httpStatus === 403) {
          recordAutoProCircuitOutcome({
            ok: false,
            httpStatus: detailed.httpStatus,
            reason: detailed.errorReason,
          });
          // Si Google Directo abrió circuito por 429 y aún no intentamos OpenRouter, pivotar a OpenRouter Pro antes de gastar Flash gratis
          if (openrouterUsable && !openrouterAttempted) {
            openrouterAttempted = true;
            const orFallback = await runOpenRouterVisionCascadePass({
              apiKey: openrouterKey,
              buffer: params.buffer,
              base64: params.base64,
              safeMime: params.safeMime,
              caption: params.caption,
              filename: params.filename,
              preferGoogleFirst: params.preferGoogleFirst,
            });
            if (orFallback) return orFallback;
          }
        }
      }
      if (detailed.payload) {
        primaryResult = detailed.payload;
        break;
      }
    }

    // Re-análisis automático en thinkingBudget=2048 si el primer pase con 1024 resultó difícil o de baja confianza
    if (
      primaryResult &&
      params.initialBudget < MILO_VISION_V31_CONFIG.thinkingBudgetComplex &&
      (primaryResult.category === "LOW_CLARITY_NEEDS_GUIDED_RETRY" ||
        primaryResult.confidence < 0.8 ||
        (primaryResult.category === "BATTERY_UNDER_HOOD" && !primaryResult.extracted?.batteryPolarity))
    ) {
      const retryModel = primaryResult.provider?.replace(/^gemini:/, "") || cfg.primaryModel;
      const deepRes = await callGeminiVisionExtractor({
        apiKey: geminiKey,
        model: retryModel,
        base64: params.base64,
        mimeType: params.safeMime,
        caption: params.caption,
        thinkingBudget: MILO_VISION_V31_CONFIG.thinkingBudgetComplex,
      });
      if (deepRes && deepRes.confidence >= primaryResult.confidence) {
        primaryResult = deepRes;
      }
    }
  }

  // 2. Respaldo Flagship Proveedor Secundario (Anthropic Claude Sonnet/Opus 4.5 -> OpenAI GPT-4.1/4o)
  if (!primaryResult) {
    const anthropicKey = (process.env.ANTHROPIC_API_KEY || "").trim();
    if (isUsableVisionApiKey(anthropicKey, "sk-ant-")) {
      try {
        primaryResult = await callAnthropicVisionExtractor({
          apiKey: anthropicKey,
          model: cfg.anthropicModel,
          base64: params.base64,
          mimeType: params.safeMime,
          caption: params.caption,
        });
      } catch (err) {
        console.warn("[MiloVision] anthropic_call_exception", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  if (!primaryResult && params.safeMime !== "application/pdf") {
    const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
    if (isUsableVisionApiKey(openaiKey, "sk-")) {
      try {
        primaryResult = await callOpenAiFlagshipVisionExtractor({
          apiKey: openaiKey,
          model: cfg.openaiModel,
          base64: params.base64,
          mimeType: params.safeMime,
          caption: params.caption,
        });
      } catch (err) {
        console.warn("[MiloVision] openai_flagship_call_exception", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return primaryResult;
}

async function runLiveMultimodalVisionCascade(params: {
  buffer: Buffer;
  mimeType: string;
  caption?: string;
  filename?: string;
  hasPendingPaymentOrder?: boolean;
}): Promise<RawVisionModelPayload | null> {
  const safeMime = detectImageMimeFromMagicBytes(params.buffer, params.mimeType);
  const base64 = params.buffer.toString("base64");
  const cfg = getMiloVisionRuntimeConfig();
  const initialBudget = resolveVisionThinkingBudget({
    mimeType: safeMime,
    caption: params.caption,
    filename: params.filename,
    hasPendingPaymentOrder: params.hasPendingPaymentOrder,
  });

  // 1. Si el adjunto perfila como comprobante de pago (PDF, orden pendiente o keywords de pago),
  //    ejecutamos Juez Primario (Google Gemini Pro/Flash) y Segundo Juez Forense Independiente
  //    (Anthropic Claude Sonnet 4.5 / OpenAI GPT-4.1) EN PARALELO con `Promise.all` (<4.5s total).
  const runParallelReceiptDualJudge = isLikelyPaymentReceiptInput({
    mimeType: safeMime,
    caption: params.caption,
    filename: params.filename,
    hasPendingPaymentOrder: params.hasPendingPaymentOrder,
  });

  let primaryResult: RawVisionModelPayload | null = null;
  let precomputedSecondary: RawVisionModelPayload | null = null;
  const dualJudgeStartedAt = Date.now();

  if (runParallelReceiptDualJudge) {
    const expectedPrimaryProvider = cfg.quotaShieldActive
      ? `openrouter:${cfg.openrouterProModel}`
      : `gemini:${cfg.effectiveActivePrimaryModel}`;
    const [prim, sec] = await Promise.all([
      runPrimaryVisionExtractionPass({
        buffer: params.buffer,
        base64,
        safeMime,
        caption: params.caption,
        filename: params.filename,
        initialBudget,
        preferGoogleFirst: true,
      }),
      runPaymentDualJudgeExtractor({
        primaryProvider: expectedPrimaryProvider,
        buffer: params.buffer,
        base64,
        mimeType: safeMime,
        caption: params.caption,
        filename: params.filename,
      }),
    ]);
    primaryResult = prim || sec;
    precomputedSecondary = prim ? sec : null;
  } else {
    primaryResult = await runPrimaryVisionExtractionPass({
      buffer: params.buffer,
      base64,
      safeMime,
      caption: params.caption,
      filename: params.filename,
      initialBudget,
    });
  }

  if (!primaryResult) {
    return null;
  }

  // 2. Doble Juez Forense Cross-Family en Comprobantes (`>$80` USD o `confidence < 0.88` o `tamperWarning`)
  const judgeDecision = shouldTriggerPaymentDualJudge(primaryResult);
  if (judgeDecision.trigger && judgeDecision.reason) {
    if (precomputedSecondary) {
      const pFam = getVisionModelFamily(primaryResult.provider);
      const sFam = getVisionModelFamily(precomputedSecondary.provider);
      // Si el primario tuvo fallback a la misma familia que el secundario, buscar 1 juez de familia distinta
      if (pFam !== "other" && pFam === sFam) {
        const distinctSec = await runPaymentDualJudgeExtractor({
          primaryProvider: primaryResult.provider || expectedProviderFallback(cfg),
          buffer: params.buffer,
          base64,
          mimeType: safeMime,
          caption: params.caption,
          filename: params.filename,
        });
        if (distinctSec) {
          return reconcilePaymentDualJudge({
            primary: primaryResult,
            secondary: distinctSec,
            triggerReason: judgeDecision.reason,
            executionMode: "parallel_promise_all",
            elapsedMs: Date.now() - dualJudgeStartedAt,
          });
        }
      }
      return reconcilePaymentDualJudge({
        primary: primaryResult,
        secondary: precomputedSecondary,
        triggerReason: judgeDecision.reason,
        executionMode: "parallel_promise_all",
        elapsedMs: Date.now() - dualJudgeStartedAt,
      });
    }
    const secondary = await runPaymentDualJudgeExtractor({
      primaryProvider: primaryResult.provider || expectedProviderFallback(cfg),
      buffer: params.buffer,
      base64,
      mimeType: safeMime,
      caption: params.caption,
      filename: params.filename,
    });
    return reconcilePaymentDualJudge({
      primary: primaryResult,
      secondary,
      triggerReason: judgeDecision.reason,
      executionMode: "sequential_fallback",
      elapsedMs: Date.now() - dualJudgeStartedAt,
    });
  }

  return primaryResult;
}

function expectedProviderFallback(cfg: ReturnType<typeof getMiloVisionRuntimeConfig>): string {
  return cfg.quotaShieldActive ? `openrouter:${cfg.openrouterProModel}` : `gemini:${cfg.primaryModel}`;
}

/**
 * Fallback determinista basado únicamente en caption/filename cuando ningún VLM responde.
 * JAMÁS inventa 5W-40 ni escala al local por falta de visión: si no hay señal clara, devuelve
 * `LOW_CLARITY_NEEDS_GUIDED_RETRY` con guía amable.
 */
export function inferVisionFallbackFromMetadata(params: {
  caption?: string;
  filename?: string;
  hasPendingPaymentOrder?: boolean;
}): RawVisionModelPayload {
  const cap = (params.caption || "").trim();
  const norm = normalizeAscii(`${cap} ${params.filename || ""}`);

  const bankMatch = norm.match(/\b(banco\s+pichincha|pichincha|banco\s+del\s+pacifico|pacifico|banco\s+guayaquil|guayaquil|produbanco|deuna)\b/i);
  const receiptCue = /\b(comprobante|transferencia|deposito|baucher|voucher|ya\s+pague|ya\s+transferi|recibo\s+de\s+pago)\b/i.test(norm);
  if (receiptCue || (bankMatch && /\b(pago|transfer|comprobante|\$\s*\d+)\b/i.test(norm))) {
    const amtMatch = cap.match(/\$\s*(\d+(?:[.,]\d{1,2})?)/);
    const refMatch = cap.match(/\b(?:ref(?:erencia)?|comp(?:robante)?|nro\.?)\s*[:#-]?\s*([A-Z0-9-]{5,20})/i);
    return {
      category: "PAYMENT_RECEIPT",
      confidence: 0.82,
      summary: "Comprobante bancario detectado por texto adjunto",
      extracted: {
        bankName: bankMatch ? bankMatch[1].replace(/\b\w/g, (c) => c.toUpperCase()) : null,
        receiptAmountUsd: amtMatch ? Number(amtMatch[1].replace(",", ".")) : null,
        receiptReference: refMatch ? refMatch[1] : null,
      },
      provider: "metadata_fallback",
    };
  }

  if (/\b(matricula|ant|especie\s+de\s+matricula|placa)\b/i.test(norm)) {
    const yearM = cap.match(/\b(19[89]\d|20[0-2]\d)\b/);
    return {
      category: "ECUADOR_ANT_MATRICULA",
      confidence: 0.72,
      summary: "Matrícula ANT detectada en descripción",
      extracted: {
        vehicleYear: yearM ? Number(yearM[1]) : null,
      },
      provider: "metadata_fallback",
    };
  }

  const codeMatches = cap.match(/\b(?:AA-\d{3,6}|0(?:78|79|80)A[A-Z]{0,2}-\d{3,6}[A-Z0-9]*|90915-[A-Z0-9]{4,8}|LF\d{4,6}|PH\d{3,5}[A-Z]?|LP-FIL-\d{3})\b/gi);
  if (codeMatches && codeMatches.length > 0) {
    return {
      category: "FILTER_OR_PART_CODE",
      confidence: 0.85,
      summary: `Código de filtro/repuesto ${codeMatches[0]}`,
      extracted: { partCodes: Array.from(new Set(codeMatches.map((c) => c.toUpperCase()))) },
      provider: "metadata_fallback",
    };
  }

  const viscMatch = cap.match(/\b(0W-?16|0W-?20|5W-?30|5W-?40|10W-?30|10W-?40|15W-?40|20W-?50|75W-?90|80W-?90|ISO\s*68|ISO\s*46|G11|G12\+?|AF12\+?|AG13|2T)\b/i);
  if (viscMatch || /\b(jaso\s*fd|2\s*tiempos|guadana|motosierra|refrigerante|coolant|hidraulico)\b/i.test(norm)) {
    const is2t = /\b(2t|2\s*tiempos|jaso\s*fd|guadana|motosierra)\b/i.test(norm);
    const isCoolant = /\b(g11|g12|af12|ag13|refrigerante|coolant)\b/i.test(norm);
    return {
      category: "LUBRICANT_OR_FLUID",
      confidence: 0.8,
      summary: `Fluido/lubricante ${viscMatch ? viscMatch[1].toUpperCase() : is2t ? "2T" : "automotriz"}`,
      extracted: {
        viscosity: is2t ? "2T" : viscMatch ? viscMatch[1].toUpperCase().replace(/\s+/g, " ") : null,
        apiNorm: /\bjaso\s*fd\b/i.test(norm) ? "JASO FD" : null,
        fuelType: is2t ? "moto_2t" : isCoolant ? "refrigerante" : /\bdiesel\b/i.test(norm) ? "diesel" : null,
      },
      provider: "metadata_fallback",
    };
  }

  const batGroupM = cap.match(/\b(?:grupo\s*)?(24|27|31|34|42|48|NS40|NS60)\b/i);
  if (/\b(bateria|amperios?|cca|borne|bosch\s*s4|ecuador\s*(?:\d{2})?\s*hp|shd)\b/i.test(norm)) {
    const ahM = cap.match(/\b(\d{2,3})\s*ah\b/i);
    return {
      category: "BATTERY_UNDER_HOOD",
      confidence: 0.78,
      summary: `Batería automotriz${batGroupM ? ` grupo ${batGroupM[1].toUpperCase()}` : ""}`,
      extracted: {
        batteryGroup: batGroupM ? batGroupM[1].toUpperCase() : null,
        batteryAh: ahM ? Number(ahM[1]) : null,
      },
      provider: "metadata_fallback",
    };
  }

  return {
    category: "LOW_CLARITY_NEEDS_GUIDED_RETRY",
    confidence: 0.4,
    summary: "Imagen sin código/viscosidad legible en análisis inicial",
    extracted: {
      blurrySubjectHint: /\bfiltro\b/i.test(norm)
        ? "tu filtro"
        : /\baceite|envase\b/i.test(norm)
        ? "tu envase de aceite"
        : "la foto del repuesto",
      missingVisualDetail: "el código estampado o la viscosidad exacta de la etiqueta",
    },
    provider: "metadata_fallback",
  };
}

// === CRUCES DIRECTOS CONTRA CATÁLOGO (426 SKUs) Y BASE VEHICULAR (vehicles.ts) ===

function isRetiredFeBattery(sku: string): boolean {
  return /^0\d{3,4}-?FE(?:[A-Z0-9-]*)$/i.test((sku || "").trim()) || /FES3$/i.test((sku || "").trim());
}

export function matchFilterOrPartCodeInCatalog(
  partCodes: string[],
  catalog: VisionCatalogRow[]
): VisionCatalogMatch[] {
  const matches: VisionCatalogMatch[] = [];
  const seen = new Set<string>();
  const cleanedCodes = partCodes.map((c) => normalizePartCode(c)).filter((c) => c.length >= 4);
  if (cleanedCodes.length === 0) return matches;

  for (const rawCode of cleanedCodes) {
    // Also strip leading 078 / 079 / 080 prefix when comparing e.g. AA-10891 vs 080AA-10891
    const shortCode = rawCode.replace(/^0(?:78|79|80)/, "");
    for (const row of catalog) {
      if (row.retail_hidden || isRetiredFeBattery(row.sku)) continue;
      if (seen.has(row.sku)) continue;
      const skuNorm = normalizePartCode(row.sku);
      const excelNorm = normalizePartCode(row.excel_code || "");
      const parentNorm = normalizePartCode(row.parent_sku || "");
      const nameNorm = normalizePartCode(row.name || "");

      const exactHit =
        skuNorm === rawCode ||
        excelNorm === rawCode ||
        parentNorm === rawCode ||
        (shortCode.length >= 5 && (skuNorm === shortCode || excelNorm.endsWith(shortCode)));
      const equivHit = !exactHit && (nameNorm.includes(rawCode) || (shortCode.length >= 6 && nameNorm.includes(shortCode)));

      if (exactHit || equivHit) {
        seen.add(row.sku);
        matches.push({
          sku: row.sku,
          name: row.name,
          brand: row.brand || "ADVANCE",
          presentation: row.presentation || "1 unidad",
          priceIva: computeExactSriPriceLocal(row),
          matchType: exactHit ? "exact_code" : "equivalence",
          inStock: true,
        });
      }
    }
  }
  return matches.slice(0, 4);
}

export function matchLubricantOrFluidInCatalog(
  extracted: VisionExtractedFields,
  catalog: VisionCatalogRow[]
): { matches: VisionCatalogMatch[]; outOfStockNotice: string | null } {
  const viscRaw = (extracted.viscosity || "").toUpperCase().replace(/\s+/g, "");
  const normRaw = normalizeAscii(`${extracted.apiNorm || ""} ${extracted.productName || ""} ${extracted.viscosity || ""}`);
  const brandPref = normalizeAscii(extracted.brand || "");
  const presPref = normalizeAscii(extracted.presentation || "");

  // Honest out-of-stock handling for 2T oils (e.g. Husqvarna brushcutter / chainsaw JASO FD 2T)
  if (extracted.fuelType === "moto_2t" || viscRaw === "2T" || /\b(2t|2-?takt|2\s*tiempos|jaso\s*fd|guadana|motosierra)\b/i.test(normRaw)) {
    return {
      matches: [],
      outOfStockNotice:
        "Aceite 2T (2 tiempos / JASO FD para guadañas o motosierras) no lo manejamos en stock por ahora; sí tenemos línea completa MANNOL y Mobil para autos, camionetas 4x4, motos 4T y maquinaria.",
    };
  }

  // Coolants (G11 / G12+ / AF12+ / AG13)
  if (
    extracted.fuelType === "refrigerante" ||
    /G11|G12|AF12|AG13|COOLANT|REFRIGERANTE/i.test(`${viscRaw} ${normRaw}`)
  ) {
    const wantsG11 = /G11|AZUL|VERDE/i.test(`${viscRaw} ${normRaw}`);
    const targetSkus = wantsG11
      ? ["012MN4011-5", "012MN4011-1", "012MN4016-5"]
      : ["012MN4012-5", "012MN4012-1", "012MN4016-5"];
    const found = targetSkus
      .map((sku) => catalog.find((r) => r.sku.toUpperCase() === sku))
      .filter((r): r is VisionCatalogRow => Boolean(r))
      .map((r) => ({
        sku: r.sku,
        name: r.name,
        brand: r.brand || "MANNOL",
        presentation: r.presentation || "5L",
        priceIva: computeExactSriPriceLocal(r),
        matchType: "viscosity_brand" as const,
        inStock: true,
      }));
    return { matches: found, outOfStockNotice: null };
  }

  // Hydraulic ISO 68 / 46 / 32
  const isoMatch = `${viscRaw} ${normRaw}`.match(/ISO\s*(32|46|68)/i);
  if (extracted.fuelType === "hidraulico" || isoMatch) {
    const isoNum = isoMatch ? isoMatch[1] : "68";
    const found = catalog
      .filter(
        (r) =>
          !r.retail_hidden &&
          new RegExp(`iso\\s*${isoNum}`, "i").test(`${r.name} ${r.presentation || ""}`)
      )
      .slice(0, 3)
      .map((r) => ({
        sku: r.sku,
        name: r.name,
        brand: r.brand || "MANNOL",
        presentation: r.presentation || "Caneca 20L",
        priceIva: computeExactSriPriceLocal(r),
        matchType: "viscosity_brand" as const,
        inStock: true,
      }));
    return { matches: found, outOfStockNotice: found.length === 0 ? `Hidráulico ISO ${isoNum} sin stock inmediato` : null };
  }

  // Viscosity normalization for motor/gear oils (5W-30, 5W-40, 10W-40, 15W-40, 20W-50, 75W-90, 80W-90)
  const stdViscMatch = viscRaw.match(/(0|5|10|15|20|75|80|85)W-?(16|20|30|40|50|90|140)/);
  const stdVisc = stdViscMatch ? `${stdViscMatch[1]}W-${stdViscMatch[2]}` : null;
  if (!stdVisc) {
    return { matches: [], outOfStockNotice: null };
  }

  const wants20L = /\b(20\s*l|caneca|5\s*g(?:al|l)|balde)\b/i.test(presPref);
  const wants1L = /\b(1\s*l|litro|cuarto|1\s*qt)\b/i.test(presPref);
  const wants4L = /\b(4\s*l|5\s*l|gal[oó]n|garrafa)\b/i.test(presPref);
  const wantsMoto4t = extracted.fuelType === "moto_4t" || /\b(4t|4-?takt|jaso\s*ma|moto)\b/i.test(normRaw);

  const candidates = catalog.filter((r) => {
    if (r.retail_hidden) return false;
    const text = `${r.name} ${r.brand || ""} ${r.presentation || ""}`;
    if (!new RegExp(stdVisc.replace("-", "[-\\s]?"), "i").test(text)) return false;
    if (wantsMoto4t && !/4-?takt|moto|4t/i.test(text)) return false;
    if (!wantsMoto4t && /4-?takt|motorbike/i.test(text)) return false;
    return true;
  });

  const scoreRow = (r: VisionCatalogRow): number => {
    let score = 0;
    const brandLow = normalizeAscii(r.brand || r.name);
    const presLow = normalizeAscii(`${r.name} ${r.presentation || ""}`);
    if (brandPref && brandLow.includes(brandPref)) score += 30;
    if (brandLow.includes("mannol") || brandLow.includes("mobil")) score += 15;
    if (wants20L && /20\s*l|caneca|5\s*gl/i.test(presLow)) score += 25;
    if (wants4L && /gal[oó]n|4\s*l|5\s*l/i.test(presLow)) score += 25;
    if (wants1L && /1\s*l|litro|cuarto/i.test(presLow)) score += 25;
    if (extracted.fuelType === "diesel" && /di[eé]sel|shpd|ts-4|ts-5|delvac|turbo/i.test(presLow)) score += 15;
    if (extracted.fuelType === "gasolina" && !/di[eé]sel|shpd|delvac/i.test(presLow)) score += 10;
    if (/^COMBO-MANNOL/i.test(r.sku) && !wants1L) score += 8;
    return score;
  };

  const sorted = [...candidates].sort((a, b) => scoreRow(b) - scoreRow(a));
  // Prefer distinct presentations (e.g. 4L/5L gallon + 1L liter or 20L caneca)
  const picked: VisionCatalogRow[] = [];
  const seenPres = new Set<string>();
  for (const row of sorted) {
    const pKey = /20\s*l|caneca|5\s*gl/i.test(`${row.name} ${row.presentation || ""}`)
      ? "20L"
      : /1\s*l|litro|cuarto/i.test(`${row.name} ${row.presentation || ""}`)
      ? "1L"
      : "4L";
    if (!seenPres.has(pKey) || picked.length < 2) {
      seenPres.add(pKey);
      picked.push(row);
    }
    if (picked.length >= 3) break;
  }

  return {
    matches: picked.map((r) => ({
      sku: r.sku,
      name: r.name,
      brand: r.brand || "MANNOL",
      presentation: r.presentation || "Estándar",
      priceIva: computeExactSriPriceLocal(r),
      matchType: "viscosity_brand",
      inStock: true,
    })),
    outOfStockNotice:
      picked.length === 0
        ? `No tenemos en este momento la viscosidad ${stdVisc} en inventario exacto.`
        : null,
  };
}

export function matchBatteryUnderHoodInCatalog(
  extracted: VisionExtractedFields,
  catalog: VisionCatalogRow[],
  stockMap?: Map<string, InventoryStockRow> | null
): VisionCatalogMatch[] {
  const grpRaw = (extracted.batteryGroup || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const pol = extracted.batteryPolarity;
  const ah = extracted.batteryAh || 0;

  // Map BCI/JIS groups strictly to HP/SHD catalog SKUs (0 FE!)
  let groupKey = grpRaw;
  if (!groupKey && ah > 0) {
    if (ah >= 100) groupKey = "31";
    else if (ah >= 85) groupKey = "27";
    else if (ah >= 64 && ah <= 66) groupKey = "65";
    else if (ah >= 64) groupKey = "24";
    else if (ah <= 50) groupKey = "NS40";
    else groupKey = "42";
  }
  if (!groupKey) groupKey = "42";

  const groupSkuMap: Record<string, string[]> = {
    "24": pol === "D" ? ["02724HPS4", "03024-HP-I"] : ["03024-HP-I", "02724HPIS4", "02724HPS4"],
    "27": pol === "I" ? ["03027-HP-I", "02727HPIS4"] : ["03027-HP", "02727HPS4", "03027-HP-I"],
    "31": ["03031-SHD", "030N100-SHD-I", "03027-HP"],
    "34": pol === "I" ? ["03034-HP-I", "02734HPS4"] : ["03034-HP", "02734HPS4"],
    "42": pol === "I" ? ["03042-HP-I", "02742HPIS4"] : ["03042-HP", "42HPS4", "02742HPIS4"],
    "48": ["0277B6548", "03065-HP", "03042-HP"],
    LN2: ["0277B6548", "03065-HP", "03042-HP"],
    LN3: ["0277B6548", "03024-HP-I", "03065-HP"],
    "65": ["03065-HP", "02724HPS4", "03042-HP"],
    NS40: ["030NS40-HP", "030N40-HP", "030N40-HP-I"],
    N40: ["030N40-HP", "030N40-HP-I", "030NS40-HP"],
    NS60: ["03036-HP", "03042-HP", "02742HPIS4"],
  };

  const rawTargets = groupSkuMap[groupKey] || ["03042-HP", "02742HPIS4"];
  const results: VisionCatalogMatch[] = [];
  const seen = new Set<string>();
  for (const rawSku of rawTargets) {
    const effectiveSku = resolveVisionStockSku(rawSku, stockMap);
    if (seen.has(effectiveSku.toUpperCase())) continue;
    const row = catalog.find(
      (r) => r.sku.toUpperCase() === effectiveSku.toUpperCase() && !isRetiredFeBattery(r.sku) && !r.retail_hidden
    );
    if (!row) continue;
    const available = isSkuAvailableLocal(row.sku, stockMap);
    if (!available) continue;
    seen.add(row.sku.toUpperCase());
    const isBosch = /bosch/i.test(`${row.brand || ""} ${row.name}`);
    const billing = computeBatteryBillingLocal(row, isBosch);
    results.push({
      sku: row.sku,
      name: row.name,
      brand: isBosch ? "BOSCH" : "BATERÍAS ECUADOR",
      presentation: row.presentation || `Grupo ${groupKey}`,
      priceIva: billing.priceWithTradeIn,
      batteryConUsadaUsd: billing.priceWithTradeIn,
      batterySinUsadaUsd: billing.priceWithoutTradeIn,
      matchType: "battery_group",
      inStock: available,
    });
    if (results.length >= 2) break;
  }
  return results;
}

export function matchVehicleInDatabase(
  makeRaw: string | null | undefined,
  modelRaw: string | null | undefined,
  year: number | null | undefined,
  engine: string | null | undefined,
  fuelRaw: string | null | undefined,
  catalog: VisionCatalogRow[],
  vehicleDb: VehicleMake[] = []
): VisionVehicleMatch | null {
  const mNorm = normalizeAscii(makeRaw || "");
  const modNorm = normalizeAscii(modelRaw || "");
  if (!mNorm && !modNorm) return null;

  let matchedMake: string | null = null;
  let matchedItem: VehicleModelItem | null = null;

  for (const entry of vehicleDb) {
    const eMake = normalizeAscii(entry.make);
    const makeFits = !mNorm || eMake.includes(mNorm) || mNorm.includes(eMake);
    if (!makeFits) continue;
    for (const item of entry.models) {
      const iMod = normalizeAscii(item.model);
      const tokens = modNorm.split(/[\s/-]+/).filter((t) => t.length >= 2);
      if (
        (modNorm && iMod.includes(modNorm)) ||
        (tokens.length > 0 && tokens.some((tok) => iMod.includes(tok)))
      ) {
        matchedMake = entry.make;
        matchedItem = item;
        break;
      }
    }
    if (matchedItem) break;
  }

  if (!matchedMake || !matchedItem) return null;

  const isDiesel =
    normalizeAscii(fuelRaw || "").includes("diesel") ||
    normalizeAscii(engine || "").includes("diesel") ||
    /d-?max|hilux|l200|bt-?50|ranger|frontier|amarok|wingle|poer|hino|npr|isuzu/i.test(matchedItem.model);

  const kitSku = isDiesel ? "COMBO-MANNOL-2A" : "COMBO-MANNOL-1B";
  const kitRow = catalog.find((r) => r.sku.toUpperCase() === kitSku);
  const kitPrice = kitRow ? computeExactSriPriceLocal(kitRow) : isDiesel ? 69.5 : 46.5;

  // Pick HP/SHD battery from vehicle's recommended list (strictly skip FE!)
  const hpBatSkus = (matchedItem.recommendedCategories.baterias || []).filter((s) => !isRetiredFeBattery(s));
  const fallbackBatSku = isDiesel ? "03024-HP-I" : "03042-HP";
  const batRow =
    catalog.find((r) => hpBatSkus.some((s) => s.toUpperCase() === r.sku.toUpperCase())) ||
    catalog.find((r) => r.sku.toUpperCase() === fallbackBatSku);

  let batCon: number | null = null;
  let batSin: number | null = null;
  if (batRow) {
    const isBosch = /bosch/i.test(`${batRow.brand || ""} ${batRow.name}`);
    const b = computeBatteryBillingLocal(batRow, isBosch);
    batCon = b.priceWithTradeIn;
    batSin = b.priceWithoutTradeIn;
  }

  return {
    make: matchedMake,
    model: matchedItem.model,
    year: year ?? null,
    engine: engine ?? matchedItem.engines[0] ?? null,
    fuel: isDiesel ? "diésel" : "gasolina",
    recommendedKitSku: kitSku,
    recommendedKitPriceUsd: kitPrice,
    recommendedBatterySku: batRow?.sku ?? fallbackBatSku,
    recommendedBatteryConUsadaUsd: batCon,
    recommendedBatterySinUsadaUsd: batSin,
  };
}

/**
 * Construye respuesta humana precisa, consultiva y libre de alucinaciones
 * para cada una de las 7 categorías automotrices.
 */
export function buildVisionDrivenReply(params: {
  category: AutomotiveVisionCategory;
  extracted: VisionExtractedFields;
  catalogMatches: VisionCatalogMatch[];
  vehicleMatch: VisionVehicleMatch | null;
  outOfStockNotice: string | null;
  isNational?: boolean;
  isPedernales?: boolean;
}): { reply: string; quotedTotalUsd: number | null; matchedSkus: string[]; guidedRetryReply: string | null } {
  const { category, extracted, catalogMatches, vehicleMatch, outOfStockNotice, isNational, isPedernales } = params;
  const hiddenMarkup = isNational && !isPedernales ? 5 : 0;

  if (category === "PAYMENT_RECEIPT") {
    const bankTxt = extracted.bankName ? ` de ${extracted.bankName}` : "";
    const amtTxt = extracted.receiptAmountUsd ? ` por $${extracted.receiptAmountUsd.toFixed(2)}` : "";
    const refTxt = extracted.receiptReference ? ` (Ref. ${extracted.receiptReference})` : "";
    return {
      reply: `Recibí tu comprobante${bankTxt}${amtTxt}${refTxt}. Ya lo paso a verificación de administración y enseguida te confirmamos tu despacho o retiro.`,
      quotedTotalUsd: extracted.receiptAmountUsd ?? null,
      matchedSkus: [],
      guidedRetryReply: null,
    };
  }

  if (category === "LOW_CLARITY_NEEDS_GUIDED_RETRY") {
    const subject = extracted.blurrySubjectHint || "tu filtro/aceite";
    const missing = extracted.missingVisualDetail || "el código del costado o la viscosidad";
    const guided =
      `Vi que es ${subject}, pero ${missing} salió movido o poco legible. ` +
      `¿Me envías una foto más cerquita de las letras o me dices marca, modelo y año de tu carro?`;
    return {
      reply: guided,
      quotedTotalUsd: null,
      matchedSkus: [],
      guidedRetryReply: guided,
    };
  }

  if (category === "ECUADOR_ANT_MATRICULA") {
    if (vehicleMatch) {
      const yrTxt = vehicleMatch.year ? ` ${vehicleMatch.year}` : "";
      const kitUsd = Number(((vehicleMatch.recommendedKitPriceUsd ?? 46.5) + hiddenMarkup).toFixed(2));
      const batUsd = vehicleMatch.recommendedBatterySinUsadaUsd
        ? Number(
            (
              (isNational && !isPedernales
                ? vehicleMatch.recommendedBatterySinUsadaUsd
                : vehicleMatch.recommendedBatteryConUsadaUsd ?? vehicleMatch.recommendedBatterySinUsadaUsd) +
              hiddenMarkup
            ).toFixed(2)
          )
        : null;
      const batTxt = batUsd ? ` y batería HP compatible desde $${batUsd.toFixed(2)}` : "";
      const closeQ =
        isNational && !isPedernales
          ? "¿A qué ciudad te lo despachamos con envío gratis?"
          : "¿Te cotizo el kit completo para separarlo en mostrador de Vía al Carmen?";
      return {
        reply:
          `Leí tu matrícula: ${vehicleMatch.make} ${vehicleMatch.model}${yrTxt}. ` +
          `Tenemos su kit exacto de aceite MANNOL + filtro Advance en $${kitUsd.toFixed(2)} c/IVA${batTxt}. ${closeQ}`,
        quotedTotalUsd: kitUsd,
        matchedSkus: [vehicleMatch.recommendedKitSku, vehicleMatch.recommendedBatterySku].filter(
          (s): s is string => Boolean(s)
        ),
        guidedRetryReply: null,
      };
    }
    const vehDesc = [extracted.vehicleMake, extracted.vehicleModel, extracted.vehicleYear].filter(Boolean).join(" ");
    return {
      reply: vehDesc
        ? `Leí tu matrícula (${vehDesc}). Confírmame si necesitas kit de aceite + filtro o batería HP para pasarte el precio exacto.`
        : "Recibí la foto de tu matrícula, pero no alcancé a leer claro el modelo y cilindraje. ¿Me confirmas marca, modelo y año?",
      quotedTotalUsd: null,
      matchedSkus: [],
      guidedRetryReply: null,
    };
  }

  if (category === "FILTER_OR_PART_CODE") {
    if (catalogMatches.length > 0) {
      const top = catalogMatches[0];
      const shipNote =
        top.priceIva >= 35
          ? "con envío gratis nacional"
          : "sumando tu aceite desde $35 llevas envío gratis";
      return {
        reply:
          `Identifiqué el código en tu foto: tenemos ${top.name} en stock a $${top.priceIva.toFixed(2)} c/IVA (${shipNote}). ` +
          `¿Lo necesitas solo o en kit con aceite MANNOL para tu vehículo?`,
        quotedTotalUsd: top.priceIva,
        matchedSkus: catalogMatches.map((m) => m.sku),
        guidedRetryReply: null,
      };
    }
    const codeLbl = extracted.partCodes?.[0] ? ` (${extracted.partCodes[0]})` : "";
    return {
      reply:
        `Leí el código${codeLbl} de tu filtro, pero no aparece directo con esa numeración. ` +
        `¿Para qué marca, modelo y año de vehículo es para buscarte el filtro Advance equivalente exacto?`,
      quotedTotalUsd: null,
      matchedSkus: [],
      guidedRetryReply: null,
    };
  }

  if (category === "BATTERY_UNDER_HOOD") {
    if (catalogMatches.length > 0) {
      const lines = catalogMatches.slice(0, 2).map((b) => {
        const useNoTrade = Boolean(isNational && !isPedernales);
        const price = Number(
          ((useNoTrade ? b.batterySinUsadaUsd ?? b.priceIva : b.batteryConUsadaUsd ?? b.priceIva) + hiddenMarkup).toFixed(2)
        );
        return `${b.brand === "BOSCH" ? "Bosch S4" : "Ecuador HP"} ${b.presentation} $${price.toFixed(2)}`;
      });
      const topPrice = Number(
        (
          (isNational && !isPedernales
            ? catalogMatches[0].batterySinUsadaUsd ?? catalogMatches[0].priceIva
            : catalogMatches[0].batteryConUsadaUsd ?? catalogMatches[0].priceIva) + hiddenMarkup
        ).toFixed(2)
      );
      const grpTxt = extracted.batteryGroup ? ` Grupo ${extracted.batteryGroup}` : "";
      const polTxt =
        extracted.batteryPolarity === "D"
          ? " (borne derecho)"
          : extracted.batteryPolarity === "I"
          ? " (borne izquierdo)"
          : "";
      const techNote =
        extracted.batteryTechnology === "AGM" || extracted.batteryTechnology === "EFB"
          ? ` (nota: tu batería actual es ${extracted.batteryTechnology} Start-Stop; confirmemos si tu auto exige ${extracted.batteryTechnology} antes de instalar calcio HP)`
          : "";
      const tail =
        isNational && !isPedernales
          ? "con envío gratis a todo Ecuador. ¿A qué ciudad te la enviamos?"
          : "(entregando tu usada) con chequeo de alternador e instalación gratis en local. ¿Te la dejo separada en mostrador de Vía al Carmen?";
      return {
        reply: `Vi tu batería${grpTxt}${polTxt} en la foto: tenemos ${lines.join(" y ")} c/IVA${techNote} ${tail}`,
        quotedTotalUsd: topPrice,
        matchedSkus: catalogMatches.map((m) => m.sku),
        guidedRetryReply: null,
      };
    }
    return {
      reply:
        "Vi tu batería bajo el capó, pero no se alcanza a ver el grupo o amperaje en la etiqueta. ¿Qué marca, modelo y año es tu vehículo para cotizarte Bosch S4 o Ecuador HP exacta?",
      quotedTotalUsd: null,
      matchedSkus: [],
      guidedRetryReply: null,
    };
  }

  if (category === "LUBRICANT_OR_FLUID") {
    if (outOfStockNotice) {
      return {
        reply: `${outOfStockNotice} ¿Tienes algún otro vehículo (auto, camioneta o moto 4T) que necesite mantenimiento?`,
        quotedTotalUsd: null,
        matchedSkus: [],
        guidedRetryReply: null,
      };
    }
    if (catalogMatches.length > 0) {
      const top = catalogMatches[0];
      const second = catalogMatches[1];
      const topUsd = Number((top.priceIva + (top.priceIva >= 35 ? hiddenMarkup : 0)).toFixed(2));
      const secTxt = second
        ? ` y ${second.presentation} a $${Number((second.priceIva + (second.priceIva >= 35 ? hiddenMarkup : 0)).toFixed(2))}`
        : "";
      const viscLbl = extracted.viscosity || top.name;
      return {
        reply:
          `Vi tu envase ${viscLbl}: tenemos stock en ${top.brand} ${top.presentation} a $${topUsd.toFixed(2)}${secTxt} c/IVA. ` +
          `¿Cuántos litros necesitas y para qué modelo/año es?`,
        quotedTotalUsd: topUsd,
        matchedSkus: catalogMatches.map((m) => m.sku),
        guidedRetryReply: null,
      };
    }
    return {
      reply:
        "Vi que es un lubricante/fluido, pero no se distingue clara la viscosidad exacta en la etiqueta. ¿Me confirmas qué viscosidad dice (ej. 5W-30, 10W-40, 15W-40) o modelo y año de tu vehículo?",
      quotedTotalUsd: null,
      matchedSkus: [],
      guidedRetryReply: null,
    };
  }

  // VEHICLE_OR_DASHBOARD
  const vehName = [extracted.vehicleMake, extracted.vehicleModel].filter(Boolean).join(" ");
  const warnTxt = extracted.dashboardWarning ? ` y el testigo de ${extracted.dashboardWarning}` : "";
  return {
    reply: vehName
      ? `Identifiqué tu ${vehName}${warnTxt}. ¿Me confirmas el año y si es gasolina o diésel para cotizarte el repuesto exacto?`
      : `Vi la foto de tu vehículo${warnTxt}. ¿Me confirmas marca, modelo y año para cotizarte exacto?`,
    quotedTotalUsd: null,
    matchedSkus: [],
    guidedRetryReply: null,
  };
}

/**
 * Orquestador principal de 2 Etapas:
 * Etapa 1: Extracción visual estructurada (VLM multimodal -> fallback seguro).
 * Etapa 2: Cruce determinístico contra catálogo (`privatePricing.server.json`) y vehículos (`vehicles.ts`).
 */
export async function analyzeAutomotiveImageWithVision(params: {
  buffer: Buffer;
  mimeType: string;
  caption?: string;
  filename?: string;
  mediaId?: string | null;
  hasPendingPaymentOrder?: boolean;
  isNational?: boolean;
  isPedernales?: boolean;
  catalog: VisionCatalogRow[];
  vehicleDb?: VehicleMake[];
  stockMap?: Map<string, InventoryStockRow> | null;
  visionExtractorOverride?: VisionModelExtractorFn;
}): Promise<AutomotiveVisionAnalysis> {
  const analyzedAt = new Date().toISOString();
  const caption = (params.caption || "").trim();

  let rawPayload: RawVisionModelPayload | null = null;
  if (params.visionExtractorOverride) {
    rawPayload = await params.visionExtractorOverride({
      buffer: params.buffer,
      mimeType: params.mimeType,
      caption,
      filename: params.filename,
    });
  } else if (params.buffer && params.buffer.length > 0) {
    rawPayload = await runLiveMultimodalVisionCascade({
      buffer: params.buffer,
      mimeType: params.mimeType,
      caption,
      filename: params.filename,
      hasPendingPaymentOrder: params.hasPendingPaymentOrder,
    });
  }

  if (!rawPayload) {
    rawPayload = inferVisionFallbackFromMetadata({
      caption,
      filename: params.filename,
      hasPendingPaymentOrder: params.hasPendingPaymentOrder,
    });
  }

  // Normalize category consistency with caption (e.g. customer explicitly writes "comprobante")
  let category = rawPayload.category;
  const capNorm = normalizeAscii(caption);
  if (
    category !== "PAYMENT_RECEIPT" &&
    /\b(comprobante|transferencia\s+exitosa|ya\s+transferi|ya\s+pague|baucher|voucher)\b/i.test(capNorm) &&
    params.hasPendingPaymentOrder
  ) {
    category = "PAYMENT_RECEIPT";
  }

  const extracted: VisionExtractedFields = { ...(rawPayload.extracted || {}) };

  // Merge obvious caption viscosity/part codes if VLM missed them
  if (caption) {
    const capCodes = caption.match(/\b(?:AA-\d{3,6}|0(?:78|79|80)A[A-Z]{0,2}-\d{3,6}[A-Z0-9]*|90915-[A-Z0-9]{4,8}|LF\d{4,6}|PH\d{3,5}[A-Z]?)\b/gi);
    if (capCodes && capCodes.length > 0) {
      extracted.partCodes = Array.from(new Set([...(extracted.partCodes || []), ...capCodes.map((c) => c.toUpperCase())]));
      if (category === "LOW_CLARITY_NEEDS_GUIDED_RETRY") category = "FILTER_OR_PART_CODE";
    }
    if (!extracted.viscosity) {
      const vM = caption.match(/\b(0W-?20|5W-?30|5W-?40|10W-?40|15W-?40|20W-?50|75W-?90|ISO\s*68|G11|G12\+?|AG13|2T)\b/i);
      if (vM) extracted.viscosity = vM[1].toUpperCase();
    }
  }

  let catalogMatches: VisionCatalogMatch[] = [];
  let vehicleMatch: VisionVehicleMatch | null = null;
  let outOfStockNotice: string | null = null;

  if (category === "LUBRICANT_OR_FLUID") {
    const res = matchLubricantOrFluidInCatalog(extracted, params.catalog);
    catalogMatches = params.stockMap
      ? res.matches.map((m) => ({ ...m, inStock: isSkuAvailableLocal(m.sku, params.stockMap) })).filter((m) => m.inStock)
      : res.matches;
    outOfStockNotice = res.outOfStockNotice;
  } else if (category === "FILTER_OR_PART_CODE") {
    const rawFilters = matchFilterOrPartCodeInCatalog(extracted.partCodes || [], params.catalog);
    catalogMatches = params.stockMap
      ? rawFilters.map((m) => ({ ...m, inStock: isSkuAvailableLocal(m.sku, params.stockMap) })).filter((m) => m.inStock)
      : rawFilters;
  } else if (category === "BATTERY_UNDER_HOOD") {
    catalogMatches = matchBatteryUnderHoodInCatalog(extracted, params.catalog, params.stockMap);
  } else if (category === "ECUADOR_ANT_MATRICULA") {
    vehicleMatch = matchVehicleInDatabase(
      extracted.vehicleMake,
      extracted.vehicleModel,
      extracted.vehicleYear,
      extracted.vehicleEngine,
      extracted.fuelType,
      params.catalog,
      params.vehicleDb ?? []
    );
  }

  const built = buildVisionDrivenReply({
    category,
    extracted,
    catalogMatches,
    vehicleMatch,
    outOfStockNotice,
    isNational: params.isNational,
    isPedernales: params.isPedernales,
  });

  return {
    ok: true,
    provider: rawPayload.provider || "milo_vision_v2",
    category,
    confidence: rawPayload.confidence,
    caption,
    summary: rawPayload.summary || `${category}`,
    extracted,
    catalogMatches,
    vehicleMatch,
    outOfStockNotice,
    routeToPaymentVerification: category === "PAYMENT_RECEIPT",
    guidedRetryReply: built.guidedRetryReply,
    recommendedReply: built.reply,
    quotedTotalUsd: built.quotedTotalUsd,
    matchedSkus: built.matchedSkus,
    analyzedAt,
    mediaId: params.mediaId ?? null,
  };
}

export function toPersistedMediaAnalysis(analysis: AutomotiveVisionAnalysis): PersistedMediaAnalysis {
  return {
    analyzedAt: analysis.analyzedAt,
    mediaId: analysis.mediaId ?? null,
    category: analysis.category,
    confidence: analysis.confidence,
    caption: analysis.caption,
    summary: analysis.summary,
    extracted: analysis.extracted,
    matchedSkus: analysis.matchedSkus,
    quotedTotalUsd: analysis.quotedTotalUsd,
    outOfStockNotice: analysis.outOfStockNotice,
    routeToPaymentVerification: analysis.routeToPaymentVerification,
  };
}

/**
 * Fusiona contexto visual persistido en Postgres (`lastMediaAnalysis`) cuando el usuario
 * envía una foto y segundos/minutos después escribe `"¿tienen este?"`, `"es para mi D-Max"`, etc.
 */
export function fuseVisualContextIntoTurn(params: {
  userText: string;
  lastMediaAnalysis?: PersistedMediaAnalysis | null;
  nowMs?: number;
}): {
  fused: boolean;
  enrichedPrompt: string;
  contextBanner: string | null;
} {
  const media = params.lastMediaAnalysis;
  if (!media || media.category === "PAYMENT_RECEIPT") {
    return { fused: false, enrichedPrompt: params.userText, contextBanner: null };
  }
  const nowMs = params.nowMs ?? Date.now();
  const analyzedMs = Date.parse(media.analyzedAt || "");
  if (!Number.isFinite(analyzedMs) || nowMs - analyzedMs > VISION_CONTEXT_TTL_MS) {
    return { fused: false, enrichedPrompt: params.userText, contextBanner: null };
  }

  const textNorm = normalizeAscii(params.userText || "");
  const isFollowUpReference =
    /\b(este|esta|eso|esa|igual|mismo|misma|foto|imagen|tienen|tienes|cuanto|precio|vale|cuesta|para\s+mi|es\s+para|para\s+un|para\s+una|d-?max|hilux|sail|aveo|spark|bt-?50|l200|ranger|tucson|sportage|montero|20[0-2]\d|diesel|gasolina)\b/i.test(
      textNorm
    ) || (nowMs - analyzedMs <= 120_000 && textNorm.length <= 120);

  if (!isFollowUpReference) {
    return { fused: false, enrichedPrompt: params.userText, contextBanner: null };
  }

  const details: string[] = [`categoria=${media.category}`];
  if (media.extracted.brand) details.push(`marca=${media.extracted.brand}`);
  if (media.extracted.viscosity) details.push(`viscosidad=${media.extracted.viscosity}`);
  if (media.extracted.apiNorm) details.push(`norma=${media.extracted.apiNorm}`);
  if (media.extracted.partCodes && media.extracted.partCodes.length > 0) {
    details.push(`codigos=${media.extracted.partCodes.join(",")}`);
  }
  if (media.extracted.batteryGroup) details.push(`bateria_grupo=${media.extracted.batteryGroup}`);
  if (media.extracted.vehicleMake || media.extracted.vehicleModel) {
    details.push(
      `vehiculo=${[media.extracted.vehicleMake, media.extracted.vehicleModel, media.extracted.vehicleYear]
        .filter(Boolean)
        .join(" ")}`
    );
  }
  if (media.matchedSkus.length > 0) details.push(`skus=${media.matchedSkus.join(",")}`);
  if (media.outOfStockNotice) details.push(`sin_stock=${media.outOfStockNotice}`);

  const contextBanner = `[Contexto visual previo reciente: ${media.summary} | ${details.join(" ; ")}]`;
  return {
    fused: true,
    enrichedPrompt: `${params.userText.trim()} ${contextBanner}`.trim(),
    contextBanner,
  };
}
