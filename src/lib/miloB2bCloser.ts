/**
 * MILO B2B Closer — Motor determinístico anti-trabas, pre-cierre real con catálogo
 * y escalamiento verificado (Orden Ejecutiva #66-MILO-B2B-CLOSER).
 *
 * Sin dependencias de Next.js: 100% testeable directamente con `node --test`.
 *
 * Implementa las 5 reglas duras:
 *  1. Higienización de Nombre Humano (`sanitizeCustomerName` + `buildWarmEcuadorianGreeting`)
 *  2. Investigación Previa Obligatoria en Catálogo + aritmética exacta en centavos (`parseBulkCanecaOrder` + `quoteBulkCanecaOrderFromCatalog`)
 *  3. Respuesta Humana Pre-Cierre en Vivo (`buildLiveBulkPreCloseReply`)
 *  4. Escalamiento Verificado y Honesto a Telegram/WhatsApp (`buildVerifiedEscalationPayload` + `formatVerifiedEscalationAlert`)
 *  5. Des-trabe Conversacional Anti-Loop post-escalamiento (`processPostEscalationPartialData`)
 */

export interface BulkCatalogSku {
  sku: string;
  name: string;
  brand?: string;
  presentation?: string;
  quoted_pvp_iva?: number;
  priceIva?: number;
}

export interface ParsedBulkItem {
  qty: number;
  specKey: string; // e.g. "15W-40", "10W-40", "ISO-68"
  specLabel: string; // e.g. "15W-40 (20L)"
  brandHint: string | null;
  containerType: "caneca_20l" | "tambor_55gl";
}

export interface ParsedBulkOrder {
  totalUnits: number;
  containerType: "caneca_20l" | "tambor_55gl";
  brandHint: string | null;
  soloAceite: boolean;
  items: ParsedBulkItem[];
}

export interface BulkQuoteLine {
  sku: string;
  name: string;
  brand: string;
  specKey: string;
  specLabel: string;
  qty: number;
  unitPriceIva: number;
  lineSubtotalUsd: number;
  formattedLine: string;
}

export interface BulkCatalogQuote {
  totalUnits: number;
  containerType: "caneca_20l" | "tambor_55gl";
  lines: BulkQuoteLine[];
  unmatchedSpecs: string[];
  baseSubtotalUsd: number;
  hiddenShippingMarkupUsd: number;
  subtotalUsd: number;
  freeShippingIncluded: boolean;
  pricingMode: "pedernales_local" | "national_outside_pedernales";
  unitDisplayUniform: boolean;
  compactLabel: string; // e.g. "4 × 15W-40 (20L) + 1 × 10W-40 (20L)"
  arithmeticBreakdown: string; // e.g. "4 × $126.00 + 1 × $129.50 = $633.50"
}

export const FREE_SHIPPING_NATIONWIDE_MIN_USD = 35.0;
export const OUTSIDE_PEDERNALES_HIDDEN_SHIPPING_USD = 5.0;

const NATIONAL_AD_IDS = new Set([
  "120255987815660368", // AD-B13
  "120255987815710368", // AD-B12
  "120255987815760368", // AD-B06
]);

export interface NationalShippingMode {
  mode: "pedernales_local" | "national_outside_pedernales";
  applyHiddenMarkup: boolean;
  reason: string;
}

/**
 * Determina si corresponde aplicar el incremento oculto fijo de $5.00 por pedido (>= $35):
 * - Si confirma entrega o retiro en Pedernales -> `pedernales_local` ($0 incremento, precio directo bodega).
 * - Si indica ciudad != Pedernales -> `national_outside_pedernales` (+$5 fijo oculto, envío gratis incluido).
 * - Si aún no indica ciudad pero llegó de anuncio nacional (AD-B* / IDs nacionales) o pidió envío a otra ciudad ->
 *   `national_outside_pedernales` (+$5 fijo oculto; si luego confirma Pedernales baja automáticamente a base).
 */
export function resolveHiddenNationalShippingState(params: {
  city?: string | null;
  adTag?: string | null;
  adId?: string | null;
  userText?: string | null;
}): NationalShippingMode {
  const normCity = normalizeAscii(params.city || "").trim();
  const normText = normalizeAscii(params.userText || "");

  const explicitlyPedernalesPickup =
    normCity === "pedernales" ||
    /\b(retiro\s+en\s+(?:tienda|bodega|local|pedernales)|retirar\s+en\s+(?:tienda|bodega|local|pedernales)|paso\s+retirando|aqui\s+en\s+pedernales|estoy\s+en\s+pedernales|soy\s+de\s+pedernales|en\s+pedernales)\b/.test(
      normText
    );

  if (explicitlyPedernalesPickup) {
    return {
      mode: "pedernales_local",
      applyHiddenMarkup: false,
      reason: "confirmed_pedernales_or_pickup",
    };
  }

  if (normCity && normCity !== "pedernales") {
    return {
      mode: "national_outside_pedernales",
      applyHiddenMarkup: true,
      reason: `city_outside_pedernales:${normCity}`,
    };
  }

  const tag = (params.adTag || "").trim().toUpperCase();
  const adId = (params.adId || "").trim();
  const inlineNationalTag = (params.userText || "").match(/\[\s*(AD-B[A-Z0-9-]*)\s*\]/i)?.[1]?.toUpperCase() || "";
  if (/^AD-B[A-Z0-9-]*/i.test(tag) || Boolean(inlineNationalTag) || (adId && NATIONAL_AD_IDS.has(adId))) {
    return {
      mode: "national_outside_pedernales",
      applyHiddenMarkup: true,
      reason: `national_ad:${tag || inlineNationalTag || adId}`,
    };
  }

  if (/\b(otra\s+ciudad|otra\s+provincia|envio\s+nacional|envio\s+a\s+provincia|fuera\s+de\s+pedernales)\b/.test(normText)) {
    return {
      mode: "national_outside_pedernales",
      applyHiddenMarkup: true,
      reason: "national_shipping_intent",
    };
  }

  return {
    mode: "pedernales_local",
    applyHiddenMarkup: false,
    reason: "default_local_pedernales",
  };
}

export interface NationalFreeShippingPricing {
  baseTotalUsd: number;
  hiddenMarkupUsd: number;
  clientQuotedTotalUsd: number;
  qualifiesFreeShipping: boolean;
  missingForFreeShippingUsd: number;
}

/**
 * Calcula el total final al cliente aplicando:
 * - Envío GRATIS a todo el Ecuador desde $35.00 (o en cualquier batería).
 * - Incremento oculto fijo de +$5.00 por pedido si aplica modo nacional (>= $35 o batería).
 */
export function applyNationalFreeShippingPricing(
  baseTotalUsd: number,
  applyHiddenMarkup: boolean,
  hasBattery = false
): NationalFreeShippingPricing {
  const safeBaseCents = Math.max(0, Math.round(Number(baseTotalUsd || 0) * 100));
  const safeBase = roundUsd(safeBaseCents);
  const qualifiesFreeShipping = hasBattery || safeBase >= FREE_SHIPPING_NATIONWIDE_MIN_USD;
  const hiddenCents =
    applyHiddenMarkup && qualifiesFreeShipping
      ? Math.round(OUTSIDE_PEDERNALES_HIDDEN_SHIPPING_USD * 100)
      : 0;
  const clientQuotedTotalUsd = roundUsd(safeBaseCents + hiddenCents);
  const missingForFreeShippingUsd = qualifiesFreeShipping
    ? 0
    : roundUsd(Math.max(0, Math.round(FREE_SHIPPING_NATIONWIDE_MIN_USD * 100) - safeBaseCents));

  return {
    baseTotalUsd: safeBase,
    hiddenMarkupUsd: roundUsd(hiddenCents),
    clientQuotedTotalUsd,
    qualifiesFreeShipping,
    missingForFreeShippingUsd,
  };
}

export type DeliveryModality =
  | "PENDIENTE"
  | "RETIRO_EN_LOCAL"
  | "RETIRO_EN_LOCAL_CONFIRMADO"
  | "ENTREGA_DOMICILIO_PEDERNALES"
  | "ENVIO_NACIONAL";

export type EscalationPaymentStatusBadge =
  | "SIN_COMPROBANTE"
  | "PAGO_LOCAL_POR_CONFIRMAR"
  | "COMPROBANTE_ADJUNTO";

export interface TranscriptMessageSnippet {
  role: "user" | "assistant" | string;
  content: string;
  createdAt?: string | Date | null;
  intentTag?: string | null;
}

export interface EscalationContextSnapshot {
  confirmedLines: BulkQuoteLine[];
  confirmedSummary: string;
  confirmedBaseSubtotalUsd?: number | null;
  confirmedHiddenMarkupUsd?: number | null;
  confirmedSubtotalUsd: number | null;
  pricingMode?: "pedernales_local" | "national_outside_pedernales";
  adTag?: string | null;
  adId?: string | null;
  clientMentionedFilters: boolean;
  askedMissingFields: string[];
  collectedFields: Record<string, string>;
  postEscalationReplyCount: number;
  lastRefreshedAt?: string | null;
  lastHumanInterventionAt?: string | null;
  modalidadEntrega?: DeliveryModality | null;
  comprobanteRecibido?: boolean;
  paymentStatus?: EscalationPaymentStatusBadge | null;
  lastSuggestedReply?: string | null;
  lastReceiptMediaId?: string | null;
  lastReceiptAt?: string | null;
}

export interface VerifiedEscalationPayload {
  reason: string;
  urgency: "alta" | "media" | "baja";
  confirmedByClient: string;
  missingFieldsAsked: string;
  missingFieldKeys: string[];
  suggestedReply: string;
  howToHandle: string;
  actionNeeded: string;
  shortClientLabel: string;
  clientMentionedFilters: boolean;
  modalidadEntrega: DeliveryModality;
  comprobanteRecibido: boolean;
  paymentStatus: EscalationPaymentStatusBadge;
  paymentStatusLabel: string;
  isPedernalesLocal: boolean;
}

export interface PostEscalationUpdateResult {
  hasNewData: boolean;
  newFieldKeys: string[];
  updatedCity: string | null;
  updatedName: string | null;
  updatedRuc: string | null;
  updatedVehicleText: string | null;
  clientMentionedFilters: boolean;
  remainingMissingKeys: string[];
  shouldReplyToClient: boolean;
  clientAckReply: string | null;
  updatedContext: EscalationContextSnapshot;
  updatedEscalation: VerifiedEscalationPayload;
}

