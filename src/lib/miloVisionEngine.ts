/**
 * MILO VISION ENGINE V2 — Motor Multimodal Automotriz en 2 Etapas (WhatsApp Cloud API).
 *
 * - Descarga binaria íntegra en alta resolución desde Meta Graph API (`GET /{media_id}` -> `GET {url}` Bearer)
 *   con soporte `image/jpeg`, `image/png`, `image/webp` y captura obligatoria de `image.caption`.
 * - Extractor estructurado de 7 categorías automotrices con cruce directo contra `privatePricing.server.json`
 *   y `src/data/vehicles.ts` (100% HP/SHD en baterías, 0 FE, 0 alucinaciones de 5W-40).
 * - Persistencia de contexto visual en sesión (`PersistedMediaAnalysis` -> `CommercialState.lastMediaAnalysis`)
 *   y fusión multi-turno (`fuseVisualContextIntoTurn`) cuando el cliente envía foto y 2–10s después escribe.
 *
 * Sin dependencias de Next.js: 100% testeable directamente con `node --test`.
 */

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
  terminalType?: "STD" | "THIN_JIS" | "STUD" | null;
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

const STRUCTURED_VISION_PROMPT = `Eres el motor de visión OCR automotriz de LíderPro Pedernales (Ecuador).
Analiza la imagen (y el caption del cliente si existe) y devuelve EXCLUSIVAMENTE un objeto JSON válido sin markdown con esta estructura exacta:
{
  "category": "LUBRICANT_OR_FLUID" | "FILTER_OR_PART_CODE" | "BATTERY_UNDER_HOOD" | "ECUADOR_ANT_MATRICULA" | "VEHICLE_OR_DASHBOARD" | "PAYMENT_RECEIPT" | "LOW_CLARITY_NEEDS_GUIDED_RETRY",
  "confidence": 0.0-1.0,
  "summary": "resumen técnico breve en español (máx 18 palabras)",
  "extracted": {
    "brand": string|null,
    "productName": string|null,
    "viscosity": "5W-30"|"5W-40"|"10W-40"|"15W-40"|"20W-50"|"75W-90"|"80W-90"|"ISO 68"|"G11"|"G12+"|"AG13"|"2T"|string|null,
    "apiNorm": string|null,
    "fuelType": "gasolina"|"diesel"|"moto_2t"|"moto_4t"|"hidraulico"|"refrigerante"|"transmision"|null,
    "presentation": "1L"|"4L"|"5L"|"20L"|string|null,
    "partCodes": string[],
    "batteryGroup": "24"|"27"|"31"|"34"|"42"|"48"|"65"|"N40"|"NS40"|"NS60"|"N100"|string|null,
    "batteryAh": number|null,
    "batteryCca": number|null,
    "batteryPolarity": "I"|"D"|null,
    "terminalType": "STD"|"THIN_JIS"|"STUD"|null,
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
REGLAS ESTRICTAS:
1. Si es captura/foto/PDF de transferencia o depósito bancario (Pichincha, Pacífico, Guayaquil, Produbanco, Deuna, comprobante), usa "PAYMENT_RECEIPT" y extrae bankName (banco origen), bankDestination, destinationAcctLast4 (últimos 4 dígitos cuenta destino, ej. "0525"), beneficiaryNameVisible, receiptAmountUsd, receiptReference (número de comprobante/documento), txDatetimeRaw (fecha/hora exacta visible) y tamperWarning (true solo si ves edición burda/recorte sospechoso).
2. Si es matrícula vehicular de Ecuador (ANT / especie de matrícula), usa "ECUADOR_ANT_MATRICULA" y extrae marca, modelo, año, cilindraje y combustible.
3. Si es filtro de aceite/aire/combustible o caja con código estampado (ej. AA-10891, 080AO-2841, 90915-YZZD1, LF16015, PH3593A), usa "FILTER_OR_PART_CODE" y lista TODOS los códigos legibles en partCodes.
4. Si es batería bajo capó o etiqueta de batería, usa "BATTERY_UNDER_HOOD" y extrae grupo BCI/JIS, Ah, CCA y polaridad (I/D).
5. Si es aceite, refrigerante (G11/G12+/AF12+/AG13), hidráulico ISO 68, grasa o aditivo, usa "LUBRICANT_OR_FLUID" y extrae marca, viscosidad/especificación, norma (API SP/CK-4/CI-4/JASO FD/MA2), combustible y presentación (1L/4L/5L/20L).
6. Si es foto del vehículo exterior o tablero con testigo encendido, usa "VEHICLE_OR_DASHBOARD".
7. Si la imagen está borrosa, oscura, muy lejos o no se lee el código/viscosidad clave, usa "LOW_CLARITY_NEEDS_GUIDED_RETRY" e indica blurrySubjectHint y missingVisualDetail. JAMÁS inventes códigos ni viscosidades no visibles.`;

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
        ext.terminalType === "STD" || ext.terminalType === "THIN_JIS" || ext.terminalType === "STUD"
          ? ext.terminalType
          : null,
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

