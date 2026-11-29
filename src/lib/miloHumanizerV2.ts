/**
 * Milo Humanizer V2 — Motor Conversacional Determinista en TypeScript (Producción).
 *
 * Trasplante fiel y verificado desde `/opt/nexus/01-liderpro-pedernales/milo_humanizer_v2/`:
 *  1. InboundMessageDebouncer: agrupa ráfagas de mensajes < 2.5s (ventana máx 4.5s) en 1 solo turno.
 *  2. Estado persistente anti-repetición (`ciudad_entrega`, `tipo_motor_combustible`, `vehiculo_modelo`,
 *     `sku_o_kit`, `litros_totales`, `flete_cotizado`, `ctwa_clid`).
 *  3. Cálculo determinista 100% sobre los 426 SKUs (`privatePricing.server.json`):
 *     - Valida compatibilidad gasolina vs diésel (jamás recomienda 15W-40 diésel a Hilux gasolina).
 *     - Aritmética exacta de litraje (9L = 7L + 2x1L; 8L = 7L + 1x1L) y canecas 20L (4x15W-40 + 1x10W-40 = $633.50).
 *     - Respeta marca pedida (Valvoline exacto sin SKUs inventados; FANFARO = marca hermana SCT/MANNOL).
 *     - Normaliza typos locales (`16 w40` -> 15W-40, `Great wimgle 7` -> Great Wall Wingle 7, `dimax` -> D-Max).
 *  4. Micro-burbujas naturales ecuatorianas <= 280 caracteres (máx 2 burbujas por turno),
 *     0 listas numeradas, 0 muletillas ("jefe"), 0 fugas de prompt o frases de IA ("como IA", "no tengo acceso").
 *  5. Clasificador estricto foto de envase/producto vs comprobante de transferencia bancaria.
 *
 * Sin dependencias de Next.js: importable directamente desde `node --test` (Node >= 22.18).
 */

export const MAX_BUBBLE_CHARS = 280;
export const MAX_BUBBLES_PER_TURN = 2;
export const FREE_SHIPPING_THRESHOLD_USD = 35.0;
export const NATIONAL_HIDDEN_SHIPPING_USD = 5.0;
export const DEFAULT_DEBOUNCE_SILENCE_MS = 2500;
export const DEFAULT_DEBOUNCE_MAX_WINDOW_MS = 4500;

export type MotorFuelType = "gasolina" | "diesel" | "flota";
export type SalesCloseStatus = "OPEN" | "ESCALATED_UNCONFIRMED" | "CLOSED_PAID";

export interface CatalogPricingRow {
  sku: string;
  brand?: string;
  category?: string;
  name: string;
  presentation?: string;
  quoted_pvp_iva: number;
}

export interface MiloHumanizerState {
  ciudad_entrega: string | null;
  tipo_motor_combustible: MotorFuelType | null;
  vehiculo_modelo: string | null;
  vehiculo_anio: number | null;
  sku_o_kit: string | null;
  litros_totales: number | null;
  viscosidad: string | null;
  marca_solicitada: string | null;
  flete_cotizado: string | null;
  ctwa_clid: string | null;
  ad_id: string | null;
  ad_tag: string | null;
  ad_headline: string | null;
  wants_caneca: boolean;
  wants_battery: boolean;
  battery_brand: "ecuador" | "bosch" | null;
  qty_15w40: number;
  qty_10w40: number;
  flota_vehiculos: string[];
  quoted_total_usd: number | null;
  quoted_skus: string[];
  awaiting_payment_order: boolean;
  escalated: boolean;
  sales_close_status: SalesCloseStatus;
  turn_count: number;
}

export interface HumanizerReferralInput {
  adId?: string | null;
  sourceId?: string | null;
  adTag?: string | null;
  ctwaClid?: string | null;
  headline?: string | null;
}

export interface HumanizerEscalationPacket {
  sessionId: string;
  motivo: string;
  ciudad: string | null;
  vehiculoOFlota: string | null;
  kitResumen: string;
  skus: string[];
  totalCotizadoUsd: number | null;
  ctwaClidPresent: boolean;
  adId: string | null;
  adTag: string | null;
  salesCloseStatus: SalesCloseStatus;
}

export interface HumanizerTurnResult {
  bubbles: string[];
  reply: string;
  maxBubbleChars: number;
  quotedTotalUsd: number | null;
  skusUsed: string[];
  intentTag: string;
  escalated: boolean;
  escalationPacket: HumanizerEscalationPacket | null;
  repeatedKnownQuestion: boolean;
  qualifiedLeadReady: boolean;
  state: MiloHumanizerState;
}

export type InboundImageIntent = "product_reference_photo" | "payment_receipt";

const ECUADOR_CITIES: Array<[string, string]> = [
  ["pedernales", "Pedernales"],
  ["tumbaco", "Quito (Tumbaco)"],
  ["valle de los chillos", "Quito (Valle de los Chillos)"],
  ["quito", "Quito"],
  ["guayaquil", "Guayaquil"],
  ["cuenca", "Cuenca"],
  ["jama", "Jama"],
  ["manta", "Manta"],
  ["portoviejo", "Portoviejo"],
  ["santo domingo", "Santo Domingo"],
  ["esmeraldas", "Esmeraldas"],
  ["ambato", "Ambato"],
  ["machala", "Machala"],
  ["ibarra", "Ibarra"],
  ["loja", "Loja"],
  ["riobamba", "Riobamba"],
  ["quevedo", "Quevedo"],
  ["el carmen", "El Carmen"],
];