/** Catálogo canónico de respaldo (espejo exacto de src/data/privatePricing.server.json). */
export const CANONICAL_BULK_CATALOG_FALLBACK: BulkCatalogSku[] = [
  {
    sku: "COMBO-MANNOL-3A",
    name: "MANNOL TS-4 15W-40 (Caneca 20L)",
    brand: "MANNOL",
    presentation: "Caneca 20L + Filtro + MANNOL 6145 + Esponja",
    quoted_pvp_iva: 125.0,
  },
  {
    sku: "COMBO-MANNOL-3B",
    name: "MANNOL TS-5 UHPD 10W-40 (Caneca 20L)",
    brand: "MANNOL",
    presentation: "Caneca 20L + Filtro + MANNOL 6145 + Esponja",
    quoted_pvp_iva: 128.5,
  },
  {
    sku: "LP-LUR-038",
    name: "MANNOL TS-5 UHPD 10W-40 (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 121.0,
  },
  {
    sku: "COMBO-MANNOL-3C",
    name: "MANNOL Hydro HV ISO 68 (Caneca 20L)",
    brand: "MANNOL",
    presentation: "Caneca 20L + Complemento + MANNOL 6145 + Esponja",
    quoted_pvp_iva: 106.5,
  },
  {
    sku: "LP-LUR-039",
    name: "MANNOL Hydro HV ISO 68 (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 100.0,
  },
  {
    sku: "LP-LUR-035",
    name: "MANNOL Hydro HV ISO 46 Longlife (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 100.0,
  },
  {
    sku: "LP-LUR-034",
    name: "MANNOL Hydro HV ISO 32 Longlife (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 100.0,
  },
  {
    sku: "LP-LUR-036",
    name: "MANNOL Multifarm STOU 10W-30 (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 116.5,
  },
  {
    sku: "012MN8107-20",
    name: "MANNOL Universal Getriebeoel 80W-90 GL-4 (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 103.9,
  },
  {
    sku: "012MN8105-20",
    name: "MANNOL Hypoid LSD 85W-140 GL-5 (Caneca 5 GL)",
    brand: "MANNOL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 128.9,
  },
  {
    sku: "015MD5-15W40",
    name: "MOBIL Delvac MX 15W-40 (Caneca 5 GL)",
    brand: "MOBIL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 108.5,
  },
  {
    sku: "0368AR10003",
    name: "AROIL 15W-40 CI-4 (Caneca 5 GL)",
    brand: "AROIL",
    presentation: "Caneca 5 GL",
    quoted_pvp_iva: 72.0,
  },
];

function normalizeAscii(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function roundUsd(cents: number): number {
  return Math.round(cents) / 100;
}

function formatUsd(val: number): string {
  return `$${val.toFixed(2)}`;
}

// ---------------------------------------------------------------------------
// REGLA 1 — HIGIENIZACIÓN DE NOMBRE HUMANO
// ---------------------------------------------------------------------------

const GENERIC_NON_NAMES = new Set([
  "sin nombre",
  "sin nombre confirmado",
  "desconocido",
  "cliente",
  "usuario",
  "whatsapp",
  "unknown",
  "null",
  "undefined",
  "none",
  "admin",
  "test",
  "hola",
  "buenas",
  "info",
  "precio",
  "user",
  "guest",
  "anon",
]);

const CODE_PREFIX_REGEX = /^(?:ad|user|usr|lead|cli|client|cust|wa|ig|fb|id|test|bot|anon|guest|sku|ord)[-_:.]/i;
const HEX_HASH_REGEX = /^[a-f0-9]{6,}$/i;

/**
 * Valida y limpia el nombre del cliente para uso como vocativo humano.
 * Retorna `null` si está vacío, coincide con hex/hash (`^[a-f0-9]{6,}$`),
 * contiene dígitos/guiones de código (`AD-`, `user_`, teléfono) o tiene < 2 letras reales.
 */
export function sanitizeCustomerName(rawName: string | null | undefined): string | null {
  if (typeof rawName !== "string") return null;
  const trimmed = rawName.trim();
  if (!trimmed || trimmed.length > 48) return null;

  const lowered = normalizeAscii(trimmed);
  if (GENERIC_NON_NAMES.has(lowered)) return null;

  // Rechazar URLs, handles, correos, teléfonos o códigos con dígitos/underscores
  if (/@|https?:\/\/|\.com\b|\.ec\b|_/i.test(trimmed)) return null;
  if (HEX_HASH_REGEX.test(trimmed.replace(/\s+/g, ""))) return null;
  if (CODE_PREFIX_REGEX.test(trimmed)) return null;
  if (/\d/.test(trimmed)) return null;

  // Quitar emojis / símbolos sueltos conservando letras latinas, espacios, apóstrofes y guiones de nombre compuesto
  const cleaned = trimmed
    .replace(/[^\p{L}\s'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;

  // Rechazar guiones tipo código (ej. "A-B", "-algo", "algo-")
  if (/^-|-$|--/.test(cleaned)) return null;
  if (cleaned.includes("-")) {
    const parts = cleaned.split("-").map((p) => p.trim());
    if (parts.some((p) => p.length < 2)) return null;
  }

  const lettersOnly = cleaned.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, "");
  if (lettersOnly.length < 2) return null;

  if (GENERIC_NON_NAMES.has(normalizeAscii(cleaned))) return null;

  // Si viene TODO EN MAYÚSCULAS (ej. "JUAN AVILES"), convertir a Title Case natural
  if (cleaned === cleaned.toUpperCase() && cleaned !== cleaned.toLowerCase()) {
    return cleaned
      .split(" ")
      .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w))
      .join(" ");
  }

  return cleaned;
}

/**
 * Construye saludo cálido ecuatoriano sin jamás usar hashes/códigos como vocativo.
 */
export function buildWarmEcuadorianGreeting(rawName?: string | null): string {
  const safe = sanitizeCustomerName(rawName);
  if (!safe) return "¡Hola! Qué gusto saludarte";
  const firstWord = safe.split(" ")[0] || safe;
  return `¡Hola ${firstWord}! Qué gusto saludarte`;
}

// ---------------------------------------------------------------------------
// REGLA 2 — PARSER ROBUSTO Y COTIZADOR DETERMINÍSTICO DE CANECAS / TAMBORES
// ---------------------------------------------------------------------------

/**
 * Normaliza errores típicos de tipeo en WhatsApp:
 * - "4 de 15w401 de 10w40" -> "4 de 15w-40 1 de 10w-40"
 * - "16w40" -> "15w-40"
 * - "15w40" -> "15w-40", "10w40" -> "10w-40", "80w90" -> "80w-90"
 */
export function normalizeBulkOrderText(raw: string): string {
  let s = normalizeAscii(raw);
  // Separar dígito pegado justo después de la viscosidad: "15w401" -> "15w-40 1"
  s = s.replace(/\b(0|5|10|15|16|20|25|75|80|85)\s*w[-\s]?(20|30|40|50|60|85|90|140)(\d{1,2})\b/g, "$1w-$2 $3");
  // Corregir typo frecuente "16w-40" -> "15w-40"
  s = s.replace(/\b16\s*w[-\s]?40\b/g, "15w-40");
  // Estandarizar viscosidades SAE
  s = s.replace(/\b(0|5|10|15|20|25|75|80|85)\s*w[-\s]?(20|30|40|50|60|85|90|140)\b/g, "$1w-$2");
  // Estandarizar ISO hidráulico
  s = s.replace(/\b(?:hidraulic[oa]\s+)?iso[-\s]?(32|46|68)\b/g, "iso-$1");
  return s.replace(/\s+/g, " ").trim();
}

const SPEC_PATTERNS: Array<{ specKey: string; label: string; tokenRegex: RegExp }> = [
  { specKey: "15W-40", label: "15W-40", tokenRegex: /\b15w-40\b/g },
  { specKey: "10W-40", label: "10W-40", tokenRegex: /\b10w-40\b/g },
  { specKey: "10W-30", label: "10W-30", tokenRegex: /\b10w-30\b/g },
  { specKey: "80W-90", label: "80W-90", tokenRegex: /\b80w-90\b/g },
  { specKey: "85W-140", label: "85W-140", tokenRegex: /\b85w-140\b/g },
  { specKey: "ISO-68", label: "ISO 68", tokenRegex: /\biso-68\b/g },
  { specKey: "ISO-46", label: "ISO 46", tokenRegex: /\biso-46\b/g },
  { specKey: "ISO-32", label: "ISO 32", tokenRegex: /\biso-32\b/g },
];

function detectBrandHint(normText: string): string | null {
  if (/\bmobil\b|\bdelvac\b/.test(normText)) return "MOBIL";
  if (/\baroil\b/.test(normText)) return "AROIL";
  if (/\bmannol\b/.test(normText)) return "MANNOL";
  return null;
}

