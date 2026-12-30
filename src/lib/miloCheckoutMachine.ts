/**
 * MILO V3.0 — Máquina de Cierre Autónomo (`ORDER_DRAFT -> PAYMENT_PENDING -> RECEIPT_UPLOADED -> READY_FOR_DISPATCH_OR_PICKUP`)
 * + Validador Cédula/RUC SRI Ecuador (Módulo 10 / Módulo 11)
 * + Motor Antifraude de Comprobantes (5 Reglas + Bloqueo Doble Gasto)
 * + Tarjeta Ejecutiva 1-Click Caja para Telegram (`Confirmar Acreditación (Despachar)` / `Observar Pago`).
 *
 * Sin dependencias de Next.js: 100% testeable directamente con `node --test`.
 */

const OFFICIAL_BANK_ACCOUNT = {
  bank: "Banco Pichincha",
  accountType: "Cuenta de Ahorros",
  accountNumber: "2216090525",
  idNumber: "1308068814",
  holderName: "ADRIAN MOSQUERA",
} as const;

function escapeTelegramHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isPedernalesLocalCity(city?: string | null): boolean {
  const ascii = String(city || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return /\b(pedernales|cojimies|atahualpa|10\s+de\s+agosto|via\s+al\s+carmen|malecon|la\s+chorrera)\b/.test(ascii);
}

function getDispatchTimingPhraseEC(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Guayaquil",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const wd = parts.find((p) => p.type === "weekday")?.value || "Mon";
  let hr = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (hr === 24) hr = 0;
  const min = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const mins = hr * 60 + min;
  const sameDay = wd !== "Sun" && (wd === "Sat" ? mins <= 12 * 60 : mins <= 16 * 60 + 30);
  return sameDay
    ? "despacharlo hoy mismo con foto de tu guía apenas salga a ruta"
    : "dejarlo separado hoy en bodega y despacharlo en el primer turno hábil con foto de tu guía apenas salga a ruta";
}

export type CheckoutStateV3 =
  | "BROWSING"
  | "QUOTED"
  | "ORDER_DRAFT"
  | "PAYMENT_PENDING"
  | "RECEIPT_UPLOADED"
  | "READY_FOR_DISPATCH_OR_PICKUP";

export type FulfillmentModeV3 =
  | "PICKUP_WITH_TRADE_IN"
  | "PICKUP_WITHOUT_TRADE_IN"
  | "PEDERNALES_COD"
  | "NATIONAL_SHIPPING";

export type SriIdType = "CEDULA" | "RUC_NATURAL" | "RUC_PUBLICO" | "RUC_PRIVADO" | "CONSUMIDOR_FINAL";

export interface EcuadorSriIdValidation {
  valid: boolean;
  type: SriIdType | null;
  normalized: string;
  reason: string | null;
}

export interface CheckoutDraftItem {
  sku: string;
  name: string;
  qty: number;
  unitPriceIva: number;
}

export interface CheckoutDraftState {
  state: CheckoutStateV3;
  orderId: number | null;
  fulfillmentMode: FulfillmentModeV3 | null;
  batteryTradeIn: boolean | null;
  items: CheckoutDraftItem[];
  totalUsd: number | null;
  sriIdType: SriIdType | null;
  sriIdNumber: string | null;
  sriLegalName: string | null;
  sriEmail: string | null;
  shippingCity: string | null;
  shippingAddress: string | null;
  shippingReference: string | null;
  pickupEtaSlot: string | null;
  updatedAt: string;
}

export interface ReceiptAntifraudInput {
  bankOrigin: string | null;
  bankDestination?: string | null;
  destinationAcctLast4: string | null;
  beneficiaryNameVisible?: string | null;
  amountUsd: number | null;
  expectedTotalUsd: number | null;
  referenceNumber: string | null;
  txDatetimeRaw: string | null;
  ocrConfidence: number;
  tamperWarning?: boolean;
  isDuplicateReference: boolean;
  dualJudgeAgreed?: boolean;
  dualJudgeProvider?: string | null;
  dualJudgeDiscrepancies?: string[];
  now?: Date;
}

export interface ReceiptAntifraudVerdict {
  score: number; // 0..5
  maxScore: 5;
  checks: {
    account_ok: boolean;
    amount_ok: boolean;
    unique_ref_ok: boolean;
    fresh_date_ok: boolean;
    ocr_clarity_ok: boolean;
  };
  duplicateBlocked: boolean;
  flags: string[];
  semaphoreLabel: string;
}

function normalizeAscii(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/**
 * Validador oficial SRI Ecuador:
 * - Cédula (10 dígitos): provincia 01..24 o 30, 3er dígito 0..5, Módulo 10.
 * - RUC Persona Natural (13 dígitos, 3er dígito 0..5): primeros 10 dígitos Módulo 10 + establecimiento 001..999.
 * - RUC Sector Público (13 dígitos, 3er dígito 6): coeficientes [3,2,7,6,5,4,3,2], verificador pos 8 (9no dígito), sufijo 0001..9999.
 * - RUC Sociedad Privada/Extranjera (13 dígitos, 3er dígito 9): coeficientes [4,3,2,7,6,5,4,3,2], verificador pos 9 (10mo dígito), sufijo 001..999.
 * - Consumidor Final (`9999999999999`): válido solo si total <= $50 USD.
 */
export function validateEcuadorSriId(
  rawId: string,
  opts?: { orderTotalUsd?: number | null }
): EcuadorSriIdValidation {
  const digits = String(rawId || "").replace(/\D/g, "");
  if (!digits) {
    return { valid: false, type: null, normalized: "", reason: "empty_id" };
  }

  if (digits === "9999999999999" || digits === "9999999999") {
    const total = Number(opts?.orderTotalUsd ?? 0);
    if (total > 50) {
      return {
        valid: false,
        type: "CONSUMIDOR_FINAL",
        normalized: "9999999999999",
        reason: "consumidor_final_exceeds_50_usd_sri_limit",
      };
    }
    return { valid: true, type: "CONSUMIDOR_FINAL", normalized: "9999999999999", reason: null };
  }

  if (digits.length !== 10 && digits.length !== 13) {
    return { valid: false, type: null, normalized: digits, reason: "invalid_length_must_be_10_or_13" };
  }

  const prov = Number(digits.slice(0, 2));
  if (!((prov >= 1 && prov <= 24) || prov === 30)) {
    return { valid: false, type: null, normalized: digits, reason: "invalid_province_code" };
  }

  const third = Number(digits[2]);

  const checkMod10 = (ten: string): boolean => {
    const coef = [2, 1, 2, 1, 2, 1, 2, 1, 2];
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      let prod = Number(ten[i]) * coef[i];
      if (prod >= 10) prod -= 9;
      sum += prod;
    }
    const check = (10 - (sum % 10)) % 10;
    return check === Number(ten[9]);
  };

  if (digits.length === 10) {
    if (third > 5) {
      return { valid: false, type: null, normalized: digits, reason: "invalid_cedula_third_digit" };
    }
    const ok = checkMod10(digits);
    return {
      valid: ok,
      type: ok ? "CEDULA" : null,
      normalized: digits,
      reason: ok ? null : "invalid_cedula_mod10_checksum",
    };
  }

  // 13-digit RUC
  if (third <= 5) {
    const est = Number(digits.slice(10, 13));
    if (est < 1) {
      return { valid: false, type: null, normalized: digits, reason: "invalid_ruc_establishment_000" };
    }
    const ok = checkMod10(digits.slice(0, 10));
    return {
      valid: ok,
      type: ok ? "RUC_NATURAL" : null,
      normalized: digits,
      reason: ok ? null : "invalid_ruc_natural_mod10_checksum",
    };
  }

  if (third === 6) {
    const est = Number(digits.slice(9, 13));
    if (est < 1) {
      return { valid: false, type: null, normalized: digits, reason: "invalid_ruc_public_establishment" };
    }
    const coef = [3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 8; i++) sum += Number(digits[i]) * coef[i];
    const rem = sum % 11;
    const check = rem === 0 ? 0 : 11 - rem;
    const ok = check === Number(digits[8]);
    return {
      valid: ok,
      type: ok ? "RUC_PUBLICO" : null,
      normalized: digits,
      reason: ok ? null : "invalid_ruc_public_mod11_checksum",
    };
  }

  if (third === 9) {
    const est = Number(digits.slice(10, 13));
    if (est < 1) {
      return { valid: false, type: null, normalized: digits, reason: "invalid_ruc_private_establishment" };
    }
    const coef = [4, 3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(digits[i]) * coef[i];
    const rem = sum % 11;
    const check = rem === 0 ? 0 : 11 - rem;
    const ok = check === Number(digits[9]);
    return {
      valid: ok,
      type: ok ? "RUC_PRIVADO" : null,
      normalized: digits,
      reason: ok ? null : "invalid_ruc_private_mod11_checksum",
    };
  }

  return { valid: false, type: null, normalized: digits, reason: "invalid_ruc_third_digit" };
}

/**
 * Diferencia estrictamente preguntas sobre ubicación/sucursal física de LíderPro
 * (ej. `wa:****7520`: "Un local en benta en Santo Domingo direccion", "¿tienen local en Quito?")
 * frente a una dirección de envío provista por el cliente para despachar un pedido.
 */
export function isStoreLocationInquiry(rawText: string): boolean {
  const norm = normalizeAscii(rawText);
  if (!norm.trim()) return false;

  // Si explícitamente da su propia dirección de entrega ("mi dirección de envío es...", "enviar a calle..."), NO es pregunta de sucursal
  if (
    /\b(mi\s+direccion(?:\s+de\s+envio)?\s*(?:es|:)|direccion\s+de\s+(?:envio|entrega)\s*(?:es|:)|enviar\s+a\s+(?:la\s+)?(?:calle|av\.?|avenida|sector|barrio|cdla|ciudadela)|despachar\s+a\s+(?:la\s+)?(?:calle|av\.?|avenida|sector))\b/.test(
      norm
    )
  ) {
    return false;
  }

  return (
    /\b(tienen\s+(?:un\s+)?(?:local|sucursal|tienda|agencia|punto\s+de\s+venta|bodega)|hay\s+(?:un\s+)?(?:local|sucursal|tienda)|un\s+local\s+(?:en\s+(?:venta|benta)\s+)?en\s+[a-z]|local\s+en\s+(?:venta|benta)|donde\s+(?:quedan|estan\s+ubicados|queda\s+el\s+local|tienen\s+(?:el\s+)?local|esta\s+su\s+local|es\s+en\s+[a-z])|en\s+donde\s+(?:quedan|estan\s+ubicados)|cual\s+es\s+(?:su|la)\s+direccion(?:\s+del\s+local)?|ubicacion\s+del\s+local|sucursal\s+en\s+[a-z]|tienda\s+fisica\s+en|(?:su\s+|la\s+)?direccion\s+en\s+(?:santo\s+domingo|quito|guayaquil|cuenca|ambato|manta|portoviejo|esmeraldas|machala|ibarra|riobamba|loja|quevedo|milagro|babahoyo|latacunga|chone|bahia|el\s+carmen)|envieme\s+(?:la\s+)?direccion\s+en\s+[a-z])\b/.test(
      norm
    )
  );
}

export function isExplicitShippingAddressInput(rawText: string): boolean {
  if (isStoreLocationInquiry(rawText)) return false;
  const norm = normalizeAscii(rawText);
  return /\b(mi\s+direccion(?:\s+de\s+envio)?|direccion\s+de\s+(?:envio|entrega)|calle\s+[a-z0-9]|av\.?\s+[a-z]|avenida\s+[a-z]|ciudadela\s+[a-z]|cdla\.?\s+[a-z]|urbanizacion\s+[a-z]|barrio\s+[a-z]|sector\s+[a-z]|mz\.?\s*\d|manzana\s+\d|villa\s+\d|frente\s+a\s+[a-z])\b/.test(
    norm
  );
}

export function extractSriEmailFromText(rawText: string): string | null {
  const m = String(rawText || "").match(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i);
  return m ? m[1].toLowerCase() : null;
}

export function extractSriIdCandidateFromText(rawText: string): string | null {
  const clean = String(rawText || "");
  // Evitar capturar teléfonos 09XXXXXXXX o 5939XXXXXXXX cuando claramente dicen tel/cel/whatsapp
  const labeled = clean.match(
    /\b(?:c[eé]dula|c\.?\s*i\.?|ruc|identificaci[oó]n)\s*[:#-]?\s*(\d{10}(?:\d{3})?)\b/i
  );
  if (labeled) return labeled[1];
  const bare13 = clean.match(/(?<!\d)(\d{13})(?!\d)/);
  if (bare13) return bare13[1];
  const bare10 = clean.match(/(?<!\d)(\d{10})(?!\d)/);
  if (bare10) {
    // Si empieza con 09 y tiene 10 dígitos, podría ser celular o cédula de Guayas (09): validar mod 10!
    const val = validateEcuadorSriId(bare10[1]);
    if (val.valid) return bare10[1];
    // Si tiene 10 dígitos pero NO pasa mod 10 y dice explícitamente "cedula" arriba ya habría entrado
    if (!bare10[1].startsWith("09")) return bare10[1];
  }
  return null;
}

export function extractLegalNameFromCheckoutText(rawText: string): string | null {
  const m = String(rawText || "").match(
    /\b(?:nombre|a\s+nombre\s+de|raz[oó]n\s+social|soy)\s*[:\-]?\s*([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑa-záéíóúñ&.]{2,}){1,4})/i
  );
  if (!m) return null;
  const candidate = m[1]
    .replace(/\b(?:c[eé]dula|ruc|correo|email|mail|direcci[oó]n|ciudad|santo\s+domingo|quito|guayaquil|pedernales)\b.*$/i, "")
    .trim();
  return candidate.length >= 4 ? candidate : null;
}

export function createEmptyCheckoutDraft(initial?: Partial<CheckoutDraftState> | null): CheckoutDraftState {
  return {
    state: initial?.state ?? "BROWSING",
    orderId: typeof initial?.orderId === "number" ? initial.orderId : null,
    fulfillmentMode: initial?.fulfillmentMode ?? null,
    batteryTradeIn: typeof initial?.batteryTradeIn === "boolean" ? initial.batteryTradeIn : null,
    items: Array.isArray(initial?.items) ? [...initial.items] : [],
    totalUsd: typeof initial?.totalUsd === "number" && Number.isFinite(initial.totalUsd) ? initial.totalUsd : null,
    sriIdType: initial?.sriIdType ?? null,
    sriIdNumber: initial?.sriIdNumber ?? null,
    sriLegalName: initial?.sriLegalName ?? null,
    sriEmail: initial?.sriEmail ?? null,
    shippingCity: initial?.shippingCity ?? null,
    shippingAddress: initial?.shippingAddress ?? null,
    shippingReference: initial?.shippingReference ?? null,
    pickupEtaSlot: initial?.pickupEtaSlot ?? null,
    updatedAt: initial?.updatedAt ?? new Date().toISOString(),
  };
}

export interface AdvanceCheckoutInput {
  userText: string;
  draft: CheckoutDraftState;
  quotedTotalUsd: number | null;
  quotedItems: CheckoutDraftItem[];
  customerCity?: string | null;
  customerName?: string | null;
  isPedernalesLocal: boolean;
  isBatteryOrder?: boolean;
  now?: Date;
}

export interface AdvanceCheckoutResult {
  handled: boolean;
  nextDraft: CheckoutDraftState;
  reply: string | null;
  shouldCreateOrUpdateOrder: boolean;
  orderPaymentMethod: string | null;
  orderDeliveryAddress: string | null;
  readyForBankTransfer: boolean;
  readyForLocalPickupOrCod: boolean;
  invalidSriIdReason: string | null;
  intentTag: string | null;
}

/**
 * Avanza la máquina de estados `ORDER_DRAFT -> PAYMENT_PENDING -> RECEIPT_UPLOADED -> READY_FOR_DISPATCH_OR_PICKUP`
 * de forma corta y determinista (capturando modalidad + datos SRI mod 10/11 + ciudad/dirección o franja de retiro).
 * JAMÁS dispara ante preguntas de ubicación/sucursal (`isStoreLocationInquiry`).
 */
export function advanceCheckoutStateMachine(input: AdvanceCheckoutInput): AdvanceCheckoutResult {
  const nowIso = (input.now ?? new Date()).toISOString();
  const next = createEmptyCheckoutDraft(input.draft);
  if (input.quotedItems.length > 0 && next.items.length === 0) {
    next.items = input.quotedItems;
  }
  if (typeof input.quotedTotalUsd === "number" && input.quotedTotalUsd > 0) {
    next.totalUsd = Number(input.quotedTotalUsd.toFixed(2));
  }
  if (input.customerCity && !next.shippingCity) {
    next.shippingCity = input.customerCity;
  }
  if (input.customerName && !next.sriLegalName) {
    next.sriLegalName = input.customerName;
  }

  const raw = (input.userText || "").trim();
  const norm = normalizeAscii(raw);

  // Candado anti-falso-positivo: pregunta de sucursal/local JAMÁS dispara checkout ni entrega cuenta bancaria
  if (isStoreLocationInquiry(raw)) {
    return {
      handled: false,
      nextDraft: next,
      reply: null,
      shouldCreateOrUpdateOrder: false,
      orderPaymentMethod: null,
      orderDeliveryAddress: null,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: false,
      invalidSriIdReason: null,
      intentTag: null,
    };
  }

  const localPickupRx =
    /\b(retiro\s+(?:en\s+)?(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|retirar\s+en\s+(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|paso\s+a\s+retirar|voy\s+(?:para\s+)?(?:el\s+|al\s+)?(?:local|mostrador|tienda)|compro\s+alla|paso\s+(?:hoy|manana|retirando|por\s+(?:el\s+local|via\s+al\s+carmen)|a\s+las)|en\s+mostrador)\b/;

  const hasQuoteContext = (next.totalUsd !== null && next.totalUsd > 0) || next.items.length > 0;
  const purchaseIntentRx =
    /\b(lo\s+quiero|la\s+quiero|me\s+lo\s+llevo|me\s+la\s+llevo|confirmo\s+(?:el\s+)?pedido|quiero\s+(?:comprar|pedir|ordenar|separar|reservar)|separamel[oa]|apartamel[oa]|enviamel[oa]|mandamel[oa]|despachamel[oa]|pasame\s+la\s+cuenta|dame\s+la\s+cuenta|voy\s+a\s+transferir|hacemos\s+transferencia|emitimos\s+transferencia|procedemos|como\s+pago|datos\s+para\s+(?:pagar|transferir|facturar)|factura\s+a\s+nombre)\b/;
  const hasCheckoutDataInTurn =
    Boolean(extractSriIdCandidateFromText(raw)) ||
    Boolean(extractSriEmailFromText(raw)) ||
    isExplicitShippingAddressInput(raw) ||
    localPickupRx.test(norm) ||
    /\b(envio\s+nacional|domicilio\s+pedernales|pago\s+al\s+recibir|contra\s+entrega|con\s+(?:la\s+)?usada|sin\s+(?:la\s+)?usada|entregando\s+usada)\b/.test(
      norm
    );

  const alreadyInDraft = next.state === "ORDER_DRAFT" || next.state === "PAYMENT_PENDING";
  const isExplicitPickupCommit = localPickupRx.test(norm);
  const enteringDraft =
    (hasQuoteContext && (purchaseIntentRx.test(norm) || isExplicitPickupCommit || (alreadyInDraft && hasCheckoutDataInTurn))) ||
    isExplicitPickupCommit;

  if (!enteringDraft && !alreadyInDraft) {
    if (hasQuoteContext && next.state === "BROWSING") {
      next.state = "QUOTED";
      next.updatedAt = nowIso;
    }
    return {
      handled: false,
      nextDraft: next,
      reply: null,
      shouldCreateOrUpdateOrder: false,
      orderPaymentMethod: null,
      orderDeliveryAddress: null,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: false,
      invalidSriIdReason: null,
      intentTag: null,
    };
  }

  if (alreadyInDraft && !hasCheckoutDataInTurn && !purchaseIntentRx.test(norm)) {
    // Cliente preguntó otra cosa técnica mientras estaba en borrador -> dejar responder al motor normal sin secuestrar el hilo
    return {
      handled: false,
      nextDraft: next,
      reply: null,
      shouldCreateOrUpdateOrder: false,
      orderPaymentMethod: null,
      orderDeliveryAddress: null,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: false,
      invalidSriIdReason: null,
      intentTag: null,
    };
  }

  next.state = next.state === "PAYMENT_PENDING" ? "PAYMENT_PENDING" : "ORDER_DRAFT";
  next.updatedAt = nowIso;

  // 1. Extraer modalidad + trade-in + horario/dirección
  if (/\b(con\s+(?:mi\s+|la\s+)?(?:bateria\s+)?(?:usada|vieja)|entrego\s+(?:mi\s+|la\s+)?(?:usada|vieja)|dejando\s+(?:mi\s+|la\s+)?usada)\b/.test(norm)) {
    next.batteryTradeIn = true;
  } else if (/\b(sin\s+(?:entregar\s+)?(?:bateria\s+)?(?:usada|vieja)|no\s+tengo\s+usada)\b/.test(norm)) {
    next.batteryTradeIn = false;
  }

  if (localPickupRx.test(norm)) {
    next.fulfillmentMode =
      next.batteryTradeIn === false ? "PICKUP_WITHOUT_TRADE_IN" : "PICKUP_WITH_TRADE_IN";
    next.shippingCity = "Pedernales";
  } else if (
    input.isPedernalesLocal &&
    /\b(domicilio|pago\s+al\s+recibir|contra\s+entrega|enviamel[oa]\s+a\s+mi\s+casa)\b/.test(norm)
  ) {
    next.fulfillmentMode = "PEDERNALES_COD";
    next.shippingCity = "Pedernales";
  } else if (
    /\b(envio\s+nacional|enviamel[oa]|mandamel[oa]|despachamel[oa])\b/.test(norm) ||
    (next.shippingCity && !isPedernalesLocalCity(next.shippingCity)) ||
    isExplicitShippingAddressInput(raw)
  ) {
    if (!input.isPedernalesLocal || (next.shippingCity && !isPedernalesLocalCity(next.shippingCity))) {
      next.fulfillmentMode = "NATIONAL_SHIPPING";
      next.batteryTradeIn = false;
    }
  }

  const etaMatch = raw.match(/\b((?:hoy|mañana)\s*(?:a\s+las\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|h)?)?|a\s+las\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|h)?|en\s+la\s+(?:mañana|tarde))\b/i);
  if (etaMatch) next.pickupEtaSlot = etaMatch[1].trim();

  if (isExplicitShippingAddressInput(raw)) {
    const addrClean = raw
      .replace(/^.*?(?:mi\s+direcci[oó]n(?:\s+de\s+env[ií]o)?|direcci[oó]n\s+de\s+(?:env[ií]o|entrega))\s*(?:es|:)?\s*/i, "")
      .replace(/\b(?:c[eé]dula|ruc|correo|email)\b.*$/i, "")
      .trim();
    if (addrClean.length >= 6) {
      next.shippingAddress = addrClean.slice(0, 180);
    }
  }

  // 2. Extraer y validar datos SRI (Cédula/RUC mod 10/11 + Nombre + Correo)
  let invalidSriIdReason: string | null = null;
  const idCand = extractSriIdCandidateFromText(raw);
  if (idCand) {
    const check = validateEcuadorSriId(idCand, { orderTotalUsd: next.totalUsd });
    if (check.valid && check.type) {
      next.sriIdNumber = check.normalized;
      next.sriIdType = check.type;
    } else {
      invalidSriIdReason = check.reason;
    }
  } else if (/\bconsumidor\s+final\b/.test(norm)) {
    const check = validateEcuadorSriId("9999999999999", { orderTotalUsd: next.totalUsd });
    if (check.valid) {
      next.sriIdNumber = "9999999999999";
      next.sriIdType = "CONSUMIDOR_FINAL";
    } else {
      invalidSriIdReason = check.reason;
    }
  }

  const email = extractSriEmailFromText(raw);
  if (email) next.sriEmail = email;

  const legalName = extractLegalNameFromCheckoutText(raw);
  if (legalName) next.sriLegalName = legalName;

  if (invalidSriIdReason) {
    const errMsg =
      invalidSriIdReason === "consumidor_final_exceeds_50_usd_sri_limit"
        ? `Por norma del SRI en compras mayores a $50 ($${(next.totalUsd ?? 0).toFixed(2)}) necesitamos tu número real de Cédula (10 dígitos) o RUC (13 dígitos), nombre y correo para emitir la factura electrónica.`
        : `El número de Cédula/RUC que ingresaste no pasó la validación SRI (dígito verificador o longitud). ¿Me confirmas tu Cédula (10 dígitos) o RUC (13 dígitos) correcto junto con tu nombre y correo?`;
    return {
      handled: true,
      nextDraft: next,
      reply: errMsg,
      shouldCreateOrUpdateOrder: false,
      orderPaymentMethod: null,
      orderDeliveryAddress: null,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: false,
      invalidSriIdReason,
      intentTag: "cierre_validacion_sri_reintento",
    };
  }

  // 3. Determinar qué falta para emitir la orden real en `orders`
  const isLocalCounterPickup =
    next.fulfillmentMode === "PICKUP_WITH_TRADE_IN" ||
    next.fulfillmentMode === "PICKUP_WITHOUT_TRADE_IN";
  const wantsTransferExplicit = /\b(transferencia|pichincha|cuenta|deposito)\b/.test(norm);
  const totalLbl = next.totalUsd ? `$${next.totalUsd.toFixed(2)} c/IVA` : "tu cotización";

  // Retiro presencial en mostrador Pedernales (V3.5): NO bloquear por falta de correo/RUC (se factura al instante en caja);
  // crear reserva real con código LP-XXXX, alertar al mostrador y entregar dirección + link directo a mostrador.
  if (isLocalCounterPickup && !wantsTransferExplicit) {
    next.state = "READY_FOR_DISPATCH_OR_PICKUP";
    const modeDesc = `Retiro en local Pedernales (Vía al Carmen, frente a la gasolinera)${next.pickupEtaSlot ? ` · ${next.pickupEtaSlot}` : ""}${
      next.fulfillmentMode === "PICKUP_WITH_TRADE_IN" && input.isBatteryOrder ? " · con batería usada" : ""
    }`;
    const counterWaLink =
      "https://wa.me/593983893231?text=Hola%20LiderPro%20Mostrador%2C%20paso%20a%20retirar%20mi%20reserva%20LP-PEND";
    const sriNote =
      next.sriIdNumber && next.sriEmail
        ? ` Factura SRI a ${next.sriLegalName || "titular"} (${next.sriIdNumber}) · ${next.sriEmail}.`
        : " La factura SRI y el pago se procesan al instante en mostrador.";
    return {
      handled: true,
      nextDraft: next,
      reply:
        `✅ Pedido registrado · *Código LP-PEND* (${totalLbl}) — ${modeDesc}. Stock reservado 4h.${sriNote} ` +
        `Directo mostrador: ${counterWaLink}`,
      shouldCreateOrUpdateOrder: true,
      orderPaymentMethod: "Pago en mostrador Pedernales (efectivo/tarjeta/transferencia)",
      orderDeliveryAddress: modeDesc,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: true,
      invalidSriIdReason: null,
      intentTag: "pedido_confirmado",
    };
  }

  const missing: string[] = [];
  if (!next.fulfillmentMode) {
    missing.push(
      input.isPedernalesLocal
        ? "modalidad (retiro en mostrador Vía al Carmen con/sin usada o domicilio en Pedernales)"
        : "modalidad (envío nacional gratis a tu ciudad o retiro en Pedernales)"
    );
  }
  if (next.fulfillmentMode === "NATIONAL_SHIPPING") {
    if (!next.shippingCity) missing.push("ciudad de destino");
    if (!next.shippingAddress) missing.push("dirección/referencia de entrega");
  }
  if (!next.sriIdNumber) missing.push("Cédula o RUC para factura SRI");
  if (!next.sriLegalName) missing.push("nombre completo o razón social");
  if (!next.sriEmail) missing.push("correo electrónico para la factura SRI");

  if (missing.length > 0) {
    const reply =
      `¡Perfecto! Dejo listo tu borrador de pedido (${totalLbl}). ` +
      `Solo envíame en un mensaje: ${missing.join(", ")} y te paso el resumen oficial con tu número de pedido.`;
    return {
      handled: true,
      nextDraft: next,
      reply,
      shouldCreateOrUpdateOrder: false,
      orderPaymentMethod: null,
      orderDeliveryAddress: null,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: false,
      invalidSriIdReason: null,
      intentTag: "cierre_captura_datos_sri",
    };
  }

  // 4. Todos los datos completos -> crear fila real en `orders`!
  const isPickupOrCod =
    next.fulfillmentMode === "PICKUP_WITH_TRADE_IN" ||
    next.fulfillmentMode === "PICKUP_WITHOUT_TRADE_IN" ||
    next.fulfillmentMode === "PEDERNALES_COD";

  if (isPickupOrCod && !wantsTransferExplicit) {
    next.state = "READY_FOR_DISPATCH_OR_PICKUP";
    const modeDesc =
      next.fulfillmentMode === "PEDERNALES_COD"
        ? `Domicilio Pedernales (${next.shippingAddress || "ubicación por coordinar"}) — pago al recibir`
        : `Retiro en local Pedernales (Vía al Carmen)${next.pickupEtaSlot ? ` · ${next.pickupEtaSlot}` : ""}${
            next.fulfillmentMode === "PICKUP_WITH_TRADE_IN" ? " · con batería usada" : ""
          }`;
    return {
      handled: true,
      nextDraft: next,
      reply:
        `✅ Pedido registrado para ${next.sriLegalName} (${next.sriIdNumber}) por ${totalLbl} — ${modeDesc}. ` +
        `Dejamos tu stock reservado 4h con factura electrónica SRI a ${next.sriEmail}. ¿A qué hora aproximada confirmamos entrega/retiro?`,
      shouldCreateOrUpdateOrder: true,
      orderPaymentMethod:
        next.fulfillmentMode === "PEDERNALES_COD"
          ? "Pago contra entrega Pedernales (efectivo/transferencia)"
          : "Pago en mostrador Pedernales (efectivo/tarjeta/transferencia)",
      orderDeliveryAddress: modeDesc,
      readyForBankTransfer: false,
      readyForLocalPickupOrCod: true,
      invalidSriIdReason: null,
      intentTag: "pedido_confirmado",
    };
  }

  // Flujo Transferencia / Envío Nacional -> PAYMENT_PENDING + cuenta bancaria exacta
  next.state = "PAYMENT_PENDING";
  const destAddr =
    next.fulfillmentMode === "NATIONAL_SHIPPING"
      ? `Envío Nacional a ${next.shippingCity}${next.shippingAddress ? ` — ${next.shippingAddress}` : ""}`
      : `Retiro en local Pedernales (Vía al Carmen)${next.pickupEtaSlot ? ` · ${next.pickupEtaSlot}` : ""}`;
  const timing = getDispatchTimingPhraseEC(input.now);
  const reply =
    `✅ Pedido listo para ${next.sriLegalName} (SRI ${next.sriIdNumber} · ${next.sriEmail}) — ${destAddr}.\n` +
    `💵 *Monto exacto a transferir:* *$${(next.totalUsd ?? 0).toFixed(2)}* c/IVA\n` +
    `🏦 *${OFFICIAL_BANK_ACCOUNT.bank}* · ${OFFICIAL_BANK_ACCOUNT.accountType} *${OFFICIAL_BANK_ACCOUNT.accountNumber}*\n` +
    `👤 *Titular:* ${OFFICIAL_BANK_ACCOUNT.holderName} · *C.I.:* ${OFFICIAL_BANK_ACCOUNT.idNumber}\n` +
    `📎 Envíame aquí la foto o PDF del comprobante completo para verificar acreditación y ${timing}.`;

  return {
    handled: true,
    nextDraft: next,
    reply,
    shouldCreateOrUpdateOrder: true,
    orderPaymentMethod: "Transferencia Banco Pichincha",
    orderDeliveryAddress: destAddr,
    readyForBankTransfer: true,
    readyForLocalPickupOrCod: false,
    invalidSriIdReason: null,
    intentTag: "pedido_confirmado",
  };
}

function parseReceiptDateMs(raw: string | null | undefined, now: Date): number {
  const s = String(raw || "").trim();
  if (!s) return Number.NaN;
  const isoTry = Date.parse(s);
  if (Number.isFinite(isoTry)) return isoTry;
  // Formatos frecuentes Ecuador: DD/MM/YYYY HH:mm o DD-MM-YYYY
  const dmy = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](20\d{2})(?:[\sT]+(\d{1,2}):(\d{2}))?/);
  if (dmy) {
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]);
    const yr = Number(dmy[3]);
    const hr = dmy[4] ? Number(dmy[4]) : 12;
    const min = dmy[5] ? Number(dmy[5]) : 0;
    const iso = `${yr}-${String(mon).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hr).padStart(2, "0")}:${String(min).padStart(2, "0")}:00-05:00`;
    return Date.parse(iso);
  }
  // Si solo muestra hora "Hoy 09:15"
  if (/\bhoy\b/i.test(s)) return now.getTime();
  return Number.NaN;
}