const VEHICLE_PATTERNS: Array<{
  rx: RegExp;
  label: string;
  defaultFuel: MotorFuelType | null;
  defaultLiters: number | null;
}> = [
  { rx: /\b(?:d[\s-]?max|dimax)\b/i, label: "Chevrolet D-Max", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bhilux\b/i, label: "Toyota Hilux", defaultFuel: null, defaultLiters: 7 },
  { rx: /\branger\b/i, label: "Ford Ranger", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bbt[\s-]?50\b/i, label: "Mazda BT-50", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bwim?gle\s*7\b/i, label: "Great Wall Wingle 7", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\brich\s*6\b/i, label: "Dongfeng Rich 6", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bhino\s*fg\b|\bhino\s*j08c\b|\bbus\b/i, label: "Hino FG (J08C)", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\bi[sz]u[sz]u\b/i, label: "Isuzu", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bsail\b/i, label: "Chevrolet Sail", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\bgol\b/i, label: "Volkswagen Gol", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\bchevrolet\b/i, label: "Chevrolet", defaultFuel: null, defaultLiters: 4 },
];

const HEAVY_FLEET_TOKENS = [
  "sinotruk",
  "weichai",
  "foton",
  "fotón",
  "aurmark",
  "aumark",
  "glory 560",
  "poer",
];

const FORBIDDEN_ROBOTIC_PATTERNS: RegExp[] = [
  /^\s*1\.\s/m,
  /\basistente virtual\b/i,
  /\bagente virtual\b/i,
  /\bcomo\s+ia\b/i,
  /\bno tengo acceso a\b/i,
  /\bestar[eé] encantado\b/i,
  /\bpregunta de cierre para cerrar la venta\b/i,
  /\bjefe\b/i,
  /\bservientrega\b/i,
  /\btramaco\b/i,
  /\[imagen del envase/i,
];

export function createEmptyHumanizerState(
  initial?: Partial<MiloHumanizerState> | null
): MiloHumanizerState {
  return {
    ciudad_entrega: initial?.ciudad_entrega ?? null,
    tipo_motor_combustible: initial?.tipo_motor_combustible ?? null,
    vehiculo_modelo: initial?.vehiculo_modelo ?? null,
    vehiculo_anio: initial?.vehiculo_anio ?? null,
    sku_o_kit: initial?.sku_o_kit ?? null,
    litros_totales: initial?.litros_totales ?? null,
    viscosidad: initial?.viscosidad ?? null,
    marca_solicitada: initial?.marca_solicitada ?? null,
    flete_cotizado: initial?.flete_cotizado ?? null,
    ctwa_clid: initial?.ctwa_clid ?? null,
    ad_id: initial?.ad_id ?? null,
    ad_tag: initial?.ad_tag ?? null,
    ad_headline: initial?.ad_headline ?? null,
    wants_caneca: Boolean(initial?.wants_caneca),
    wants_battery: Boolean(initial?.wants_battery),
    battery_brand: initial?.battery_brand ?? null,
    qty_15w40: Number(initial?.qty_15w40 || 0),
    qty_10w40: Number(initial?.qty_10w40 || 0),
    flota_vehiculos: Array.isArray(initial?.flota_vehiculos) ? [...initial.flota_vehiculos] : [],
    quoted_total_usd: typeof initial?.quoted_total_usd === "number" ? initial.quoted_total_usd : null,
    quoted_skus: Array.isArray(initial?.quoted_skus) ? [...initial.quoted_skus] : [],
    awaiting_payment_order: Boolean(initial?.awaiting_payment_order),
    escalated: Boolean(initial?.escalated),
    sales_close_status: initial?.sales_close_status ?? "OPEN",
    turn_count: Number(initial?.turn_count || 0),
  };
}

/**
 * Clasifica estrictamente si una imagen/documento entrante es foto de producto/envase
 * o un comprobante real de transferencia bancaria.
 */
export function classifyInboundImageIntent(params: {
  caption?: string | null;
  filename?: string | null;
  hasPendingPaymentOrder: boolean;
  mimeType?: string | null;
}): InboundImageIntent {
  const cap = (params.caption || "").toLowerCase();
  const fname = (params.filename || "").toLowerCase();
  const mime = (params.mimeType || "").toLowerCase();

  const explicitProductCue =
    /\b(este es|as[ií] quiero|tienen este|dispones este|aceite|envase|gal[oó]n|litro|filtro|bater[ií]a|foto)\b/i.test(
      cap
    );
  const explicitReceiptCue =
    /\b(comprobante|transferencia|dep[oó]sito|deposit[eé]|ya pagu[eé]|ya transfer[ií]|pichincha|baucher|voucher|recibo)\b/i.test(
      cap
    );

  if (explicitProductCue && !explicitReceiptCue) {
    return "product_reference_photo";
  }
  if (params.hasPendingPaymentOrder) {
    return "payment_receipt";
  }
  if (explicitReceiptCue) {
    return "payment_receipt";
  }
  if (mime.includes("pdf") || fname.endsWith(".pdf")) {
    return "payment_receipt";
  }
  // Sin pedido abierto esperando pago y sin mención de transferencia -> tratar como foto de producto
  return "product_reference_photo";
}

export function normalizeViscosity(text: string): string | null {
  const t = text.toLowerCase();
  if (/\b5\s*[w.-]?\s*40\b/.test(t)) return "5W-40";
  if (/\b5\s*[w.-]?\s*30\b/.test(t)) return "5W-30";
  if (/\b1[56]\s*[w.-]?\s*40\b/.test(t)) return "15W-40";
  if (/\b10\s*[w.-]?\s*40\b/.test(t)) return "10W-40";
  if (/\b10\s*[w.-]?\s*30\b/.test(t)) return "10W-30";
  if (/\b20\s*[w.-]?\s*50\b/.test(t)) return "20W-50";
  return null;
}

export function hasRoboticOrLeakedTone(text: string): boolean {
  return FORBIDDEN_ROBOTIC_PATTERNS.some((rx) => rx.test(text));
}

export function fitMicroBubble(text: string, limit = MAX_BUBBLE_CHARS): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;

  const withoutParens = clean.replace(/\s*\([^)]{1,45}\)/g, "").replace(/\s+/g, " ").trim();
  if (withoutParens.length <= limit) return withoutParens;

  const sentences = withoutParens.split(/(?<=[.!?])\s+/);
  let acc = "";
  for (const sent of sentences) {
    const cand = acc ? `${acc} ${sent}` : sent;
    if (cand.length <= limit) {
      acc = cand;
    } else {
      break;
    }
  }
  if (acc.length >= 60) return acc;

  const cut = withoutParens.slice(0, limit - 1);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-]+$/, "").trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