export function parseBulkCanecaOrder(rawText: string, historyUserTexts: string[] = []): ParsedBulkOrder | null {
  const norm = normalizeBulkOrderText(rawText);
  const combinedHistory = normalizeBulkOrderText([...historyUserTexts.slice(-6), rawText].join(" "));

  const mentionsCanecaNow = /\b(canecas?|baldes?|20\s*l(?:itros?)?|5\s*g(?:al(?:ones?)?|l))\b/.test(norm);
  const mentionsTamborNow = /\b(tambores?|55\s*g(?:al(?:ones?)?|l))\b/.test(norm);
  const mentionsBulkInHistory = /\b(canecas?|baldes?|tambores?|20\s*l(?:itros?)?|5\s*g(?:al(?:ones?)?|l))\b/.test(combinedHistory);

  if (!mentionsCanecaNow && !mentionsTamborNow && !mentionsBulkInHistory) {
    return null;
  }

  const containerType: "caneca_20l" | "tambor_55gl" = mentionsTamborNow && !mentionsCanecaNow ? "tambor_55gl" : "caneca_20l";
  const unitSuffix = containerType === "tambor_55gl" ? "Tambor 55 GL" : "20L";
  const brandHint = detectBrandHint(norm) || detectBrandHint(combinedHistory);
  const soloAceite = /\bsolo\s+(?:el\s+)?aceite\b|\bsin\s+filtro\b/.test(norm);

  // Quitar encabezado total si precede al desglose: "5 canecas: 4 de 15w-40 y 1 de 10w-40"
  let headerTotal = 0;
  const headerMatch = norm.match(/\b(\d{1,3})\s*(?:canecas?|baldes?|tambores?)\b/);
  if (headerMatch) {
    headerTotal = Number(headerMatch[1]);
  }

  // Extraer pares (cantidad, especificación) explícitos:
  // Soporta: "4 de 15w-40", "4 15w-40", "4x 15w-40", "4 canecas de 15w-40", "1 de 10w-40"
  const pairRegex =
    /\b(\d{1,3})\s*(?:x\s*|×\s*)?(?:(?:canecas?|baldes?|tambores?|unidades?)\s*)?(?:de\s+)?(?:(?:aceite|mannol|mobil|aroil|hidraulico)\s+)*?(15w-40|10w-40|10w-30|80w-90|85w-140|iso-68|iso-46|iso-32)\b/g;

  const qtyBySpec = new Map<string, number>();
  const specOrder: string[] = [];

  // Para evitar que "5 canecas 4 de 15w-40" capture "5 ... 15w-40", eliminamos el prefijo "<N> canecas" si luego hay otro número antes de la viscosidad
  const bodyForPairs = norm.replace(
    /\b\d{1,3}\s*(?:canecas?|baldes?|tambores?)\s*(?:[:,-]|mezcladas?)?\s*(?=\d{1,3}\s*(?:x|×|de\s+)?(?:(?:canecas?|baldes?|tambores?)\s*)?(?:de\s+)?(?:15w-40|10w-40|10w-30|80w-90|85w-140|iso-68|iso-46|iso-32)\b)/g,
    ""
  );

  let m: RegExpExecArray | null;
  while ((m = pairRegex.exec(bodyForPairs)) !== null) {
    const qty = Number(m[1]);
    const rawSpec = m[2].toUpperCase();
    if (!Number.isFinite(qty) || qty <= 0) continue;
    if (!qtyBySpec.has(rawSpec)) specOrder.push(rawSpec);
    qtyBySpec.set(rawSpec, (qtyBySpec.get(rawSpec) || 0) + qty);
  }

  // Caso: "15w-40: 4 canecas" (especificación antes que cantidad)
  if (specOrder.length === 0) {
    const revRegex =
      /\b(15w-40|10w-40|10w-30|80w-90|85w-140|iso-68|iso-46|iso-32)\s*(?:[:=-]|\s+de|\s+x|\s+)\s*(\d{1,3})\b/g;
    while ((m = revRegex.exec(bodyForPairs)) !== null) {
      const rawSpec = m[1].toUpperCase();
      const qty = Number(m[2]);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      if (!qtyBySpec.has(rawSpec)) specOrder.push(rawSpec);
      qtyBySpec.set(rawSpec, (qtyBySpec.get(rawSpec) || 0) + qty);
    }
  }

  // Caso: "<N> canecas" en este turno y una única viscosidad mencionada en el mismo mensaje o historial reciente
  if (specOrder.length === 0 && headerTotal > 0) {
    const foundSpecsNow = SPEC_PATTERNS.filter((sp) => new RegExp(sp.tokenRegex.source).test(norm));
    const foundSpecsHist =
      foundSpecsNow.length > 0
        ? foundSpecsNow
        : SPEC_PATTERNS.filter((sp) => new RegExp(sp.tokenRegex.source).test(combinedHistory));
    if (foundSpecsHist.length === 1) {
      const only = foundSpecsHist[0];
      specOrder.push(only.specKey);
      qtyBySpec.set(only.specKey, headerTotal);
    }
  }

  if (specOrder.length === 0) return null;

  const items: ParsedBulkItem[] = specOrder.map((specKey) => {
    const meta = SPEC_PATTERNS.find((p) => p.specKey === specKey);
    const labelBase = meta ? meta.label : specKey;
    return {
      qty: qtyBySpec.get(specKey) || 1,
      specKey,
      specLabel: `${labelBase} (${unitSuffix})`,
      brandHint,
      containerType,
    };
  });

  const sumItems = items.reduce((acc, i) => acc + i.qty, 0);
  const totalUnits = Math.max(sumItems, headerTotal === sumItems ? headerTotal : sumItems);

  return {
    totalUnits,
    containerType,
    brandHint,
    soloAceite,
    items,
  };
}

function getCatalogUnitPrice(entry: BulkCatalogSku): number {
  const raw = typeof entry.quoted_pvp_iva === "number" ? entry.quoted_pvp_iva : entry.priceIva ?? 0;
  return Number(Number(raw).toFixed(2));
}

function resolveCatalogSkuForBulkItem(
  item: ParsedBulkItem,
  catalog: BulkCatalogSku[],
  opts: { soloAceite?: boolean; defaultBrand?: string }
): BulkCatalogSku | null {
  if (item.containerType === "tambor_55gl") {
    // Tambores 55 GL no están en el catálogo de canecas 20L -> retornar null para reportar honestamente
    return null;
  }

  const brand = (item.brandHint || opts.defaultBrand || "MANNOL").toUpperCase();
  const findBySku = (sku: string): BulkCatalogSku | undefined =>
    catalog.find((c) => c.sku.toUpperCase() === sku.toUpperCase());

  if (item.specKey === "15W-40") {
    if (brand === "MOBIL") return findBySku("015MD5-15W40") || null;
    if (brand === "AROIL") return findBySku("0368AR10003") || null;
    return findBySku("COMBO-MANNOL-3A") || findBySku("015MD5-15W40") || null;
  }
  if (item.specKey === "10W-40") {
    if (opts.soloAceite) {
      return findBySku("LP-LUR-038") || findBySku("COMBO-MANNOL-3B") || null;
    }
    return findBySku("COMBO-MANNOL-3B") || findBySku("LP-LUR-038") || null;
  }
  if (item.specKey === "ISO-68") {
    if (opts.soloAceite) {
      return findBySku("LP-LUR-039") || findBySku("COMBO-MANNOL-3C") || null;
    }
    return findBySku("COMBO-MANNOL-3C") || findBySku("LP-LUR-039") || null;
  }
  if (item.specKey === "ISO-46") return findBySku("LP-LUR-035") || null;
  if (item.specKey === "ISO-32") return findBySku("LP-LUR-034") || null;
  if (item.specKey === "10W-30") return findBySku("LP-LUR-036") || null;
  if (item.specKey === "80W-90") return findBySku("012MN8107-20") || null;
  if (item.specKey === "85W-140") return findBySku("012MN8105-20") || null;

  return null;
}

/**
 * Busca en el catálogo real los SKUs vigentes y calcula aritméticamente en código
 * (centavos enteros, cero alucinación LLM) cada línea y el subtotal exacto c/IVA.
 * Si `applyHiddenNationalMarkup` es true y el pedido >= $35, incorpora de forma oculta
 * exactamente +$5.00 fijo en el total del pedido (prorrateado exacto si es divisible
 * entre `totalUnits`, ej. 5 canecas = +$1.00 c/u → $633.50; o consolidado como pack).
 */
export function quoteBulkCanecaOrderFromCatalog(
  rawText: string,
  catalogEntries?: BulkCatalogSku[],
  opts?: {
    historyUserTexts?: string[];
    defaultBrand?: string;
    applyHiddenNationalMarkup?: boolean;
  }
): BulkCatalogQuote | null {
  const parsed = parseBulkCanecaOrder(rawText, opts?.historyUserTexts || []);
  if (!parsed) return null;

  const catalog = catalogEntries && catalogEntries.length > 0 ? catalogEntries : CANONICAL_BULK_CATALOG_FALLBACK;
  const rawLines: Array<{
    sku: string;
    name: string;
    brand: string;
    specKey: string;
    specLabel: string;
    qty: number;
    baseUnitCents: number;
  }> = [];
  const unmatchedSpecs: string[] = [];
  let baseSubtotalCents = 0;

  for (const item of parsed.items) {
    const matched = resolveCatalogSkuForBulkItem(item, catalog, {
      soloAceite: parsed.soloAceite,
      defaultBrand: opts?.defaultBrand || "MANNOL",
    });
    if (!matched) {
      unmatchedSpecs.push(`${item.qty} × ${item.specLabel}`);
      continue;
    }
    const unitPriceIva = getCatalogUnitPrice(matched);
    const baseUnitCents = Math.round(unitPriceIva * 100);
    baseSubtotalCents += baseUnitCents * item.qty;
    rawLines.push({
      sku: matched.sku,
      name: matched.name,
      brand: (matched.brand || "MANNOL").toUpperCase(),
      specKey: item.specKey,
      specLabel: item.specLabel,
      qty: item.qty,
      baseUnitCents,
    });
  }

  if (rawLines.length === 0) return null;

  const totalUnits = rawLines.reduce((acc, l) => acc + l.qty, 0);
  const baseSubtotalUsd = roundUsd(baseSubtotalCents);
  const shippingCalc = applyNationalFreeShippingPricing(
    baseSubtotalUsd,
    Boolean(opts?.applyHiddenNationalMarkup),
    false
  );
  const hiddenCents = Math.round(shippingCalc.hiddenMarkupUsd * 100);
  const canDistributeUniformly = hiddenCents === 0 || hiddenCents % totalUnits === 0;
  const perUnitExtraCents = canDistributeUniformly ? hiddenCents / totalUnits : 0;

  const lines: BulkQuoteLine[] = rawLines.map((rl) => {
    const displayedUnitCents = rl.baseUnitCents + perUnitExtraCents;
    const unitPriceIva = roundUsd(displayedUnitCents);
    const lineSubtotalUsd = roundUsd(displayedUnitCents * rl.qty);
    const shortName = `${rl.brand} ${rl.specLabel}`;
    return {
      sku: rl.sku,
      name: rl.name,
      brand: rl.brand,
      specKey: rl.specKey,
      specLabel: rl.specLabel,
      qty: rl.qty,
      unitPriceIva,
      lineSubtotalUsd,
      formattedLine: `${rl.qty} × ${shortName} × ${formatUsd(unitPriceIva)} = ${formatUsd(lineSubtotalUsd)}`,
    };
  });

  const subtotalUsd = shippingCalc.clientQuotedTotalUsd;
  const compactLabel = lines.map((l) => `${l.qty} × ${l.specLabel}`).join(" + ");
  const arithmeticBreakdown = canDistributeUniformly
    ? lines.map((l) => `${l.qty} × ${formatUsd(l.unitPriceIva)}`).join(" + ") + ` = ${formatUsd(subtotalUsd)}`
    : `Pack ${totalUnits} canecas (${compactLabel}) = ${formatUsd(subtotalUsd)}`;

  return {
    totalUnits,
    containerType: parsed.containerType,
    lines,
    unmatchedSpecs,
    baseSubtotalUsd,
    hiddenShippingMarkupUsd: shippingCalc.hiddenMarkupUsd,
    subtotalUsd,
    freeShippingIncluded: shippingCalc.qualifiesFreeShipping,
    pricingMode: shippingCalc.hiddenMarkupUsd > 0 ? "national_outside_pedernales" : "pedernales_local",
    unitDisplayUniform: canDistributeUniformly,
    compactLabel,
    arithmeticBreakdown,
  };
}

// ---------------------------------------------------------------------------
// DETECCIÓN HONESTA DE FILTROS, CIUDAD, RUC Y DATOS DE CLIENTE
// ---------------------------------------------------------------------------

/**
 * Verifica si el CLIENTE (exclusivamente en sus propios mensajes, ignorando el texto
 * prellenado del anuncio CTWA `[AD-B12]`) realmente solicitó o mencionó filtros.
 */
export function didClientMentionFilters(userTexts: string[]): boolean {
  for (const raw of userTexts) {
    const stripped = (raw || "").replace(/^\[AD-[A-Z0-9-]+\][^\n]*/i, "").trim();
    if (!stripped) continue;
    if (/\b(filtro|filtros|filter|aceite\s+y\s+filtro)\b/i.test(normalizeAscii(stripped))) {
      return true;
    }
  }
  return false;
}