/**
 * Motor Antifraude de 5 Reglas para comprobantes bancarios (foto o PDF):
 *   1. `account_ok`: cuenta destino termina en `0525` (Banco Pichincha 2216090525).
 *   2. `amount_ok`: diferencia <= $0.05 contra total de la orden.
 *   3. `unique_ref_ok`: referencia no registrada previamente en `payment_receipts`.
 *   4. `fresh_date_ok`: fecha de transferencia dentro de <= 72h.
 *   5. `ocr_clarity_ok`: confianza OCR >= 0.80 y sin alerta de manipulación (`tamperWarning`).
 */
export function evaluateReceiptAntifraud5Rules(input: ReceiptAntifraudInput): ReceiptAntifraudVerdict {
  const now = input.now ?? new Date();
  const flags: string[] = [];

  const cleanLast4 = (input.destinationAcctLast4 || "").replace(/\D/g, "").slice(-4);
  const benefNorm = normalizeAscii(input.beneficiaryNameVisible || "");
  const accountOk =
    cleanLast4 === "0525" ||
    (!cleanLast4 && benefNorm.includes("mosquera") && normalizeAscii(input.bankDestination || "").includes("pichincha"));
  if (!accountOk) {
    flags.push(cleanLast4 ? `cuenta_destino_distinta_${cleanLast4}` : "cuenta_destino_0525_no_visible");
  }

  const hasAmt = typeof input.amountUsd === "number" && Number.isFinite(input.amountUsd) && input.amountUsd > 0;
  const hasExpected =
    typeof input.expectedTotalUsd === "number" && Number.isFinite(input.expectedTotalUsd) && input.expectedTotalUsd > 0;
  const amountOk = hasAmt && (!hasExpected || Math.abs(input.amountUsd! - input.expectedTotalUsd!) <= 0.05);
  if (!amountOk) {
    flags.push(
      hasAmt && hasExpected
        ? `monto_difiere_ocr_${input.amountUsd!.toFixed(2)}_vs_${input.expectedTotalUsd!.toFixed(2)}`
        : "monto_ocr_no_legible"
    );
  }

  const uniqueRefOk = !input.isDuplicateReference;
  if (!uniqueRefOk) {
    flags.push("REFERENCIA_DUPLICADA_POSIBLE_DOBLE_GASTO");
  }

  const txMs = parseReceiptDateMs(input.txDatetimeRaw, now);
  const ageHours = Number.isFinite(txMs) ? Math.abs(now.getTime() - txMs) / 3600_000 : Number.NaN;
  const freshDateOk = Number.isFinite(ageHours) && ageHours <= 72;
  if (!freshDateOk) {
    flags.push(Number.isFinite(ageHours) ? `fecha_fuera_rango_${Math.round(ageHours)}h` : "fecha_no_legible");
  }

  const dualJudgeFailed = input.dualJudgeAgreed === false;
  const ocrClarityOk = Number(input.ocrConfidence || 0) >= 0.8 && !input.tamperWarning && !dualJudgeFailed;
  if (!ocrClarityOk) {
    if (dualJudgeFailed) {
      flags.push(
        `DOBLE_JUEZ_DISCREPANCIA${
          input.dualJudgeDiscrepancies?.length ? `:${input.dualJudgeDiscrepancies.join(",")}` : ""
        }`
      );
    } else {
      flags.push(input.tamperWarning ? "ALERTA_POSIBLE_EDICION_IMAGEN" : `confianza_ocr_baja_${input.ocrConfidence.toFixed(2)}`);
    }
  }

  const checks = {
    account_ok: accountOk,
    amount_ok: amountOk,
    unique_ref_ok: uniqueRefOk,
    fresh_date_ok: freshDateOk,
    ocr_clarity_ok: ocrClarityOk,
  };
  const score = Object.values(checks).filter(Boolean).length;
  const semaphoreLabel = input.isDuplicateReference
    ? "🚨 BLOQUEADO — COMPROBANTE DUPLICADO"
    : score === 5
    ? "🟢 5/5 CHECKS OK — LISTO PARA CONFIRMAR EN BANCO"
    : score >= 3
    ? `🟡 ${score}/5 CHECKS — REVISAR DETALLE EN BANCO`
    : `🔴 ${score}/5 CHECKS — ALERTA ANTIFRAUDE`;

  return {
    score,
    maxScore: 5,
    checks,
    duplicateBlocked: input.isDuplicateReference,
    flags,
    semaphoreLabel,
  };
}