export function enforceMicroBubbles(rawText: string, maxBubbles = MAX_BUBBLES_PER_TURN): string[] {
  const sanitized = rawText
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/^\s*[•*-]\s+/gm, "")
    .replace(/\b(jefe|pana|vecino|ñaño)\b[,]?\s*/gi, "")
    .replace(/\b(servientrega|tramaco|cooperativa\s+de\s+transporte)\b/gi, "envío nacional coordinado")
    .replace(/\s+/g, " ")
    .trim();

  if (sanitized.length <= MAX_BUBBLE_CHARS) {
    return [sanitized];
  }
  const sentences = sanitized.split(/(?<=[.!?])\s+/).filter(Boolean);
  const bubbles: string[] = [];
  let cur = "";
  for (const s of sentences) {
    const next = cur ? `${cur} ${s}` : s;
    if (next.length <= MAX_BUBBLE_CHARS) {
      cur = next;
    } else {
      if (cur) bubbles.push(fitMicroBubble(cur, MAX_BUBBLE_CHARS));
      cur = s;
      if (bubbles.length >= maxBubbles - 1) break;
    }
  }
  if (cur && bubbles.length < maxBubbles) {
    bubbles.push(fitMicroBubble(cur, MAX_BUBBLE_CHARS));
  }
  return bubbles.slice(0, maxBubbles).map((b) => fitMicroBubble(b, MAX_BUBBLE_CHARS));
}

function buildSkuMap(catalog: CatalogPricingRow[]): Map<string, CatalogPricingRow> {
  const map = new Map<string, CatalogPricingRow>();
  for (const item of catalog) {
    map.set(item.sku.toUpperCase(), item);
  }
  return map;
}

function priceWithPolicy(
  baseUsd: number,
  isNational: boolean,
  isPedernales: boolean
): { finalUsd: number; freeShipping: boolean } {
  const base = Number(baseUsd.toFixed(2));
  if (isPedernales) {
    return { finalUsd: base, freeShipping: base >= FREE_SHIPPING_THRESHOLD_USD };
  }
  if (isNational && base >= FREE_SHIPPING_THRESHOLD_USD) {
    return {
      finalUsd: Number((base + NATIONAL_HIDDEN_SHIPPING_USD).toFixed(2)),
      freeShipping: true,
    };
  }
  return { finalUsd: base, freeShipping: base >= FREE_SHIPPING_THRESHOLD_USD };
}

function extractEntitiesIntoState(text: string, state: MiloHumanizerState): void {
  const low = text.toLowerCase();

  for (const [token, canonical] of ECUADOR_CITIES) {
    if (low.includes(token)) {
      state.ciudad_entrega = canonical;
      break;
    }
  }

  if (low.includes("valvoline")) {
    state.marca_solicitada = "VALVOLINE";
  } else if (low.includes("fanfaro") || low.includes("fanaro")) {
    state.marca_solicitada = "FANFARO";
  } else if (low.includes("mannol") || low.includes("magnol") || low.includes("magno")) {
    state.marca_solicitada = "MANNOL";
  }

  if (/(bater[ií]a|bosch\s*s4|bater[ií]as\s+ecuador)/i.test(low)) {
    state.wants_battery = true;
    if (low.includes("ecuador")) state.battery_brand = "ecuador";
    else if (low.includes("bosch")) state.battery_brand = "bosch";
  }

  const isCourierFlota = /cooperativa\s+flota|flota\s+(?:imbabura|invabura|pelileo|esmeraldas|bol[ií]var)/i.test(low);
  if (/(caneca|20\s*l|taller|por mayor|veh[ií]culos pesados)/i.test(low) || (/\bflota\b/i.test(low) && !isCourierFlota)) {
    state.wants_caneca = true;
    if ((/(veh[ií]culos pesados)/i.test(low) || (/\bflota\b/i.test(low) && !isCourierFlota)) && !state.tipo_motor_combustible) {
      state.tipo_motor_combustible = "flota";
    }
  }

  for (const tok of HEAVY_FLEET_TOKENS) {
    if (low.includes(tok) && !state.flota_vehiculos.includes(tok)) {
      state.flota_vehiculos.push(tok);
    }
  }

  for (const vp of VEHICLE_PATTERNS) {
    if (vp.rx.test(low)) {
      state.vehiculo_modelo = vp.label;
      if (vp.defaultFuel && !state.tipo_motor_combustible) {
        state.tipo_motor_combustible = vp.defaultFuel;
      }
      if (vp.defaultLiters && !state.litros_totales) {
        state.litros_totales = vp.defaultLiters;
      }
      break;
    }
  }

  const yrMatch = low.match(/\b(199\d|20[0-2]\d)\b/);
  if (yrMatch) {
    state.vehiculo_anio = Number(yrMatch[1]);
  }

  if (/(di[eé]sel|disel)/i.test(low)) {
    state.tipo_motor_combustible = "diesel";
  } else if (/gasolina/i.test(low)) {
    state.tipo_motor_combustible = "gasolina";
  }

  const litMatch = low.match(/\b(\d{1,2})\s*litros?\b/);
  if (litMatch) {
    state.litros_totales = Number(litMatch[1]);
  } else if (/(dos|2)\s*galones/i.test(low)) {
    state.litros_totales = 8;
  }

  // Parser exacto de canecas mezcladas (incl. typo real "5 canecas 4 de 15w401 de 10w40")
  const normBulk = low.replace(/15\s*w\s*40\s*1\s*de/g, "15w40 1 de");
  const m15 = normBulk.match(/(\d+)\s*(?:de\s*)?1[56]\s*w\s*40/);
  const m10 = normBulk.match(/(\d+)\s*(?:de\s*)?10\s*w\s*40/);
  if (m15) {
    state.qty_15w40 = Number(m15[1]);
    state.wants_caneca = true;
  }
  if (m10) {
    state.qty_10w40 = Number(m10[1]);
    state.wants_caneca = true;
  }

  const visc = normalizeViscosity(normBulk);
  if (visc) {
    state.viscosidad = visc;
  }
}