const EC_CITY_PATTERNS: Array<{ city: string; regex: RegExp }> = [
  { city: "Pedernales", regex: /\bpedernales\b/i },
  { city: "Cuenca", regex: /\bcuenca\b/i },
  { city: "Quito", regex: /\bquito\b|\btumbaco\b|\bcumbaya\b|\bsangolqui\b/i },
  { city: "Guayaquil", regex: /\bguayaquil\b|\bsamborondon\b|\bduran\b/i },
  { city: "Manta", regex: /\bmanta\b/i },
  { city: "Portoviejo", regex: /\bportoviejo\b/i },
  { city: "Santo Domingo", regex: /\bsanto\s+domingo\b/i },
  { city: "Esmeraldas", regex: /\besmeraldas\b|\batacames\b|\bquininde\b/i },
  { city: "Ambato", regex: /\bambato\b/i },
  { city: "Machala", regex: /\bmachala\b/i },
  { city: "Loja", regex: /\bloja\b/i },
  { city: "Quevedo", regex: /\bquevedo\b/i },
  { city: "Babahoyo", regex: /\bbabahoyo\b/i },
  { city: "Ibarra", regex: /\bibarra\b/i },
  { city: "Riobamba", regex: /\briobamba\b/i },
  { city: "Latacunga", regex: /\blatacunga\b/i },
  { city: "Chone", regex: /\bchone\b/i },
  { city: "El Carmen", regex: /\bel\s+carmen\b/i },
  { city: "Jama", regex: /\bjama\b/i },
  { city: "San Vicente", regex: /\bsan\s+vicente\b/i },
  { city: "Bahía de Caráquez", regex: /\bbahia\b/i },
  { city: "Milagro", regex: /\bmilagro\b/i },
  { city: "Lago Agrio", regex: /\blago\s+agrio\b/i },
  { city: "Tena", regex: /\btena\b/i },
  { city: "Puyo", regex: /\bpuyo\b/i },
  { city: "Macas", regex: /\bmacas\b/i },
  { city: "Tulcán", regex: /\btulcan\b/i },
  { city: "Santa Elena", regex: /\bsanta\s+elena\b|\bsalinas\b|\bla\s+libertad\b/i },
];

export function extractEcuadorCity(rawText: string): string | null {
  const norm = normalizeAscii(rawText);
  for (const item of EC_CITY_PATTERNS) {
    if (item.regex.test(norm)) return item.city;
  }
  return null;
}