/**
 * Teclado inline 1-Click Caja para Telegram (`callback_data <= 64 bytes`).
 */
export function buildCajaExecutiveInlineKeyboard(params: {
  orderId: number;
  phoneDigits: string;
}): Record<string, unknown> {
  const digits = String(params.phoneDigits || "").replace(/\D/g, "");
  const rows: Array<Array<{ text: string; callback_data: string }>> = [
    [
      {
        text: "✅ Confirmar Acreditación (Despachar)",
        callback_data: `lp:approve_order:${params.orderId}`,
      },
    ],
    [
      {
        text: "⚠️ Observar Pago",
        callback_data: `lp:observe_order:${params.orderId}`,
      },
    ],
  ];
  if (digits.length >= 9) {
    rows.push([
      { text: "🤖 Devolver a Milo", callback_data: `lp:bot:${digits}` },
      { text: "📜 Historial", callback_data: `lp:h:${digits}` },
    ]);
  }
  return { inline_keyboard: rows };
}

export interface CheckoutFreshStockVerification {
  allAvailable: boolean;
  unavailableSkus: string[];
  substitutions: Array<{ requestedSku: string; resolvedSku: string; availableQty: number }>;
  effectiveItems: CheckoutDraftItem[];
}

/**
 * Verifica los ítems del borrador de pedido contra una lectura directa fresca de `inventory_stock`
 * (sin caché RAM serverless) justo al transicionar a `PAYMENT_PENDING` o `READY_FOR_DISPATCH_OR_PICKUP`.
 */