function getSkuPrice(skuMap: Map<string, CatalogPricingRow>, sku: string, fallback: number): number {
  const row = skuMap.get(sku.toUpperCase());
  return row ? Number(row.quoted_pvp_iva.toFixed(2)) : fallback;
}

export function runMiloHumanizerTurn(params: {
  sessionId: string;
  userText: string;
  catalog: CatalogPricingRow[];
  prevState?: Partial<MiloHumanizerState> | null;
  referral?: HumanizerReferralInput | null;
  isImageAttachment?: boolean;
  imageCaption?: string | null;
  imageFilename?: string | null;
}): HumanizerTurnResult {
  const state = createEmptyHumanizerState(params.prevState);
  const skuMap = buildSkuMap(params.catalog);
  state.turn_count += 1;

  const priorCity = state.ciudad_entrega;
  const priorVehicle = state.vehiculo_modelo;

  if (params.referral) {
    state.ad_id = state.ad_id || params.referral.adId || params.referral.sourceId || null;
    state.ad_tag = state.ad_tag || params.referral.adTag || null;
    state.ctwa_clid = state.ctwa_clid || params.referral.ctwaClid || null;
    state.ad_headline = state.ad_headline || params.referral.headline || null;
  }

  const tagMatch = params.userText.match(/\[(AD-[A-Z0-9]+)\]/i);
  if (tagMatch && !state.ad_tag) {
    state.ad_tag = tagMatch[1].toUpperCase();
  }

  extractEntitiesIntoState(params.userText, state);

  const low = params.userText.toLowerCase().trim();
  const isPedernales = Boolean(state.ciudad_entrega && state.ciudad_entrega.toLowerCase() === "pedernales");
  const isNational = state.ciudad_entrega
    ? !isPedernales
    : Boolean(state.ad_tag && ["AD-B06", "AD-B12", "AD-B13"].includes(state.ad_tag));

  const shipNote = isPedernales
    ? "con domicilio gratis en Pedernales"
    : "con envío gratis a todo Ecuador (<48h)";

  let rawBubble = "";
  let intentTag = "general";
  let skusUsed: string[] = [];
  let escalationPacket: HumanizerEscalationPacket | null = null;

  const c15Base = getSkuPrice(skuMap, "COMBO-MANNOL-3A", 125.0);
  const c10Base = getSkuPrice(skuMap, "COMBO-MANNOL-3B", 128.5);
  const c5w40Base = getSkuPrice(skuMap, "COMBO-MANNOL-2B", 92.5);
  const c15w40KitBase = getSkuPrice(skuMap, "COMBO-MANNOL-2A", 69.5);
  const c5w30Base = getSkuPrice(skuMap, "COMBO-MANNOL-1B", 46.5);
  const c10w40Base = getSkuPrice(skuMap, "COMBO-MANNOL-1A", 42.5);
  const c20w50Base = getSkuPrice(skuMap, "COMBO-MANNOL-1C", 38.5);

  const l5w40 = getSkuPrice(skuMap, "012MN7904-1", 14.5);
  const l15w40 = getSkuPrice(skuMap, "012MN7104-1", 10.5);
  const l5w30 = getSkuPrice(skuMap, "012MN7709-1", 17.0);
  const l10w40 = getSkuPrice(skuMap, "012MN7512-1A", 11.5);
  const l20w50 = getSkuPrice(skuMap, "012MN7404-1A", 10.9);
  const valv20w50Gal = getSkuPrice(skuMap, "038LUB-PC2050-0100", 19.9);
  const valv10w30Lit = getSkuPrice(skuMap, "LP-LUR-004-5", 5.9);

  // 1. Foto de producto vs comprobante de pago
  const looksLikeAttachment = Boolean(params.isImageAttachment) || low.includes("[comprobante adjunto");
  if (looksLikeAttachment) {
    const imgIntent = classifyInboundImageIntent({
      caption: params.imageCaption ?? params.userText,
      filename: params.imageFilename,
      hasPendingPaymentOrder: state.awaiting_payment_order,
    });
    if (imgIntent === "product_reference_photo") {
      intentTag = "foto_producto_referencia";
      skusUsed = ["012MN7904-1", "COMBO-MANNOL-2B"];
      state.quoted_total_usd = c5w40Base;
      rawBubble =
        `Recibí la foto del envase. Sí tenemos esa línea MANNOL original en bodega: ` +
        `el litro 5W-40 sale $${l5w40.toFixed(2)} y el kit 7L + filtro + regalo $${c5w40Base.toFixed(2)} c/IVA. ` +
        `¿Te armo el kit completo o litros sueltos?`;
    } else {
      intentTag = "comprobante_pendiente_verificacion";
      rawBubble =
        "Recibí tu comprobante. Lo paso ahora mismo a verificación con administración " +
        "y apenas se acredite coordinamos el despacho con foto de tu guía.";
    }
  }
  // 2. Solicitud de foto real del envase
  else if (/\b(fotito|foto del|ver foto)\b/i.test(low)) {
    intentTag = "solicitud_foto_producto";
    skusUsed = ["012MN7904-1", "COMBO-MANNOL-2B"];
    rawBubble =
      `Es el envase alemán MANNOL Diesel Turbo 5W-40 original ($${l5w40.toFixed(2)}/L o $${c5w40Base.toFixed(2)} ` +
      `el kit 7L + filtro). Ya pido a bodega que te pasen foto real por aquí; ¿para qué ciudad sería?`;
  }
  // 3. Objeción de pago / contra entrega (tacto consultivo, cero cuenta bancaria prematura)
  else if (/(contra entrega|pago con tu entrega|depositar primero|c[oó]mo es el pago)/i.test(low)) {
    intentTag = "objecion_pago_consultiva";
    if (state.flota_vehiculos.length > 0) {
      state.escalated = true;
      state.sales_close_status = "ESCALATED_UNCONFIRMED";
      escalationPacket = {
        sessionId: params.sessionId,
        motivo: "Flota B2B pesada con consulta de pago contra entrega y filtros no mapeados",
        ciudad: state.ciudad_entrega,
        vehiculoOFlota: state.flota_vehiculos.join(", "),
        kitResumen: `Canecas 20L MANNOL 15W-40 ($${c15Base.toFixed(0)}) / 10W-40 ($${c10Base.toFixed(2)}) + filtros flota`,
        skus: ["COMBO-MANNOL-3A", "COMBO-MANNOL-3B"],
        totalCotizadoUsd: state.quoted_total_usd ?? 400.0,
        ctwaClidPresent: Boolean(state.ctwa_clid),
        adId: state.ad_id,
        adTag: state.ad_tag,
        salesCloseStatus: "ESCALATED_UNCONFIRMED",
      };
      rawBubble =
        "En Pedernales aceptamos contra entrega; a otras ciudades enviamos con factura SRI y foto de guía. " +
        "Por ser flota pesada ya avisé al encargado para filtros y condiciones. ¿En qué ciudad están?";
    } else {
      rawBubble =
        "En Pedernales pagas al recibir; a otras ciudades enviamos gratis desde $35 con factura SRI y foto de guía, " +
        "y solo te pasamos datos de pago cuando confirmes. ¿Para qué vehículo y ciudad cotizamos?";
    }
  }
  // 4. Equivalencia FANFARO = marca hermana MANNOL (SCT Germany)
  else if (state.marca_solicitada === "FANFARO" && /fanf?aro/i.test(low)) {
    intentTag = "equivalencia_marca_sct";
    const p15 = priceWithPolicy(c15Base, isNational, isPedernales);
    const p10 = priceWithPolicy(c10Base, isNational, isPedernales);
    skusUsed = ["COMBO-MANNOL-3A", "COMBO-MANNOL-3B"];
    state.quoted_total_usd = p15.finalUsd;
    state.flete_cotizado = p15.freeShipping ? "envio_gratis_incluido" : "por_definir";
    rawBubble =
      `FANFARO y MANNOL son marcas hermanas del mismo fabricante alemán (SCT). ` +
      `En bodega tenemos MANNOL 20L a $${p15.finalUsd.toFixed(2)} (15W-40) o $${p10.finalUsd.toFixed(2)} (10W-40) ` +
      `con filtro y envío gratis. ¿Cuántas necesitas?`;
  }
  // 5. Solicitud explícita Valvoline (respeta marca y catálogo real 426 SKUs sin inventar galón 10W-30)
  else if (state.marca_solicitada === "VALVOLINE") {
    intentTag = "cotizacion_valvoline";
    const cityTxt = state.ciudad_entrega ? ` para ${state.ciudad_entrega}` : "";
    if (state.viscosidad === "10W-30") {
      const fourL = Number((valv10w30Lit * 4).toFixed(2));
      const altCombo = priceWithPolicy(c10w40Base, isNational, isPedernales).finalUsd;
      skusUsed = ["LP-LUR-004-5"];
      state.quoted_total_usd = fourL;
      rawBubble =
        `En Valvoline 10W-30 tenemos solo en litro a $${valv10w30Lit.toFixed(2)} c/u ` +
        `(4L = $${fourL.toFixed(2)} c/IVA)${cityTxt}. Si prefieres galón + filtro + envío gratis, ` +
        `el combo MANNOL sale $${altCombo.toFixed(2)}. ¿Cuál prefieres?`;
    } else {
      skusUsed = ["038LUB-PC2050-0100"];
      state.quoted_total_usd = valv20w50Gal;
      rawBubble =
        `Sí tenemos Valvoline 20W-50 en galón a $${valv20w50Gal.toFixed(2)} c/IVA${cityTxt}. ` +
        `Si sumas filtro o aditivo hasta $35 llevas envío gratis en <48h. ¿Llevas 10W-30 o 20W-50?`;
    }
  }
  // 6. Baterías (cotiza directo sin pedir grupo dos veces)
  else if (state.wants_battery || /^\s*(42|45|55|62)\s*$/.test(low)) {
    intentTag = "cotizacion_bateria";
    skusUsed = ["03042-FE", "02742HPIS4"];
    state.quoted_total_usd = 90.5;
    const veh = state.vehiculo_modelo || "tu vehículo";
    if (state.battery_brand === "bosch") {
      rawBubble =
        `Para tu ${veh}, la Bosch S4 55Ah sale $112.50 entregando usada ($120 sin usada) ` +
        `con instalación y chequeo de alternador gratis en Pedernales. ¿Entregas la batería usada?`;
    } else {
      rawBubble =
        `Para tu ${veh}: Batería Ecuador 55Ah en $90.50 con usada ($97 sin usada) y Bosch S4 en ` +
        `$112.50 ($120 sin usada), con instalación gratis en Pedernales. ¿Cuál prefieres?`;
    }
  }
  // 7. Pedido mayorista de canecas 20L con cantidades exactas (ej. 4x15W-40 + 1x10W-40 = $633.50)
  else if (state.qty_15w40 > 0 || state.qty_10w40 > 0) {
    intentTag = "cotizacion_b2b_canecas";
    const base = Number((state.qty_15w40 * c15Base + state.qty_10w40 * c10Base).toFixed(2));
    const priced = priceWithPolicy(base, isNational, isPedernales);
    skusUsed = [];
    if (state.qty_15w40 > 0) skusUsed.push("COMBO-MANNOL-3A");
    if (state.qty_10w40 > 0) skusUsed.push("COMBO-MANNOL-3B");
    state.quoted_total_usd = priced.finalUsd;
    state.sku_o_kit = skusUsed.join("+");
    state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "por_definir";

    const qtyTotal = state.qty_15w40 + state.qty_10w40;
    const desc =
      state.qty_15w40 > 0 && state.qty_10w40 > 0
        ? `${state.qty_15w40}×15W-40 + ${state.qty_10w40}×10W-40`
        : `${qtyTotal} canecas 20L`;

    if (state.ciudad_entrega) {
      state.escalated = true;
      state.sales_close_status = "ESCALATED_UNCONFIRMED";
      escalationPacket = {
        sessionId: params.sessionId,
        motivo: "Pedido mayorista canecas 20L listo para cierre y despacho",
        ciudad: state.ciudad_entrega,
        vehiculoOFlota: "Taller / Flota",
        kitResumen: `${desc} MANNOL 20L + filtros + envío gratis ${state.ciudad_entrega}`,
        skus: skusUsed,
        totalCotizadoUsd: priced.finalUsd,
        ctwaClidPresent: Boolean(state.ctwa_clid),
        adId: state.ad_id,
        adTag: state.ad_tag,
        salesCloseStatus: "ESCALATED_UNCONFIRMED",
      };
      rawBubble =
        `Listo para ${state.ciudad_entrega}: ${desc} MANNOL 20L con filtro pesado y envío gratis ` +
        `salen $${priced.finalUsd.toFixed(2)} c/IVA y factura SRI. ¿Me pasas nombre o RUC y sector para despacharlo?`;
    } else {
      rawBubble =
        `Tus ${desc} MANNOL 20L con filtro pesado salen $${priced.finalUsd.toFixed(2)} c/IVA ` +
        `con envío gratis a todo Ecuador y factura SRI. ¿A qué ciudad te las enviamos?`;
    }
  }
  // 8. Flota pesada multi-vehículo (Sinotruk / Weichai / Foton / Poer / Glory)
  else if (state.flota_vehiculos.length >= 2) {
    intentTag = "cotizacion_flota_b2b";
    skusUsed = ["COMBO-MANNOL-3A", "COMBO-MANNOL-3B"];
    state.quoted_total_usd = 400.0;
    state.escalated = true;
    state.sales_close_status = "ESCALATED_UNCONFIRMED";
    escalationPacket = {
      sessionId: params.sessionId,
      motivo: "Flota B2B multipropósito (vehículos pesados con filtros específicos)",
      ciudad: state.ciudad_entrega,
      vehiculoOFlota: state.flota_vehiculos.join(", "),
      kitResumen: `Canecas 20L MANNOL 15W-40 ($${c15Base.toFixed(0)}) / 10W-40 ($${c10Base.toFixed(2)}) + filtros flota`,
      skus: skusUsed,
      totalCotizadoUsd: 400.0,
      ctwaClidPresent: Boolean(state.ctwa_clid),
      adId: state.ad_id,
      adTag: state.ad_tag,
      salesCloseStatus: "ESCALATED_UNCONFIRMED",
    };
    rawBubble =
      `Para esa flota pesada manejamos canecas 20L MANNOL 15W-40 a $${c15Base.toFixed(0)} y 10W-40 a ` +
      `$${c10Base.toFixed(2)} c/IVA (envío gratis nacional). Ya pasé tu lista al asesor de flotas para confirmar filtros. ¿En qué ciudad están?`;
  }
  // 9. Saludo contextual inmediato CTWA (Turno 1 con precio gancho + 1 sola pregunta fácil)
  else if (
    state.turn_count === 1 &&
    state.ad_tag &&
    ["AD-B12", "AD-B06", "AD-B13"].includes(state.ad_tag) &&
    !state.vehiculo_modelo
  ) {
    intentTag = `ad_hook_${state.ad_tag.toLowerCase()}`;
    if (state.ad_tag === "AD-B12") {
      const p15 = priceWithPolicy(c15Base, true, false).finalUsd;
      const p10 = priceWithPolicy(c10Base, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-3A", "COMBO-MANNOL-3B"];
      state.quoted_total_usd = p15;
      rawBubble =
        `¡Hola! Las canecas 20L MANNOL con filtro pesado y envío gratis salen desde $${p15.toFixed(0)} ` +
        `(15W-40) y $${p10.toFixed(2)} (10W-40) c/IVA. ¿Cuántas necesitas y a qué ciudad van?`;
    } else if (state.ad_tag === "AD-B06") {
      const p540 = priceWithPolicy(c5w40Base, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-2B"];
      state.quoted_total_usd = p540;
      rawBubble =
        `¡Hola! El kit MANNOL 5W-40 Turbo Diésel 7L + filtro Advance + regalo sale $${p540.toFixed(2)} c/IVA ` +
        `con envío gratis en <48h. ¿Qué camioneta/año tienes y en qué ciudad estás?`;
    } else {
      const p7l = priceWithPolicy(c15w40KitBase, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-2A"];
      state.quoted_total_usd = p7l;
      rawBubble =
        `¡Hola! El Kit 4x4 7L MANNOL 15W-40 + filtro + regalo sale $${p7l.toFixed(2)} c/IVA con envío gratis ` +
        `a todo Ecuador (<48h). ¿Qué camioneta y año tienes?`;
    }
  }
  // 10. Cotización determinista por vehículo / viscosidad / caneca con memoria anti-repetición
  else if (state.vehiculo_modelo || state.viscosidad || state.wants_caneca) {
    intentTag = "cotizacion_directa";
    if (state.wants_caneca || (state.litros_totales && state.litros_totales >= 18)) {
      const p15 = priceWithPolicy(c15Base, isNational, isPedernales);
      const p10 = priceWithPolicy(c10Base, isNational, isPedernales);
      skusUsed = ["COMBO-MANNOL-3A"];
      state.quoted_total_usd = p15.finalUsd;
      state.sku_o_kit = "COMBO-MANNOL-3A";
      state.flete_cotizado = p15.freeShipping ? "envio_gratis_incluido" : "por_definir";
      const veh = state.vehiculo_modelo ? `tu ${state.vehiculo_modelo}` : "tu taller/flota";
      if (state.ciudad_entrega) {
        rawBubble =
          `Para ${veh}, la caneca 20L MANNOL 15W-40 + filtro pesado + regalo sale ` +
          `$${p15.finalUsd.toFixed(2)} c/IVA con envío gratis a ${state.ciudad_entrega} (<48h). ¿Te la separo para despacho?`;
      } else {
        rawBubble =
          `Para ${veh}: caneca 20L MANNOL 15W-40 + filtro pesado en $${p15.finalUsd.toFixed(2)} ` +
          `o 10W-40 en $${p10.finalUsd.toFixed(2)} c/IVA ${shipNote}. ¿Cuántas necesitas y a qué ciudad?`;
      }
    } else {
      // Compatibilidad estricta gasolina vs diésel (jamás 15W-40 diésel a motor gasolina!)
      let visc = state.viscosidad;
      if (!visc) {
        if (state.tipo_motor_combustible === "gasolina") {
          visc = /400[.,]?000/.test(low) ? "20W-50" : "5W-30";
        } else if (
          state.ad_tag === "AD-B06" ||
          (state.tipo_motor_combustible === "diesel" && (state.vehiculo_anio ?? 2020) >= 2018)
        ) {
          visc = "5W-40";
        } else if (state.tipo_motor_combustible === "diesel") {
          visc = "15W-40";
        } else if (/400[.,]?000/.test(low)) {
          visc = "20W-50";
        } else {
          visc = "5W-30";
        }
      }
      if (state.tipo_motor_combustible === "gasolina" && visc === "15W-40") {
        visc = "5W-30";
      }

      let comboSku = "COMBO-MANNOL-2A";
      let comboBase = c15w40KitBase;
      let extraSku = "012MN7104-1";
      let extraPrice = l15w40;
      let baseLiters = 7;

      if (visc === "5W-40") {
        comboSku = "COMBO-MANNOL-2B";
        comboBase = c5w40Base;
        extraSku = "012MN7904-1";
        extraPrice = l5w40;
        baseLiters = 7;
      } else if (visc === "5W-30") {
        comboSku = "COMBO-MANNOL-1B";
        comboBase = c5w30Base;
        extraSku = "012MN7709-1";
        extraPrice = l5w30;
        baseLiters = 5;
      } else if (visc === "20W-50") {
        comboSku = "COMBO-MANNOL-1C";
        comboBase = c20w50Base;
        extraSku = "012MN7404-1A";
        extraPrice = l20w50;
        baseLiters = 5;
      } else if (visc === "10W-40" || visc === "10W-30") {
        comboSku = "COMBO-MANNOL-1A";
        comboBase = c10w40Base;
        extraSku = "012MN7512-1A";
        extraPrice = l10w40;
        baseLiters = 5;
      }

      const desiredLiters =
        state.tipo_motor_combustible === "gasolina" && visc === "5W-30" && (!state.litros_totales || state.litros_totales === 7)
          ? 5
          : state.litros_totales ?? baseLiters;
      const extraQty = Math.max(0, desiredLiters - baseLiters);
      const totalLiters = baseLiters + extraQty;
      const baseTotal = Number((comboBase + extraQty * extraPrice).toFixed(2));
      const priced = priceWithPolicy(baseTotal, isNational, isPedernales);

      skusUsed = extraQty > 0 ? [comboSku, extraSku] : [comboSku];
      state.quoted_total_usd = priced.finalUsd;
      state.sku_o_kit = skusUsed.join("+");
      state.litros_totales = totalLiters;
      state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "por_definir";

      const veh = state.vehiculo_modelo || "tu motor";
      const litTxt = extraQty > 0 ? ` (${totalLiters}L exactos)` : ` (${totalLiters}L)`;

      if (state.ciudad_entrega) {
        if (/(oficina|tumbaco|cooperativa|env[ií]o a|confirm)/i.test(low)) {
          state.escalated = true;
          state.sales_close_status = "ESCALATED_UNCONFIRMED";
          escalationPacket = {
            sessionId: params.sessionId,
            motivo: "Cliente confirmó ciudad/logística de despacho",
            ciudad: state.ciudad_entrega,
            vehiculoOFlota: veh,
            kitResumen: `Combo MANNOL ${visc}${litTxt} + filtro + regalo`,
            skus: skusUsed,
            totalCotizadoUsd: priced.finalUsd,
            ctwaClidPresent: Boolean(state.ctwa_clid),
            adId: state.ad_id,
            adTag: state.ad_tag,
            salesCloseStatus: "ESCALATED_UNCONFIRMED",
          };
        }
        rawBubble =
          `Para ${veh}: combo MANNOL ${visc}${litTxt} + filtro Advance + regalo sale ` +
          `$${priced.finalUsd.toFixed(2)} c/IVA con envío gratis a ${state.ciudad_entrega} (<48h). ` +
          `¿Te lo dejo reservado con tu nombre y dirección?`;
      } else {
        rawBubble =
          `Para ${veh}: combo MANNOL ${visc}${litTxt} + filtro Advance + regalo sale ` +
          `$${priced.finalUsd.toFixed(2)} c/IVA ${shipNote}. ¿En qué ciudad te lo entregamos?`;
      }
    }
  }
  // 11. Saludo orgánico natural
  else {
    intentTag = "saludo_organico";
    rawBubble =
      "¡Hola! Bienvenido a LíderPro Pedernales. Manejamos aceites MANNOL, filtros y baterías " +
      "con envío gratis desde $35 a todo Ecuador. ¿Para qué vehículo o producto cotizamos?";
  }

  state.quoted_skus = skusUsed;
  const bubbles = enforceMicroBubbles(rawBubble, MAX_BUBBLES_PER_TURN);
  const reply = bubbles.join("\n\n");
  const maxBubbleChars = Math.max(...bubbles.map((b) => b.length));

  const lowReply = reply.toLowerCase();
  const repeatedKnownQuestion =
    (Boolean(priorCity) &&
      (lowReply.includes("en qué ciudad") ||
        lowReply.includes("a qué ciudad") ||
        lowReply.includes("retira en pedernales"))) ||
    (Boolean(priorVehicle) && (lowReply.includes("qué camioneta") || lowReply.includes("qué vehículo")));

  const qualifiedLeadReady = Boolean(
    state.quoted_total_usd !== null &&
      state.quoted_total_usd > 0 &&
      (state.ciudad_entrega || state.vehiculo_modelo || state.qty_15w40 > 0)
  );

  return {
    bubbles,
    reply,
    maxBubbleChars,
    quotedTotalUsd: state.quoted_total_usd,
    skusUsed,
    intentTag,
    escalated: state.escalated,
    escalationPacket,
    repeatedKnownQuestion,
    qualifiedLeadReady,
    state,
  };
}

/**
 * Agrupador antirrebote de mensajes entrantes por teléfono (`< 2.5s` silencio, ventana máx `4.5s`).
 * Consolida ráfagas como `"Chevrolet Dimax"` + `"2019"` + `"Diesel"` en un único turno limpio.
 */
interface DebounceBucket {
  texts: string[];
  firstAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  resolvers: Array<(consolidated: string | null) => void>;
}

export class InboundMessageDebouncer {
  private readonly silenceMs: number;
  private readonly maxWindowMs: number;
  private readonly buckets = new Map<string, DebounceBucket>();

  constructor(opts?: { silenceMs?: number; maxWindowMs?: number }) {
    this.silenceMs = opts?.silenceMs ?? DEFAULT_DEBOUNCE_SILENCE_MS;
    this.maxWindowMs = opts?.maxWindowMs ?? DEFAULT_DEBOUNCE_MAX_WINDOW_MS;
  }

  /**
   * Encola un mensaje de `key` (teléfono/sesión).
   * - Si llegan más mensajes dentro de `silenceMs` (hasta `maxWindowMs`), el turno previo recibe `null`
   *   (no dispara respuesta duplicada) y el último en la ventana recibe el texto consolidado.
   */
  enqueue(key: string, text: string): Promise<string | null> {
    const clean = text.trim();
    if (!clean) return Promise.resolve(null);

    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { texts: [], firstAt: now, timer: null, resolvers: [] };
      this.buckets.set(key, bucket);
    }

    bucket.texts.push(clean);
    if (bucket.timer) {
      clearTimeout(bucket.timer);
      bucket.timer = null;
    }

    const elapsed = now - bucket.firstAt;
    const remainingWindow = Math.max(0, this.maxWindowMs - elapsed);
    const delay = Math.min(this.silenceMs, remainingWindow);

    return new Promise<string | null>((resolve) => {
      bucket!.resolvers.push(resolve);
      bucket!.timer = setTimeout(() => {
        const finished = this.buckets.get(key);
        if (!finished) return;
        this.buckets.delete(key);
        const consolidated = finished.texts.join("\n").trim();
        // Solo el último caller en la ráfaga ejecuta el turno consolidado; los previos quedan absorbidos (null).
        for (let i = 0; i < finished.resolvers.length - 1; i++) {
          finished.resolvers[i](null);
        }
        finished.resolvers[finished.resolvers.length - 1](consolidated || null);
      }, delay);
    });
  }

  pendingCount(): number {
    return this.buckets.size;
  }
}