export function extractRucOrCedula(rawText: string): string | null {
  const cleaned = (rawText || "").replace(/[-\s]/g, " ");
  const withLabel = cleaned.match(/\b(?:ruc|cedula|ci|c\.i\.)\s*[:#]?\s*(\d{10}(?:001)?)\b/i);
  if (withLabel) return withLabel[1];
  const ruc13 = cleaned.match(/\b(\d{10}001)\b/);
  if (ruc13) return ruc13[1];
  return null;
}

export function extractExplicitHumanName(rawText: string): string | null {
  const m = (rawText || "").match(
    /\b(?:mi\s+nombre\s+es|me\s+llamo|soy|a\s+nombre\s+de|nombre\s*:)\s+([A-Za-zÁÉÍÓÚáéíóúÑñ]{2,20}(?:\s+[A-Za-zÁÉÍÓÚáéíóúÑñ]{2,20}){0,2})/i
  );
  if (!m) return null;
  return sanitizeCustomerName(m[1]);
}

// ---------------------------------------------------------------------------
// REGLA 3 — RESPUESTA HUMANA PRE-CIERRE EN VIVO (PROHIBIDO ENFRIAR LA VENTA)
// ---------------------------------------------------------------------------

/**
 * Genera la respuesta en vivo que Milo envía al cliente cuando detecta un pedido
 * de volumen/flota: confirma stock + subtotal aritmético exacto desde el catálogo
 * y hace 1 sola pregunta ágil y humana para destrabar el cierre.
 */
export function buildLiveBulkPreCloseReply(params: {
  bulkQuote: BulkCatalogQuote;
  customerName?: string | null;
  city?: string | null;
  hasRuc?: boolean;
  clientMentionedFilters?: boolean;
  isFirstGreeting?: boolean;
  escalateToAdvisor?: boolean;
}): string {
  const safeName = sanitizeCustomerName(params.customerName);
  const greeting =
    params.isFirstGreeting === false
      ? safeName
        ? `¡Perfecto, ${safeName.split(" ")[0]}!`
        : "¡Perfecto!"
      : `${buildWarmEcuadorianGreeting(safeName)}.`;

  const linesBlock = params.bulkQuote.unitDisplayUniform
    ? params.bulkQuote.lines
        .map((l) => `• ${l.qty} × ${l.brand} ${l.specLabel} — ${formatUsd(l.unitPriceIva)} c/u = *${formatUsd(l.lineSubtotalUsd)}*`)
        .join("\n")
    : params.bulkQuote.lines
        .map((l) => `• ${l.qty} × ${l.brand} ${l.specLabel}`)
        .join("\n");

  const freeShippingBadge = params.bulkQuote.freeShippingIncluded
    ? params.city && normalizeAscii(params.city) === "pedernales"
      ? "🚚 *ENVÍO A DOMICILIO GRATIS en Pedernales* (precio directo de bodega)"
      : params.city
      ? `🚚 *¡ENVÍO GRATIS INCLUIDO a ${params.city} (<48h)!*`
      : "🚚 *¡ENVÍO GRATIS INCLUIDO a todo el Ecuador (<48h)!*"
    : "";

  const isEscalated = Boolean(params.escalateToAdvisor);
  const cityNote = isEscalated
    ? params.city
      ? `Ya pasé tu requerimiento prioritario a gerencia para validar tu condición especial y coordinar tu despacho gratis a *${params.city}*.`
      : `Ya pasé tu requerimiento prioritario a gerencia para validar tu condición especial y coordinar tu despacho gratis a todo el Ecuador (<48h).`
    : params.city
    ? `Incluye *factura electrónica SRI* y cada combo trae su *filtro pesado + Cockpit Care con esponja de regalo*, listo para coordinar tu despacho gratis a *${params.city}*.`
    : `Incluye *factura electrónica SRI* y cada combo trae su *filtro pesado + Cockpit Care con esponja de regalo*, listo para despacharlo gratis a tu ciudad (<48h).`;

  // 1 sola pregunta conversacional ágil que pide únicamente lo faltante para cerrar autónomamente
  const missingPrompts: string[] = [];
  if (!params.city) missingPrompts.push("la *ciudad y sector exacto* de entrega");
  if (!safeName && !params.hasRuc) missingPrompts.push("tu *nombre o RUC*");
  else if (!params.hasRuc) missingPrompts.push("tu *RUC/cédula* para factura SRI");
  if (params.clientMentionedFilters) {
    missingPrompts.push("la *marca, modelo y año* de los vehículos para sumarte los filtros exactos");
  }

  let closingQuestion: string;
  if (missingPrompts.length === 0) {
    closingQuestion = isEscalated
      ? "¿Deseas agregar algún detalle adicional mientras gerencia te confirma?"
      : "¿Confirmamos tu pedido para registrarlo ahora mismo con factura SRI y envío gratis?";
  } else if (missingPrompts.length === 1) {
    closingQuestion = isEscalated
      ? `Para agilizar tu proforma y despacho gratis, ¿me ayudas confirmando ${missingPrompts[0]}?`
      : `Para registrarte el pedido ahora mismo con envío gratis, ¿me ayudas confirmando ${missingPrompts[0]}?`;
  } else {
    const last = missingPrompts.pop();
    closingQuestion = isEscalated
      ? `Para dejarte lista la proforma oficial con envío gratis, ¿me ayudas con ${missingPrompts.join(", ")} y ${last}?`
      : `Para registrarte el pedido y coordinar tu despacho gratis, ¿me ayudas con ${missingPrompts.join(", ")} y ${last}?`;
  }

  return (
    `${greeting} Sí tenemos stock inmediato de tus *${params.bulkQuote.totalUnits} canecas MANNOL 20L* (${params.bulkQuote.compactLabel}):\n` +
    `${linesBlock}\n` +
    `*Total referencial c/IVA:* *${formatUsd(params.bulkQuote.subtotalUsd)}*` +
    (freeShippingBadge ? `\n${freeShippingBadge}` : "") +
    `\n\n${cityNote}\n` +
    `${closingQuestion}`
  );
}

// ---------------------------------------------------------------------------
// REGLA 4 — ESCALAMIENTO VERIFICADO Y HONESTO PARA EDWIN (TELEGRAM / WHATSAPP)
// + COMPUERTA SEDE LOCAL PEDERNALES + COMPUERTA ANTI-PROMESA SIN COBRO (#115)
// ---------------------------------------------------------------------------

const PEDERNALES_LOCAL_ZONE_RX =
  /\b(pedernales|cojim[ií]es|atahualpa|10\s+de\s+agosto|diez\s+de\s+agosto|v[ií]a\s+al\s+carmen|malec[oó]n|la\s+chorrera|pedernales\s+centro)\b/i;

export function isPedernalesLocalZone(city?: string | null): boolean {
  const clean = normalizeAscii(city || "").trim();
  if (!clean) return false;
  return PEDERNALES_LOCAL_ZONE_RX.test(clean);
}

export function detectDeliveryModality(params: {
  city?: string | null;
  text?: string | null;
  existingModality?: DeliveryModality | null;
}): DeliveryModality {
  const normText = normalizeAscii(params.text || "");
  const isLocal = isPedernalesLocalZone(params.city);

  const confirmedPickupRx =
    /\b(paso\s+(?:retirando|a\s+retirar|por\s+el\s+local)|voy\s+(?:al\s+local|a\s+retirar|a\s+la\s+tienda|retirando)|retiro\s+en\s+(?:el\s+)?(?:local|tienda|bodega)\s+(?:hoy|ahora|mas\s+tarde|con\s+(?:efectivo|tarjeta|transferencia))?|pago\s+en\s+(?:el\s+)?(?:local|caja)|voy\s+con\s+(?:efectivo|tarjeta))\b/;
  const softPickupRx =
    /\b(retiro\s+en\s+(?:el\s+)?(?:local|tienda|bodega)|retirar\s+en\s+(?:el\s+)?(?:local|tienda|bodega)|en\s+tienda|en\s+bodega)\b/;
  const localDeliveryRx =
    /\b(a\s+domicilio|entrega\s+(?:a\s+)?domicilio|delivery|envio\s+a\s+mi\s+(?:casa|taller|direccion)|me\s+(?:la|lo)\s+(?:traen|envian\s+aqui|vienen\s+a\s+instalar)|vengan\s+a\s+instalar)\b/;

  if (isLocal) {
    if (confirmedPickupRx.test(normText)) return "RETIRO_EN_LOCAL_CONFIRMADO";
    if (softPickupRx.test(normText)) return "RETIRO_EN_LOCAL";
    if (localDeliveryRx.test(normText)) return "ENTREGA_DOMICILIO_PEDERNALES";
    if (
      params.existingModality === "RETIRO_EN_LOCAL_CONFIRMADO" ||
      params.existingModality === "RETIRO_EN_LOCAL" ||
      params.existingModality === "ENTREGA_DOMICILIO_PEDERNALES"
    ) {
      return params.existingModality;
    }
    return "PENDIENTE";
  }

  if (params.city && normalizeAscii(params.city).trim().length > 0) {
    return "ENVIO_NACIONAL";
  }

  if (confirmedPickupRx.test(normText)) return "RETIRO_EN_LOCAL_CONFIRMADO";
  if (softPickupRx.test(normText)) return "RETIRO_EN_LOCAL";
  return params.existingModality || "PENDIENTE";
}

export function resolveEscalationPaymentBadge(params: {
  comprobanteRecibido?: boolean | null;
  modalidadEntrega?: DeliveryModality | null;
  orderPaymentStatus?: string | null;
}): { status: EscalationPaymentStatusBadge; label: string } {
  const orderPaidOrAttached =
    params.orderPaymentStatus === "pending_verification" || params.orderPaymentStatus === "verified";
  if (params.comprobanteRecibido || orderPaidOrAttached) {
    return { status: "COMPROBANTE_ADJUNTO", label: "🟢 COMPROBANTE ADJUNTO" };
  }
  if (
    params.modalidadEntrega === "RETIRO_EN_LOCAL" ||
    params.modalidadEntrega === "RETIRO_EN_LOCAL_CONFIRMADO"
  ) {
    return { status: "PAGO_LOCAL_POR_CONFIRMAR", label: "🟡 PAGO EN LOCAL POR CONFIRMAR" };
  }
  return { status: "SIN_COMPROBANTE", label: "🔴 SIN COMPROBANTE" };
}

export function formatDeliveryModalityLabel(
  modality: DeliveryModality,
  city?: string | null
): string {
  switch (modality) {
    case "RETIRO_EN_LOCAL_CONFIRMADO":
      return "RETIRO EN LOCAL CONFIRMADO (efectivo / tarjeta / transferencia en caja)";
    case "RETIRO_EN_LOCAL":
      return "RETIRO EN LOCAL (efectivo / tarjeta / transferencia en caja)";
    case "ENTREGA_DOMICILIO_PEDERNALES":
      return "ENTREGA A DOMICILIO PEDERNALES (requiere pago confirmado previo)";
    case "ENVIO_NACIONAL":
      return city
        ? `ENVÍO NACIONAL a ${city} (guía solo tras comprobante confirmado)`
        : "ENVÍO NACIONAL (guía solo tras comprobante confirmado)";
    default:
      return isPedernalesLocalZone(city)
        ? "PENDIENTE EN PEDERNALES (confirmar ¿Retiro en local o Domicilio?)"
        : "PENDIENTE POR CONFIRMAR";
  }
}

export function formatTimeHHMMEC(ts?: string | Date | null): string {
  if (!ts) return "--:--";
  const d = ts instanceof Date ? ts : new Date(String(ts));
  if (Number.isNaN(d.getTime())) return "--:--";
  try {
    return new Intl.DateTimeFormat("es-EC", {
      timeZone: "America/Guayaquil",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return "--:--";
  }
}

export function formatRecentTranscriptForAlert(
  messages?: TranscriptMessageSnippet[] | null,
  maxItems = 6
): string {
  if (!Array.isArray(messages) || messages.length === 0) {
    return "• (Sin historial previo registrado todavía)";
  }
  const slice = messages.slice(-Math.max(1, maxItems));
  return slice
    .map((m) => {
      const hhmm = formatTimeHHMMEC(m.createdAt);
      const speaker =
        m.role === "user"
          ? "Cliente"
          : m.intentTag === "human_telegram_reply" || m.intentTag === "human_admin_reply"
          ? "Asesor"
          : "Milo";
      const cleanBody = String(m.content || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 210);
      return `• [${hhmm}] ${speaker}: ${cleanBody || "(vacío)"}`;
    })
    .join("\n");
}

export function escapeTelegramHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function buildEscalationInlineKeyboard(
  phoneDigits: string,
  opts?: { isSandboxTest?: boolean }
): Record<string, unknown> | undefined {
  const digits = String(phoneDigits || "").replace(/[^\d]/g, "");
  if (digits.length < 9) return undefined;
  const p = opts?.isSandboxTest ? "lptest" : "lp";
  return {
    inline_keyboard: [
      [
        { text: "📲 Enviar a Gene", callback_data: `${p}:gene:${digits}` },
        { text: "🏪 Enviar a Mostrador Pedernales", callback_data: `${p}:mostrador:${digits}` },
      ],
      [
        { text: "✍️ Solucionar Yo Directo", callback_data: `${p}:reply:${digits}` },
        { text: "📜 Historial", callback_data: `${p}:h:${digits}` },
      ],
      [{ text: "🤖 Devolver a Milo", callback_data: `${p}:bot:${digits}` }],
    ],
  };
}

function describeMissingFieldKeys(keys: string[]): string {
  const labels: Record<string, string> = {
    ciudad: "Ciudad/sector exacto de entrega",
    nombre_ruc: "Nombre y/o RUC para proforma SRI",
    filtros_vehiculos: "Marca, modelo y año de vehículos (para cotizar filtros)",
    cantidades: "Cantidades y viscosidades exactas",
    flete: "Valor exacto de flete según destino y peso",
    modalidad_entrega:
      "Modalidad en Pedernales (¿Retiro en local con efectivo/tarjeta/transferencia o Entrega a domicilio con pago previo?)",
    pago_en_local: "Confirmar hora de retiro y medio de pago en caja (efectivo, tarjeta o transferencia)",
    comprobante_pago: "Comprobante de pago/transferencia (bloqueo activo antes de despachar mercadería)",
  };
  return keys.map((k) => labels[k] || k).join(" · ");
}

export function buildVerifiedEscalationPayload(params: {
  bulkQuote?: BulkCatalogQuote | null;
  cleanMessage: string;
  customerName?: string | null;
  city?: string | null;
  rucCedula?: string | null;
  vehicleLabel?: string | null;
  quotedTotalUsd?: number | null;
  selectedSkusLabel?: string | null;
  clientMentionedFilters: boolean;
  hasUnmappedHeavy?: boolean;
  reasonOverride?: string;
  urgency?: "alta" | "media" | "baja";
  dispatchTimingPhrase?: string;
  comprobanteRecibido?: boolean | null;
  modalidadEntrega?: DeliveryModality | null;
  orderPaymentStatus?: string | null;
}): VerifiedEscalationPayload {
  const safeName = sanitizeCustomerName(params.customerName);
  const greetingPrefix = buildWarmEcuadorianGreeting(safeName);
  const isPedernalesLocal = isPedernalesLocalZone(params.city);
  const modalidadEntrega = detectDeliveryModality({
    city: params.city,
    text: params.cleanMessage,
    existingModality: params.modalidadEntrega ?? null,
  });
  const comprobanteRecibido = Boolean(
    params.comprobanteRecibido ||
      params.orderPaymentStatus === "pending_verification" ||
      params.orderPaymentStatus === "verified"
  );
  const paymentBadge = resolveEscalationPaymentBadge({
    comprobanteRecibido,
    modalidadEntrega,
    orderPaymentStatus: params.orderPaymentStatus ?? null,
  });

  const timingNational =
    params.dispatchTimingPhrase ||
    "dejarlo separado hoy en bodega y despacharlo en el primer turno hábil con foto de tu guía apenas salga a ruta";

  // 1. Qué confirmó realmente el cliente (aritmética en código)
  const confirmedParts: string[] = [];
  if (params.bulkQuote) {
    for (const l of params.bulkQuote.lines) {
      confirmedParts.push(`• ${l.formattedLine} [${l.sku}]`);
    }
    const internalMarginNote =
      params.bulkQuote.hiddenShippingMarkupUsd > 0
        ? ` [INTERNO EDWIN: base Pedernales ${formatUsd(params.bulkQuote.baseSubtotalUsd)} + ${formatUsd(params.bulkQuote.hiddenShippingMarkupUsd)} logístico oculto · ENVÍO GRATIS INCLUIDO]`
        : " [Precio directo bodega Pedernales · sede local]";
    confirmedParts.push(
      `• Resumen: ${params.bulkQuote.compactLabel} → Total cotizado al cliente c/IVA: *${formatUsd(params.bulkQuote.subtotalUsd)}* (${params.bulkQuote.arithmeticBreakdown})${internalMarginNote}`
    );
  } else if (params.quotedTotalUsd !== null && params.quotedTotalUsd !== undefined) {
    const scopeLabel = isPedernalesLocal
      ? "precio sede Pedernales"
      : "envío gratis incluido desde $35";
    confirmedParts.push(
      `• ${params.selectedSkusLabel || "Cotización catálogo"} — Total referencial c/IVA (${scopeLabel}): *${formatUsd(params.quotedTotalUsd)}*`
    );
  } else {
    confirmedParts.push(`• Solicitud cliente: "${normalizeBulkOrderText(params.cleanMessage).slice(0, 180)}"`);
  }
  if (params.city) confirmedParts.push(`• Destino confirmado: *${params.city}*`);
  confirmedParts.push(`• Modalidad: *${formatDeliveryModalityLabel(modalidadEntrega, params.city)}*`);
  if (params.vehicleLabel) confirmedParts.push(`• Vehículo(s): *${params.vehicleLabel}*`);
  if (params.rucCedula) confirmedParts.push(`• RUC/CI: *${params.rucCedula}*`);
  if (safeName) confirmedParts.push(`• Nombre confirmado: *${safeName}*`);

  // 2. Qué dato falta realmente — COMPUERTA DURA ANTI-PROMESA SIN COBRO + SEDE LOCAL PEDERNALES
  const missingKeys: string[] = [];
  if (!params.city) missingKeys.push("ciudad");
  if (!safeName && !params.rucCedula) missingKeys.push("nombre_ruc");
  if ((params.clientMentionedFilters || params.hasUnmappedHeavy) && !params.vehicleLabel) {
    missingKeys.push("filtros_vehiculos");
  }
  if (!params.bulkQuote && params.quotedTotalUsd == null) {
    missingKeys.push("cantidades");
  }
  if (isPedernalesLocal) {
    if (modalidadEntrega === "PENDIENTE") {
      missingKeys.push("modalidad_entrega");
    } else if (modalidadEntrega === "ENTREGA_DOMICILIO_PEDERNALES" && !comprobanteRecibido) {
      missingKeys.push("comprobante_pago");
    } else if (modalidadEntrega === "RETIRO_EN_LOCAL" && !comprobanteRecibido) {
      missingKeys.push("pago_en_local");
    }
  } else if (!comprobanteRecibido) {
    missingKeys.push("comprobante_pago");
  }

  // PROHIBICIÓN ABSOLUTA (#115): Jamás emitir "Ningún dato comercial pendiente / listo para despachar"
  // si comprobanteRecibido === false y modalidadEntrega !== "RETIRO_EN_LOCAL_CONFIRMADO".
  let missingFieldsAsked: string;
  if (missingKeys.length > 0) {
    missingFieldsAsked = describeMissingFieldKeys(missingKeys);
  } else if (comprobanteRecibido) {
    missingFieldsAsked =
      "Comprobante adjunto — verificar acreditación real en Banco Pichincha antes de autorizar entrega o despacho.";
  } else if (modalidadEntrega === "RETIRO_EN_LOCAL_CONFIRMADO") {
    missingFieldsAsked =
      "Retiro en local Pedernales confirmado — cobrar en caja (efectivo, tarjeta o transferencia) al entregar.";
  } else {
    missingFieldsAsked = describeMissingFieldKeys(["comprobante_pago"]);
  }

  // 3. Motivo honesto y concreto
  const reason =
    params.reasonOverride ||
    (params.hasUnmappedHeavy
      ? "Flota B2B / vehículos pesados sin filtros mapeados"
      : params.bulkQuote
      ? `Pedido mayorista (${params.bulkQuote.totalUnits} canecas 20L: ${params.bulkQuote.compactLabel})`
      : isPedernalesLocal
      ? "Coordinar retiro en local o entrega urbana en Pedernales"
      : params.city
      ? `Coordinar despacho nacional a ${params.city}`
      : "Atención comercial de asesor");

  // 4. Mensaje humano sugerido 100% verificado (CERO "foto de guía" en Pedernales, CERO despacho sin cobro)
  const totalTxt =
    params.bulkQuote
      ? `${formatUsd(params.bulkQuote.subtotalUsd)} c/IVA`
      : params.quotedTotalUsd !== null && params.quotedTotalUsd !== undefined
      ? `${formatUsd(params.quotedTotalUsd)} c/IVA`
      : "cotización de catálogo";

  let suggestedReply: string;
  if (isPedernalesLocal) {
    // SEDE LOCAL PEDERNALES: PROHIBIDO hablar de guía interprovincial o prometer despacho sin cobro
    if (comprobanteRecibido) {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Recibimos tu comprobante (${totalTxt}) y estamos verificando la acreditación en banco para coordinar tu entrega o retiro en Pedernales enseguida.`;
    } else if (modalidadEntrega === "RETIRO_EN_LOCAL" || modalidadEntrega === "RETIRO_EN_LOCAL_CONFIRMADO") {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Te esperamos en nuestro local en Pedernales (Vía al Carmen, frente a la gasolinera, Lun–Sáb 08:00–18:00) para tu pedido (${totalTxt}). En caja aceptamos efectivo, tarjeta o transferencia. ¿A qué hora aproximada pasarías?`;
    } else if (modalidadEntrega === "ENTREGA_DOMICILIO_PEDERNALES") {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Con gusto coordinamos tu entrega a domicilio en Pedernales (${totalTxt}). Para sacar la mercadería necesitamos confirmar el pago previo por transferencia (Banco Pichincha Cta. 2216090525 — Adrian Mosquera) y que nos envíes la foto del comprobante; si prefieres pagar en efectivo o tarjeta, puedes retirar directo en nuestro local (Vía al Carmen, frente a la gasolinera). ¿Cómo prefieres hacerlo?`;
    } else {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Ya tengo tu consulta (${totalTxt}) en Pedernales. ¿Prefieres retirar en nuestro local (Vía al Carmen, frente a la gasolinera; aceptamos efectivo, tarjeta o transferencia en caja) o entrega a domicilio en Pedernales (previa confirmación de pago por transferencia)?`;
    }
  } else if (params.bulkQuote) {
    const orderDesc = `${params.bulkQuote.totalUnits} canecas MANNOL 20L (${params.bulkQuote.compactLabel}, total referencial ${formatUsd(params.bulkQuote.subtotalUsd)} c/IVA con ENVÍO GRATIS incluido)`;
    const destClause = params.city ? ` hacia ${params.city}` : "";
    const filterClause = params.clientMentionedFilters
      ? params.vehicleLabel
        ? ` y reviso también los filtros exactos para ${params.vehicleLabel}`
        : " y si me indicas marca, modelo y año de tus vehículos te sumo los filtros exactos"
      : "";

    const askParts: string[] = [];
    if (!params.city) askParts.push("la ciudad y sector exacto de entrega");
    if (!safeName && !params.rucCedula) askParts.push("tu nombre o RUC");

    const closingClause =
      askParts.length > 0
        ? ` ¿Me confirmas ${askParts.join(" y ")} para enviarte la proforma oficial?`
        : comprobanteRecibido
        ? ` Recibimos tu comprobante; apenas verifiquemos la acreditación procedemos a ${timingNational}.`
        : ` Enseguida te confirmo la escala mayorista y datos de transferencia para, una vez recibido y verificado tu comprobante, ${timingNational}.`;

    suggestedReply =
      `${greetingPrefix}, soy el asesor comercial de LíderPro Pedernales. ` +
      `Ya tengo tu pedido de ${orderDesc}${destClause}${filterClause} listo para revisarte precio mayorista.${closingClause}`;
  } else {
    const cityTxt = params.city || "tu ciudad";
    const filterNote =
      params.clientMentionedFilters || params.hasUnmappedHeavy
        ? " Estoy revisando los filtros exactos para tus unidades."
        : "";
    if (comprobanteRecibido) {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Recibimos tu comprobante (${totalTxt} hacia ${cityTxt}); apenas verifiquemos la acreditación procedemos a ${timingNational}.`;
    } else {
      suggestedReply =
        `${greetingPrefix}, soy el asesor de LíderPro Pedernales. ` +
        `Tu cotización (${totalTxt}, con ENVÍO GRATIS incluido a ${cityTxt}) está lista.${filterNote} ` +
        `Para coordinar el despacho y enviarte foto de guía apenas salga, por favor confírmanos tu transferencia (Banco Pichincha Cta. 2216090525 — Adrian Mosquera) y envíanos la foto del comprobante.`;
    }
  }

  const howToHandle = isPedernalesLocal
    ? `1) Cliente en sede local Pedernales: NO ofrecer guía interprovincial.\n` +
      `2) Confirmar modalidad: Retiro en local (efectivo/tarjeta/transferencia en caja) vs Domicilio Pedernales (exigir comprobante verificado antes de sacar mercadería).`
    : params.bulkQuote
    ? `1) Mantén coherencia con el total cotizado al cliente (${formatUsd(params.bulkQuote.subtotalUsd)} c/IVA con envío gratis incluido; base bodega ${formatUsd(params.bulkQuote.baseSubtotalUsd)}) y aplica escala mayorista real sin mencionar el ajuste logístico de $5.\n` +
      `2) ${params.city ? `Envía proforma SRI y exige comprobante acreditado antes de despachar a ${params.city}.` : "Al recibir la ciudad de entrega, envía proforma oficial SRI y solicita comprobante previo al despacho."}`
    : `1) Revisa el resumen verificado sin contradecir precios de catálogo (envío gratis incluido desde $35).\n` +
      `2) Exige comprobante verificado antes de despachar y emitir guía a ${params.city || "la ciudad acordada"}.`;

  const actionNeeded = isPedernalesLocal
    ? `Confirmar modalidad en Pedernales (${formatDeliveryModalityLabel(modalidadEntrega, params.city)}) y cobro (${paymentBadge.label}).`
    : params.bulkQuote
    ? `Validar escala mayorista sobre ${params.bulkQuote.compactLabel} (${formatUsd(params.bulkQuote.subtotalUsd)} c/IVA) y confirmar cobro (${paymentBadge.label}).`
    : `Atender ${reason} (${paymentBadge.label}).`;

  return {
    reason,
    urgency: params.urgency || "alta",
    confirmedByClient: confirmedParts.join("\n"),
    missingFieldsAsked,
    missingFieldKeys: missingKeys,
    suggestedReply,
    howToHandle,
    actionNeeded,
    shortClientLabel: params.bulkQuote
      ? `la mejor escala mayorista y proforma para tus ${params.bulkQuote.totalUnits} canecas`
      : isPedernalesLocal
      ? "tu retiro en local o entrega en Pedernales"
      : params.city
      ? `el envío y cierre hacia ${params.city}`
      : "los detalles de tu pedido",
    clientMentionedFilters: params.clientMentionedFilters,
    modalidadEntrega,
    comprobanteRecibido,
    paymentStatus: paymentBadge.status,
    paymentStatusLabel: paymentBadge.label,
    isPedernalesLocal,
  };
}

/**
 * Formatea el bloque oficial `🚨 ESCALAMIENTO MILO` (formato WhatsApp / texto plano)
 * con estado real de cobro, modalidad, últimos 6 mensajes con hora exacta y mensaje sugerido.
 */
export function formatVerifiedEscalationAlert(params: {
  urgency: "alta" | "media" | "baja";
  customerName?: string | null;
  contactRef: string;
  city?: string | null;
  adTag?: string | null;
  reason: string;
  confirmedByClient: string;
  missingFieldsAsked: string;
  suggestedReply: string;
  isUpdate?: boolean;
  paymentStatusLabel?: string | null;
  modalidadEntrega?: DeliveryModality | null;
  recentMessages?: TranscriptMessageSnippet[] | null;
}): string {
  const safeName = sanitizeCustomerName(params.customerName) || "Sin nombre confirmado";
  const cityLabel = params.city || "Por confirmar";
  const adTagLabel = params.adTag || "Orgánico";
  const paymentLabel = params.paymentStatusLabel || "🔴 SIN COMPROBANTE";
  const modalityLabel = formatDeliveryModalityLabel(
    params.modalidadEntrega || (isPedernalesLocalZone(params.city) ? "PENDIENTE" : "ENVIO_NACIONAL"),
    params.city
  );
  const transcriptBlock = formatRecentTranscriptForAlert(params.recentMessages, 6);
  const header = params.isUpdate
    ? `🔄 *ACTUALIZACIÓN ESCALAMIENTO MILO — [URGENCIA: ${params.urgency.toUpperCase()}]*`
    : `🚨 *ESCALAMIENTO MILO — [URGENCIA: ${params.urgency.toUpperCase()}]*`;

  return (
    `${header}\n` +
    `*Cliente:* ${safeName} | ${params.contactRef} | ${cityLabel} | ${adTagLabel}\n` +
    `💳 *ESTADO DE COBRO:* ${paymentLabel}\n` +
    `📦 *MODALIDAD:* ${modalityLabel}\n` +
    `*Motivo:* ${params.reason}\n` +
    `✅ *CONFIRMADO POR CLIENTE:*\n${params.confirmedByClient}\n` +
    `❓ *DATO FALTANTE QUE MILO YA LE PREGUNTÓ:*\n• ${params.missingFieldsAsked}\n` +
    `🗣️ *ÚLTIMOS 6 MENSAJES:*\n${transcriptBlock}\n` +
    `💬 *MENSAJE HUMANO SUGERIDO:*\n"${params.suggestedReply}"`
  );
}

function formatCompactModalityForCard(
  modalidad: DeliveryModality | null | undefined,
  city?: string | null
): string {
  const isLocal = isPedernalesLocalZone(city);
  if (modalidad === "RETIRO_EN_LOCAL" || modalidad === "RETIRO_EN_LOCAL_CONFIRMADO") {
    return "Mostrador Pedernales";
  }
  if (modalidad === "ENTREGA_DOMICILIO_PEDERNALES") {
    return "Domicilio Pedernales";
  }
  if (isLocal) {
    return "Mostrador / Domicilio Pedernales";
  }
  return city ? `Envío Nacional (${city})` : "Envío Nacional";
}

function formatCompactPaymentForCard(
  paymentStatusLabel?: string | null,
  modalidad?: DeliveryModality | null,
  comprobanteRecibido?: boolean | null
): string {
  const up = String(paymentStatusLabel || "").toUpperCase();
  if (comprobanteRecibido || up.includes("COMPROBANTE ADJUNTO") || up.includes("VERIFICADO") || up.includes("PAGADO")) {
    return "🟢 Comprobante adjunto";
  }
  if (modalidad === "RETIRO_EN_LOCAL" || modalidad === "RETIRO_EN_LOCAL_CONFIRMADO" || up.includes("PAGO EN LOCAL")) {
    return "🟡 Pago en local";
  }
  return "🔴 Pendiente de pago";
}

function extractCompactDetailLine(confirmedByClient: string, fallbackReason: string): string {
  const cleanedLines = String(confirmedByClient || "")
    .split("\n")
    .map((l) => l.replace(/^[•\-*]\s*/, "").replace(/\*/g, "").replace(/\[INTERNO EDWIN:[^\]]*\]/gi, "").trim())
    .filter(
      (l) =>
        Boolean(l) &&
        !/^(Destino confirmado|Modalidad|Nombre confirmado|RUC\/CI|Resumen):/i.test(l)
    );
  const joined = cleanedLines.slice(0, 2).join(" · ").replace(/\s+/g, " ").trim();
  return (joined || fallbackReason || "Consulta por confirmar").slice(0, 140);
}

function extractCompactAmountUsd(confirmedByClient: string, quotedTotalUsd?: number | null): string {
  if (typeof quotedTotalUsd === "number" && Number.isFinite(quotedTotalUsd) && quotedTotalUsd > 0) {
    return `$${quotedTotalUsd.toFixed(2)} USD`;
  }
  const m = String(confirmedByClient || "").match(/\$\s?(\d+(?:\.\d{2})?)/);
  if (m) return `$${Number(m[1]).toFixed(2)} USD`;
  return "Por confirmar";
}

function extractGroupedLastUserMessages(recentMessages?: TranscriptMessageSnippet[] | null): string {
  if (!Array.isArray(recentMessages) || recentMessages.length === 0) {
    return "(sin mensaje reciente)";
  }
  const userMsgs = recentMessages
    .filter((m) => m.role === "user" && String(m.content || "").trim())
    .slice(-3)
    .map((m) => String(m.content || "").replace(/\s+/g, " ").trim());
  if (userMsgs.length === 0) return "(sin mensaje reciente)";
  return userMsgs.join(" | ").slice(0, 180);
}

/**
 * Formato Ejecutivo Limpio de 6 Líneas para Telegram Bot API (`parse_mode: "HTML"`).
 * Cero relleno, escaneable en 1 segundo, inmune a caracteres especiales y compatible con Reply nativo + /r.
 */
export function formatVerifiedEscalationAlertHtml(params: {
  urgency: "alta" | "media" | "baja";
  customerName?: string | null;
  phoneDigits?: string | null;
  contactRef: string;
  city?: string | null;
  adTag?: string | null;
  adId?: string | null;
  reason: string;
  confirmedByClient: string;
  missingFieldsAsked: string;
  suggestedReply: string;
  isUpdate?: boolean;
  paymentStatusLabel?: string | null;
  modalidadEntrega?: DeliveryModality | null;
  comprobanteRecibido?: boolean | null;
  quotedTotalUsd?: number | null;
  isReadyForDispatch?: boolean;
  recentMessages?: TranscriptMessageSnippet[] | null;
  isSandboxTest?: boolean;
}): string {
  const safeName = sanitizeCustomerName(params.customerName) || "Cliente WhatsApp";
  const cityLabel = params.city || "Por confirmar";
  const originLabel = params.adId
    ? `Meta Ad ${params.adId}${params.adTag ? ` (${params.adTag})` : ""}`
    : params.adTag && !params.adTag.startsWith("ORG")
    ? `Meta Ad ${params.adTag}`
    : "Orgánico";

  const modalityShort = formatCompactModalityForCard(params.modalidadEntrega, params.city);
  const paymentShort = formatCompactPaymentForCard(
    params.paymentStatusLabel,
    params.modalidadEntrega,
    params.comprobanteRecibido
  );
  const readyForDispatch =
    Boolean(params.isReadyForDispatch) ||
    paymentShort.startsWith("🟢") ||
    params.modalidadEntrega === "RETIRO_EN_LOCAL_CONFIRMADO";

  const sandboxTag = params.isSandboxTest ? "🧪 [SIMULACIÓN SEGURA] " : "";
  const statusHeader = readyForDispatch
    ? `🟢 <b>VENTA LISTA PARA DESPACHO</b>`
    : `🟡 <b>APOYO REQUERIDO</b>`;

  const digits = String(params.phoneDigits || "").replace(/[^\d]/g, "");
  const clickablePhone = digits
    ? `<a href="https://wa.me/${escapeTelegramHtml(digits)}"><code>+${escapeTelegramHtml(digits)}</code></a>`
    : escapeTelegramHtml(params.contactRef);

  const detailLine = extractCompactDetailLine(params.confirmedByClient, params.reason);
  const amountLine = extractCompactAmountUsd(params.confirmedByClient, params.quotedTotalUsd);
  const actionOneLine = String(params.reason || params.missingFieldsAsked || "Revisar y responder al cliente")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  const lastClientGrouped = extractGroupedLastUserMessages(params.recentMessages);

  return [
    `${sandboxTag}${statusHeader} · ${escapeTelegramHtml(originLabel)}`,
    `👤 <b>Cliente:</b> ${escapeTelegramHtml(safeName)} · ${clickablePhone} · ${escapeTelegramHtml(cityLabel)} / ${escapeTelegramHtml(modalityShort)}`,
    `🛒 <b>Detalle:</b> ${escapeTelegramHtml(detailLine)}`,
    `💵 <b>Cobro:</b> ${escapeTelegramHtml(amountLine)} · ${escapeTelegramHtml(paymentShort)}`,
    `📌 <b>Acción / Motivo:</b> ${escapeTelegramHtml(actionOneLine)}`,
    `💬 <b>Último del cliente:</b> "${escapeTelegramHtml(lastClientGrouped)}"`,
  ].join("\n");
}

/**
 * Construye la orden limpia lista para ejecutar al transferir un caso por WhatsApp a Gene o Mostrador Pedernales.
 */
export function buildStaffDispatchOrderText(params: {
  target: "gene" | "mostrador";
  customerName?: string | null;
  clientPhoneDigits: string;
  city?: string | null;
  modality?: string | null;
  detail?: string | null;
  amountLabel?: string | null;
  paymentLabel?: string | null;
  actionNote?: string | null;
  lastClientMessage?: string | null;
}): string {
  const roleHeader =
    params.target === "gene"
      ? "📲 *ORDEN TRANSFERIDA A GENE — LÍDERPRO*"
      : "🏪 *ORDEN DE DESPACHO — MOSTRADOR PEDERNALES*";
  const safeName = sanitizeCustomerName(params.customerName) || "Cliente WhatsApp";
  const digits = String(params.clientPhoneDigits || "").replace(/[^\d]/g, "");
  const waLink = digits ? `https://wa.me/${digits}` : "Sin número";
  return [
    roleHeader,
    `👤 Cliente: ${safeName} (${waLink})`,
    `📍 Modalidad: ${params.city || "Pedernales"} · ${params.modality || "Por confirmar"}`,
    `🛒 Detalle: ${params.detail || "Revisar detalle con cliente"}`,
    `💵 Cobro: ${params.amountLabel || "Por confirmar"} · ${params.paymentLabel || "🔴 Pendiente de pago"}`,
    `📌 Acción: ${params.actionNote || "Atender y confirmar entrega/cobro"}`,
    `💬 Último del cliente: "${(params.lastClientMessage || "").slice(0, 180)}"`,
  ].join("\n");
}