export function verifyCheckoutItemsAgainstFreshStock(
  items: CheckoutDraftItem[],
  freshStockMap: Map<
    string,
    { sku: string; stockQty: number; reservedQty: number; status: "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "RETIRED" }
  > | null | undefined,
  equivalenceFallbacks?: Record<string, string[]>
): CheckoutFreshStockVerification {
  if (!freshStockMap || freshStockMap.size === 0 || !Array.isArray(items) || items.length === 0) {
    return {
      allAvailable: true,
      unavailableSkus: [],
      substitutions: [],
      effectiveItems: items || [],
    };
  }

  const unavailableSkus: string[] = [];
  const substitutions: Array<{ requestedSku: string; resolvedSku: string; availableQty: number }> = [];
  const effectiveItems: CheckoutDraftItem[] = [];

  for (const item of items) {
    const skuKey = (item.sku || "").trim().toUpperCase();
    const qtyNeeded = Math.max(1, Math.floor(Number(item.qty || 1)));
    const row = freshStockMap.get(skuKey);
    if (!row) {
      effectiveItems.push(item);
      continue;
    }
    const avail =
      row.status === "RETIRED" || row.status === "OUT_OF_STOCK"
        ? 0
        : Math.max(0, Number(row.stockQty || 0) - Number(row.reservedQty || 0));

    if (avail >= qtyNeeded) {
      effectiveItems.push(item);
      continue;
    }

    // Buscar equivalente fresco en stock si está configurado
    let foundSub: { sku: string; avail: number } | null = null;
    for (const altRaw of equivalenceFallbacks?.[skuKey] || []) {
      const altKey = altRaw.toUpperCase();
      const altRow = freshStockMap.get(altKey);
      if (!altRow || altRow.status === "RETIRED" || altRow.status === "OUT_OF_STOCK") continue;
      const altAvail = Math.max(0, Number(altRow.stockQty || 0) - Number(altRow.reservedQty || 0));
      if (altAvail >= qtyNeeded) {
        foundSub = { sku: altKey, avail: altAvail };
        break;
      }
    }

    if (foundSub) {
      substitutions.push({
        requestedSku: skuKey,
        resolvedSku: foundSub.sku,
        availableQty: foundSub.avail,
      });
      effectiveItems.push({ ...item, sku: foundSub.sku });
    } else {
      unavailableSkus.push(skuKey);
      effectiveItems.push(item);
    }
  }

  return {
    allAvailable: unavailableSkus.length === 0 && substitutions.length === 0,
    unavailableSkus,
    substitutions,
    effectiveItems,
  };
}

/**
 * Ficha Ejecutiva de Caja HTML para Telegram (verificación HITL 1-click).
 */
export function buildCajaExecutiveCardHtml(params: {
  orderId: number;
  customerName: string | null;
  phoneDigits: string;
  city: string | null;
  deliveryAddress: string | null;
  sriIdNumber?: string | null;
  sriEmail?: string | null;
  itemsSummary: string;
  expectedTotalUsd: number;
  bankOrigin: string | null;
  ocrAmountUsd: number | null;
  referenceNumber: string | null;
  txDatetimeRaw: string | null;
  destinationAcctLast4: string | null;
  dualJudgeSummary?: string | null;
  antifraud: ReceiptAntifraudVerdict;
}): string {
  const chk = params.antifraud.checks;
  const mark = (ok: boolean) => (ok ? "✅" : "❌");
  const cleanPhone = params.phoneDigits.replace(/\D/g, "");
  const lines = [
    `🏦 <b>FICHA EJECUTIVA DE CAJA — PEDIDO #LP-${params.orderId}</b>`,
    `${params.antifraud.semaphoreLabel}`,
    `👤 <b>Cliente:</b> ${escapeTelegramHtml(params.customerName || "Por confirmar")} | <code>+${escapeTelegramHtml(cleanPhone)}</code> | ${escapeTelegramHtml(params.city || "Ciudad por confirmar")}`,
    `📦 <b>Pedido:</b> ${escapeTelegramHtml(params.itemsSummary)} — <b>$${params.expectedTotalUsd.toFixed(2)} c/IVA</b>`,
    `🧾 <b>SRI:</b> ${escapeTelegramHtml(params.sriIdNumber || "Pendiente")} · ${escapeTelegramHtml(params.sriEmail || "Sin correo")} | 📍 ${escapeTelegramHtml(params.deliveryAddress || "Por confirmar")}`,
    `💳 <b>OCR Comprobante:</b> ${escapeTelegramHtml(params.bankOrigin || "Banco N/D")} · <b>${params.ocrAmountUsd !== null ? `$${params.ocrAmountUsd.toFixed(2)}` : "Monto N/D"}</b> · Ref: <code>${escapeTelegramHtml(params.referenceNumber || "N/D")}</code> · Dest: *${escapeTelegramHtml(params.destinationAcctLast4 || "????")} · ${escapeTelegramHtml(params.txDatetimeRaw || "Fecha N/D")}`,
    `🛡️ <b>5 Checks:</b> ${mark(chk.account_ok)}Cta0525 ${mark(chk.amount_ok)}Monto ${mark(chk.unique_ref_ok)}Único ${mark(chk.fresh_date_ok)}&lt;72h ${mark(chk.ocr_clarity_ok)}OCR`,
  ];
  if (params.dualJudgeSummary) {
    lines.push(`⚖️ <b>Doble Juez Pagos:</b> ${escapeTelegramHtml(params.dualJudgeSummary)}`);
  }
  lines.push(
    params.antifraud.flags.length > 0
      ? `⚠️ <b>Alertas:</b> <code>${escapeTelegramHtml(params.antifraud.flags.join(" | "))}</code>`
      : `<i>Pulsa ✅ Confirmar Acreditación solo tras verificar fondos reales en Banco Pichincha.</i>`
  );
  return lines.join("\n");
}