async function callGeminiVisionExtractor(params: {
  apiKey: string;
  model: string;
  base64: string;
  mimeType: string;
  caption?: string;
}): Promise<RawVisionModelPayload | null> {
  const promptText = params.caption?.trim()
    ? `${STRUCTURED_VISION_PROMPT}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : STRUCTURED_VISION_PROMPT;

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
          maxOutputTokens: 520,
          responseMimeType: "application/json",
          ...(params.model.includes("2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      }),
      signal: AbortSignal.timeout(4000),
    }
  );
  if (!res.ok) {
    console.warn("[MiloVision] gemini_http_error", { model: params.model, status: res.status });
    return null;
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  return parseStructuredVisionJson(text, `gemini:${params.model}`);
}

async function callOpenAiCompatibleVisionExtractor(params: {
  url: string;
  apiKey: string;
  model: string;
  providerLabel: string;
  base64: string;
  mimeType: string;
  caption?: string;
  highDetail?: boolean;
}): Promise<RawVisionModelPayload | null> {
  const promptText = params.caption?.trim()
    ? `${STRUCTURED_VISION_PROMPT}\n\nCaption del cliente: "${params.caption.trim().slice(0, 260)}"`
    : STRUCTURED_VISION_PROMPT;
  const dataUrl = `data:${params.mimeType};base64,${params.base64}`;
  const res = await fetch(params.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0,
      max_tokens: 450,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: promptText },
            {
              type: "image_url",
              image_url: params.highDetail ? { url: dataUrl, detail: "high" } : { url: dataUrl },
            },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(3200),
  });
  if (!res.ok) {
    console.warn("[MiloVision] compat_vision_http_error", { provider: params.providerLabel, status: res.status });
    return null;
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content || "";
  return parseStructuredVisionJson(text, `${params.providerLabel}:${params.model}`);
}

async function runLiveMultimodalVisionCascade(params: {
  buffer: Buffer;
  mimeType: string;
  caption?: string;
  filename?: string;
}): Promise<RawVisionModelPayload | null> {
  const safeMime = detectImageMimeFromMagicBytes(params.buffer, params.mimeType);
  const base64 = params.buffer.toString("base64");

  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (geminiKey && !/your_|placeholder/i.test(geminiKey)) {
    for (const model of ["gemini-2.5-flash", "gemini-2.5-flash-lite"]) {
      try {
        const res = await callGeminiVisionExtractor({
          apiKey: geminiKey,
          model,
          base64,
          mimeType: safeMime,
          caption: params.caption,
        });
        if (res) return res;
      } catch (err) {
        console.warn("[MiloVision] gemini_call_exception", {
          model,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // PDF nativo soportado directamente en Gemini 2.5 Flash (`inline_data: application/pdf`);
  // proveedores image_url solo aceptan imágenes rasterizadas.
  if (safeMime === "application/pdf") {
    return null;
  }

  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (openaiKey && openaiKey.startsWith("sk-") && !/your_|placeholder/i.test(openaiKey)) {
    try {
      const res = await callOpenAiCompatibleVisionExtractor({
        url: "https://api.openai.com/v1/chat/completions",
        apiKey: openaiKey,
        model: (process.env.MILO_VISION_MODEL || "gpt-4o-mini").trim(),
        providerLabel: "openai",
        base64,
        mimeType: safeMime,
        caption: params.caption,
        highDetail: true,
      });
      if (res) return res;
    } catch (err) {
      console.warn("[MiloVision] openai_call_exception", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const nvidiaKey = (process.env.NVIDIA_API_KEY || process.env.NVIDIA_NIM_API_KEY || "").trim();
  if (nvidiaKey && !/your_|placeholder/i.test(nvidiaKey)) {
    try {
      const res = await callOpenAiCompatibleVisionExtractor({
        url: "https://integrate.api.nvidia.com/v1/chat/completions",
        apiKey: nvidiaKey,
        model: (process.env.NVIDIA_VISION_MODEL || "nvidia/nemotron-3.5-super-vl-120b-a12b").trim(),
        providerLabel: "nvidia",
        base64,
        mimeType: safeMime,
        caption: params.caption,
      });
      if (res) return res;
    } catch (err) {
      console.warn("[MiloVision] nvidia_call_exception", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return null;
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
      const tail =
        isNational && !isPedernales
          ? "con envío gratis a todo Ecuador. ¿A qué ciudad te la enviamos?"
          : "(entregando tu usada) con chequeo de alternador e instalación gratis en local. ¿Te la dejo separada en mostrador de Vía al Carmen?";
      return {
        reply: `Vi tu batería${grpTxt}${polTxt} en la foto: tenemos ${lines.join(" y ")} c/IVA ${tail}`,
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