// ---------------------------------------------------------------------------
// REGLA 5 — DES-TRABE CONVERSACIONAL POST-ESCALAMIENTO (ANTI-LOOP)
// ---------------------------------------------------------------------------

/**
 * Cuando el cliente responde con datos parciales tras un escalamiento (ej. "Envío a cuenca",
 * su RUC, su nombre o modelos de vehículos), actualiza el contexto, refresca el resumen
 * ejecutivo para Edwin y genera una confirmación natural sin repetir preguntas ya contestadas.
 *
 * Respeta anti-loop:
 * - Si el cliente no aporta datos nuevos (ej. "ok", "gracias"), no responde (silencio limpio).
 * - Si ya hubo intervención manual de un asesor humano, solo actualiza el resumen interno y no pisa el chat.
 * - Máximo 2 respuestas breves de confirmación de datos post-escalamiento.
 */
export function processPostEscalationPartialData(params: {
  inboundText: string;
  existingCity?: string | null;
  existingName?: string | null;
  existingVehicleLabel?: string | null;
  existingContext?: Partial<EscalationContextSnapshot> | null;
  catalogEntries?: BulkCatalogSku[];
  dispatchTimingPhrase?: string;
}): PostEscalationUpdateResult {
  const text = (params.inboundText || "").trim();
  const prevCtx: EscalationContextSnapshot = {
    confirmedLines: Array.isArray(params.existingContext?.confirmedLines)
      ? [...params.existingContext!.confirmedLines]
      : [],
    confirmedSummary: params.existingContext?.confirmedSummary || "",
    confirmedSubtotalUsd: params.existingContext?.confirmedSubtotalUsd ?? null,
    clientMentionedFilters: Boolean(params.existingContext?.clientMentionedFilters),
    askedMissingFields: Array.isArray(params.existingContext?.askedMissingFields)
      ? [...params.existingContext!.askedMissingFields]
      : ["ciudad", "nombre_ruc"],
    collectedFields: { ...(params.existingContext?.collectedFields || {}) },
    postEscalationReplyCount: Number(params.existingContext?.postEscalationReplyCount || 0),
    lastRefreshedAt: params.existingContext?.lastRefreshedAt ?? null,
    lastHumanInterventionAt: params.existingContext?.lastHumanInterventionAt ?? null,
    modalidadEntrega: params.existingContext?.modalidadEntrega ?? null,
    comprobanteRecibido: Boolean(params.existingContext?.comprobanteRecibido),
    paymentStatus: params.existingContext?.paymentStatus ?? null,
    lastSuggestedReply: params.existingContext?.lastSuggestedReply ?? null,
    lastReceiptMediaId: params.existingContext?.lastReceiptMediaId ?? null,
    lastReceiptAt: params.existingContext?.lastReceiptAt ?? null,
  };

  const newFieldKeys: string[] = [];

  // 1. Ciudad
  const detectedCity = extractEcuadorCity(text);
  let updatedCity = params.existingCity || prevCtx.collectedFields.ciudad || null;
  if (detectedCity && normalizeAscii(detectedCity) !== normalizeAscii(updatedCity || "")) {
    updatedCity = detectedCity;
    prevCtx.collectedFields.ciudad = detectedCity;
    newFieldKeys.push("ciudad");
  }

  // 2. RUC / Cédula
  const detectedRuc = extractRucOrCedula(text);
  let updatedRuc = prevCtx.collectedFields.ruc || null;
  if (detectedRuc && detectedRuc !== updatedRuc) {
    updatedRuc = detectedRuc;
    prevCtx.collectedFields.ruc = detectedRuc;
    newFieldKeys.push("ruc");
  }

  // 3. Nombre humano explícito
  const existingSafeName = sanitizeCustomerName(params.existingName);
  const detectedName = extractExplicitHumanName(text);
  let updatedName = existingSafeName;
  if (detectedName && normalizeAscii(detectedName) !== normalizeAscii(existingSafeName || "")) {
    updatedName = detectedName;
    prevCtx.collectedFields.nombre = detectedName;
    newFieldKeys.push("nombre");
  }

  // 4. ¿Mencionó filtros ahora?
  const mentionedFiltersNow = didClientMentionFilters([text]);
  const clientMentionedFilters = prevCtx.clientMentionedFilters || mentionedFiltersNow;
  if (mentionedFiltersNow && !prevCtx.clientMentionedFilters) {
    prevCtx.clientMentionedFilters = true;
    newFieldKeys.push("filtros");
  }

  // 5. ¿Actualizó pedido de canecas o cambió de modo Pedernales <-> Nacional?
  const nextShippingState = resolveHiddenNationalShippingState({
    city: updatedCity,
    adTag: prevCtx.adTag ?? null,
    adId: prevCtx.adId ?? null,
    userText: text,
  });
  const newBulk = quoteBulkCanecaOrderFromCatalog(text, params.catalogEntries, {
    applyHiddenNationalMarkup: nextShippingState.applyHiddenMarkup,
  });
  let activeBulkQuote: BulkCatalogQuote | null = null;
  if (newBulk) {
    prevCtx.confirmedLines = newBulk.lines;
    prevCtx.confirmedSummary = newBulk.compactLabel;
    prevCtx.confirmedBaseSubtotalUsd = newBulk.baseSubtotalUsd;
    prevCtx.confirmedHiddenMarkupUsd = newBulk.hiddenShippingMarkupUsd;
    prevCtx.confirmedSubtotalUsd = newBulk.subtotalUsd;
    prevCtx.pricingMode = newBulk.pricingMode;
    activeBulkQuote = newBulk;
    newFieldKeys.push("pedido_canecas");
  } else if (prevCtx.confirmedLines.length > 0) {
    // Re-calcular con el modo logístico actual (si pasó a Pedernales, aplica precio directo bodega -$5 sin revelar recargo)
    const rawFromLines = prevCtx.confirmedLines.map((l) => `${l.qty} de ${l.specKey}`).join(" y ");
    const recomputed = quoteBulkCanecaOrderFromCatalog(
      `${prevCtx.confirmedLines.reduce((a, l) => a + l.qty, 0)} canecas ${rawFromLines}`,
      params.catalogEntries,
      { applyHiddenNationalMarkup: nextShippingState.applyHiddenMarkup }
    );
    if (recomputed) {
      prevCtx.confirmedLines = recomputed.lines;
      prevCtx.confirmedSummary = recomputed.compactLabel;
      prevCtx.confirmedBaseSubtotalUsd = recomputed.baseSubtotalUsd;
      prevCtx.confirmedHiddenMarkupUsd = recomputed.hiddenShippingMarkupUsd;
      prevCtx.confirmedSubtotalUsd = recomputed.subtotalUsd;
      prevCtx.pricingMode = recomputed.pricingMode;
      activeBulkQuote = recomputed;
    } else {
      const subtotalCents = prevCtx.confirmedLines.reduce(
        (acc, l) => acc + Math.round(l.unitPriceIva * 100) * l.qty,
        0
      );
      const subtotalUsd = roundUsd(subtotalCents);
      const baseUsd = prevCtx.confirmedBaseSubtotalUsd ?? subtotalUsd;
      activeBulkQuote = {
        totalUnits: prevCtx.confirmedLines.reduce((acc, l) => acc + l.qty, 0),
        containerType: "caneca_20l",
        lines: prevCtx.confirmedLines,
        unmatchedSpecs: [],
        baseSubtotalUsd: baseUsd,
        hiddenShippingMarkupUsd: roundUsd(Math.max(0, Math.round((subtotalUsd - baseUsd) * 100))),
        subtotalUsd,
        freeShippingIncluded: subtotalUsd >= FREE_SHIPPING_NATIONWIDE_MIN_USD,
        pricingMode: nextShippingState.mode,
        unitDisplayUniform: true,
        compactLabel: prevCtx.confirmedLines.map((l) => `${l.qty} × ${l.specLabel}`).join(" + "),
        arithmeticBreakdown:
          prevCtx.confirmedLines.map((l) => `${l.qty} × ${formatUsd(l.unitPriceIva)}`).join(" + ") +
          ` = ${formatUsd(subtotalUsd)}`,
      };
    }
  }

  // 6. Vehículo mencionado ahora (simple detector de marcas comunes)
  const vehicleMatch = text.match(
    /\b(d[-\s]?max|hilux|ranger|bt[-\s]?50|hino|isuzu|npr|nhr|foton|jac|poer|sinotruk|weichai|kia|hyundai|toyota|chevrolet|nissan|ford|mazda)\b[^\n,.]{0,30}/i
  );
  let updatedVehicleText = params.existingVehicleLabel || prevCtx.collectedFields.vehiculo || null;
  if (vehicleMatch) {
    const candidateVeh = vehicleMatch[0].trim();
    if (normalizeAscii(candidateVeh) !== normalizeAscii(updatedVehicleText || "")) {
      updatedVehicleText = candidateVeh;
      prevCtx.collectedFields.vehiculo = candidateVeh;
      newFieldKeys.push("vehiculo");
    }
  }

  // 6B. Modalidad de entrega en Pedernales (Retiro en local vs Domicilio)
  const detectedModality = detectDeliveryModality({
    city: updatedCity,
    text,
    existingModality: prevCtx.modalidadEntrega ?? null,
  });
  if (
    isPedernalesLocalZone(updatedCity) &&
    detectedModality !== "PENDIENTE" &&
    detectedModality !== prevCtx.modalidadEntrega
  ) {
    prevCtx.modalidadEntrega = detectedModality;
    prevCtx.collectedFields.modalidad = detectedModality;
    newFieldKeys.push("modalidad_entrega");
  }

  const hasNewData = newFieldKeys.length > 0;

  const updatedEscalation = buildVerifiedEscalationPayload({
    bulkQuote: activeBulkQuote,
    cleanMessage: text,
    customerName: updatedName,
    city: updatedCity,
    rucCedula: updatedRuc,
    vehicleLabel: updatedVehicleText,
    quotedTotalUsd: activeBulkQuote?.subtotalUsd ?? prevCtx.confirmedSubtotalUsd,
    selectedSkusLabel: activeBulkQuote?.compactLabel ?? prevCtx.confirmedSummary,
    clientMentionedFilters,
    dispatchTimingPhrase: params.dispatchTimingPhrase,
    comprobanteRecibido: prevCtx.comprobanteRecibido,
    modalidadEntrega: prevCtx.modalidadEntrega ?? detectedModality,
  });

  prevCtx.modalidadEntrega = updatedEscalation.modalidadEntrega;
  prevCtx.comprobanteRecibido = updatedEscalation.comprobanteRecibido;
  prevCtx.paymentStatus = updatedEscalation.paymentStatus;
  prevCtx.lastSuggestedReply = updatedEscalation.suggestedReply;
  prevCtx.askedMissingFields = updatedEscalation.missingFieldKeys;
  if (hasNewData) {
    prevCtx.lastRefreshedAt = new Date().toISOString();
  }

  const humanAlreadyIntervened = Boolean(prevCtx.lastHumanInterventionAt);
  const shouldReplyToClient =
    hasNewData && !humanAlreadyIntervened && prevCtx.postEscalationReplyCount < 2;

  let clientAckReply: string | null = null;
  if (shouldReplyToClient) {
    prevCtx.postEscalationReplyCount += 1;
    const ackItems: string[] = [];
    if (newFieldKeys.includes("ciudad") && updatedCity) ackItems.push(`envío a *${updatedCity}*`);
    if (newFieldKeys.includes("ruc") && updatedRuc) ackItems.push(`RUC/CI *${updatedRuc}*`);
    if (newFieldKeys.includes("nombre") && updatedName) ackItems.push(`nombre *${updatedName}*`);
    if (newFieldKeys.includes("vehiculo") && updatedVehicleText) ackItems.push(`vehículo *${updatedVehicleText}*`);
    if (newFieldKeys.includes("pedido_canecas") && activeBulkQuote) {
      ackItems.push(`${activeBulkQuote.compactLabel} (ref. *${formatUsd(activeBulkQuote.subtotalUsd)}* c/IVA)`);
    }

    const isPedernalesNow = normalizeAscii(updatedCity || "") === "pedernales";
    const shippingTag = isPedernalesNow
      ? "precio directo bodega Pedernales + domicilio gratis"
      : "con ENVÍO GRATIS incluido";

    const orderRef = activeBulkQuote
      ? ` junto con tus *${activeBulkQuote.totalUnits} canecas* (${activeBulkQuote.compactLabel}, total ref. *${formatUsd(activeBulkQuote.subtotalUsd)}* c/IVA, ${shippingTag})`
      : "";

    // Jamás repetir preguntas ya contestadas: solo ofrecer de paso lo que siga pendiente
    const nextHintParts: string[] = [];
    if (updatedEscalation.missingFieldKeys.includes("ciudad")) {
      nextHintParts.push("la ciudad de entrega");
    }
    if (updatedEscalation.missingFieldKeys.includes("nombre_ruc")) {
      nextHintParts.push("tu nombre o RUC para la proforma");
    }
    if (updatedEscalation.missingFieldKeys.includes("filtros_vehiculos")) {
      nextHintParts.push("marca, modelo y año para los filtros");
    }

    const tail =
      nextHintParts.length > 0
        ? ` Si deseas adelantar ${nextHintParts.join(" o ")}, me lo dejas por aquí.`
        : " Enseguida nuestro asesor te envía la proforma oficial con envío gratis incluido.";

    clientAckReply =
      `¡Anotado: ${ackItems.join(" y ")}! Ya actualicé este dato con nuestro asesor${orderRef}.${tail}`;
  }

  return {
    hasNewData,
    newFieldKeys,
    updatedCity,
    updatedName,
    updatedRuc,
    updatedVehicleText,
    clientMentionedFilters,
    remainingMissingKeys: updatedEscalation.missingFieldKeys,
    shouldReplyToClient,
    clientAckReply,
    updatedContext: prevCtx,
    updatedEscalation,
  };
}
