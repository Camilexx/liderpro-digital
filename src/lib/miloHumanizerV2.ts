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

import type { AutomotiveVisionAnalysis } from "@/lib/miloVisionEngine";
import type { InventoryStockRow } from "@/lib/inventoryStockCache";
import {
  ECUADOR_FLEET_FITMENT_2026,
  evaluateBatteryPolarityGuard,
  evaluateEvNoEngineOilGuard,
  evaluateWetBeltStrict5w30Guard,
  normalizeEcuadorVehicleJargon,
  resolveEcuadorFleetVehicle,
  type BatteryPolarityV37,
  type FitmentMechanicalGuardV37,
} from "../data/ecuadorFleetFitment2026.ts";

const HUMANIZER_SKU_EQUIVALENTS: Record<string, string[]> = {
  "03042-HP": ["02742HPIS4", "42HPS4", "03065-HP", "03042-HP-I"],
  "03042-HP-I": ["02742HPIS4", "03042-HP", "03065-HP"],
  "02742HPIS4": ["03042-HP", "03042-HP-I", "42HPS4"],
  "03065-HP": ["02724HPS4", "03042-HP", "03066-HP"],
  "03024-HP-I": ["02724HPIS4", "02724HPS4", "03027-HP-I"],
  "02724HPS4": ["03024-HP-I", "02724HPIS4", "03065-HP"],
  "03027-HP": ["02727HPS4", "03027-HP-I", "03031-SHD"],
  "03031-SHD": ["030N100-SHD-I", "03027-HP"],
  "030N150-SHD": ["03031-SHD", "030N100-SHD-I"],
  "030N40-HP": ["030N40-HP-I", "030NS40-HP", "03042-HP"],
};

export const COMPACT_CAR_BATTERY_SKUS_42_TO_62AH = new Set<string>([
  "03042-HP",
  "03042-HP-I",
  "03042-FE",
  "02742HPIS4",
  "02742FES3",
  "42HPS4",
  "030N40-HP",
  "030N40-HP-I",
  "030N40-FE-I",
  "027N40FES4",
  "030NS40-HP",
  "030NS40-FE",
  "030NS40-FE-I",
  "027NS40FEFS4",
  "027NS40FEIFS4",
  "03036-HP",
  "03055-HD",
  "03055-HD-I",
]);

export function isCompactCarBatterySkuBlockedForTruck(sku: string | null | undefined): boolean {
  const clean = String(sku || "").trim().toUpperCase();
  if (!clean) return false;
  if (COMPACT_CAR_BATTERY_SKUS_42_TO_62AH.has(clean)) return true;
  return /^(?:03042|02742|42HP|030N40|030NS40|027N40|027NS40|03036)/.test(clean);
}

export interface CargoTruckBatterySpec {
  isCargoTruck: boolean;
  tier: "none" | "light_medium_12v_24v" | "heavy_24v" | "heavy_n150";
  matchedKeyword: string | null;
  explicitVoltage: "12V" | "24V" | null;
}

/**
 * Detector determinista V3.6 de camiones de carga ligeros y pesados (Serie N / Pesados):
 * Cubre NLR, NPR, NHR, NKR, NQR, FTR, FVR, N150, Hino, Serie 300/500, JMC camión,
 * Sinotruk/Howo, JAC camión/HFC y Foton camión/Aumark.
 * Bloquea estrictamente cotizaciones de baterías compactas de auto (42Ah–62Ah).
 */
export function detectCargoTruckBatterySpec(
  rawText: string,
  vehicleLabel?: string | null
): CargoTruckBatterySpec {
  const combinedRaw = `${String(vehicleLabel || "")} ${String(rawText || "")}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  if (!combinedRaw.trim()) {
    return { isCargoTruck: false, tier: "none", matchedKeyword: null, explicitVoltage: null };
  }

  if (
    /\b(motocicleta|mototaxi|daytona|tuko|igm|pulsar|cb\s*190|bajaj)\b/.test(combinedRaw) &&
    !/\b(nlr|npr|nhr|nkr|ftr|n150|hino|sinotruk|camion)\b/.test(combinedRaw)
  ) {
    return { isCargoTruck: false, tier: "none", matchedKeyword: null, explicitVoltage: null };
  }

  // Utilitarios y minicamiones livianos a gasolina (1.0L-1.5L 12V: Camioncito Chery Q22/Karry/Practivan, DFSK K01/C37, Shineray X30/T30/T50, Changan Star) NO son camiones pesados diésel
  if (
    /\b(camioncito\s+chery|chery\s*(?:q22|karry|practivan|yoki)|practivan|dfsk\s*(?:k0[157]|c3[57])|changan\s*(?:star|md201|v[35])|shineray\s*(?:x30|t3[02]|t5[02]))\b/.test(
      combinedRaw
    )
  ) {
    return { isCargoTruck: false, tier: "none", matchedKeyword: null, explicitVoltage: null };
  }

  const sanitized = combinedRaw
    .replace(/\b(?:tank|haval|chrysler)\s*300\b/g, " suv_compact ")
    .replace(/\bfiat\s*500\b/g, " auto_compact ")
    .replace(/\$\s*(?:300|500)\b/g, " price_num ")
    .replace(/\b(?:300|500)\s*(?:ml|cc|gr|g|km|millas?|usd|dolares?|litros?|l|rpm)\b/g, " measure_num ");

  const explicitVoltage: "12V" | "24V" | null = /\b24\s*v(?:oltios?)?\b|\b2\s+baterias\s+en\s+serie\b/.test(sanitized)
    ? "24V"
    : /\b12\s*v(?:oltios?)?\b|\b(?:una|1)\s+sola\s+bateria\b/.test(sanitized)
    ? "12V"
    : null;

  const n150Match = sanitized.match(/\b(n[-\s]?150|160\s*(?:ah|ap|amp|amperios?))\b/);
  if (n150Match) {
    return {
      isCargoTruck: true,
      tier: "heavy_n150",
      matchedKeyword: n150Match[1],
      explicitVoltage,
    };
  }

  const heavy24Match =
    sanitized.match(
      /\b(sinotruk|howo|hino|dutro|ftr|fvr|frr|fvz|npr|nkr|canter|fuso|hd45|hd55|hd65|hd72|hd78|constellation|vw\s+delivery|volkswagen\s+delivery|atego|of[-\s]?1721|lo[-\s]?916|actros|volqueta|tracto(?:camion|mula)?|cabezal)\b/
    ) ||
    sanitized.match(
      /\b((?:hino|serie|camion(?:cito)?|furgon)\s*(?:de\s*)?(?:300|500|700)|(?:300|500)\s*(?:hino|dutro|camion(?:cito)?))\b/
    ) ||
    (/\b(camion(?:cito)?|furgon|carga\s+pesada|serie)\b/.test(sanitized)
      ? sanitized.match(/\b(300|500)\b/)
      : null);

  if (heavy24Match) {
    return {
      isCargoTruck: true,
      tier: "heavy_24v",
      matchedKeyword: heavy24Match[1],
      explicitVoltage,
    };
  }

  const lightMediumMatch =
    sanitized.match(/\b(nlr|nhr|nqr)\b/) ||
    sanitized.match(
      /\b(jmc\s*(?:camion(?:cito)?|furgon|carrying|conquer|n\d{3})|camion(?:cito)?\s*jmc)\b/
    ) ||
    sanitized.match(
      /\b(jac\s*(?:camion(?:cito)?|furgon|hfc|10\d{2}|11\d{2})|camion(?:cito)?\s*jac|hfc(?:\s*\d{3,4})?)\b/
    ) ||
    sanitized.match(
      /\b(foton\s*(?:camion(?:cito)?|furgon|aumark|aurmark|forland)|camion(?:cito)?\s*foton|aumark|aurmark|forland)\b/
    ) ||
    sanitized.match(/\b(camion(?:cito)?(?:\s+de\s+carga|\s+liviano|\s+pesado)?|furgon\s+de\s+carga)\b/);

  if (lightMediumMatch) {
    return {
      isCargoTruck: true,
      tier: explicitVoltage === "24V" ? "heavy_24v" : "light_medium_12v_24v",
      matchedKeyword: lightMediumMatch[1],
      explicitVoltage,
    };
  }

  if (explicitVoltage === "24V") {
    return {
      isCargoTruck: true,
      tier: "heavy_24v",
      matchedKeyword: "24v",
      explicitVoltage: "24V",
    };
  }

  return { isCargoTruck: false, tier: "none", matchedKeyword: null, explicitVoltage: null };
}

function resolveInStockSkuLocal(sku: string, stockMap?: Map<string, InventoryStockRow> | null): string {
  if (!stockMap) return sku;
  const clean = sku.toUpperCase();
  const isAvail = (s: string) => {
    const r = stockMap.get(s.toUpperCase());
    if (!r) return true;
    return r.status !== "OUT_OF_STOCK" && r.status !== "RETIRED" && Math.max(0, r.stockQty - r.reservedQty) > 0;
  };
  if (isAvail(clean)) return clean;
  for (const alt of HUMANIZER_SKU_EQUIVALENTS[clean] || []) {
    if (isAvail(alt)) return alt;
  }
  return clean;
}

function isStoreLocationInquiryLocal(rawText: string): boolean {
  const norm = String(rawText || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!norm.trim()) return false;
  if (
    /\b(mi\s+direccion(?:\s+de\s+envio)?\s*(?:es|:)|direccion\s+de\s+(?:envio|entrega)\s*(?:es|:)|enviar\s+a\s+(?:la\s+)?(?:calle|av\.?|avenida|sector|barrio|cdla|ciudadela)|despachar\s+a\s+(?:la\s+)?(?:calle|av\.?|avenida|sector))\b/.test(
      norm
    )
  ) {
    return false;
  }
  return /\b(tienen\s+(?:un\s+)?(?:local|sucursal|tienda|agencia|punto\s+de\s+venta|bodega)|hay\s+(?:un\s+)?(?:local|sucursal|tienda)|un\s+local\s+(?:en\s+(?:venta|benta)\s+)?en\s+[a-z]|local\s+en\s+(?:venta|benta)|donde\s+(?:quedan|estan\s+ubicados|queda\s+el\s+local|tienen\s+(?:el\s+)?local|esta\s+su\s+local|es\s+en\s+[a-z])|en\s+donde\s+(?:quedan|estan\s+ubicados)|cual\s+es\s+(?:su|la)\s+direccion(?:\s+del\s+local)?|ubicacion\s+del\s+local|sucursal\s+en\s+[a-z]|tienda\s+fisica\s+en|(?:su\s+|la\s+)?direccion\s+en\s+(?:santo\s+domingo|quito|guayaquil|cuenca|ambato|manta|portoviejo|esmeraldas|machala|ibarra|riobamba|loja|quevedo|milagro|babahoyo|latacunga|chone|bahia|el\s+carmen)|envieme\s+(?:la\s+)?direccion\s+en\s+[a-z])\b/.test(
    norm
  );
}

const LOCAL_COUNTER_RESERVATION_QUESTION =
  "¿Te lo dejo separado en mostrador de Vía al Carmen a tu nombre para hoy o mañana? Dime a qué hora aproximada pasas.";

function buildLocalCounterReservationReply(params: {
  vehicleLabel?: string | null;
  productLabel?: string | null;
  quotedTotalUsd?: number | null;
}): string {
  const hasQuote = typeof params.quotedTotalUsd === "number" && Number.isFinite(params.quotedTotalUsd) && params.quotedTotalUsd > 0;
  if (hasQuote) {
    const vehTxt = params.vehicleLabel ? ` para tu ${params.vehicleLabel}` : "";
    const prodTxt = params.productLabel || "tu repuesto exacto";
    return `${prodTxt}${vehTxt} sale $${Number(params.quotedTotalUsd).toFixed(2)} c/IVA con chequeo de alternador e instalación gratis en nuestro local de Vía al Carmen (frente a la gasolinera). ${LOCAL_COUNTER_RESERVATION_QUESTION}`;
  }
  return (
    "Estamos en Pedernales (Vía al Carmen, frente a la gasolinera) y hacemos chequeo de alternador e instalación gratis en local. " +
    "Dime marca, modelo y año de tu vehículo para darte el precio exacto y dejártelo separado en mostrador."
  );
}

export const MAX_BUBBLE_CHARS = 280;
export const MAX_BUBBLES_PER_TURN = 1;
export const FREE_SHIPPING_THRESHOLD_USD = 35.0;
export const NATIONAL_HIDDEN_SHIPPING_USD = 5.0;
export const DEFAULT_DEBOUNCE_SILENCE_MS = 3000;
export const DEFAULT_DEBOUNCE_MAX_WINDOW_MS = 5000;

export type MotorFuelType = "gasolina" | "diesel" | "flota" | "hibrido" | "moto_4t";
export type ProductDomain = "motor" | "moto_4t" | "atf_cvt" | "refrigerante";
export type AtfSpecType = "dexron_iii" | "dexron_vi" | "ulv" | "cvt";
export type CoolantSpecType = "af12_g12" | "g11" | "rojo" | "naranja" | "azul" | "verde";
export type SalesCloseStatus = "OPEN" | "ESCALATED_UNCONFIRMED" | "CLOSED_PAID";
export type TwoStageImageCategory = "FOTO_PRODUCTO_REPUESTO" | "COMPROBANTE_TRANSFERENCIA";

export interface CatalogPricingRow {
  sku: string;
  slug?: string;
  brand?: string;
  category?: string;
  name: string;
  presentation?: string;
  base_price_no_iva?: number;
  price_with_iva_raw?: number;
  quoted_pvp_iva: number;
  retail_hidden?: boolean;
}

export interface OrderLineSpec {
  unit: "caneca" | "galon" | "litro";
  qty: number;
  viscosity: string | null;
  sku: string;
  name: string;
  unitPriceUsd: number;
}

export type BatteryGroupCode = "N40" | "NS40" | "NS60" | "G65" | "G66" | "G31_SHD" | "N100" | "G27" | "G24" | "G42";

export const BATTERY_AMP_TTL_MS = 12 * 60 * 60 * 1000; // 12h expiration for battery_amp_requested

export interface MiloHumanizerState {
  ciudad_entrega: string | null;
  tipo_motor_combustible: MotorFuelType | null;
  product_domain: ProductDomain | null;
  atf_spec: AtfSpecType | null;
  coolant_spec?: CoolantSpecType | null;
  vehiculo_modelo: string | null;
  vehiculo_anio: number | null;
  sku_o_kit: string | null;
  litros_totales: number | null;
  viscosidad: string | null;
  marca_solicitada: string | null;
  marca_no_manejada?: string | null;
  flete_cotizado: string | null;
  ctwa_clid: string | null;
  ad_id: string | null;
  ad_tag: string | null;
  ad_headline: string | null;
  ad_body?: string | null;
  wants_caneca: boolean;
  wants_battery: boolean;
  battery_brand: "ecuador" | "bosch" | null;
  battery_qty?: number;
  battery_amp_requested?: number | null;
  battery_amp_updated_at_ms?: number | null;
  battery_group_code?: BatteryGroupCode | null;
  battery_trade_in?: boolean | null;
  battery_polarity?: BatteryPolarityV37 | null;
  fitment_spec_id?: string | null;
  fitment_guards?: FitmentMechanicalGuardV37[];
  qty_15w40: number;
  qty_10w40: number;
  order_lines: OrderLineSpec[];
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
  body?: string | null;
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
  webUrl: string | null;
  intentTag: string;
  escalated: boolean;
  escalationPacket: HumanizerEscalationPacket | null;
  repeatedKnownQuestion: boolean;
  qualifiedLeadReady: boolean;
  urgentLocalPedernales?: boolean;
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
  ["latacunga", "Latacunga"],
  ["milagro", "Milagro"],
  ["babahoyo", "Babahoyo"],
  ["tulcán", "Tulcán"],
  ["tulcan", "Tulcán"],
  ["santa elena", "Santa Elena"],
  ["salinas", "Salinas"],
  ["durán", "Durán"],
  ["duran", "Durán"],
  ["chone", "Chone"],
  ["bahía de caráquez", "Bahía de Caráquez"],
  ["bahia de caraquez", "Bahía de Caráquez"],
  ["atacames", "Atacames"],
  ["otavalo", "Otavalo"],
  ["azogues", "Azogues"],
  ["tena", "Tena"],
  ["puyo", "Puyo"],
  ["lago agrio", "Lago Agrio"],
  ["macas", "Macas"],
  ["zamora", "Zamora"],
  ["guaranda", "Guaranda"],
  ["daule", "Daule"],
  ["samborondón", "Samborondón"],
  ["samborondon", "Samborondón"],
];

const VEHICLE_PATTERNS: Array<{
  rx: RegExp;
  label: string;
  defaultFuel: MotorFuelType | null;
  defaultLiters: number | null;
}> = [
  { rx: /\b(?:d[\s-]?max|dimax|dmx)\b/i, label: "Chevrolet D-Max", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bjac\s*s2\b/i, label: "JAC S2", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\bhilux\b/i, label: "Toyota Hilux", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bfortuner\b/i, label: "Toyota Fortuner", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bcorolla\s*cross\b/i, label: "Toyota Corolla Cross", defaultFuel: "hibrido", defaultLiters: 5 },
  { rx: /\bprius\b/i, label: "Toyota Prius", defaultFuel: "hibrido", defaultLiters: 5 },
  { rx: /\brav\s*4\b/i, label: "Toyota RAV4", defaultFuel: null, defaultLiters: 5 },
  { rx: /\bcorolla\b/i, label: "Toyota Corolla", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\byaris\b/i, label: "Toyota Yaris", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\branger\b/i, label: "Ford Ranger", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bbt[\s-]?50\b/i, label: "Mazda BT-50", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bamarok\b/i, label: "Volkswagen Amarok", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\b(?:hyundai\s+)?h[\s-]?1\b/i, label: "Hyundai H-1", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bmontero(?:\s+(?:sport|io|i\.?o\.?))?\b/i, label: "Mitsubishi Montero", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bcx[\s-]?5\b/i, label: "Mazda CX-5", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\bwim?gle\s*7\b/i, label: "Great Wall Wingle 7", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bpoer\b/i, label: "Great Wall Poer", defaultFuel: "diesel", defaultLiters: 5 },
  { rx: /\brich\s*6\b/i, label: "Dongfeng Rich 6", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bhino\s*fg\b|\bhino\s*j08c\b|\bbus\b/i, label: "Hino FG (J08C)", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\b(?:sinotruk\s*howo|howo|sinotruk)\b/i, label: "Sinotruk Howo 24V", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\b(?:hino\s*(?:serie\s*)?500|serie\s*500|camion\s*500)\b/i, label: "Camión Hino Serie 500", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\b(?:hino\s*(?:serie\s*)?300|serie\s*300|camion\s*300)\b/i, label: "Camión Hino Serie 300", defaultFuel: "diesel", defaultLiters: 12 },
  { rx: /\bhino(?:\s*(?:gh|fvr|fm|fs|500|700|dutro))?\b/i, label: "Camión Hino 24V", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\b(?:chevrolet\s+|isuzu\s+|camion\s+)?(?:ftr|fvr|frr|fvz)\b/i, label: "Camión Isuzu FTR", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\b(?:chevrolet\s+|isuzu\s+|camion\s+)?(?:npr|nkr)\b/i, label: "Camión Chevrolet NPR/NKR", defaultFuel: "diesel", defaultLiters: 12 },
  { rx: /\b(?:chevrolet\s+|isuzu\s+|camion\s+)?(?:nlr|nhr|nqr)\b/i, label: "Camión Chevrolet NLR/NHR", defaultFuel: "diesel", defaultLiters: 8 },
  { rx: /\b(?:jmc\s+(?:camion(?:cito)?|furgon|carrying|conquer|n\d{3})|camion(?:cito)?\s+jmc)\b/i, label: "Camión JMC", defaultFuel: "diesel", defaultLiters: 8 },
  { rx: /\b(?:jac\s+(?:camion(?:cito)?|furgon|hfc|10\d{2}|11\d{2})|camion(?:cito)?\s+jac|hfc(?:\s*\d{3,4})?)\b/i, label: "Camión JAC HFC", defaultFuel: "diesel", defaultLiters: 10 },
  { rx: /\b(?:foton\s+(?:camion(?:cito)?|furgon|aumark|aurmark|forland)|camion(?:cito)?\s+foton|aumark|aurmark|forland)\b/i, label: "Camión Foton", defaultFuel: "diesel", defaultLiters: 10 },
  { rx: /\bvolqueta\b/i, label: "Volqueta 24V", defaultFuel: "diesel", defaultLiters: 20 },
  { rx: /\bi[sz]u[sz]u\b/i, label: "Camión Isuzu", defaultFuel: "diesel", defaultLiters: 8 },
  { rx: /\bfrontier\b|\bnp\s*300\b/i, label: "Nissan Frontier", defaultFuel: null, defaultLiters: 7 },
  { rx: /\bl\s*200\b/i, label: "Mitsubishi L200", defaultFuel: "diesel", defaultLiters: 7 },
  { rx: /\bsportage\b/i, label: "Kia Sportage", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\bkia\s*rio\b|\bsoluto\b|\bseltos\b/i, label: "Kia", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\btucson\b/i, label: "Hyundai Tucson", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\baccent\b|\bcreta\b/i, label: "Hyundai", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\bgrand\s*vitara\b|\bvitara\b|\bswift\b|\bbaleno\b/i, label: "Suzuki", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\bcr[\s-]?v\b|\bcivic\b|\bhr[\s-]?v\b/i, label: "Honda", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\btiggo\s*7(?:\s*pro(?:\s*max)?)?\b/i, label: "Chery Tiggo 7 Pro 1.5T", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\btiggo\b/i, label: "Chery Tiggo", defaultFuel: "gasolina", defaultLiters: 5 },
  { rx: /\bsail\b/i, label: "Chevrolet Sail", defaultFuel: "gasolina", defaultLiters: 4 },
  { rx: /\baveo\b|\bspark\b|\bonix\b|\btracker\b|\bgroove\b/i, label: "Chevrolet", defaultFuel: "gasolina", defaultLiters: 4 },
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
];

const FORBIDDEN_ROBOTIC_PATTERNS: RegExp[] = [
  /^\s*1\.\s/m,
  /\basistente virtual\b/i,
  /\bagente virtual\b/i,
  /\bcomo\s+ia\b/i,
  /\bno tengo acceso a\b/i,
  /\bestar[eé] encantado\b/i,
  /\bpregunta de cierre para cerrar la venta\b/i,
  /\bgracias por la actualizaci[oó]n\b/i,
  /\bprecios reales y exactos confirmados por cat[aá]logo\b/i,
  /(?<![a-záéíóúñ])(?:podés|sumás|hacés|recordá|querés|tenés|necesitás|decime|escribime|contame|fijate|vení)(?![a-záéíóúñ])/i,
  /\bjefe\b/i,
  /\bservientrega\b/i,
  /\btramaco\b/i,
  /\[imagen del envase/i,
  /\(\s*(?:s[oó]lo|solo)\s+[^)]+\)/i,
  /lo\s+confirmo\s+en\s+el\s+cat[aá]logo/i,
  /confirmar(?:lo)?\s+en\s+el\s+cat[aá]logo/i,
];

export function createEmptyHumanizerState(
  initial?: Partial<MiloHumanizerState> | null
): MiloHumanizerState {
  return {
    ciudad_entrega: initial?.ciudad_entrega ?? null,
    tipo_motor_combustible: initial?.tipo_motor_combustible ?? null,
    product_domain: initial?.product_domain ?? null,
    atf_spec: initial?.atf_spec ?? null,
    coolant_spec: initial?.coolant_spec ?? null,
    vehiculo_modelo: initial?.vehiculo_modelo ?? null,
    vehiculo_anio: initial?.vehiculo_anio ?? null,
    sku_o_kit: initial?.sku_o_kit ?? null,
    litros_totales: initial?.litros_totales ?? null,
    viscosidad: initial?.viscosidad ?? null,
    marca_solicitada: initial?.marca_solicitada ?? null,
    marca_no_manejada: initial?.marca_no_manejada ?? null,
    flete_cotizado: initial?.flete_cotizado ?? null,
    ctwa_clid: initial?.ctwa_clid ?? null,
    ad_id: initial?.ad_id ?? null,
    ad_tag: initial?.ad_tag ?? null,
    ad_headline: initial?.ad_headline ?? null,
    ad_body: initial?.ad_body ?? null,
    wants_caneca: Boolean(initial?.wants_caneca),
    wants_battery: Boolean(initial?.wants_battery),
    battery_brand: initial?.battery_brand ?? null,
    battery_qty: typeof initial?.battery_qty === "number" && initial.battery_qty >= 1 ? initial.battery_qty : 1,
    battery_amp_requested: typeof initial?.battery_amp_requested === "number" ? initial.battery_amp_requested : null,
    battery_amp_updated_at_ms:
      typeof initial?.battery_amp_updated_at_ms === "number" && Number.isFinite(initial.battery_amp_updated_at_ms)
        ? initial.battery_amp_updated_at_ms
        : null,
    battery_group_code: initial?.battery_group_code ?? null,
    battery_trade_in: typeof initial?.battery_trade_in === "boolean" ? initial.battery_trade_in : null,
    battery_polarity: initial?.battery_polarity ?? null,
    fitment_spec_id: initial?.fitment_spec_id ?? null,
    fitment_guards: Array.isArray(initial?.fitment_guards) ? [...initial.fitment_guards] : [],
    qty_15w40: Number(initial?.qty_15w40 || 0),
    qty_10w40: Number(initial?.qty_10w40 || 0),
    order_lines: Array.isArray(initial?.order_lines) ? [...initial.order_lines] : [],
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
 * Normaliza errores fonéticos comunes de notas de voz ASR en WhatsApp Ecuador
 * (ej. Caso #38: "es a 10" / "motor a diez" -> "a diésel", "adisel" -> "diésel", viscosidades habladas),
 * sin tocar direcciones ni cantidades reales como "10 de agosto", "10 minutos" o "10 canecas".
 */
export function normalizeVoiceAsrArtifacts(rawText: string): string {
  let out = String(rawText || "");
  out = out
    .replace(
      /\b(es|son|motor|carro|camioneta|auto|veh[ií]culo|hilux|d[-\s]?max|dimax|poer|bt[-\s]?50|wingle|frontier|l200|ranger|isuzu|fortuner|jac|hino)\s+a\s*(?:10|diez)\b(?!\s*(?:de\s+agosto|min|caneca|litro|galon|cuarto|d[ií]as?|am|pm|horas?))/gi,
      "$1 a diésel"
    )
    .replace(
      /^(\s*(?:hola[,!.\s]+|buenas(?:\s+(?:tardes|noches|d[ií]as))?[,!.\s]+|s[ií][,!.\s]+)?(?:es\s+)?)a\s*(?:10|diez)(\s*[.!?]*\s*)$/i,
      "$1a diésel$2"
    )
    .replace(/\b(?:adis[eé]l|adicel|a\s+disel)\b/gi, "diésel")
    .replace(/\bcinco\s*(?:doble\s*ve|uve\s*doble|w)?\s*treinta\b/gi, "5W-30")
    .replace(/\bcinco\s*(?:doble\s*ve|uve\s*doble|w)?\s*cuarenta\b/gi, "5W-40")
    .replace(/\bquince\s*(?:doble\s*ve|uve\s*doble|w)?\s*cuarenta\b/gi, "15W-40")
    .replace(/\bdiez\s*(?:doble\s*ve|uve\s*doble|w)?\s*treinta\b/gi, "10W-30")
    .replace(/\bdiez\s*(?:doble\s*ve|uve\s*doble|w)?\s*cuarenta\b/gi, "10W-40")
    .replace(/\bveinte\s*(?:doble\s*ve|uve\s*doble|w)?\s*cincuenta\b/gi, "20W-50")
    .replace(/\bochenta\s*(?:doble\s*ve|uve\s*doble|w)?\s*noventa\b/gi, "80W-90")
    // Viscosidades dictadas sin la letra "W" (ej. `wa:****1840`: "MANNOL 1540" -> "MANNOL 15W-40")
    .replace(
      /\b(mannol|mobil|valvoline|amalie|aceite|lubricante|sint[eé]tico|semi\s*sint[eé]tico|mineral|gal[oó]n|litro|litros|caneca|combo|kit|viscosidad)\s+(1540|1040|1030|530|540|2050|8090|7590)\b/gi,
      (_m, prefix: string, digits: string) => {
        const map: Record<string, string> = {
          "1540": "15W-40",
          "1040": "10W-40",
          "1030": "10W-30",
          "530": "5W-30",
          "540": "5W-40",
          "2050": "20W-50",
          "8090": "80W-90",
          "7590": "75W-90",
        };
        return `${prefix} ${map[digits] || digits}`;
      }
    )
    .replace(
      /\b(1540|1040|1030|530|540|2050)\s+(mannol|mobil|valvoline|amalie|di[eé]sel|diesel|gasolina|gal[oó]n|litros?|canecas?)\b/gi,
      (_m, digits: string, suffix: string) => {
        const map: Record<string, string> = {
          "1540": "15W-40",
          "1040": "10W-40",
          "1030": "10W-30",
          "530": "5W-30",
          "540": "5W-40",
          "2050": "20W-50",
        };
        return `${map[digits] || digits} ${suffix}`;
      }
    );
  return normalizeEcuadorVehicleJargon(out);
}

/**
 * Clasificador en Dos Etapas (Caso #31 Isuzu Local):
 *   Etapa 1: Metadatos, pie de foto (`caption`), nombre de archivo y orden real pendiente de pago
 *            (JAMÁS usar `needs_human` como sinónimo de orden pendiente de comprobante).
 *   Etapa 2: Resumen visual (`visionSummary` + `visionLooksLikeReceipt`) para distinguir envase/batería/filtro
 *            (`FOTO_PRODUCTO_REPUESTO`) frente a comprobante bancario (`COMPROBANTE_TRANSFERENCIA`).
 */
export function classifyInboundImageTwoStage(params: {
  caption?: string | null;
  filename?: string | null;
  hasPendingPaymentOrder: boolean;
  mimeType?: string | null;
  visionSummary?: string | null;
  visionLooksLikeReceipt?: boolean | null;
}): {
  stage1: TwoStageImageCategory;
  finalCategory: TwoStageImageCategory;
  intent: InboundImageIntent;
  detectedViscosity: string | null;
  detectedProductType: "lubricante" | "bateria" | "filtro" | "refrigerante" | null;
} {
  const cap = normalizeVoiceAsrArtifacts(params.caption || "").toLowerCase();
  const fname = (params.filename || "").toLowerCase();
  const mime = (params.mimeType || "").toLowerCase();
  const vis = normalizeVoiceAsrArtifacts(params.visionSummary || "").toLowerCase();
  const combined = `${cap} ${vis}`.trim();

  const productCueRx =
    /\b(este\s+es|es\s+este|as[ií]\s+quiero|tienen\s+este|dispones?\s+este|busco\s+este|igual\s+a\s+este|aceite|envase|garrafa|caneca|gal[oó]n|litro|cuarto|filtro|bater[ií]a|amperios?|refrigerante|coolant|anticongelante|mannol|mobil|valvoline|motul|bosch|isuzu|d[-\s]?max|dimax|hilux|poer|5w[-\s]?30|5w[-\s]?40|15w[-\s]?40|10w[-\s]?30|10w[-\s]?40|20w[-\s]?50|80w[-\s]?90|af12|g12|g11)\b/i;
  const receiptCueRx =
    /\b(comprobante|transferencia(?:\s+exitosa|\s+bancaria)?|dep[oó]sito|deposit[eé]|ya\s+pagu[eé]|ya\s+transfer[ií]|banco\s+pichincha|pichincha|guayaquil|pac[ií]fico|produbanco|deuna|baucher|voucher|recibo\s+de\s+pago|nro\.?\s*comprobante)\b/i;

  const capHasProduct = productCueRx.test(cap) || /\bfoto\b/i.test(cap);
  const capHasReceipt = receiptCueRx.test(cap);

  let stage1: TwoStageImageCategory;
  if (capHasProduct && !capHasReceipt) {
    stage1 = "FOTO_PRODUCTO_REPUESTO";
  } else if (capHasReceipt) {
    stage1 = "COMPROBANTE_TRANSFERENCIA";
  } else if (params.hasPendingPaymentOrder || mime.includes("pdf") || fname.endsWith(".pdf")) {
    stage1 = "COMPROBANTE_TRANSFERENCIA";
  } else {
    stage1 = "FOTO_PRODUCTO_REPUESTO";
  }

  let finalCategory = stage1;
  if (params.visionLooksLikeReceipt === true || (vis.length > 0 && receiptCueRx.test(vis) && !productCueRx.test(vis))) {
    finalCategory = "COMPROBANTE_TRANSFERENCIA";
  } else if (vis.length > 0 && productCueRx.test(vis) && !capHasReceipt) {
    finalCategory = "FOTO_PRODUCTO_REPUESTO";
  }

  const detectedViscosity = normalizeViscosity(combined);
  let detectedProductType: "lubricante" | "bateria" | "filtro" | "refrigerante" | null = null;
  if (/\b(refrigerante|coolant|anticongelante|af12|g12|g11)\b/i.test(combined)) {
    detectedProductType = "refrigerante";
  } else if (/\b(bater[ií]a|bosch\s*s[34]|amperios?|\d{2}\s*ah)\b/i.test(combined)) {
    detectedProductType = "bateria";
  } else if (/\bfiltro\b/i.test(combined) && !detectedViscosity) {
    detectedProductType = "filtro";
  } else if (detectedViscosity || /\b(aceite|envase|garrafa|gal[oó]n|caneca|mannol|mobil|valvoline|motul)\b/i.test(combined)) {
    detectedProductType = "lubricante";
  }

  return {
    stage1,
    finalCategory,
    intent: finalCategory === "FOTO_PRODUCTO_REPUESTO" ? "product_reference_photo" : "payment_receipt",
    detectedViscosity,
    detectedProductType,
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
  visionSummary?: string | null;
  visionLooksLikeReceipt?: boolean | null;
}): InboundImageIntent {
  return classifyInboundImageTwoStage(params).intent;
}

export function normalizeViscosity(text: string): string | null {
  const t = text.toLowerCase();
  if (/\b0\s*[w.-]?\s*16\b/.test(t)) return "0W-16";
  if (/\b0\s*[w.-]?\s*20\b/.test(t)) return "0W-20";
  if (/\b0\s*[w.-]?\s*30\b/.test(t)) return "0W-30";
  if (/\b0\s*[w.-]?\s*40\b/.test(t)) return "0W-40";
  if (/\b5\s*[w.-]?\s*40\b|\b5[\s.,]+40\b/.test(t)) return "5W-40";
  if (/\b5\s*[w.-]?\s*30\b|\b5[\s.,]+30\b/.test(t)) return "5W-30";
  if (/\b1[56]\s*[w.-]?\s*40\b|\b15[\s.,]+40\b/.test(t)) return "15W-40";
  if (/\b15\s*[w.-]?\s*50\b|\b15[\s.,]+50\b/.test(t)) return "15W-50";
  if (/\b10\s*[w.-]?\s*50\b|\b10[\s.,]+50\b/.test(t)) return "10W-50";
  if (/\b10\s*[w.-]?\s*40\b|\b10[\s.,]+40\b/.test(t)) return "10W-40";
  if (/\b10\s*[w.-]?\s*30\b|\b10[\s.,]+30\b/.test(t)) return "10W-30";
  if (/\b20\s*[w.-]?\s*50\b|\b20[\s.,]+50\b/.test(t)) return "20W-50";
  if (/\b85\s*[w.-]?\s*140\b|\b85[\s.,]+140\b/.test(t)) return "85W-140";
  if (/\b80\s*[w.-]?\s*90\b|\b80[\s.,]+90\b/.test(t)) return "80W-90";
  if (/\b75\s*[w.-]?\s*90\b|\b75[\s.,]+90\b/.test(t)) return "75W-90";
  const generic = t.match(/\b(0|5|10|15|20|75|80|85)\s*w\s*-?\s*(16|20|30|40|50|90|140)\b/i);
  if (generic) return `${generic[1]}W-${generic[2]}`;
  return null;
}

/**
 * Normaliza español ecuatoriano natural: cero voseo argentino, cero tartamudeo ("tu tu")
 * y cero frases cliché de plantilla IA.
 */
export function normalizeEcuadorianHumanCopy(rawText: string): string {
  let out = String(rawText || "")
    .replace(/(?<![a-záéíóúñ])podés(?![a-záéíóúñ])/gi, "puedes")
    .replace(/(?<![a-záéíóúñ])sumás(?![a-záéíóúñ])/gi, "sumas")
    .replace(/(?<![a-záéíóúñ])hacés(?![a-záéíóúñ])/gi, "haces")
    .replace(/(?<![a-záéíóúñ])recordá(?![a-záéíóúñ])/gi, "recuerda")
    .replace(/(?<![a-záéíóúñ])querés(?![a-záéíóúñ])/gi, "quieres")
    .replace(/(?<![a-záéíóúñ])tenés(?![a-záéíóúñ])/gi, "tienes")
    .replace(/(?<![a-záéíóúñ])necesitás(?![a-záéíóúñ])/gi, "necesitas")
    .replace(/(?<![a-záéíóúñ])decime(?![a-záéíóúñ])/gi, "dime")
    .replace(/(?<![a-záéíóúñ])escribime(?![a-záéíóúñ])/gi, "escríbeme")
    .replace(/(?<![a-záéíóúñ])contame(?![a-záéíóúñ])/gi, "cuéntame")
    .replace(/(?<![a-záéíóúñ])fijate(?![a-záéíóúñ])/gi, "fíjate")
    .replace(/(?<![a-záéíóúñ])vení(?![a-záéíóúñ])/gi, "ven")
    .replace(/\bentiendo que urgente es\b/gi, "te resolvemos de inmediato")
    .replace(/\bentiendo lo urgente que es\b/gi, "te atendemos de inmediato")
    .replace(/\s*\(\s*(?:s[oó]lo|solo|m[aá]x(?:imo)?|nota\s*:|interno\s*:|esto\s+cambia)[^)]*\)\.?\s*/gi, " ")
    .replace(/\b([a-záéíóúñ]{2,})\s+\1\b/gi, "$1")
    .replace(/\bEl gal[oó]n\s*\(\s*1\s*(?:L|lt|litro)s?\s*\)/gi, "El litro (1L)")
    .replace(/\bgal[oó]n\s*\(\s*1\s*(?:L|lt|litro)s?\s*\)/gi, "litro (1L)")
    .replace(/\b1\s*gal[oó]n\s+de\s+1\s*(?:L|lt|litro)\b/gi, "1 litro (1L)")
    .replace(/\bgal[oó]n\s+de\s+1\s*(?:L|lt|litro)\b/gi, "envase de 1L");

  // Candado contable estricto Bosch: máximo 25% con usada (jamás 35% ni 30% en Bosch),
  // SIN partir oraciones por el punto decimal de precios como $89.74 y SIN alterar el 35% de Ecuador.
  out = out
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sent) => {
      if (/\bbosch\b/i.test(sent) && !/\becuador\b/i.test(sent)) {
        return sent.replace(/\b(?:35|30)\s*%/g, "25%");
      }
      if (/\bbosch\b/i.test(sent) && /\becuador\b/i.test(sent)) {
        return sent.replace(/(bosch[^.,;\n]{0,48}?)\b(?:35|30)\s*%/gi, "$125%");
      }
      return sent;
    })
    .join(" ");

  // Candado de precio mínimo real para Combo Aceite Sintético MANNOL 5W-30 + Filtro Advance ($46.50 c/IVA; jamás $5.55 de filtro suelto)
  if (
    /\bcombo\b/i.test(out) &&
    /\b(mannol|5w-?30|aceite)\b/i.test(out) &&
    /\b(fitro|filtro)\b/i.test(out) &&
    !/\bvalvoline\b/i.test(out)
  ) {
    out = out.replace(/\*?\$(\d{1,4}(?:[.,]\d{1,2})?)(?![\d.,])\*?/g, (match, numStr: string) => {
      const val = Number(numStr.replace(",", "."));
      if (Number.isFinite(val) && val > 0 && val < 25) {
        return match.startsWith("*") ? "*$46.50*" : "$46.50";
      }
      return match;
    });
  }

  return out.replace(/\s+/g, " ").trim();
}

export function hasInvalidBatteryDiscountPrice(text: string): boolean {
  const s = String(text || "");
  if (!/\b(bater[ií]a|bosch\s*s4|bater[ií]as\s+ecuador|55\s*ah|64\s*ah|65\s*ah)\b/i.test(s)) {
    return false;
  }
  // Ecuador nunca tiene 25% (siempre 35% con usada / 30% sin usada)
  if (/bater[ií]a\s+ecuador[^\n]{0,42}?\b25\s*%/i.test(s) && !/\bbosch\b/i.test(s.match(/bater[ií]a\s+ecuador[^\n]{0,42}?\b25\s*%/i)?.[0] || "")) {
    return true;
  }
  // Cero doble descuento en baterías: ninguna batería 55Ah/64Ah/65Ah/Grupo 42/24/27 vale menos de $85.00 c/IVA
  // (Ignora $0 gratis, $35 mínimo envío y precios de combos de aceite MANNOL si es solicitud dual).
  const isDualOil = /\b(mannol|aceite|5w-?30|15w-?40|5w-?40|combo)\b/i.test(s);
  const matches = s.matchAll(/\$\s*(\d{1,4}(?:[.,]\d{1,2})?)/g);
  for (const m of matches) {
    const val = Number(m[1].replace(",", "."));
    if (!Number.isFinite(val)) continue;
    if (val === 0 || Math.abs(val - 35) < 0.01) continue;
    if (isDualOil && (Math.abs(val - 46.5) < 0.05 || Math.abs(val - 69.5) < 0.05 || Math.abs(val - 42.5) < 0.05 || Math.abs(val - 38.5) < 0.05)) {
      continue;
    }
    if (val > 5 && val < 85.0) {
      return true;
    }
  }
  return false;
}

export function hasRoboticOrLeakedTone(text: string): boolean {
  return FORBIDDEN_ROBOTIC_PATTERNS.some((rx) => rx.test(text)) || hasInvalidBatteryDiscountPrice(text);
}

/**
 * Garantiza máximo 1 sola pregunta corta al final cuando aplica la regla
 * «Precio Base Primero, 1 Sola Pregunta Después».
 */
export function enforceSingleTrailingQuestion(rawText: string): string {
  const clean = String(rawText || "").replace(/\s+/g, " ").trim();
  const qCount = (clean.match(/\?/g) || []).length;
  if (qCount <= 1) return clean;
  const parts = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  const statements = parts.filter((p) => !p.includes("?"));
  const questions = parts.filter((p) => p.includes("?"));
  const lastQ = questions[questions.length - 1] || "";
  const singleQ = lastQ.replace(/¿/g, "").replace(/\?+/g, "").trim();
  const rebuiltQ = singleQ ? `¿${singleQ}?` : "";
  return [...statements, rebuiltQ].filter(Boolean).join(" ").trim();
}

const FAKE_TRACKING_OR_DISPATCH_RX =
  /\b(?:acabo\s+de\s+generar\s+(?:tu|la|su)\s+gu[ií]a|ya\s+gener[eé]\s+(?:tu|la|su)\s+gu[ií]a|gu[ií]a\s+(?:ya\s+)?generada|n[uú]mero\s+de\s+gu[ií]a\s*(?:es|:)|tu\s+gu[ií]a\s+es|(?:tu\s+|el\s+)?pedido\s+(?:ya\s+)?(?:fue\s+|est[aá]\s+|qued[oó]\s+)?despachado|ya\s+despachamos\s+(?:tu\s+)?pedido|ya\s+sali[oó]\s+(?:tu\s+)?(?:pedido|env[ií]o)|tu\s+env[ií]o\s+ya\s+va\s+en\s+camino|despacho\s+confirmado|pago\s+(?:ya\s+)?(?:confirmado|verificado|acreditado)|transferencia\s+(?:ya\s+)?(?:confirmada|verificada|acreditada))\b/i;

/**
 * Validador determinista de salida (Orden #165-B · Casos #19 y #52):
 *  1) PROHIBIDO afirmar "guía generada / pedido despachado" si no existe orden creada
 *     ni comprobante o contraentrega local confirmada.
 *  2) PROHIBIDO emitir respuestas truncadas < 25 caracteres cuando el embudo está en cierre/dirección
 *     (ej. "Perfecto, Emerson." -> reconstruye resumen de pedido + total exacto c/IVA + paso único).
 *  3) PROHIBIDO reiniciar saludo de bienvenida en frío cuando turnCount >= 2.
 */
export function toAsciiSlugSegment(rawSlug: string): string {
  return String(rawSlug || "")
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9/_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase();
}

/**
 * Fuerza URLs ASCII puras en cualquier enlace `liderpropedernales.com` (ej. `baterias-ecuador`, cero `baterías`).
 */
export function sanitizeWebUrlsAscii(text: string): string {
  return String(text || "").replace(
    /(?:https?:\/\/)?(?:www\.)?liderpropedernales\.com\/[^\s)\],;!?"]+/gi,
    (url) =>
      url
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/%C3%AD/gi, "i")
        .replace(/%C3%A1/gi, "a")
        .replace(/%C3%A9/gi, "e")
        .replace(/%C3%B3/gi, "o")
        .replace(/%C3%BA/gi, "u")
        .replace(/%C3%B1/gi, "n")
  );
}

export function isPurePoliteThanksMessage(text: string): boolean {
  const clean = String(text || "").trim();
  if (!clean || clean.length > 90) return false;
  if (/\?|\$\d|\d\s*(?:litros?|galon|caneca|ah|amp|bater)/i.test(clean)) return false;
  return /^(?:[¡!]?\s*)?(?:ok(?:i|ey|ay)?|listo|perfecto|entendido|ch[eé]vere|excelente|genial|muy\s+bien|dale|bien|bueno|ya\s+listo|est[aá]\s+bien)?[\s,!.]*(?:muchas?\s+|mil\s+|un\s+mill[oó]n\s+de\s+)?gracias(?:\s+(?:por\s+(?:la\s+|su\s+|tu\s+)?(?:informaci[oó]n|info|ayuda|atenci[oó]n|dato|cotizaci[oó]n|respuesta)|de\s+todas\s+maneras|igual|amigo|milo))?[\s!.,🙏👍👌😊]*$/i.test(
    clean
  );
}

/**
 * Detecta rechazo suave de cierre (`wa:****9641`: "No tiene gracias", "No tienen gracias", "No hay gracias", "No gracias")
 * para cerrar con cortesía SIN repetir cotizaciones previas y cancelar toques automáticos.
 */
export function isSoftDeclineMessage(text: string): boolean {
  const clean = String(text || "").trim();
  if (!clean || clean.length > 100) return false;
  const ascii = clean
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return (
    /\bno\s+(?:tiene[ns]?|hay|me\s+sirve)\s*,?\s*gracias\b/.test(ascii) ||
    /\bno\s+gracias\b/.test(ascii) ||
    /\bno\s+es\s+lo\s+que\s+busco\b/.test(ascii)
  );
}

const BATTERY_FRESHNESS_OR_WARRANTY_RX =
  /\b(de\s+qu[eé]\s+a[ñn]o\s+son|qu[eé]\s+a[ñn]o\s+(?:son|vienen|tienen|es\s+la\s+bater[ií]a)|a[ñn]os?\s+pasados?|fecha\s+de\s+fabricaci[oó]n|lote\s+(?:fresco|reciente|nuevo)|stock\s+viejo|garant[ií]a|resuelv\w*\s+la\s+garant[ií]a)\b/i;

export function hasBrokenLiterArithmetic(text: string): boolean {
  const s = String(text || "");
  if (/\b(?:2\.215|3\.785)\s*l\b/i.test(s)) return true;
  // Detecta error grave tipo "$46.50 el litro" / "$38.50 por litro" en aceite de motor
  const perLiterMatches = s.matchAll(/\$\s*(\d+(?:\.\d{1,2})?)\s*(?:el\s+litro|por\s+litro|\/\s*l\b|\/\s*litro)/gi);
  for (const m of perLiterMatches) {
    const val = Number(m[1]);
    if (Number.isFinite(val) && val >= 25) return true;
  }
  return false;
}

export function detectCityOnlyMessage(rawText: string): string | null {
  const clean = String(rawText || "").trim();
  if (!clean || clean.length > 55) return null;
  const ascii = clean
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[¡!¿?.,;:()[\]"']/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!ascii) return null;
  // Si menciona producto, vehículo, viscosidad, amperaje o año, no es respuesta solo-ciudad
  if (
    /\b(aceite|bateria|baterias|filtro|combo|kit|litro|litros|galon|caneca|precio|cuanto|cuesta|vale|amp|ah|ap|n40|ns40|ns60|shd|bosch|ecuador|mannol|mobil|valvoline|amalie|kendall|dmax|hilux|sail|aveo|spark|sportage|tucson|montero|ranger|frontier|l200|corolla|yaris|vitara|tiggo|hino)\b|\d{2,4}/i.test(
      ascii
    )
  ) {
    return null;
  }
  const stripped = ascii
    .replace(
      /^(?:hola\s+|buen(?:os|as)\s+(?:dias|tardes|noches)\s+)?(?:(?:yo\s+)?(?:soy|estoy|vivo|me\s+encuentro|es|seria|envio|enviar|despacho)\s+)?(?:en\s+|de\s+|desde\s+|para\s+|a\s+|hacia\s+)?(?:la\s+ciudad\s+de\s+|ciudad\s+de\s+|canton\s+)?/i,
      ""
    )
    .replace(/\s+(?:por\s+favor|porfa|pf|gracias|ecuador)$/i, "")
    .trim();
  if (!stripped) return null;
  for (const [token, canonical] of ECUADOR_CITIES) {
    const tokenAscii = token
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
    if (stripped === tokenAscii) {
      return canonical;
    }
  }
  return null;
}

export function validateAndRepairClosingReply(params: {
  reply: string;
  userMessage: string;
  funnelStage?: string | null;
  salesStage?: string | null;
  turnCount?: number;
  orderCreated?: boolean;
  orderStatus?: string | null;
  comprobanteRecibido?: boolean;
  escalatedToHuman?: boolean;
  isPedernalesLocal?: boolean;
  quotedTotalUsd?: number | null;
  itemSummary?: string | null;
}): {
  reply: string;
  repaired: boolean;
  reasons: string[];
} {
  let out = String(params.reply || "").trim();
  const reasons: string[] = [];
  const uLow = String(params.userMessage || "").toLowerCase();
  const stage = String(params.funnelStage || params.salesStage || "").toLowerCase();

  const verifiedOrderStatuses = new Set(["ready_for_dispatch", "dispatched", "completed"]);
  const hasVerifiedOrderStatus =
    Boolean(params.orderStatus) && verifiedOrderStatuses.has(String(params.orderStatus).toLowerCase());
  const hasConfirmedDispatchBasis =
    Boolean(params.orderCreated) &&
    (hasVerifiedOrderStatus ||
      (params.orderStatus === undefined && (Boolean(params.comprobanteRecibido) || Boolean(params.isPedernalesLocal))));

  const isClosingOrAddressTurn =
    stage === "pedido_confirmado" ||
    stage === "cierre_pedido_pendiente_datos" ||
    stage === "cierre" ||
    /\b(direcci[oó]n|calle\s+\w+|avenida|av\.\s*\w+|sector\s+\w+|barrio\s+\w+|c[eé]dula|ruc\b|confirmo(?:\s+el\s+pedido)?|env[ií]amelo|m[aá]ndamelo|ya\s+para\s+pagar|cu[aá]nto\s+ser[ií]a\s+(?:el\s+)?(?:precio|total)|cu[aá]nto\s+es\s+en\s+total)\b/i.test(
      uLow
    );

  const summaryLbl = (params.itemSummary || "tu pedido cotizado").trim();
  const hasKnownTotal = typeof params.quotedTotalUsd === "number" && Number.isFinite(params.quotedTotalUsd) && params.quotedTotalUsd > 0;
  const totalLbl = hasKnownTotal ? `$${params.quotedTotalUsd!.toFixed(2)} c/IVA` : "el valor exacto c/IVA de catálogo";

  const buildSafeClosingSummary = (): string => {
    const shipLbl = params.isPedernalesLocal
      ? "en Pedernales (domicilio gratis desde $35 o retiro express en Vía al Carmen)"
      : hasKnownTotal && params.quotedTotalUsd! >= FREE_SHIPPING_THRESHOLD_USD
        ? "con envío gratis incluido"
        : "(envío gratis en compras desde $35)";
    const nextStep = params.isPedernalesLocal
      ? "Confírmame si prefieres entrega a domicilio con pago al recibir o retiro en Vía al Carmen para despacharlo."
      : "Para generar tu orden y despacho, realiza la transferencia a Banco Pichincha Cta. Ahorros 2216090525 (Adrián Mosquera, CI 1308068814) y envíame foto del comprobante.";
    return fitMicroBubble(`Resumen: ${summaryLbl} por un total exacto de ${totalLbl} ${shipLbl}. ${nextStep}`, MAX_BUBBLE_CHARS);
  };

  // 1. Candado Anti-Guía Falsa (Caso #19)
  if (!hasConfirmedDispatchBasis && FAKE_TRACKING_OR_DISPATCH_RX.test(out)) {
    reasons.push("blocked_fake_tracking_or_dispatch");
    out = buildSafeClosingSummary();
  }

  // 2. Candado Anti-Truncamiento < 25 chars o falta de total en cierre/dirección (Caso #52 "Perfecto, Emerson.")
  if (
    out.length < 25 &&
    (isClosingOrAddressTurn || hasKnownTotal || (params.turnCount ?? 1) >= 2)
  ) {
    reasons.push("repaired_truncated_closing_reply");
    out = hasKnownTotal
      ? buildSafeClosingSummary()
      : "Claro, te ayudo enseguida con tu pedido en LíderPro Pedernales. ¿Me confirmas el producto o vehículo exacto para darte el total con IVA?";
  } else if (
    isClosingOrAddressTurn &&
    hasKnownTotal &&
    !/\$\s*\d/.test(out) &&
    !/comprobante\s+recibido|paso\s+ahora\s+mismo\s+a\s+verificaci[oó]n/i.test(out)
  ) {
    reasons.push("injected_missing_closing_total");
    out = buildSafeClosingSummary();
  }

  // 3. Candado Anti-Reset de Saludo cuando turnCount >= 2 (Casos #07, #26)
  if ((params.turnCount ?? 1) >= 2) {
    const strippedGreeting = out
      .replace(
        /^\s*[¡!]?(?:hola|buenos\s+d[ií]as|buenas\s+tardes|buenas\s+noches)[,!.\s]*(?:bienvenid[oa]\s+a\s+l[ií]der\s*pro(?:\s+pedernales)?[,!.\s]*|qu[eé]\s+gusto\s+saludarte[,!.\s]*|soy\s+milo\s+de\s+l[ií]der\s*pro(?:\s+pedernales)?[,!.\s]*)+/i,
        ""
      )
      .trim();
    if (strippedGreeting.length >= 25 && strippedGreeting !== out) {
      reasons.push("stripped_turn2_greeting_reset");
      out = strippedGreeting.charAt(0).toUpperCase() + strippedGreeting.slice(1);
    }
  }

  // 4. Fuerza URLs ASCII sin tildes (`baterias-ecuador`, cero `baterías`)
  const asciiUrlOut = sanitizeWebUrlsAscii(out);
  if (asciiUrlOut !== out) {
    reasons.push("sanitized_non_ascii_web_url");
    out = asciiUrlOut;
  }

  // 5. Candado Anti-Punto-Muerto en Cotizaciones (`wa:****1745`):
  // Ninguna respuesta con precio cotizado puede cerrar en punto final sin pregunta de avance/CTA,
  // EXCEPTO cuando la sesión está en comprobante en revisión, orden cerrada o escalamiento humano.
  const isTerminalNonQuestion =
    Boolean(params.orderCreated) ||
    Boolean(params.comprobanteRecibido) ||
    Boolean(params.escalatedToHuman) ||
    stage === "pedido_confirmado" ||
    stage === "escalamiento_humano" ||
    /comprobante\s+recibido|paso\s+ahora\s+mismo\s+a\s+verificaci[oó]n|en\s+revisi[oó]n|pas[eé]\s+tu\s+(?:detalle|caso|consulta)\s+a\s+(?:nuestro\s+)?asesor|asesor\s+de\s+l[ií]derpro|atender[aá]\s+personalmente|no\s+enviaremos\s+m[aá]s\s+recordatorios|no\s+te\s+enviaremos\s+m[aá]s\s+recordatorios|liberamos\s+la\s+reserva|transfiere\s+a\s+banco\s+pichincha|env[ií]ame\s+tu\s+ruc/i.test(
      out
    );
  if (/\$\s*\d/.test(out) && !out.includes("?") && !isTerminalNonQuestion) {
    const ctaQ = params.isPedernalesLocal
      ? "¿Retiras en Vía al Carmen o domicilio?"
      : "¿A qué ciudad la enviamos?";
    const trimmedBase = out.replace(/[.\s]+$/, "");
    const withCta = `${trimmedBase}. ${ctaQ}`;
    out = withCta.length <= MAX_BUBBLE_CHARS
      ? withCta
      : `${fitMicroBubble(trimmedBase, MAX_BUBBLE_CHARS - ctaQ.length - 2).replace(/[.\s]+$/, "")}. ${ctaQ}`;
    reasons.push("injected_missing_quote_cta_question");
  }

  return {
    reply: out,
    repaired: reasons.length > 0,
    reasons,
  };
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
  const sanitized = normalizeEcuadorianHumanCopy(
    rawText
      .replace(/^\s*\d+\.\s+/gm, "")
      .replace(/^\s*[•*-]\s+/gm, "")
      .replace(/\b(jefe|pana|vecino|ñaño)\b[,]?\s*/gi, "")
      .replace(/\b(servientrega|tramaco|cooperativa\s+de\s+transporte)\b/gi, "envío nacional coordinado")
      .replace(/\s+/g, " ")
      .trim()
  );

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
    if (!item || !item.sku || item.retail_hidden || /^030.*-FE(?:-I)?$/i.test(item.sku.trim())) continue;
    map.set(item.sku.toUpperCase(), item);
  }
  return map;
}

function priceWithPolicy(
  baseUsd: number,
  isNational: boolean,
  isPedernales: boolean
): { finalUsd: number; freeShipping: boolean } {
  const baseCents = Math.round(baseUsd * 100);
  const base = Number((baseCents / 100).toFixed(2));
  if (isPedernales) {
    return { finalUsd: base, freeShipping: base >= FREE_SHIPPING_THRESHOLD_USD };
  }
  if (isNational && base >= FREE_SHIPPING_THRESHOLD_USD) {
    return {
      finalUsd: Number(((baseCents + Math.round(NATIONAL_HIDDEN_SHIPPING_USD * 100)) / 100).toFixed(2)),
      freeShipping: true,
    };
  }
  return { finalUsd: base, freeShipping: base >= FREE_SHIPPING_THRESHOLD_USD };
}

function skuMatchesViscosity(row: CatalogPricingRow, viscosity: string): boolean {
  const norm = viscosity.toUpperCase().replace(/\s+/g, "");
  const rx = new RegExp(`(?:^|[^0-9])${norm.replace("-", "[- ]?")}(?:[^0-9]|$)`, "i");
  return rx.test(`${row.name} ${row.sku}`);
}

function isCatalogCombo(row: CatalogPricingRow): boolean {
  return (row.category || "").toLowerCase() === "combos" || row.sku.toUpperCase().startsWith("COMBO-");
}

function isCatalogCaneca(row: CatalogPricingRow): boolean {
  const txt = `${row.name} ${row.presentation || ""}`.toLowerCase();
  return /caneca|20\s*l|5\s*gl/.test(txt);
}

function isCatalogGalon(row: CatalogPricingRow): boolean {
  const txt = `${row.name} ${row.presentation || ""}`.toLowerCase();
  return /gal[oó]n|\b5\s*l\b|\b4\s*l\b/.test(txt) && !isCatalogCaneca(row);
}

function isCatalogLitro(row: CatalogPricingRow): boolean {
  const txt = `${row.name} ${row.presentation || ""}`.toLowerCase();
  return /\b1\s*(litro|lt)\b/.test(txt) && !isCatalogGalon(row) && !isCatalogCaneca(row) && !isCatalogCombo(row);
}

function isCatalogMoto4t(row: CatalogPricingRow): boolean {
  const txt = `${row.name} ${row.sku}`.toLowerCase();
  return /(4-?takt|motorbike|\b4t\b|moto\s*5000|moto\s*5100|jaso\s*ma)/i.test(txt) && !/filtro/i.test(txt);
}

function isCatalogDieselOnly(row: CatalogPricingRow): boolean {
  const txt = `${row.name}`.toLowerCase();
  return /(di[eé]sel\s+turbo|di[eé]sel\s+tdi|ts-4\s+shpd|ts-5\s+uhpd|delvac|\bci-4\b|\bck-4\b|15w-?40)/i.test(txt);
}

export function findCatalogSkusByViscosity(
  catalog: CatalogPricingRow[],
  viscosity: string,
  opts?: {
    brand?: string | null;
    unit?: "combo" | "caneca" | "galon" | "litro" | "any";
    fuel?: MotorFuelType | null;
    moto4t?: boolean;
  }
): CatalogPricingRow[] {
  const wantBrand = opts?.brand ? opts.brand.toUpperCase() : null;
  const wantUnit = opts?.unit ?? "any";
  const forbidDiesel = opts?.fuel === "gasolina" || opts?.fuel === "hibrido" || opts?.fuel === "moto_4t";

  return catalog.filter((row) => {
    if (!skuMatchesViscosity(row, viscosity)) return false;
    if (opts?.moto4t) {
      if (!isCatalogMoto4t(row)) return false;
    } else if (isCatalogMoto4t(row)) {
      return false;
    }
    if (forbidDiesel && isCatalogDieselOnly(row)) return false;
    if (wantBrand && (row.brand || "").toUpperCase() !== wantBrand) return false;

    if (wantUnit === "combo") return isCatalogCombo(row);
    if (wantUnit === "caneca") return isCatalogCaneca(row);
    if (wantUnit === "galon") return isCatalogGalon(row) && !isCatalogCombo(row);
    if (wantUnit === "litro") return isCatalogLitro(row);
    return true;
  });
}

export function resolveCatalogUnitSku(
  catalog: CatalogPricingRow[],
  params: {
    viscosity: string;
    unit: "caneca" | "galon" | "litro";
    brand?: string | null;
    fuel?: MotorFuelType | null;
    moto4t?: boolean;
  }
): CatalogPricingRow | null {
  const preferredBrand = params.brand && params.brand !== "FANFARO" ? params.brand : "MANNOL";

  // Canecas: prioriza Combo Caneca MANNOL si no se pidió otra marca explícita
  if (params.unit === "caneca") {
    const canecaMatches = findCatalogSkusByViscosity(catalog, params.viscosity, {
      brand: preferredBrand,
      unit: "caneca",
      fuel: params.fuel,
    });
    const comboCaneca = canecaMatches.find((r) => isCatalogCombo(r));
    if (comboCaneca) return comboCaneca;
    if (canecaMatches.length > 0) return canecaMatches[0];
    const anyBrandCaneca = findCatalogSkusByViscosity(catalog, params.viscosity, {
      unit: "caneca",
      fuel: params.fuel,
    });
    return anyBrandCaneca[0] ?? null;
  }

  // Galón o Litro: busca primero marca solicitada (o MANNOL) y luego cualquier marca compatible en los 426 SKUs
  const exactBrand = findCatalogSkusByViscosity(catalog, params.viscosity, {
    brand: preferredBrand,
    unit: params.unit,
    fuel: params.fuel,
    moto4t: params.moto4t,
  });
  if (exactBrand.length > 0) {
    // En 5W-30 para motor diésel / TDI (ej. Great Wall Poer / Amarok / DPF), priorizar MANNOL Diésel TDI 5W-30 (012MN7909-5 / 012MN7909-1)
    if (params.viscosity === "5W-30" && params.fuel === "diesel") {
      const dieselTdi = exactBrand.find((r) => /di[eé]sel\s+tdi/i.test(r.name));
      if (dieselTdi) return dieselTdi;
    }
    // En 5W-30 gasolina/universal prioriza Energy Formula JP (012MN7914-1A / 4A)
    const energyJp = exactBrand.find((r) => /energy\s+formula\s+jp/i.test(r.name));
    if (energyJp) return energyJp;
    const classic = exactBrand.find((r) => /classic|special\s+plus|safari|diesel\s+turbo|ts-4|hypoid|universal\s+getriebe/i.test(r.name));
    return classic ?? exactBrand[0];
  }

  // Si pidió marca explícita (ej. VALVOLINE) y no existe en ese formato, NO inventar otra marca
  if (params.brand && params.brand !== "FANFARO" && params.brand !== "MANNOL") {
    return null;
  }

  const anyBrand = findCatalogSkusByViscosity(catalog, params.viscosity, {
    unit: params.unit,
    fuel: params.fuel,
    moto4t: params.moto4t,
  });
  return anyBrand[0] ?? null;
}

export function resolveCatalogAtfSku(
  catalog: CatalogPricingRow[],
  spec: AtfSpecType | null,
  brand?: string | null
): CatalogPricingRow | null {
  const wantBrand = brand && brand !== "FANFARO" ? brand.toUpperCase() : null;
  const atfRows = catalog.filter((r) => /\b(atf|cvt|dexron)\b/i.test(r.name));
  const byBrand = wantBrand ? atfRows.filter((r) => (r.brand || "").toUpperCase() === wantBrand) : atfRows;
  const pool = byBrand.length > 0 ? byBrand : atfRows;

  if (spec === "cvt") return pool.find((r) => /\bcvt\b/i.test(r.name)) ?? null;
  if (spec === "dexron_vi") return pool.find((r) => /dexron\s*vi\b/i.test(r.name)) ?? null;
  if (spec === "ulv") return pool.find((r) => /\bulv\b/i.test(r.name)) ?? null;
  if (spec === "dexron_iii") {
    return (
      pool.find((r) => /dexron\s*iii\b|atf\s*diii\b/i.test(r.name) && (!wantBrand ? (r.brand || "").toUpperCase() === "MANNOL" : true)) ??
      pool.find((r) => /dexron\s*iii\b|atf\s*diii\b/i.test(r.name)) ??
      null
    );
  }
  return (
    pool.find((r) => /dexron\s*iii\b/i.test(r.name) && (r.brand || "").toUpperCase() === "MANNOL") ??
    pool[0] ??
    null
  );
}

export function resolveCatalogMoto4tSku(
  catalog: CatalogPricingRow[],
  viscosity: string | null,
  brand?: string | null
): CatalogPricingRow | null {
  const motoRows = catalog.filter((r) => isCatalogMoto4t(r));
  const wantBrand = brand && brand !== "FANFARO" ? brand.toUpperCase() : null;
  const byBrand = wantBrand ? motoRows.filter((r) => (r.brand || "").toUpperCase() === wantBrand) : motoRows;
  const pool = byBrand.length > 0 ? byBrand : motoRows;

  if (viscosity) {
    const exactVisc = pool.filter((r) => skuMatchesViscosity(r, viscosity));
    if (exactVisc.length > 0) {
      return exactVisc.find((r) => (r.brand || "").toUpperCase() === (wantBrand || "MANNOL")) ?? exactVisc[0];
    }
    const anyBrandVisc = motoRows.filter((r) => skuMatchesViscosity(r, viscosity));
    if (anyBrandVisc.length > 0) return anyBrandVisc[0];
  }
  return (
    pool.find((r) => (r.brand || "").toUpperCase() === (wantBrand || "MANNOL") && skuMatchesViscosity(r, "10W-40")) ??
    pool[0] ??
    null
  );
}

export function resolveCatalogCoolantSkus(
  catalog: CatalogPricingRow[],
  spec: CoolantSpecType | null
): { galonRow: CatalogPricingRow | null; litroRow: CatalogPricingRow | null; specLabel: string } {
  const bySku = buildSkuMap(catalog);
  // Mapeo oficial MANNOL Refrigerantes (AF12+/G12+ 5 años orgánico Rojo/Naranja y G11 3 años Azul/Verde)
  if (spec === "naranja") {
    return {
      galonRow: bySku.get("012MN4016-5") ?? null,
      litroRow: bySku.get("012MN4016-1") ?? null,
      specLabel: "MANNOL AF12+/G12+ Naranja 5 años",
    };
  }
  if (spec === "azul") {
    return {
      galonRow: bySku.get("012MN4011-5") ?? null,
      litroRow: bySku.get("012MN4011-1") ?? null,
      specLabel: "MANNOL G11 Azul 3 años",
    };
  }
  if (spec === "verde" || spec === "g11") {
    return {
      galonRow: bySku.get("012MN4013-5") ?? bySku.get("012MN4011-5") ?? null,
      litroRow: bySku.get("012MN4013-1") ?? bySku.get("012MN4011-1") ?? null,
      specLabel: spec === "g11" ? "MANNOL G11 (Azul/Verde 3 años)" : "MANNOL G11 Verde 3 años",
    };
  }
  return {
    galonRow: bySku.get("012MN4012-5") ?? null,
    litroRow: bySku.get("012MN4012-1") ?? null,
    specLabel: "MANNOL AF12+/G12+ Rojo 5 años",
  };
}

function parseMixedOrderLines(
  text: string,
  catalog: CatalogPricingRow[],
  state: MiloHumanizerState
): OrderLineSpec[] {
  const norm = text
    .toLowerCase()
    .replace(/15\s*w\s*40\s*1\s*de/g, "15w40 1 de");
  const lines: OrderLineSpec[] = [];
  const seenKey = new Set<string>();

  const addLine = (
    unit: "caneca" | "galon" | "litro",
    qty: number,
    viscRaw: string | null,
    explicitBrand?: string | null
  ) => {
    if (!Number.isFinite(qty) || qty <= 0 || qty > 200) return;
    const visc = viscRaw ? normalizeViscosity(viscRaw) : null;
    if (!visc) return;
    const row = resolveCatalogUnitSku(catalog, {
      viscosity: visc,
      unit,
      brand: explicitBrand ?? state.marca_solicitada,
      fuel: state.tipo_motor_combustible,
      moto4t: state.product_domain === "moto_4t",
    });
    if (!row) return;
    const key = `${unit}:${row.sku}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    lines.push({
      unit,
      qty,
      viscosity: visc,
      sku: row.sku,
      name: row.name,
      unitPriceUsd: resolveExactSriCatalogPrice(row),
    });
  };

  // Patrón 1: N canecas [marca?] [de?] XXW-YY
  const canecaRx =
    /\b(\d{1,2})\s*(?:canecas?|baldes?)\s*(?:de\s*)?(?:(?:mannol|mobil|aroil)\s*)?(?:de\s*)?(\d{1,2}\s*w\s*-?\s*\d{2})\b/gi;
  for (const m of norm.matchAll(canecaRx)) {
    const segBrand = /\bmobil\b/i.test(m[0]) ? "MOBIL" : /\baroil\b/i.test(m[0]) ? "AROIL" : null;
    addLine("caneca", Number(m[1]), m[2], segBrand);
  }

  // Patrón 2: N cuartos/litros [de?] [aceite?] [marca?] XXW-YY
  const litroRx =
    /\b(\d{1,2})\s*(?:cuartos?|qts?|litros?|lts?|botellas?)\s*(?:de\s*)?(?:aceite\s*)?(?:(mannol|mobil|valvoline|amalie|motul|aroil)\s*)?(?:de\s*)?(\d{1,2}\s*w\s*-?\s*\d{2})\b/gi;
  for (const m of norm.matchAll(litroRx)) {
    const segBrand = m[2] ? m[2].toUpperCase() : null;
    addLine("litro", Number(m[1]), m[3], segBrand);
  }

  // Patrón 3: N galones [de?] [marca?] XXW-YY
  const galonRx =
    /\b(\d{1,2})\s*(?:galones?|gal[oó]n|gls?|garrafas?)\s*(?:de\s*)?(?:(mannol|mobil|valvoline|amalie|aroil)\s*)?(?:de\s*)?(\d{1,2}\s*w\s*-?\s*\d{2,3})\b/gi;
  for (const m of norm.matchAll(galonRx)) {
    const segBrand = m[2] ? m[2].toUpperCase() : null;
    addLine("galon", Number(m[1]), m[3], segBrand);
  }

  // Patrón 4 (Caso #26 Taller Multi-Viscosidad): lista de >=2 viscosidades distintas sin palabra "caneca" (ej. "20W-50, 10W-30 y 80W-90")
  if (
    lines.length === 0 &&
    !state.wants_caneca &&
    !/\bcanecas?\b|\d+\s*de\s*1[56]\s*w\s*-?\s*40/i.test(norm)
  ) {
    const allViscMatches = Array.from(
      norm.matchAll(/\b(?:(\d{1,2})\s+(?:(?:galones?|gls?|cuartos?|litros?|de)\s+)*)?(0|5|10|15|20|75|80|85)\s*w\s*-?\s*(16|20|30|40|50|90|140)\b/gi)
    ).map((m) => ({ qty: m[1] ? Math.max(1, Number(m[1])) : 1, visc: `${m[2]}W-${m[3]}` }));
    const uniqueByVisc = new Map<string, number>();
    for (const item of allViscMatches) {
      if (!uniqueByVisc.has(item.visc)) uniqueByVisc.set(item.visc, item.qty);
    }
    if (uniqueByVisc.size >= 2 && !/\b(?:o\s+prefieres|cu[aá]l\s+le\s+pongo)\b/i.test(norm)) {
      const unitForList: "caneca" | "galon" | "litro" = /\b(litros?|cuartos?|1\s*l)\b/i.test(norm) && !/\bgalon/i.test(norm)
        ? "litro"
        : "galon";
      for (const [v, q] of Array.from(uniqueByVisc.entries()).slice(0, 5)) {
        addLine(unitForList, q, v, state.marca_solicitada);
      }
    }
  }

  return lines;
}

function extractEntitiesIntoState(
  rawTextInput: string,
  state: MiloHumanizerState,
  catalog: CatalogPricingRow[],
  nowMs: number = Date.now()
): void {
  const text = normalizeVoiceAsrArtifacts(rawTextInput);
  const low = text.toLowerCase();

  for (const [token, canonical] of ECUADOR_CITIES) {
    if (low.includes(token)) {
      state.ciudad_entrega = canonical;
      break;
    }
  }

  if (low.includes("valvoline")) {
    state.marca_solicitada = "VALVOLINE";
    state.marca_no_manejada = null;
  } else if (low.includes("fanfaro") || low.includes("fanaro")) {
    state.marca_solicitada = "FANFARO";
    state.marca_no_manejada = null;
  } else if (low.includes("motul")) {
    state.marca_solicitada = "MOTUL";
    state.marca_no_manejada = null;
  } else if (low.includes("mobil")) {
    state.marca_solicitada = "MOBIL";
    state.marca_no_manejada = null;
  } else if (low.includes("amalie")) {
    state.marca_solicitada = "AMALIE";
    state.marca_no_manejada = null;
  } else if (low.includes("aroil")) {
    state.marca_solicitada = "AROIL";
    state.marca_no_manejada = null;
  } else if (low.includes("mannol") || low.includes("magnol") || low.includes("magno")) {
    state.marca_solicitada = "MANNOL";
    state.marca_no_manejada = null;
  } else {
    const uncarriedBrandMatch = low.match(/\b(kendall|castrol|shell|havoline|pennzoil|gulf)\b/i);
    if (uncarriedBrandMatch) {
      const rawB = uncarriedBrandMatch[1];
      state.marca_no_manejada = rawB.charAt(0).toUpperCase() + rawB.slice(1).toLowerCase();
    }
  }

  const isElectricalEmergency =
    /\b(no\s+prende|no\s+arranca|se\s+apag[oó]|qued[eé]\s+varad[oa]|estoy\s+varad[oa]|varad[oa]|sin\s+bater[ií]a|bater[ií]a\s+muerta|bater[ií]a\s+baja|bater[ií]a\s+descargada)\b/i.test(
      low
    );

  const hasBatteryPlatesCount = /\b\d{1,2}\s*placas\b/i.test(low);
  const explicitBoschBatteryCue =
    /\bbosch\b/i.test(low) && !/\b(buj[ií]a|plumilla|filtro|bomba\s+de\s+combustible)\b/i.test(low);
  if (
    /(bater[ií]a|bosch\s*s4|bater[ií]as\s+ecuador|alternador)/i.test(low) ||
    explicitBoschBatteryCue ||
    hasBatteryPlatesCount ||
    isElectricalEmergency
  ) {
    state.wants_battery = true;
    if (low.includes("ecuador")) state.battery_brand = "ecuador";
    else if (low.includes("bosch")) state.battery_brand = "bosch";
    // Candado estricto familia BATERIAS: al pedir "batería" o "la bosch" sin mencionar aceite/combo, limpiar dominio aceite previo
    if (!/\b(aceite|lubricante|cambio\s+de\s+aceite|combo\s+mannol|5w-?30|10w-?40|15w-?40|5w-?40|20w-?50)\b/i.test(low)) {
      if (state.product_domain !== "moto_4t") {
        state.product_domain = null;
      }
      state.viscosidad = null;
    }
  }

  const batQtyMatch = low.match(/\b(\d{1,2})\s*(?:unidades?\s+de\s+)?bater[ií]as?\b/i);
  if (batQtyMatch) {
    const q = Number(batQtyMatch[1]);
    if (Number.isFinite(q) && q >= 1 && q <= 50) {
      state.battery_qty = q;
      state.wants_battery = true;
    }
  }

  const hasBatteryCueNow =
    state.wants_battery ||
    hasBatteryPlatesCount ||
    /\b(bater[ií]as?\s+ecuador|bater[ií]a|bosch|amper(?:i?[ao]s?|aje))\b/i.test(low);
  const batAmpMatch =
    low.match(
      /\b(42|45|50|55|62|64|65|66|70|75|80|84|85|88|95|100|104|105|110|120|160)\s*(?:ah|ap|amperios?|amp)\b/i
    ) ||
    (hasBatteryCueNow
      ? low.match(
          /\b(42|45|50|55|62|64|65|66|70|75|80|84|85|88|95|100|104|105|110|120|160)\s*h\b/i
        )
      : null);
  const explicitAmpInTurn = batAmpMatch ? Number(batAmpMatch[1]) : null;
  if (explicitAmpInTurn !== null) {
    state.battery_amp_requested = explicitAmpInTurn;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  }

  let explicitGroupInTurn: BatteryGroupCode | null = null;
  if (/\bn[-\s]?150\b/i.test(low)) {
    explicitGroupInTurn = "G31_SHD";
    state.battery_amp_requested = explicitAmpInTurn ?? 160;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\b(?:31\s*shd|grupo\s*31|g\s*31)\b/i.test(low)) {
    explicitGroupInTurn = "G31_SHD";
    state.battery_amp_requested = explicitAmpInTurn ?? 105;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bn\s*100\b/i.test(low)) {
    explicitGroupInTurn = "N100";
    state.battery_amp_requested = explicitAmpInTurn ?? 104;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bns\s*60\b/i.test(low)) {
    explicitGroupInTurn = "NS60";
    state.battery_amp_requested = explicitAmpInTurn;
    state.battery_amp_updated_at_ms = explicitAmpInTurn !== null ? nowMs : state.battery_amp_updated_at_ms ?? null;
    state.wants_battery = true;
  } else if (/\bns\s*40\b/i.test(low)) {
    explicitGroupInTurn = "NS40";
    state.battery_amp_requested = explicitAmpInTurn ?? 45;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bn\s*40\b/i.test(low)) {
    explicitGroupInTurn = "N40";
    state.battery_amp_requested = explicitAmpInTurn ?? 50;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\b(?:66\s*(?:ap|ah|amp|h)(?:\s*c4)?|grupo\s*66)\b/i.test(low)) {
    explicitGroupInTurn = "G66";
    state.battery_amp_requested = explicitAmpInTurn ?? 66;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bgrupo\s*65\b/i.test(low)) {
    explicitGroupInTurn = "G65";
    state.battery_amp_requested = explicitAmpInTurn ?? 65;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bgrupo\s*27\b/i.test(low)) {
    explicitGroupInTurn = "G27";
    state.battery_amp_requested = explicitAmpInTurn;
    state.battery_amp_updated_at_ms = explicitAmpInTurn !== null ? nowMs : state.battery_amp_updated_at_ms ?? null;
    state.wants_battery = true;
  } else if (/\bgrupo\s*24\b/i.test(low)) {
    explicitGroupInTurn = "G24";
    state.battery_amp_requested = explicitAmpInTurn ?? 65;
    state.battery_amp_updated_at_ms = nowMs;
    state.wants_battery = true;
  } else if (/\bgrupo\s*42\b/i.test(low)) {
    explicitGroupInTurn = "G42";
    state.battery_amp_requested = explicitAmpInTurn;
    state.battery_amp_updated_at_ms = explicitAmpInTurn !== null ? nowMs : state.battery_amp_updated_at_ms ?? null;
    state.wants_battery = true;
  }

  if (explicitGroupInTurn !== null) {
    // Sobreescribe siempre el grupo en sesión (evita fijar G31_SHD cuando el cliente cambia a N40/NS60/etc.)
    state.battery_group_code = explicitGroupInTurn;
  } else if (explicitAmpInTurn !== null) {
    // El cliente pidió explícitamente un nuevo amperaje (ej. 65Ah, 65 H, 55Ah, 75Ah) sin código de grupo:
    // sobreescribe `battery_group_code` en sesión para liberar cualquier G31_SHD/N100 anterior (`wa:****9641`).
    if (explicitAmpInTurn >= 100) {
      state.battery_group_code = explicitAmpInTurn === 104 ? "N100" : "G31_SHD";
    } else if (explicitAmpInTurn === 66) {
      state.battery_group_code = "G66";
    } else if (explicitAmpInTurn === 65) {
      state.battery_group_code = "G65";
    } else if (explicitAmpInTurn >= 80) {
      state.battery_group_code = "G27";
    } else if (explicitAmpInTurn === 64 || (explicitAmpInTurn >= 70 && explicitAmpInTurn <= 75)) {
      state.battery_group_code = "G24";
    } else if (explicitAmpInTurn >= 50) {
      state.battery_group_code = "G42";
    } else {
      state.battery_group_code = "NS40";
    }
  }

  if (/(entregando|dejando|entrego|llevo|con)\s+(?:la\s+|mi\s+|las?\s+\d+\s+)?(?:bater[ií]a\s+)?(?:usada|vieja)/i.test(low)) {
    state.battery_trade_in = true;
  } else if (/(sin\s+usada|no\s+entrego\s+(?:la\s+)?(?:usada|vieja)|sin\s+entregar)/i.test(low)) {
    state.battery_trade_in = false;
  }

  // Dominio Refrigerantes / Coolants MANNOL (AF12+, G12+, G11 — Caso #19 y AD-A01)
  if (
    /\b(refrigerantes?|coolant|anticongelantes?|af\s*12\+?|g\s*12\+?|g\s*11|agua\s+(?:roja|verde|azul|naranja)|para\s+radiador)\b/i.test(
      low
    ) &&
    !/\b(limpiador\s+radiador|sellador\s+radiador|tapa\s*fugas)\b/i.test(low)
  ) {
    state.product_domain = "refrigerante";
    if (/\bnaranja\b/i.test(low)) state.coolant_spec = "naranja";
    else if (/\bazul\b/i.test(low)) state.coolant_spec = "azul";
    else if (/\bverde\b/i.test(low)) state.coolant_spec = "verde";
    else if (/\bg\s*11\b/i.test(low)) state.coolant_spec = "g11";
    else if (/\brojo\b/i.test(low)) state.coolant_spec = "rojo";
    else state.coolant_spec = "af12_g12";
  }

  // Dominio ATF / CVT transmisión automática
  if (/\b(atf|dexron|cvt|transmisi[oó]n\s+autom[aá]tica|caja\s+autom[aá]tica)\b/i.test(low)) {
    state.product_domain = "atf_cvt";
    if (/\bcvt\b/i.test(low)) state.atf_spec = "cvt";
    else if (/dexron\s*(?:vi|6)\b/i.test(low)) state.atf_spec = "dexron_vi";
    else if (/\bulv\b/i.test(low)) state.atf_spec = "ulv";
    else if (/dexron\s*(?:iii|3|diii)\b/i.test(low)) state.atf_spec = "dexron_iii";
  }

  // Dominio Moto 4T / Motocicletas (jamás mezclar con aceite ni baterías de auto/diésel; excluir furgonetas/SUVs 4 ruedas Shineray X30/T30/T50/G01/G03 y Ford Ranger)
  const isFourWheelShineray = /\bshineray\s*(?:x30|x30l|t30|t32|t50|t52|g01|g03|furgoneta|van|minivan|camion(?:eta|cito)?)\b/i.test(low);
  if (
    !isFourWheelShineray &&
    /\b(moto|motocicleta|mototaxi|tricimoto|tuko|igm|ranger\s*(?:150|200)|125\s*cc|150\s*cc|200\s*cc|250\s*cc|4\s*t|4\s*tiempos|4-?takt|jaso\s*ma|pulsar|dominar\s*400|cb\s*190|fz\s*(?:16|25|\d+)|gixxer|gn\s*125|xr\s*(?:150|190)|xtz|shineray|daytona|bajaj)\b/i.test(
      low
    )
  ) {
    state.product_domain = "moto_4t";
    state.tipo_motor_combustible = "moto_4t";
    const motoMatch = low.match(
      /\b(tuko\s*\w*|shineray\s*\w*|daytona\s*\w*|igm\s*\w*|ranger\s*150\w*|pulsar\s*\w*|cb\s*190\w*|fz\s*\d*\w*|gixxer\s*\w*|xr\s*150\w*|xtz\s*\d*|bajaj\s*\w*|mototaxi|moto\s*4t|motocicleta|moto)\b/i
    );
    if (motoMatch || !state.vehiculo_modelo) {
      state.vehiculo_modelo = motoMatch ? motoMatch[0].replace(/\s+/g, " ").trim() : "tu moto";
    }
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
      // Si el cliente cambia a un auto/SUV liviano (ej. JAC S2, Sail, Aveo, Spark, Sportage) sin pedir 105Ah/31-SHD/camión,
      // purgar cualquier `G31_SHD`/`N100`/`>=100Ah` pegado de un anuncio previo ([AD-B14]) para evitar el bucle 105Ah!
      const isLightPassengerModel =
        /\b(jac\s*s2|sail|aveo|spark|onix|tracker|groove|yaris|corolla|rav4|sportage|kia|tucson|hyundai|suzuki|honda|tiggo|gol)\b/i.test(
          vp.label
        );
      if (
        isLightPassengerModel &&
        explicitGroupInTurn === null &&
        explicitAmpInTurn === null &&
        (state.battery_group_code === "G31_SHD" ||
          state.battery_group_code === "N100" ||
          (state.battery_amp_requested ?? 0) >= 100)
      ) {
        state.battery_group_code = null;
        state.battery_amp_requested = null;
        state.battery_amp_updated_at_ms = null;
      }
      break;
    }
  }

  // Motor V3.7 — Resolución sobre las 400 fichas reales del parque automotor de Ecuador (65 marcas, 4 olas)
  const fleetResInState = resolveEcuadorFleetVehicle(text, {
    prevVehicleLabel: state.vehiculo_modelo,
    prevFuel: state.tipo_motor_combustible,
    prevYear: state.vehiculo_anio,
    requestedViscosity: state.viscosidad,
  });
  if (fleetResInState.matchedSpec) {
    const fSpec = fleetResInState.matchedSpec;
    state.fitment_spec_id = fSpec.id;
    state.fitment_guards = fleetResInState.activeGuards;
    state.battery_polarity = fleetResInState.explicitInvertedPolarityRequested ? "INVERTIDO" : fSpec.batteryPolarity;

    const preserveExactLegacyLabels = new Set([
      "Great Wall Wingle 7",
      "Toyota Corolla Cross",
      "Toyota Prius",
      "Chevrolet D-Max",
      "Toyota Hilux",
      "JAC S2",
      "Suzuki Grand Vitara",
    ]);
    if (
      !state.vehiculo_modelo ||
      ["Chevrolet", "Kia", "Hyundai", "Suzuki", "Honda"].includes(state.vehiculo_modelo) ||
      (!preserveExactLegacyLabels.has(state.vehiculo_modelo) && fleetResInState.canonicalLabel)
    ) {
      if (fSpec.id === "gwm-wingle-7-20d") {
        state.vehiculo_modelo = "Great Wall Wingle 7";
      } else if (fleetResInState.canonicalLabel) {
        state.vehiculo_modelo = fleetResInState.canonicalLabel;
      }
    }

    if (!fleetResInState.needsDisambiguation) {
      if (fSpec.fuel === "moto_4t") {
        state.product_domain = "moto_4t";
        state.tipo_motor_combustible = "moto_4t";
      } else if (!state.tipo_motor_combustible) {
        if (fSpec.fuel === "diesel") {
          state.tipo_motor_combustible = "diesel";
        } else if (fSpec.fuel === "hibrido") {
          state.tipo_motor_combustible = fSpec.make === "Toyota" || /\b0w-?20\b/i.test(low) ? "hibrido" : "gasolina";
        } else if (fSpec.fuel === "gasolina" || fSpec.fuel === "phev") {
          state.tipo_motor_combustible = "gasolina";
        }
      }

      // Asignación determinista de litros de cárter cuando el usuario no dictó cantidad manual en el texto
      if (!/\b(\d{1,2})\s*(?:litros?|lts?|cuartos?|qts?)\b|(?:dos|2)\s*galones/i.test(low)) {
        if (
          fSpec.crankcaseLiters >= 10 &&
          ["camion_ligero", "camion_pesado", "bus", "agro_camaronera"].includes(fSpec.segment)
        ) {
          state.litros_totales = 20;
          if (!state.wants_battery) {
            state.wants_caneca = true;
          }
        } else if (fSpec.crankcaseLiters >= 8.0) {
          state.litros_totales = Math.round(fSpec.crankcaseLiters);
        } else if (fSpec.crankcaseLiters >= 5.3 && fSpec.fuel === "diesel") {
          state.litros_totales = 7;
        } else if (fSpec.crankcaseLiters >= 5.3 && fSpec.fuel !== "diesel") {
          state.litros_totales = Math.round(fSpec.crankcaseLiters);
        } else if (fSpec.crankcaseLiters >= 4.3) {
          state.litros_totales = 5;
        } else if (fSpec.crankcaseLiters > 0) {
          state.litros_totales = 4;
        }
      }
    }

    // Purgar grupo 105Ah/N100 heredado de anuncio pesado si el cliente cambió a auto/SUV/van liviano
    if (
      (fSpec.segment === "auto" || fSpec.segment === "suv" || fSpec.segment === "van") &&
      fSpec.fuel !== "diesel" &&
      explicitGroupInTurn === null &&
      explicitAmpInTurn === null &&
      (state.battery_group_code === "G31_SHD" ||
        state.battery_group_code === "N100" ||
        (state.battery_amp_requested ?? 0) >= 100)
    ) {
      state.battery_group_code = null;
      state.battery_amp_requested = null;
      state.battery_amp_updated_at_ms = null;
    }
  } else if (fleetResInState.explicitInvertedPolarityRequested) {
    state.battery_polarity = "INVERTIDO";
    if (!state.fitment_guards?.includes("POLARITY_GUARD")) {
      state.fitment_guards = [...(state.fitment_guards || []), "POLARITY_GUARD"];
    }
  }

  // Candado V3.6 Camiones de Carga (Serie N / Pesados):
  // Jamás permitir que un camión NLR/NPR/NHR/NKR/FTR/N150/Hino/300/500/JMC/Sinotruk/JAC/Foton
  // retenga o reciba grupos compactos de automóvil (42Ah–62Ah: G42, N40, NS40, NS60).
  const cargoSpecInState = detectCargoTruckBatterySpec(low, state.vehiculo_modelo);
  if (cargoSpecInState.isCargoTruck) {
    if (!state.vehiculo_modelo && cargoSpecInState.tier === "heavy_n150") {
      state.vehiculo_modelo = "Camión Pesado (N150)";
    } else if (!state.vehiculo_modelo && cargoSpecInState.matchedKeyword) {
      state.vehiculo_modelo = `Camión ${cargoSpecInState.matchedKeyword.toUpperCase()}`;
    }
    if (
      state.battery_group_code === "G42" ||
      state.battery_group_code === "N40" ||
      state.battery_group_code === "NS40" ||
      state.battery_group_code === "NS60"
    ) {
      state.battery_group_code = cargoSpecInState.tier === "light_medium_12v_24v" ? "G27" : "G31_SHD";
    }
    if (typeof state.battery_amp_requested === "number" && state.battery_amp_requested <= 63) {
      state.battery_amp_requested = cargoSpecInState.tier === "light_medium_12v_24v" ? 95 : 105;
      state.battery_amp_updated_at_ms = nowMs;
    }
  }

  const yrMatch = low.match(/\b(199\d|20[0-2]\d)\b/);
  if (yrMatch) {
    state.vehiculo_anio = Number(yrMatch[1]);
  }

  if (/(h[ií]brido|hybrid)/i.test(low)) {
    state.tipo_motor_combustible = "hibrido";
  } else if (/(di[eé]sel|disel|\btdi\b)/i.test(low)) {
    state.tipo_motor_combustible = "diesel";
  } else if (/gasolina/i.test(low) || (/\bhilux\b/i.test(low) && /\b2\.7\b/.test(low))) {
    state.tipo_motor_combustible = "gasolina";
    if (state.litros_totales === 7 && !/\b7\s*(?:litros?|lts?|cuartos?)\b/i.test(low)) {
      state.litros_totales = 5;
    }
  }

  const litMatch = low.match(/\b(\d{1,2})\s*(?:litros?|lts?|cuartos?|qts?)\b/);
  if (litMatch) {
    state.litros_totales = Number(litMatch[1]);
  } else if (/(dos|2)\s*galones/i.test(low)) {
    state.litros_totales = 8;
  }

  // Parser general de líneas mixtas (canecas + cuartos/litros/galones sobre 426 SKUs)
  const parsedLines = parseMixedOrderLines(text, catalog, state);
  const hasMixedUnits =
    parsedLines.length >= 2 ||
    (parsedLines.length === 1 &&
      parsedLines[0].unit === "litro" &&
      /\bcuartos?\b/i.test(low) &&
      !state.vehiculo_modelo);
  if (hasMixedUnits) {
    for (const line of parsedLines) {
      const idx = state.order_lines.findIndex((l) => l.sku === line.sku && l.unit === line.unit);
      if (idx >= 0) state.order_lines[idx] = line;
      else state.order_lines.push(line);
    }
  }

  // Parser de canecas mezcladas sin repetir palabra "caneca" (ej. "5 canecas 4 de 15w401 de 10w40")
  const normBulk = low.replace(/15\s*w\s*40\s*1\s*de/g, "15w40 1 de");
  if (state.order_lines.length === 0 && (state.wants_caneca || /\bcanecas?\b/i.test(normBulk))) {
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
  }

  const visc = normalizeViscosity(normBulk);
  if (visc) {
    state.viscosidad = visc;
  }
}

/**
 * Precio unitario exacto SRI al centavo (Lista s/IVA * 1.15) — idéntico a `batteryBilling.ts`
 * para garantizar 0.00 USD de diferencia entre Excel, Web, Milo y Caja Titi.
 */
function resolveExactSriCatalogPrice(row: CatalogPricingRow | undefined): number {
  if (!row) return 0;
  const skuUpper = String(row.sku || "").toUpperCase();
  if (
    skuUpper.startsWith("COMBO-") &&
    typeof row.price_with_iva_raw === "number" &&
    Number.isFinite(row.price_with_iva_raw) &&
    row.price_with_iva_raw > 0
  ) {
    return Math.round((row.price_with_iva_raw + Number.EPSILON) * 100) / 100;
  }
  if (typeof row.base_price_no_iva === "number" && Number.isFinite(row.base_price_no_iva) && row.base_price_no_iva > 0) {
    const baseCents = Math.round(Math.round((row.base_price_no_iva + Number.EPSILON) * 100));
    return Math.round((baseCents * 115) / 100) / 100;
  }
  if (typeof row.price_with_iva_raw === "number" && Number.isFinite(row.price_with_iva_raw) && row.price_with_iva_raw > 0) {
    return Math.round((row.price_with_iva_raw + Number.EPSILON) * 100) / 100;
  }
  return Number((row.quoted_pvp_iva || 0).toFixed(2));
}

function getSkuPrice(skuMap: Map<string, CatalogPricingRow>, sku: string, fallback: number): number {
  const row = skuMap.get(sku.toUpperCase());
  const p = resolveExactSriCatalogPrice(row);
  return p > 0 ? p : fallback;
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
  visionAnalysis?: AutomotiveVisionAnalysis | null;
  stockMap?: Map<string, InventoryStockRow> | null;
  nowMs?: number;
}): HumanizerTurnResult {
  const nowMs = typeof params.nowMs === "number" && Number.isFinite(params.nowMs) ? params.nowMs : Date.now();
  const state = createEmptyHumanizerState(params.prevState);
  if (
    state.battery_amp_requested !== null &&
    state.battery_amp_requested !== undefined &&
    typeof state.battery_amp_updated_at_ms === "number" &&
    nowMs - state.battery_amp_updated_at_ms > BATTERY_AMP_TTL_MS
  ) {
    state.battery_amp_requested = null;
    state.battery_group_code = null;
    state.battery_amp_updated_at_ms = null;
  }
  const skuMap = buildSkuMap(params.catalog);
  state.turn_count += 1;

  const priorCity = state.ciudad_entrega;
  const priorVehicle = state.vehiculo_modelo;

  if (params.referral) {
    state.ad_id = state.ad_id || params.referral.adId || params.referral.sourceId || null;
    state.ad_tag = state.ad_tag || params.referral.adTag || null;
    state.ctwa_clid = state.ctwa_clid || params.referral.ctwaClid || null;
    state.ad_headline = state.ad_headline || params.referral.headline || null;
    state.ad_body = state.ad_body || params.referral.body || null;
  }

  const normalizedUserText = normalizeVoiceAsrArtifacts(params.userText);
  const tagMatch = normalizedUserText.match(/\[(AD-[A-Z0-9-]+)\]/i);
  if (tagMatch && !state.ad_tag) {
    state.ad_tag = tagMatch[1].toUpperCase();
  }
  if (!state.ad_tag) {
    const lowInit = normalizedUserText.toLowerCase();
    if (/anuncio.*bater[ií]as?.*grupo\s*24|anuncio.*4x4.*(?:65|64)\s*ah/i.test(lowInit)) {
      state.ad_tag = "AD-V13-4X4";
    } else if (/anuncio.*bater[ií]as?.*domicilio|bater[ií]as?\s+a\s+domicilio\s+gratis\s+en\s+pedernales/i.test(lowInit)) {
      state.ad_tag = "AD-V13-BAT";
    } else if (/anuncio.*combo.*mannol.*5w-?30|anuncio.*46\.50/i.test(lowInit)) {
      state.ad_tag = "AD-V13-5W30";
    } else if (/anuncio.*kit.*7\s*litros?.*mannol|anuncio.*7l.*di[eé]sel/i.test(lowInit)) {
      state.ad_tag = "AD-V13-7L";
    }
  }

  if (state.ad_tag && ["AD-A10", "AD-V13-BAT", "AD-V13-4X4", "AD-B14", "AD-B10"].includes(state.ad_tag)) {
    state.wants_battery = true;
  }
  extractEntitiesIntoState(normalizedUserText, state, params.catalog, nowMs);
  if (params.imageCaption) {
    extractEntitiesIntoState(params.imageCaption, state, params.catalog, nowMs);
  }
  if (state.battery_amp_requested !== null && state.battery_amp_requested !== undefined && state.battery_amp_updated_at_ms === null) {
    state.battery_amp_updated_at_ms = nowMs;
  }

  const low = normalizedUserText.toLowerCase().trim();
  const isPedernales = Boolean(state.ciudad_entrega && state.ciudad_entrega.toLowerCase() === "pedernales");
  const isNational = state.ciudad_entrega
    ? !isPedernales
    : Boolean(
        (state.ad_tag && /^AD-B[A-Z0-9-]*$/i.test(state.ad_tag)) ||
        /\[\s*AD-B[A-Z0-9-]*\s*\]/i.test(normalizedUserText)
      );

  const shipNote = isPedernales
    ? "con retiro express en Vía al Carmen o envío local gratis en compras desde $35"
    : "con envío gratis a todo Ecuador (<48h)";

  const cityShipPhrase = (freeShipping: boolean): string => {
    if (isPedernales) {
      return "en Pedernales (retiro express Vía al Carmen o domicilio gratis en compras desde $35)";
    }
    if (state.ciudad_entrega) {
      return freeShipping
        ? `con envío gratis a ${state.ciudad_entrega} (<48h)`
        : `para ${state.ciudad_entrega} (envío gratis en compras desde $35)`;
    }
    return freeShipping ? shipNote : "(envío gratis en compras desde $35)";
  };

  let rawBubble = "";
  let intentTag = "general";
  let skusUsed: string[] = [];
  let escalationPacket: HumanizerEscalationPacket | null = null;
  let urgentLocalPedernales = false;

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

  // 1. Motor de Visión Automotriz V2 (7 categorías estructuradas) + Clasificador de Imágenes
  const cityOnlyMatched = detectCityOnlyMessage(normalizedUserText);
  const looksLikeAttachment = Boolean(params.isImageAttachment) || low.includes("[comprobante adjunto");
  if (looksLikeAttachment) {
    if (params.visionAnalysis) {
      const vis = params.visionAnalysis;
      if (vis.category === "PAYMENT_RECEIPT") {
        intentTag = "comprobante_pendiente_verificacion";
        rawBubble = vis.recommendedReply;
      } else if (vis.category === "LOW_CLARITY_NEEDS_GUIDED_RETRY") {
        intentTag = "low_clarity_guided_retry";
        rawBubble = vis.guidedRetryReply || vis.recommendedReply;
      } else {
        intentTag = vis.outOfStockNotice ? "producto_sin_stock" : "foto_producto_referencia";
        skusUsed = vis.matchedSkus;
        if (vis.quotedTotalUsd !== null && vis.quotedTotalUsd > 0) {
          state.quoted_total_usd = vis.quotedTotalUsd;
        }
        if (vis.extracted.viscosity && !state.viscosidad) {
          state.viscosidad = vis.extracted.viscosity;
        }
        if (vis.vehicleMatch) {
          state.vehiculo_modelo = `${vis.vehicleMatch.make} ${vis.vehicleMatch.model}`.trim();
          if (vis.vehicleMatch.year) state.vehiculo_anio = vis.vehicleMatch.year;
        }
        rawBubble = vis.recommendedReply;
      }
    } else {
      const twoStage = classifyInboundImageTwoStage({
        caption: params.imageCaption ?? normalizedUserText,
        filename: params.imageFilename,
        hasPendingPaymentOrder: state.awaiting_payment_order,
        visionSummary: params.imageCaption,
        visionLooksLikeReceipt: low.includes("[comprobante adjunto") ? true : null,
      });
      if (twoStage.finalCategory === "FOTO_PRODUCTO_REPUESTO") {
        intentTag = "foto_producto_referencia";
        const photoVisc = twoStage.detectedViscosity || state.viscosidad || (state.tipo_motor_combustible === "diesel" ? "15W-40" : null);
        if (twoStage.detectedProductType === "refrigerante" || state.product_domain === "refrigerante") {
          const cool = resolveCatalogCoolantSkus(params.catalog, state.coolant_spec ?? "af12_g12");
          const pGal = resolveExactSriCatalogPrice(cool.galonRow ?? undefined) || 23.45;
          const pLit = resolveExactSriCatalogPrice(cool.litroRow ?? undefined) || 5.5;
          skusUsed = [cool.galonRow?.sku, cool.litroRow?.sku].filter((s): s is string => Boolean(s));
          state.quoted_total_usd = pGal;
          rawBubble =
            `Recibí la foto: sí tenemos ${cool.specLabel} en stock a $${pLit.toFixed(2)} el litro (1L) ` +
            `o $${pGal.toFixed(2)} la garrafa (5L) c/IVA (envío gratis en compras desde $35). ¿Cuántas unidades necesitas?`;
        } else if (twoStage.detectedProductType === "bateria" || state.wants_battery) {
          const ec42Row = skuMap.get("03042-HP");
          const bo42Row = skuMap.get("02742HPIS4");
          const ec24Row = skuMap.get("03024-HP-I");
          const ec42Con = ec42Row ? Math.round((Math.round((ec42Row.base_price_no_iva || ec42Row.quoted_pvp_iva / 1.15) * 100) * 65 * 115) / 10000) / 100 : 99.71;
          const bo42Con = bo42Row ? Math.round((Math.round((bo42Row.base_price_no_iva || bo42Row.quoted_pvp_iva / 1.15) * 100) * 75 * 115) / 10000) / 100 : 112.33;
          const ec24Con = ec24Row ? Math.round((Math.round((ec24Row.base_price_no_iva || ec24Row.quoted_pvp_iva / 1.15) * 100) * 65 * 115) / 10000) / 100 : 120.88;
          skusUsed = ["03042-HP", "02742HPIS4"];
          state.quoted_total_usd = ec42Con;
          rawBubble =
            `Recibí la foto de la batería: tenemos Ecuador 42 HP 62Ah $${ec42Con.toFixed(2)} y Bosch 42 HP S4 55Ah $${bo42Con.toFixed(2)} c/IVA (precio entregando tu batería usada en parte de pago; ` +
            `o Grupo 24 HP 4x4 desde $${ec24Con.toFixed(2)}), instalación y chequeo de carga sin costo en Pedernales. ¿Para qué vehículo y año es?`;
        } else if (photoVisc === "15W-40") {
          const pKit15 = priceWithPolicy(c15w40KitBase, isNational, isPedernales).finalUsd;
          const pCan15 = priceWithPolicy(c15Base, isNational, isPedernales).finalUsd;
          skusUsed = ["012MN7104-1", "COMBO-MANNOL-2A", "COMBO-MANNOL-3A"];
          state.quoted_total_usd = pKit15;
          const vehTxt = state.vehiculo_modelo ? ` para tu ${state.vehiculo_modelo}` : "";
          rawBubble =
            `Recibí la foto del envase${vehTxt}: tenemos MANNOL 15W-40 Turbo Diésel en stock a $${l15w40.toFixed(2)} el litro (1L), ` +
            `$${pKit15.toFixed(2)} el kit 7L + filtro, o $${pCan15.toFixed(2)} la caneca 20L c/IVA. ¿Qué presentación prefieres?`;
        } else if (photoVisc === "5W-40") {
          const pKit540 = priceWithPolicy(c5w40Base, isNational, isPedernales).finalUsd;
          skusUsed = ["012MN7904-1", "COMBO-MANNOL-2B"];
          state.quoted_total_usd = pKit540;
          rawBubble =
            `Recibí la foto del envase 5W-40: tenemos MANNOL original en stock a $${l5w40.toFixed(2)} el litro (1L) ` +
            `y el kit 7L + filtro + regalo $${pKit540.toFixed(2)} c/IVA. ¿Te armo el kit completo o litros sueltos?`;
        } else if (photoVisc) {
          const galRow = resolveCatalogUnitSku(params.catalog, {
            viscosity: photoVisc,
            unit: "galon",
            brand: state.marca_solicitada,
            fuel: state.tipo_motor_combustible,
          });
          const litRow = resolveCatalogUnitSku(params.catalog, {
            viscosity: photoVisc,
            unit: "litro",
            brand: state.marca_solicitada,
            fuel: state.tipo_motor_combustible,
          });
          const pGal = galRow ? priceWithPolicy(resolveExactSriCatalogPrice(galRow), isNational, isPedernales).finalUsd : c5w30Base;
          const pLit = litRow ? resolveExactSriCatalogPrice(litRow) : l5w30;
          skusUsed = [galRow?.sku, litRow?.sku].filter((s): s is string => Boolean(s));
          state.quoted_total_usd = pGal;
          const presLbl = galRow && /5\s*l/i.test(`${galRow.name} ${galRow.presentation || ""}`) ? "garrafa 5L" : "galón 4L";
          rawBubble =
            `Recibí la foto: sí tenemos equivalente exacto ${galRow?.brand || "MANNOL"} ${photoVisc} en stock ` +
            `a $${pLit.toFixed(2)} el litro (1L) o $${pGal.toFixed(2)} en ${presLbl} c/IVA. ¿Cuántos litros lleva tu motor?`;
        } else {
          // PROHIBIDO alucinar 5W-40 o escalar al local cuando no se lee código/viscosidad en la foto
          intentTag = "low_clarity_guided_retry";
          rawBubble =
            "Vi tu foto del envase o filtro, pero el código o la viscosidad del costado salió movido; " +
            "¿me envías una foto más cerquita de las letras o me dices marca, modelo y año de tu carro?";
        }
      } else {
        intentTag = "comprobante_pendiente_verificacion";
        rawBubble = isPedernales
          ? "Recibí tu comprobante. Lo paso ahora mismo a verificación con administración " +
            "y apenas se acredite coordinamos tu retiro en local o entrega urbana en Pedernales."
          : "Recibí tu comprobante. Lo paso ahora mismo a verificación con administración " +
            "y apenas se acredite coordinamos el despacho con foto de tu guía.";
      }
    }
  }
  // 1A-WebSku. Coincidencia exacta por código SKU desde carrito web (`[Cód: 078AO-1539]`) -> 0 desvío a Simoniz $4.95
  else if (
    normalizedUserText.match(/\[?\s*c[oó]d(?:igo)?\.?\s*:?\s*([A-Z0-9][A-Z0-9._-]{3,24})\s*\]?/i) &&
    Array.from(
      normalizedUserText.matchAll(/\[?\s*c[oó]d(?:igo)?\.?\s*:?\s*([A-Z0-9][A-Z0-9._-]{3,24})\s*\]?/gi)
    ).some((m) => {
      const code = (m[1] || "").trim().toUpperCase();
      return (
        Boolean(skuMap.get(code) && !skuMap.get(code)?.retail_hidden) ||
        params.catalog.some(
          (r) => !r.retail_hidden && String((r as { excel_code?: string }).excel_code || "").trim().toUpperCase() === code
        )
      );
    })
  ) {
    const webSkuCodeMatches = Array.from(
      normalizedUserText.matchAll(/\[?\s*c[oó]d(?:igo)?\.?\s*:?\s*([A-Z0-9][A-Z0-9._-]{3,24})\s*\]?/gi)
    )
      .map((m) => (m[1] || "").trim().toUpperCase())
      .map((code) => {
        const direct = skuMap.get(code);
        if (direct && !direct.retail_hidden) return direct;
        return params.catalog.find(
          (r) => !r.retail_hidden && String((r as { excel_code?: string }).excel_code || "").trim().toUpperCase() === code
        );
      })
      .filter((r): r is CatalogPricingRow => Boolean(r));
    intentTag = "cotizacion_sku_exacto_web";
    const uniqueRows = Array.from(new Map(webSkuCodeMatches.map((r) => [r.sku.toUpperCase(), r])).values()).slice(0, 4);
    const totalBase = Number(
      (
        uniqueRows.reduce((acc, r) => acc + Math.round(resolveExactSriCatalogPrice(r) * 100), 0) / 100
      ).toFixed(2)
    );
    const priced = priceWithPolicy(totalBase, isNational, isPedernales);
    skusUsed = uniqueRows.map((r) => r.sku);
    state.quoted_total_usd = priced.finalUsd;
    state.sku_o_kit = skusUsed.join("+");
    const itemsListTxt = uniqueRows
      .map((r) => `${r.name} (${r.sku}) $${resolveExactSriCatalogPrice(r).toFixed(2)}`)
      .join(" + ");
    rawBubble =
      `Confirmado en catálogo LíderPro: ${itemsListTxt} — total $${priced.finalUsd.toFixed(2)} c/IVA ` +
      `${cityShipPhrase(priced.freeShipping)}. ¿Lo retiras en Pedernales o a qué ciudad lo despachamos?`;
  }
  // 1A-SoftDecline. Rechazo suave (`wa:****9641`: "No tiene gracias", "No gracias"):
  // Cierra con cortesía SIN repetir cotizaciones previas ni disparar bucle de baterías.
  else if (isSoftDeclineMessage(low)) {
    intentTag = "rechazo_suave_cierre";
    skusUsed = [];
    rawBubble =
      "¡Entendido, con todo gusto! Disculpa si no era la medida exacta que buscabas; aquí quedamos a las órdenes en LíderPro Pedernales cuando necesites verificar otro amperaje o repuesto. No te enviaremos más recordatorios automáticos.";
  }
  // 1B. Anti-bucle post-agradecimiento (`wa:****3703`): tras recibir cotización, JAMÁS repetir precios
  else if (
    state.turn_count > 1 &&
    (state.quoted_total_usd !== null || state.quoted_skus.length > 0 || Boolean(state.vehiculo_modelo)) &&
    isPurePoliteThanksMessage(low)
  ) {
    intentTag = "cierre_cortes_post_gracias";
    rawBubble = isPedernales
      ? "¡A las órdenes! Cuando gustes te dejamos el pedido separado en Vía al Carmen (con chequeo sin costo) o coordinamos domicilio.\n¿Deseas separarlo ahora o prefieres coordinar más tarde?"
      : "¡Con todo gusto! Cuando gustes te separamos el pedido con factura SRI y envío gratis desde $35 (o retiro en Pedernales).\n¿Deseas separarlo ahora o coordinamos envío/retiro más tarde?";
  }
  // 1C. Respuesta solo-ciudad en consulta de batería sin vehículo/código (`wa:****4406` -> "Ambato"):
  // Confirma envío gratis asegurado a esa ciudad y pide únicamente marca, modelo y año (o foto de su batería),
  // SIN disparar el menú genérico 62Ah/55Ah a ciegas.
  else if (
    cityOnlyMatched &&
    (state.wants_battery || Boolean(state.ad_tag && /^AD-(?:B14|B10|A10|V13-BAT|V13-4X4)$/i.test(state.ad_tag))) &&
    !state.vehiculo_modelo &&
    !state.battery_group_code &&
    !state.battery_amp_requested
  ) {
    intentTag = "bateria_ciudad_sin_vehiculo";
    state.ciudad_entrega = cityOnlyMatched;
    state.quoted_total_usd = null;
    skusUsed = [];
    rawBubble =
      cityOnlyMatched.toLowerCase() === "pedernales"
        ? "¡Perfecto! En Pedernales tenemos entrega local gratis e instalación con chequeo de alternador sin costo en Vía al Carmen. ¿Me indicas marca, modelo y año de tu vehículo (o foto de tu batería actual) para pasarte el valor exacto?"
        : `¡Perfecto! A ${cityOnlyMatched} tenemos envío gratis asegurado (<48h) con factura electrónica SRI en todas nuestras baterías. ¿Me indicas marca, modelo y año de tu vehículo (o foto de tu batería actual) para pasarte el valor exacto?`;
  }
  // 2A. Consulta de ubicación / sucursal en otra ciudad / fotos del local / factura SRI (`wa:****7520` fix!)
  // Diferencia estrictamente "¿tienen local / dirección en Santo Domingo?" de "mi dirección de envío es..."
  else if (
    isStoreLocationInquiryLocal(normalizedUserText) ||
    (state.order_lines.length === 0 &&
      !normalizeViscosity(low) &&
      !/\b(bater[ií]a|refrigerante|coolant|af12|g12|g11)\b/i.test(low) &&
      /\b(fotos?\s+del\s+local|d[oó]nde\s+quedan|d[oó]nde\s+est[aá]n\s+ubicados|en\s+d[oó]nde\s+est[aá]n\s+ubicados|de\s+(?:qu[eé]|k)\s+parte\s+me\s+escribe|de\s+d[oó]nde\s+me\s+escribe|comprobante\s+real\s+del\s+pedido|dan\s+factura|emiten\s+factura)\b/i.test(
        low
      ))
  ) {
    intentTag = "info_confianza_local_sri";
    const inquiredOtherCity = state.ciudad_entrega && !isPedernales ? state.ciudad_entrega : null;
    if (inquiredOtherCity) {
      const quoteNote =
        state.quoted_total_usd !== null && state.quoted_total_usd > 0
          ? ` Tu cotización sigue lista en $${state.quoted_total_usd.toFixed(2)} c/IVA.`
          : "";
      rawBubble =
        `Nuestra única sede física y bodega central está en Vía al Carmen, Pedernales (frente a la gasolinera), ` +
        `pero despachamos con envío nacional sin costo (<48h) a ${inquiredOtherCity} con factura electrónica SRI.${quoteNote} ` +
        `¿Deseas coordinar tu envío a ${inquiredOtherCity}?`;
    } else if (state.quoted_total_usd !== null && state.quoted_total_usd > 0) {
      rawBubble = isNational && !isPedernales
        ? `Nuestra única sede física está en Vía al Carmen, Pedernales (frente a la gasolinera) y despachamos con envío nacional sin costo (<48h) y factura electrónica SRI. Tu cotización sigue lista en $${state.quoted_total_usd.toFixed(2)} c/IVA. ¿A qué ciudad despachamos?`
        : buildLocalCounterReservationReply({
            vehicleLabel: state.vehiculo_modelo,
            productLabel: "Tu cotización con factura SRI",
            quotedTotalUsd: state.quoted_total_usd,
          });
    } else {
      rawBubble = buildLocalCounterReservationReply({
        vehicleLabel: state.vehiculo_modelo,
        quotedTotalUsd: null,
      });
    }
  }
  // 2B. Solicitud de foto real del envase
  else if (/\b(fotito|foto del|ver foto)\b/i.test(low)) {
    intentTag = "solicitud_foto_producto";
    skusUsed = ["012MN7904-1", "COMBO-MANNOL-2B"];
    rawBubble =
      `Es el envase alemán MANNOL Diesel Turbo 5W-40 original ($${l5w40.toFixed(2)}/L o $${c5w40Base.toFixed(2)} ` +
      `el kit 7L + filtro). Ya pido a bodega que te pasen foto real por aquí; ¿para qué ciudad sería?`;
  }
  // 2C. Pivote comercial limpio para líneas fuera de inventario (pastillas/discos de freno y llantas/neumáticos)
  else if (
    !/\b(limpia\s+frenos|spray|espuma|llanta\s+doctor|abrillantador|tratamiento|aditivo|sellador|bater[ií]a|aceite|lubricante|5w-?30|10w-?40|15w-?40|5w-?40)\b/i.test(
      low
    ) &&
    /\b(pastillas?(?:\s+de\s+freno)?|balatas?|discos?\s+de\s+freno|zapatas?(?:\s+de\s+freno)?|llantas?|neum[aá]ticos?|cauchos?|rin(?:es)?\s*\d*|aros?)\b/i.test(
      low
    )
  ) {
    intentTag = "producto_sin_stock";
    const isBrakeQuery = /\b(pastillas?|balatas?|discos?\s+de\s+freno|zapatas?)\b/i.test(low);
    const isTireQuery = /\b(llantas?|neum[aá]ticos?|cauchos?|rin(?:es)?\s*\d*|aros?)\b/i.test(low);
    const lineLabel =
      isBrakeQuery && isTireQuery
        ? "pastillas de freno ni llantas"
        : isBrakeQuery
        ? "pastillas ni discos de freno"
        : "llantas ni neumáticos";
    const vehHint = state.vehiculo_modelo ? ` para tu ${state.vehiculo_modelo}` : " para tu vehículo";
    rawBubble =
      `Con gusto te confirmo: por ahora no manejamos ${lineLabel} en LíderPro, ` +
      `pero sí contamos con stock inmediato de kits exactos de aceite MANNOL alemán + filtro Advance y baterías Bosch S4 / Ecuador HP${vehHint} ` +
      `(con envío gratis en toda batería HP y pedidos desde $35). ` +
      `${state.vehiculo_modelo ? `¿Te cotizo el kit de aceite + filtro o la batería exacta para tu ${state.vehiculo_modelo}?` : "¿Qué marca, modelo y año tiene tu vehículo para cotizarte el kit de aceite o la batería exacta?"}`;
  }
  // 2D. Pivote honesto para aceite 2T / JASO FD / guadañas / motosierras (fuera de inventario actual — 0 loop ni 5W-40)
  else if (
    /\b(aceite\s+2\s*t|\b2\s*t\b.*(?:jaso|guada[ñn]a|motosierra|husqvarna|stihl)|jaso\s*fd|guada[ñn]as?(?:\s*2\s*tiempos)?|motosierras?(?:\s*2\s*t)?|husqvarna|stihl)\b/i.test(
      low
    )
  ) {
    intentTag = "producto_sin_stock";
    skusUsed = [];
    state.quoted_total_usd = null;
    rawBubble =
      "Con gusto te confirmo: por ahora no manejamos aceite 2T (JASO FD para guadañas o motosierras Husqvarna/Stihl) en LíderPro. " +
      "Sí tenemos stock completo de aceites MANNOL/Mobil para autos, camionetas 4x4, motos 4T y baterías HP. ¿Buscas repuesto para algún vehículo?";
  }
  // 2E. Guarda Dura V3.7 `EV_NO_ENGINE_OIL` (BYD Yuan Pro, Seagull, Dolphin, Tang EV, Omoda E5, Kia EV5/EV6, Kona EV, etc.)
  else if (
    (() => {
      const evSpec = state.fitment_spec_id
        ? ECUADOR_FLEET_FITMENT_2026.find((s) => s.id === state.fitment_spec_id) || null
        : null;
      return evaluateEvNoEngineOilGuard(evSpec, false).active;
    })()
  ) {
    const evSpec = ECUADOR_FLEET_FITMENT_2026.find((s) => s.id === state.fitment_spec_id)!;
    const evName = `${evSpec.make} ${evSpec.model}`.trim();
    if (state.wants_battery) {
      intentTag = "guarda_ev_bateria_auxiliar_12v";
      const auxRow = skuMap.get("030N40-HP") || skuMap.get("03042-HP-I");
      const auxBase = auxRow?.base_price_no_iva ?? 116.91;
      const auxCon = Math.round((Math.round(auxBase * 100) * 65 * 115) / 10000) / 100;
      const auxSin = priceWithPolicy(
        Math.round((Math.round(auxBase * 100) * 70 * 115) / 10000) / 100,
        isNational,
        isPedernales
      ).finalUsd;
      skusUsed = auxRow ? [auxRow.sku] : [];
      state.quoted_total_usd = isNational && !isPedernales ? auxSin : auxCon;
      const pTxt = isNational && !isPedernales ? `$${auxSin.toFixed(2)} c/IVA con envío gratis` : `$${auxCon.toFixed(2)} c/IVA (con usada en Pedernales)`;
      rawBubble =
        `Tu ${evName} es 100% eléctrico: para su sistema auxiliar de 12V manejamos Baterías Ecuador HP compactas desde ${pTxt} (validando medida y borne exacto de tu batería auxiliar actual). ¿Me envías foto de la etiqueta de tu batería 12V para confirmarla?`;
    } else {
      intentTag = "guarda_ev_sin_aceite_motor";
      skusUsed = [];
      state.quoted_total_usd = null;
      rawBubble =
        `Tu ${evName} es 100% eléctrico (EV): no utiliza aceite ni filtro de motor. En LíderPro te ayudamos con su batería auxiliar de 12V (validando medida física) o estética interior MANNOL Cockpit Care. ¿Deseas revisar batería auxiliar 12V o cuidado interior?`;
    }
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
  // 3B. Objeción de año de fabricación / lote fresco y garantía de baterías (`wa:****0174`)
  // Responde PRIMERO lote fresco de fábrica + garantía escrita + factura SRI antes de pedir modelo.
  else if (
    (state.wants_battery || /\b(bater[ií]a|n\s*40|ns\s*40|ns\s*60|31\s*shd|66\s*ap)\b/i.test(low)) &&
    BATTERY_FRESHNESS_OR_WARRANTY_RX.test(low)
  ) {
    intentTag = "objecion_garantia_lote_bateria";
    const groupCode = state.battery_group_code;
    const targetSku =
      groupCode === "N40"
        ? "030N40-HP"
        : groupCode === "NS40"
        ? "030NS40-HP"
        : groupCode === "G31_SHD" || (state.battery_amp_requested ?? 0) >= 100
        ? "03031-SHD"
        : groupCode === "N100"
        ? "030N100-SHD-I"
        : groupCode === "G65" || groupCode === "G66"
        ? "03065-HP"
        : groupCode === "G24"
        ? "03024-HP-I"
        : "03042-HP";
    const row = skuMap.get(targetSku) || skuMap.get("03042-HP");
    const baseNoIva = row?.base_price_no_iva || (row ? row.quoted_pvp_iva / 1.15 : 116.91);
    const conUsadaBase = Math.round((Math.round(baseNoIva * 100) * 65 * 115) / 10000) / 100;
    const sinUsadaBase = Math.round((Math.round(baseNoIva * 100) * 70 * 115) / 10000) / 100;
    const conUsada = priceWithPolicy(conUsadaBase, isNational, isPedernales).finalUsd;
    const sinUsada = priceWithPolicy(sinUsadaBase, isNational, isPedernales).finalUsd;
    skusUsed = [targetSku];
    state.quoted_total_usd = isNational && !isPedernales ? sinUsada : conUsada;
    const codeLabel =
      groupCode === "N40"
        ? "Ecuador N40 HP 50Ah"
        : groupCode === "NS40"
        ? "Ecuador NS40 HP 45Ah"
        : groupCode === "NS60"
        ? "Ecuador N40/42 HP"
        : groupCode === "G31_SHD"
        ? "Ecuador 31 SHD 105Ah"
        : groupCode === "G65"
        ? "Ecuador 65 HP 65Ah"
        : "Ecuador HP";
    const priceSnippet =
      isNational && !isPedernales
        ? `La ${codeLabel} sale $${sinUsada.toFixed(2)} c/IVA con envío gratis.`
        : `La ${codeLabel} sale $${conUsada.toFixed(2)} (con usada) o $${sinUsada.toFixed(2)} sin usada c/IVA.`;
    const askTail = state.vehiculo_modelo
      ? `¿Te la separamos para tu ${state.vehiculo_modelo}?`
      : "¿Para qué modelo, año y ciudad la necesitas?";
    rawBubble =
      `Todas nuestras baterías son de lote fresco de fábrica (rotación mensual, cero stock viejo), con garantía escrita y factura SRI. ${priceSnippet} ${askTail}`;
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
  // 5A. Marca de lubricante fuera de inventario (`wa:****1764`: Kendall 20W-50 6L -> aritmética separada galón + cuartos)
  else if (
    Boolean(state.marca_no_manejada) &&
    /\b(kendall|castrol|shell|havoline|pennzoil|gulf)\b/i.test(low)
  ) {
    intentTag = "marca_no_manejada_alternativa";
    const reqBrand = state.marca_no_manejada || "esa marca";
    const visc = state.viscosidad || "20W-50";
    const desiredLiters = Math.max(1, state.litros_totales ?? 4);

    const mobilGal = resolveCatalogUnitSku(params.catalog, { viscosity: visc, unit: "galon", brand: "MOBIL" });
    const mobilLit = resolveCatalogUnitSku(params.catalog, { viscosity: visc, unit: "litro", brand: "MOBIL" });
    const mannolGal = resolveCatalogUnitSku(params.catalog, { viscosity: visc, unit: "galon", brand: "MANNOL" });
    const mannolLit = resolveCatalogUnitSku(params.catalog, { viscosity: visc, unit: "litro", brand: "MANNOL" });

    const primaryGal = mobilGal || mannolGal;
    const primaryLit = mobilGal ? mobilLit : mannolLit;
    const primaryBrand = mobilGal ? "Mobil" : "MANNOL";
    if (primaryGal && primaryLit) {
      const baseL = /5\s*l/i.test(`${primaryGal.name} ${primaryGal.presentation || ""}`) ? 5 : 4;
      const extraQty = Math.max(0, desiredLiters - baseL);
      const galUsd = resolveExactSriCatalogPrice(primaryGal);
      const litUsd = resolveExactSriCatalogPrice(primaryLit);
      const totalBase = Number(((Math.round(galUsd * 100) + Math.round(litUsd * 100) * extraQty) / 100).toFixed(2));
      const priced = priceWithPolicy(totalBase, isNational, isPedernales);
      skusUsed = extraQty > 0 ? [primaryGal.sku, primaryLit.sku] : [primaryGal.sku];
      state.quoted_total_usd = priced.finalUsd;
      state.sku_o_kit = skusUsed.join("+");
      state.litros_totales = baseL + extraQty;
      const breakdown =
        extraQty > 0
          ? `1 galón (${baseL}L) $${galUsd.toFixed(2)} + ${extraQty}L extra ($${litUsd.toFixed(2)} c/u) = $${priced.finalUsd.toFixed(2)} c/IVA`
          : `1 galón (${baseL}L) $${priced.finalUsd.toFixed(2)} c/IVA`;
      const altSnippet =
        mobilGal && mannolGal && mannolLit
          ? (() => {
              const mExtra = Math.max(0, desiredLiters - 5);
              const mGal = resolveExactSriCatalogPrice(mannolGal);
              const mLit = resolveExactSriCatalogPrice(mannolLit);
              const mTot = priceWithPolicy(
                Number(((Math.round(mGal * 100) + Math.round(mLit * 100) * mExtra) / 100).toFixed(2)),
                isNational,
                isPedernales
              ).finalUsd;
              return `; o MANNOL ${visc} (${desiredLiters}L) en $${mTot.toFixed(2)}`;
            })()
          : "";
      const askTxt = isPedernales
        ? "¿Lo prefieres para retiro en Vía al Carmen o domicilio?"
        : state.ciudad_entrega
        ? `¿Te lo separamos para envío a ${state.ciudad_entrega}?`
        : "¿Cuál prefieres y a qué ciudad sería?";
      rawBubble = `No manejamos ${reqBrand}, pero en ${visc} tenemos ${primaryBrand}: ${breakdown}${altSnippet}. ${askTxt}`;
    } else {
      rawBubble = `No manejamos ${reqBrand}, pero tenemos stock original en MANNOL, Mobil, Amalie y Valvoline en ${visc} con factura SRI. ¿Qué marca y ciudad prefieres?`;
    }
  }
  // 5B. Confirmación de compra / dirección / transferencia / total final en sesión activa (Casos #19 y #52 — CERO truncamiento, CERO guía falsa y CERO disparo en preguntas de sucursal!)
  else if (
    state.turn_count > 1 &&
    !isStoreLocationInquiryLocal(normalizedUserText) &&
    (state.quoted_total_usd !== null || state.wants_battery || Boolean(state.vehiculo_modelo)) &&
    (/(emitimos\s+transferencia|hacemos\s+transferencia|pago\s+por\s+transferencia|pasamos\s+retirando|paso\s+retirando|confirmo\s+(?:el\s+)?pedido|procedemos|me\s+la\s+llevo|separam[eo]s|env[ií]amelo|m[aá]ndamelo)/i.test(
      low
    ) ||
      (state.quoted_total_usd !== null &&
        /\b(direcci[oó]n|calle\s+\w+|avenida|barrio\s+\w+|sector\s+\w+|cu[aá]nto\s+ser[ií]a\s+(?:el\s+)?(?:precio|total)|cu[aá]nto\s+es\s+en\s+total)\b/i.test(
          low
        ) &&
        !normalizeViscosity(low))) &&
    !/\b(cotizar|precio\s+de\s+(?:bater[ií]a|aceite|caneca))\b/i.test(low)
  ) {
    intentTag = "cierre_confirmacion_pago_ruc";
    state.awaiting_payment_order = true;
    const totalTxt =
      state.quoted_total_usd !== null && state.quoted_total_usd > 0
        ? ` por un total exacto de $${state.quoted_total_usd.toFixed(2)} c/IVA`
        : "";
    const qtyBatTxt =
      state.wants_battery && (state.battery_qty ?? 1) >= 2
        ? ` (${state.battery_qty} baterías${(state.battery_amp_requested ?? 0) >= 64 ? " 65Ah" : ""})`
        : state.vehiculo_modelo
          ? ` para ${state.vehiculo_modelo}`
          : "";
    const wantsTransferExplicit = /(transferencia|dep[oó]sito|pichincha|cuenta)/i.test(low);
    rawBubble = isPedernales
      ? wantsTransferExplicit
        ? `Resumen de tu pedido${qtyBatTxt}${totalTxt} en Vía al Carmen, Pedernales. Envíame tu RUC o cédula y el comprobante de transferencia a Banco Pichincha Cta. 2216090525 para emitir tu factura electrónica SRI.`
        : `Resumen de tu pedido${qtyBatTxt}${totalTxt} en Pedernales. Confírmame si prefieres entrega a domicilio con pago al recibir o retiro en Vía al Carmen, o envíame RUC/cédula y comprobante a Pichincha Cta. 2216090525.`
      : `Resumen de tu pedido${qtyBatTxt}${totalTxt} con envío gratis incluido. Transfiere a Banco Pichincha Cta. Ahorros 2216090525 de Adrián Mosquera y envíame el comprobante junto con tu cédula o RUC para despachar.`;
  }
  // 5C. Consulta de tiempo de instalación express en local Pedernales (Protocolo Cotizar + Reservar Turno)
  else if (
    (isPedernales || state.wants_battery) &&
    /(en\s+cu[aá]ntos\s+minutos|cu[aá]nto\s+(?:se\s+)?demor|cu[aá]nto\s+tard|volver\s+a\s+trabajar|instalaci[oó]n\s+(?:express|r[aá]pida|en\s+el\s+local)|instalan\s+en\s+el\s+local)/i.test(
      low
    )
  ) {
    intentTag = "instalacion_express_pedernales";
    rawBubble =
      state.quoted_total_usd !== null && state.quoted_total_usd > 0
        ? `Instalamos en 10 a 15 minutos en nuestro local de Vía al Carmen (frente a la gasolinera) con chequeo de alternador gratis ($${state.quoted_total_usd.toFixed(2)} c/IVA). ${LOCAL_COUNTER_RESERVATION_QUESTION}`
        : "Instalamos en 10 a 15 minutos en nuestro local de Vía al Carmen (frente a la gasolinera) con chequeo de alternador gratis. Dime marca, modelo y año de tu vehículo para cotizarte exacto y dejártelo separado en mostrador.";
  }
  // 5D. Solicitud Doble (aceite + revisar/escaneo de batería en el mismo mensaje -> cotiza AMBOS respetando Local vs Nacional!)
  else if (
    /\b(aceite|cambio\s+de\s+aceite|5\s*w\s*-?\s*30|10\s*w\s*-?\s*40|15\s*w\s*-?\s*40|5\s*w\s*-?\s*40|20\s*w\s*-?\s*50|mannol|sint[eé]tico)\b/i.test(
      low
    ) &&
    /\b(revisar\s+(?:la\s+)?bater[ií]a|revisi[oó]n\s+de\s+bater[ií]a|chequear\s+(?:la\s+)?bater[ií]a|chequeo\s+de\s+bater[ií]a|escaneo\s+de\s+bater[ií]a|bater[ií]a|alternador)\b/i.test(
      low
    )
  ) {
    intentTag = "cotizacion_dual_aceite_bateria";
    const rawVehDual = (state.vehiculo_modelo || "").replace(/^tu\s+/i, "").trim();
    const vehDual = rawVehDual ? `tu ${rawVehDual}` : "tu vehículo";
    const isPickupDual = /\b(d[-\s]?max|dimax|dmx|hilux|bt[-\s]?50|ranger|frontier|l200|fortuner|prado|montero)\b/i.test(
      rawVehDual
    );
    const isDieselDual = state.tipo_motor_combustible === "diesel";
    const dualComboSku = isDieselDual ? (state.viscosidad === "5W-40" ? "COMBO-MANNOL-2B" : "COMBO-MANNOL-2A") : "COMBO-MANNOL-1B";
    const dualComboUsd = priceWithPolicy(
      dualComboSku === "COMBO-MANNOL-2B"
        ? c5w40Base
        : dualComboSku === "COMBO-MANNOL-2A"
        ? c15w40KitBase
        : c5w30Base,
      isNational,
      isPedernales
    ).finalUsd;
    const dualComboLabel =
      dualComboSku === "COMBO-MANNOL-2B"
        ? "MANNOL 5W-40 (7L)"
        : dualComboSku === "COMBO-MANNOL-2A"
        ? "MANNOL 15W-40 (7L)"
        : "MANNOL 5W-30 (5L)";
    const dualBatSku = isPickupDual ? "03024-HP-I" : "03042-HP";
    const dualBatRow = skuMap.get(dualBatSku);
    const dualBatBase = dualBatRow?.base_price_no_iva ?? (isPickupDual ? 161.71 : 133.39);
    const dualBatConUsada = Math.round((Math.round(dualBatBase * 100) * 65 * 115) / 10000) / 100;
    const dualBatSinUsada = priceWithPolicy(
      Math.round((Math.round(dualBatBase * 100) * 70 * 115) / 10000) / 100,
      isNational,
      isPedernales
    ).finalUsd;
    const dualAmp = isPickupDual ? "85Ah HP" : "62Ah HP";
    skusUsed = [dualComboSku, dualBatSku];
    state.quoted_total_usd = dualComboUsd;
    rawBubble =
      isNational && !isPedernales
        ? `Para ${vehDual}: combo ${dualComboLabel} + filtro Advance sale $${dualComboUsd.toFixed(2)} c/IVA y la batería Ecuador ${dualAmp} $${dualBatSinUsada.toFixed(2)} c/IVA, ambos con envío gratis nacional (<48h). ¿A qué ciudad te los enviamos?`
        : `Para ${vehDual}: combo ${dualComboLabel} + filtro Advance sale $${dualComboUsd.toFixed(2)} c/IVA, y el chequeo de batería/alternador es gratis en local (Ecuador ${dualAmp} $${dualBatConUsada.toFixed(2)} con usada). ${LOCAL_COUNTER_RESERVATION_QUESTION}`;
  }
  // 5E. Regla V3.7 de Desambiguación Inteligente de 1 Pregunta (Cero Adivinanza en Hilux, D-Max, Sportage, Tucson, BT-50, Frontier, Ranger, L200, Fortuner, Wingle)
  else if (
    (() => {
      if (state.ad_tag && /^(AD-B06|AD-B13|AD-B12|AD-V13-7L)$/i.test(state.ad_tag)) return false;
      if (normalizeViscosity(low) !== null) return false;
      if (state.battery_amp_requested !== null || state.battery_group_code !== null) return false;
      if (state.order_lines.length > 0 || state.wants_caneca) return false;
      // En baterías solo desambiguar cuando no dio ni motor/combustible ni año (preserva cotización directa Grupo 24 HP cuando ya dio año como Hilux 2022)
      if (state.wants_battery && state.vehiculo_anio !== null) return false;
      const dRes = resolveEcuadorFleetVehicle(normalizedUserText, {
        prevVehicleLabel: priorVehicle,
        prevFuel: params.prevState?.tipo_motor_combustible ?? null,
        prevYear: params.prevState?.vehiculo_anio ?? null,
      });
      return dRes.needsDisambiguation && Boolean(dRes.disambiguationFamily);
    })()
  ) {
    const dRes = resolveEcuadorFleetVehicle(normalizedUserText, {
      prevVehicleLabel: priorVehicle,
      prevFuel: params.prevState?.tipo_motor_combustible ?? null,
      prevYear: params.prevState?.vehiculo_anio ?? null,
    });
    const fam = dRes.disambiguationFamily!;
    intentTag = "desambiguacion_1_pregunta_vehiculo";
    if (state.wants_battery) {
      skusUsed = fam.defaultPreviewSkus
        .filter((s) => s.startsWith("030") || s.startsWith("027"))
        .map((s) => resolveInStockSkuLocal(s, params.stockMap))
        .slice(0, 2);
      state.quoted_total_usd = priceWithPolicy(120.88, isNational, isPedernales).finalUsd;
      rawBubble = `${fam.orientativeBatteryNote}. ${fam.singleQuestion}`;
    } else {
      skusUsed = fam.defaultPreviewSkus.filter((s) => s.startsWith("COMBO-")).slice(0, 2);
      const basePreview = skusUsed.includes("COMBO-MANNOL-1B") ? c5w30Base : c15w40KitBase;
      state.quoted_total_usd = priceWithPolicy(basePreview, isNational, isPedernales).finalUsd;
      rawBubble = `${fam.orientativeOilNote}. ${fam.singleQuestion}`;
    }
  }
  // 6. Baterías (cálculo dinámico 100% desde catálogo oficial SRI: Bosch 25%/20%, Ecuador 35%/30% — CERO precios quemados)
  else if (
    state.wants_battery ||
    /^\s*(42|45|55|62|64|65)\s*$/.test(low) ||
    /\b(amper(?:i?[ao]s?|aje))\b/i.test(low)
  ) {
    // Candado duro Baterías de Moto (Caso Agustín Intriago / Tuko 150 / Shineray / Daytona / IGM / mototaxi):
    // PROHIBIDO cotizar baterías de auto (42Ah-105Ah) a motos; buscar solo SKUs de moto en stock o escalar a mostrador.
    const isMotoBatteryContext =
      state.product_domain === "moto_4t" ||
      state.tipo_motor_combustible === "moto_4t" ||
      (!/\bshineray\s*(?:x30|x30l|t30|t32|t50|t52|g01|g03|furgoneta|van|minivan|camion(?:eta|cito)?)\b/i.test(
        `${state.vehiculo_modelo || ""} ${low}`
      ) &&
        /\b(moto|motocicleta|mototaxi|tricimoto|tuko|shineray|daytona|igm|ranger\s*(?:150|200)|125\s*cc|150\s*cc|200\s*cc|250\s*cc|ytx\d|12n\d)\b/i.test(
          `${state.vehiculo_modelo || ""} ${low}`
        ));
    if (isMotoBatteryContext) {
      const motoBatterySkus = params.catalog.filter(
        (r) =>
          !r.retail_hidden &&
          String(r.category || "").toLowerCase() === "baterias" &&
          /\b(moto|motocicleta|ytx|yb\d|12n\d|5\s*ah|7\s*ah|9\s*ah)\b/i.test(`${r.name} ${r.presentation || ""}`)
      );
      if (motoBatterySkus.length > 0) {
        const mb = motoBatterySkus[0];
        const mbUsd = resolveExactSriCatalogPrice(mb);
        intentTag = "cotizacion_bateria_moto";
        skusUsed = [mb.sku];
        state.quoted_total_usd = mbUsd;
        rawBubble = `Para tu moto tenemos ${mb.name} en $${mbUsd.toFixed(2)} c/IVA. ¿Me confirmas el código o medida de tu batería actual para validarla?`;
      } else {
        intentTag = "bateria_moto_escalar_mostrador";
        skusUsed = [];
        state.quoted_total_usd = null;
        state.escalated = true;
        state.sales_close_status = "ESCALATED_UNCONFIRMED";
        const motoLbl = (state.vehiculo_modelo || "tu moto").replace(/^tu\s+/i, "").trim();
        escalationPacket = {
          sessionId: params.sessionId,
          motivo: `Batería de moto (${motoLbl}): confirmar medida de caja/código en mostrador (0 SKUs de moto en catálogo auto)`,
          ciudad: state.ciudad_entrega || "Pedernales",
          vehiculoOFlota: `Moto ${motoLbl}`,
          kitResumen: `Consulta batería de moto (${motoLbl}) — verificar medida de caja en mostrador`,
          skus: [],
          totalCotizadoUsd: null,
          ctwaClidPresent: Boolean(state.ctwa_clid),
          adId: state.ad_id,
          adTag: state.ad_tag,
          salesCloseStatus: "ESCALATED_UNCONFIRMED",
        };
        rawBubble =
          `Para moto no usamos baterías de auto porque la caja y amperaje son distintos. ` +
          `Ya pasé tu consulta al mostrador de Vía al Carmen para confirmar medida y stock; directo mostrador: https://wa.me/593983893231`;
      }
    } else {
    const isEmergencyNow =
      /\b(no\s+prende|no\s+arranca|se\s+apag[oó]|qued[eé]\s+varad[oa]|estoy\s+varad[oa]|varad[oa]|sin\s+bater[ií]a|bater[ií]a\s+muerta)\b/i.test(
        low
      );
    intentTag = isEmergencyNow ? "cotizacion_bateria_emergencia" : "cotizacion_bateria";
    const rawVeh = (state.vehiculo_modelo || "").replace(/^tu\s+/i, "").trim();
    const veh = rawVeh ? `tu ${rawVeh}` : "tu vehículo";
    const vNormBat = rawVeh.toLowerCase();
    const activeBatFitSpec = state.fitment_spec_id
      ? ECUADOR_FLEET_FITMENT_2026.find((s) => s.id === state.fitment_spec_id) || null
      : null;
    const polGuard = evaluateBatteryPolarityGuard(activeBatFitSpec, normalizedUserText);
    const isPickupBat =
      Boolean(activeBatFitSpec && /^(?:24|27)/.test(activeBatFitSpec.batteryGroupBciJis)) ||
      /\b(d[-\s]?max|dimax|dmx|hilux|bt[-\s]?50|ranger|frontier|np300|navara|l200|sportero|amarok|poer|wingle|fortuner|prado|montero(?!\s*i\.?o)|rich\s*[67]|tunland|view\s*cs2|vigus|boarding|hunter|jac\s*t[689]|terralord|maxus|mahindra|trooper|rodeo|terracan|h-?1|starex|h-?100|porter|pregio|k2700|k3000|sunray|hiace|urvan|patrol|pathfinder|sorento|santa\s*fe|carnival)\b/.test(
        vNormBat
      );
    const cargoTruckSpec = detectCargoTruckBatterySpec(low, rawVeh);
    const isCargoTruckN150 = cargoTruckSpec.tier === "heavy_n150";
    const isCargoTruckLight12v24v = cargoTruckSpec.tier === "light_medium_12v_24v";
    const isTruck24vSeries =
      cargoTruckSpec.tier === "heavy_24v" && cargoTruckSpec.explicitVoltage !== "12V";
    const isTruckBat = cargoTruckSpec.isCargoTruck;
    const isCode65Ah =
      !isTruckBat &&
      (state.battery_group_code === "G65" ||
        (state.battery_amp_requested === 65 && state.battery_group_code !== "G24" && state.battery_group_code !== "G66"));
    const isDinL3Vehicle =
      !isTruckBat &&
      !isPickupBat &&
      state.battery_group_code === null &&
      state.battery_amp_requested === null &&
      activeBatFitSpec?.batteryGroupBciJis === "66/DIN-L3";
    const isJisCompactN40Vehicle =
      !isTruckBat &&
      !isPickupBat &&
      state.battery_group_code === null &&
      state.battery_amp_requested === null &&
      (activeBatFitSpec?.batteryGroupBciJis === "NS40" || activeBatFitSpec?.batteryGroupBciJis === "N40");
    const isInvertedGroup42Vehicle =
      !isTruckBat &&
      !isPickupBat &&
      !isDinL3Vehicle &&
      !isJisCompactN40Vehicle &&
      state.battery_group_code === null &&
      (polGuard.explicitInvertedInText || polGuard.polarity === "INVERTIDO");
    const isGroup24Requested =
      !isTruckBat &&
      (isPickupBat ||
        state.battery_group_code === "G24" ||
        (typeof state.battery_amp_requested === "number" &&
          state.battery_amp_requested >= 64 &&
          state.battery_amp_requested <= 75 &&
          state.battery_group_code !== "G66" &&
          !isCode65Ah) ||
        /\bgrupo\s*24\b/i.test(low));
    const isHighAmp100Plus =
      isCargoTruckN150 ||
      state.battery_group_code === "G31_SHD" ||
      state.battery_group_code === "N100" ||
      (typeof state.battery_amp_requested === "number" && state.battery_amp_requested >= 100);
    const isCodeN40 = !isTruckBat && (state.battery_group_code === "N40" || state.battery_group_code === "NS40");
    const isCodeNS60 = !isTruckBat && state.battery_group_code === "NS60";
    const isCode66Ah = !isTruckBat && (state.battery_group_code === "G66" || state.battery_amp_requested === 66);

    const rawEcSku = isCargoTruckN150
      ? "030N150-SHD"
      : isHighAmp100Plus
      ? state.battery_group_code === "N100"
        ? "030N100-SHD-I"
        : "03031-SHD"
      : isCodeN40
      ? state.battery_group_code === "NS40"
        ? "030NS40-HP"
        : "030N40-HP"
      : isCodeNS60
      ? "030N40-HP"
      : isCode65Ah || isCode66Ah
      ? "03065-HP"
      : isDinL3Vehicle
      ? "03066-HP"
      : isTruckBat || state.battery_group_code === "G27"
      ? "03027-HP"
      : isGroup24Requested
      ? "03024-HP-I"
      : isJisCompactN40Vehicle
      ? polGuard.polarity === "INVERTIDO"
        ? "030N40-HP-I"
        : "030N40-HP"
      : isInvertedGroup42Vehicle
      ? "03042-HP-I"
      : "03042-HP";
    const rawBoSku = isCargoTruckN150
      ? "03031-SHD"
      : isHighAmp100Plus
      ? "030N100-SHD-I"
      : isCodeN40
      ? "02742HPIS4"
      : isCodeNS60
      ? "02742HPIS4"
      : isCode65Ah || isCode66Ah
      ? "02724HPS4"
      : isDinL3Vehicle
      ? "0277B6548"
      : isCargoTruckLight12v24v
      ? "03031-SHD"
      : isTruckBat || state.battery_group_code === "G27"
      ? "02727HPS4"
      : isGroup24Requested
      ? polGuard.explicitInvertedInText
        ? "02724HPIS4"
        : "02724HPS4"
      : isJisCompactN40Vehicle
      ? polGuard.polarity === "INVERTIDO"
        ? "027NS40FEIFS4"
        : "027N40FES4"
      : polGuard.explicitRightInText
      ? "42HPS4"
      : "02742HPIS4";
    const ecSku = resolveInStockSkuLocal(rawEcSku, params.stockMap);
    const boSku = resolveInStockSkuLocal(rawBoSku, params.stockMap);
    const fallbackHeavyRow = skuMap.get("03027-HP") || skuMap.get("03031-SHD");
    const ecRow = skuMap.get(ecSku) || (isTruckBat ? fallbackHeavyRow : skuMap.get("03042-HP"));
    const boRow = skuMap.get(boSku) || (isTruckBat ? skuMap.get("03031-SHD") || skuMap.get("02727HPS4") : skuMap.get("02742HPIS4"));

    const calcExactBattery = (row: CatalogPricingRow | undefined, isBosch: boolean) => {
      if (!row) return null;
      const baseNoIva =
        typeof row.base_price_no_iva === "number" && row.base_price_no_iva > 0
          ? row.base_price_no_iva
          : Number(((row.price_with_iva_raw || row.quoted_pvp_iva) / 1.15).toFixed(2));
      const baseCents = Math.round(baseNoIva * 100);
      const dConPct = isBosch ? 25 : 35;
      const dSinPct = isBosch ? 20 : 30;
      const conUsadaBase = Math.round((baseCents * (100 - dConPct) * 115) / 10000) / 100;
      const sinUsadaBase = Math.round((baseCents * (100 - dSinPct) * 115) / 10000) / 100;
      const conUsada = priceWithPolicy(conUsadaBase, isNational, isPedernales).finalUsd;
      const sinUsada = priceWithPolicy(sinUsadaBase, isNational, isPedernales).finalUsd;
      const fallbackAmp = isTruckBat ? "95Ah" : isGroup24Requested ? (isBosch ? "64Ah" : "65Ah") : "55Ah";
      return {
        sku: row.sku,
        slug: row.slug,
        amp: row.presentation || fallbackAmp,
        conUsadaBase,
        sinUsadaBase,
        conUsada,
        sinUsada,
      };
    };

    const ecCalc = calcExactBattery(ecRow, false);
    const boCalc = calcExactBattery(
      boRow,
      boSku !== "030N100-SHD-I" && boSku !== "03031-SHD" && boSku !== "030N150-SHD"
    );
    const qtyBat = Math.max(1, state.battery_qty ?? 1);
    skusUsed = (state.battery_brand === "bosch" ? [boCalc?.sku, ecCalc?.sku] : [ecCalc?.sku, boCalc?.sku]).filter(
      (s): s is string => Boolean(s)
    );
    const batDestLabel = state.ciudad_entrega && !isPedernales ? state.ciudad_entrega : "tu ciudad";
    const batServiceNote =
      isNational && !isPedernales
        ? `con despacho y Envío GRATIS a ${batDestLabel} desde Sucursal Pedernales`
        : "con instalación y chequeo sin costo en Sucursal Pedernales (Vía al Carmen)";

    const unitBaseChosen =
      state.battery_brand === "bosch"
        ? (state.battery_trade_in === false || (isNational && !isPedernales) ? boCalc?.sinUsadaBase : boCalc?.conUsadaBase)
        : (state.battery_trade_in === false || (isNational && !isPedernales) ? ecCalc?.sinUsadaBase : ecCalc?.conUsadaBase);
    state.quoted_total_usd =
      unitBaseChosen !== undefined && unitBaseChosen !== null
        ? priceWithPolicy(Number(((Math.round(unitBaseChosen * 100) * qtyBat) / 100).toFixed(2)), isNational, isPedernales).finalUsd
        : null;
    if (isNational && !isPedernales) {
      state.flete_cotizado = "envio_gratis_incluido";
    }

    const isLocalUrgencyPedernales =
      !isNational &&
      (isEmergencyNow ||
        ((isPedernales || state.ad_tag === "AD-A10" || state.ad_tag === "AD-V13-BAT" || /\bpedernales\b/i.test(low)) &&
          /\burgente\b/i.test(low)));
    if (isLocalUrgencyPedernales && (isPedernales || !state.ciudad_entrega)) {
      urgentLocalPedernales = true;
      intentTag = "cotizacion_bateria_emergencia";
    }
    const asksBatteryFor35 =
      /\bbater[ií]as?\s+(?:de\s+|a\s+)?\$?\s*35\b|\b(?:una|1)\s+de\s+\$?\s*35\b/i.test(low);

    // Equivalencias directas para camiones N150, camiones ligeros/medianos Serie N (12V vs 24V x2) y camiones pesados 24V (`2 x 03031-SHD`)
    if (isCargoTruckN150) {
      const n150Calc = calcExactBattery(skuMap.get("030N150-SHD"), false) || ecCalc;
      const shd31Calc = calcExactBattery(skuMap.get("03031-SHD"), false);
      if (n150Calc) {
        const isExplicit24 = cargoTruckSpec.explicitVoltage === "24V" || (state.battery_qty ?? 1) >= 2;
        const qtyN150 = isExplicit24 ? Math.max(2, state.battery_qty ?? 2) : 1;
        state.battery_qty = qtyN150;
        state.battery_group_code = "G31_SHD";
        skusUsed = shd31Calc ? ["030N150-SHD", "03031-SHD"] : ["030N150-SHD"];
        const useNoTrade = state.battery_trade_in === false || (isNational && !isPedernales);
        const unitP = useNoTrade ? n150Calc.sinUsada : n150Calc.conUsada;
        const unitBase = useNoTrade ? n150Calc.sinUsadaBase : n150Calc.conUsadaBase;
        state.quoted_total_usd = priceWithPolicy(
          Number(((Math.round(unitBase * 100) * qtyN150) / 100).toFixed(2)),
          isNational,
          isPedernales
        ).finalUsd;
        const shd31Bit = shd31Calc
          ? ` (o 31 SHD 105Ah $${(useNoTrade ? shd31Calc.sinUsada : shd31Calc.conUsada).toFixed(2)} c/u)`
          : "";
        const modeTxt = isNational && !isPedernales ? "con envío gratis nacional" : "(con usada en Pedernales)";
        rawBubble = isExplicit24
          ? `Para ${veh} (24V serie) tenemos ${qtyN150} x Ecuador N150 SHD 160Ah en $${state.quoted_total_usd.toFixed(2)} el par c/IVA ($${unitP.toFixed(2)} c/u)${shd31Bit} ${modeTxt}. ¿Para qué ciudad las necesitas?`
          : `Para carga pesada N150 tenemos Ecuador N150 SHD 160Ah en $${unitP.toFixed(2)} c/IVA c/u${shd31Bit} ${modeTxt}. ¿Tu camión trabaja a 12V (1 batería) o 24V (2 en serie) y en qué ciudad estás?`;
      }
    } else if (isCargoTruckLight12v24v || (cargoTruckSpec.tier === "heavy_24v" && cargoTruckSpec.explicitVoltage === "12V")) {
      const ec27Calc = calcExactBattery(skuMap.get("03027-HP"), false) || ecCalc;
      const shd31Calc = calcExactBattery(skuMap.get("03031-SHD"), false) || boCalc;
      const bo27Calc = state.battery_brand === "bosch" ? calcExactBattery(skuMap.get("02727HPS4"), true) : null;
      if (ec27Calc && shd31Calc) {
        state.battery_group_code = "G27";
        skusUsed = bo27Calc ? ["02727HPS4", "03027-HP", "03031-SHD"] : ["03027-HP", "03031-SHD"];
        const useNoTrade = state.battery_trade_in === false || (isNational && !isPedernales);
        const p27 = useNoTrade ? (bo27Calc ? bo27Calc.sinUsada : ec27Calc.sinUsada) : (bo27Calc ? bo27Calc.conUsada : ec27Calc.conUsada);
        const p31 = useNoTrade ? shd31Calc.sinUsada : shd31Calc.conUsada;
        const lbl27 = bo27Calc ? "Bosch S4 27 HP 88Ah" : "Ecuador 27 HP 95Ah";
        state.quoted_total_usd = p27;
        const modeTxt = isNational && !isPedernales ? "con envío gratis" : "(con usada en Pedernales)";
        const voltAsk =
          cargoTruckSpec.explicitVoltage === "12V"
            ? state.ciudad_entrega
              ? `¿Separamos la 27 HP o la 31 SHD 105Ah para ${state.ciudad_entrega}?`
              : "¿Para qué ciudad la necesitas o retiras en Pedernales?"
            : "¿Tu camión usa sistema 12V (1 batería) o 24V (2 baterías en serie)?";
        rawBubble = `Para ${veh} va línea pesada: ${lbl27} $${p27.toFixed(2)} o Ecuador 31 SHD 105Ah $${p31.toFixed(2)} c/IVA c/u ${modeTxt}. ${voltAsk}`;
      }
    } else if (isTruck24vSeries) {
      const shd31 = calcExactBattery(skuMap.get("03031-SHD"), false) || ecCalc;
      if (shd31) {
        const qty24v = (state.battery_qty ?? 1) >= 2 ? (state.battery_qty ?? 2) : 2;
        state.battery_qty = qty24v;
        state.battery_group_code = "G31_SHD";
        skusUsed = ["03031-SHD"];
        const useNoTrade24v = state.battery_trade_in === false || (isNational && !isPedernales);
        const unitBase24v = useNoTrade24v ? shd31.sinUsadaBase : shd31.conUsadaBase;
        const pairBaseConUsd = Number(((Math.round(shd31.conUsadaBase * 100) * qty24v) / 100).toFixed(2));
        const pairBaseSinUsd = Number(((Math.round(shd31.sinUsadaBase * 100) * qty24v) / 100).toFixed(2));
        const totalCon24v = priceWithPolicy(pairBaseConUsd, isNational, isPedernales).finalUsd;
        const totalSin24v = priceWithPolicy(pairBaseSinUsd, isNational, isPedernales).finalUsd;
        const totalChosen24v = priceWithPolicy(
          Number(((Math.round(unitBase24v * 100) * qty24v) / 100).toFixed(2)),
          isNational,
          isPedernales
        ).finalUsd;
        state.quoted_total_usd = totalChosen24v;
        const veh24Lbl = rawVeh ? `Para ${veh} (sistema 24V serie)` : "Para camión pesado 24V en serie";
        const price24Txt =
          isNational && !isPedernales
            ? `$${totalSin24v.toFixed(2)} el par c/IVA ($${(totalSin24v / qty24v).toFixed(2)} c/u) con envío gratis nacional`
            : `$${totalCon24v.toFixed(2)} el par entregando las ${qty24v} usadas ($${shd31.conUsada.toFixed(2)} c/u) o $${totalSin24v.toFixed(2)} sin usadas c/IVA`;
        const ask24 = state.ciudad_entrega
          ? `¿Te separamos el par pareado para ${state.ciudad_entrega}?`
          : "¿Para qué ciudad las necesitas o retiras en Pedernales?";
        rawBubble = `${veh24Lbl} cotizamos ${qty24v} x 03031-SHD (Batería Ecuador 31 SHD 105Ah, 24V serie lotes pareados): ${price24Txt}, factura SRI. ${ask24}`;
      }
    } else if (isHighAmp100Plus && ecCalc) {
      const shd31 = calcExactBattery(skuMap.get("03031-SHD"), false) || ecCalc;
      const n100 = calcExactBattery(skuMap.get("030N100-SHD-I"), false);
      skusUsed = n100 ? ["03031-SHD", "030N100-SHD-I"] : ["03031-SHD"];
      state.quoted_total_usd = isNational && !isPedernales ? shd31.sinUsada : shd31.conUsada;
      const n100Bit = n100
        ? ` y N100 SHD 104Ah en $${(isNational && !isPedernales ? n100.sinUsada : n100.conUsada).toFixed(2)}`
        : "";
      const price31 =
        isNational && !isPedernales
          ? `$${shd31.sinUsada.toFixed(2)} c/IVA con envío gratis nacional`
          : `$${shd31.conUsada.toFixed(2)} (con usada) o $${shd31.sinUsada.toFixed(2)} sin usada c/IVA`;
      const ask31 = state.ciudad_entrega
        ? `¿Te separamos la 31 SHD 105Ah para ${state.ciudad_entrega}?`
        : "¿Para qué ciudad la necesitas o retiras en Pedernales?";
      rawBubble = `Para 100Ah+ / descarga pesada tenemos Batería Ecuador 31 SHD 105Ah en ${price31}${n100Bit}, con factura SRI y garantía escrita. ${ask31}`;
    } else if (isCodeN40 && ecCalc) {
      const codeLbl = state.battery_group_code === "NS40" ? "NS40 HP 45Ah" : "N40 HP 50Ah";
      const priceN40 =
        isNational && !isPedernales
          ? `$${ecCalc.sinUsada.toFixed(2)} c/IVA con envío gratis`
          : `$${ecCalc.conUsada.toFixed(2)} (con usada) o $${ecCalc.sinUsada.toFixed(2)} sin usada c/IVA`;
      const askN40 = state.ciudad_entrega
        ? `¿Confirmamos polaridad (borne derecho/izquierdo) para ${state.ciudad_entrega}?`
        : "¿Nos confirmas ciudad y si el borne positivo va a la derecha o izquierda?";
      rawBubble = `Sí tenemos Batería Ecuador ${codeLbl} (lote fresco + garantía escrita): ${priceN40}. ${askN40}`;
    } else if (isCodeNS60 && ecCalc && boCalc) {
      const ec42 = calcExactBattery(skuMap.get("03042-HP"), false);
      skusUsed = ["030N40-HP", "03042-HP", "02742HPIS4"];
      const pN40 = isNational && !isPedernales ? ecCalc.sinUsada : ecCalc.conUsada;
      const p42 = ec42 ? (isNational && !isPedernales ? ec42.sinUsada : ec42.conUsada) : pN40;
      const modeLbl = isNational && !isPedernales ? "con envío gratis" : "(con usada en Pedernales)";
      rawBubble = `Para equivalente NS60 tenemos Ecuador N40 HP 50Ah en $${pN40.toFixed(2)} y 42 HP 62Ah en $${p42.toFixed(2)} c/IVA ${modeLbl}. ¿Nos confirmas tu ciudad y polaridad (borne derecho/izquierdo)?`;
    } else if (isCode65Ah && qtyBat === 1 && !isLocalUrgencyPedernales && ecCalc && boCalc) {
      skusUsed = state.battery_brand === "bosch" ? ["02724HPS4", "03065-HP"] : ["03065-HP", "02724HPS4"];
      const p65 = isNational && !isPedernales ? ecCalc.sinUsada : ecCalc.conUsada;
      const p65Sin = ecCalc.sinUsada;
      const pBo = isNational && !isPedernales ? boCalc.sinUsada : boCalc.conUsada;
      state.quoted_total_usd = state.battery_brand === "bosch" ? pBo : p65;
      const price65Txt =
        isNational && !isPedernales
          ? `Ecuador 65 HP 65Ah en $${p65Sin.toFixed(2)} y Bosch S4 64Ah en $${pBo.toFixed(2)} c/IVA con envío gratis nacional`
          : `Ecuador 65 HP 65Ah en $${p65.toFixed(2)} (con usada; $${p65Sin.toFixed(2)} sin usada) y Bosch S4 64Ah en $${pBo.toFixed(2)} c/IVA en Pedernales`;
      const ask65 = state.ciudad_entrega
        ? `¿Confirmamos polaridad (borne derecho/izquierdo) para ${state.ciudad_entrega}?`
        : "¿Para qué ciudad la necesitas y qué polaridad (borne derecho/izquierdo) lleva tu vehículo?";
      rawBubble = `Sí tenemos en 65Ah (lote fresco + factura SRI): ${price65Txt}. ${ask65}`;
    } else if (isCode66Ah && ecCalc && boCalc) {
      const ec66 = calcExactBattery(skuMap.get("03066-HP"), false);
      skusUsed = ec66 ? ["03065-HP", "03066-HP", "02724HPS4"] : ["03065-HP", "02724HPS4"];
      const p65 = isNational && !isPedernales ? ecCalc.sinUsada : ecCalc.conUsada;
      const pBo = isNational && !isPedernales ? boCalc.sinUsada : boCalc.conUsada;
      const p84Bit = ec66
        ? ` (o Ecuador 66 HP 84Ah en $${(isNational && !isPedernales ? ec66.sinUsada : ec66.conUsada).toFixed(2)})`
        : "";
      const modeLbl = isNational && !isPedernales ? "con envío gratis" : "(con usada en Pedernales)";
      const ask66 = state.ciudad_entrega
        ? `¿Confirmamos polaridad (borne derecho/izquierdo) para ${state.ciudad_entrega}?`
        : "¿En qué ciudad estás y el borne positivo va a la derecha o izquierda?";
      rawBubble = `Para reemplazo de tu 66Ah tenemos equivalente directa Ecuador 65 HP 65Ah en $${p65.toFixed(2)} y Bosch S4 64Ah en $${pBo.toFixed(2)}${p84Bit} c/IVA ${modeLbl}. ${ask66}`;
    } else if (asksBatteryFor35 && ecCalc && boCalc) {
      rawBubble = isNational && !isPedernales
        ? `Batería Ecuador ${ecCalc.amp} $${ecCalc.sinUsada.toFixed(2)} o Bosch S4 ${boCalc.amp} $${boCalc.sinUsada.toFixed(2)} c/IVA ${batServiceNote} ($35 es el mínimo para envío gratis en otros repuestos). ¿Para qué modelo y año la buscas?`
        : `Batería Ecuador ${ecCalc.amp} $${ecCalc.conUsada.toFixed(2)} o Bosch S4 ${boCalc.amp} $${boCalc.conUsada.toFixed(2)} c/IVA (entregando tu usada; $35 es el mínimo de envío gratis, no el precio de una batería). ¿Para qué modelo y año la buscas?`;
    } else if (qtyBat >= 2 && ecCalc && boCalc) {
      const useBosch = state.battery_brand === "bosch";
      const chosen = useBosch ? boCalc : ecCalc;
      const useNoTrade = state.battery_trade_in === false || (isNational && !isPedernales);
      const unitBaseUsd = useNoTrade ? chosen.sinUsadaBase : chosen.conUsadaBase;
      const baseTotalUsd = Number(((Math.round(unitBaseUsd * 100) * qtyBat) / 100).toFixed(2));
      const totalUsd = priceWithPolicy(baseTotalUsd, isNational, isPedernales).finalUsd;
      const unitEffUsd = Number((totalUsd / qtyBat).toFixed(2));
      const brandLbl = useBosch ? `Bosch S4 ${chosen.amp}` : `Ecuador ${chosen.amp}`;
      const descLbl = useNoTrade
        ? "sin entregar batería usada"
        : "precio entregando tu batería usada en parte de pago";
      state.quoted_total_usd = totalUsd;
      state.awaiting_payment_order = true;
      rawBubble =
        `Para tu flota: ${qtyBat} baterías ${brandLbl} (${descLbl}) salen $${totalUsd.toFixed(2)} c/IVA ` +
        `($${unitEffUsd.toFixed(2)} c/u) con factura SRI y ${batServiceNote}. ` +
        `¿Confirmamos para enviarte datos y facturar?`;
    } else if (isLocalUrgencyPedernales && ecCalc && boCalc) {
      if (rawVeh) {
        rawBubble =
          `Para ${veh}: Batería Ecuador ${ecCalc.amp} $${ecCalc.conUsada.toFixed(2)} o Bosch S4 ${boCalc.amp} $${boCalc.conUsada.toFixed(2)} c/IVA (entregando tu usada); ` +
          `atención a domicilio en Sucursal Pedernales con chequeo de carga sin costo y pago al recibir. ¿Me envías tu pin GPS por WhatsApp?`;
      } else {
        rawBubble =
          `Batería Ecuador ${ecCalc.amp} $${ecCalc.conUsada.toFixed(2)} o Bosch S4 ${boCalc.amp} $${boCalc.conUsada.toFixed(2)} c/IVA (entregando tu usada); ` +
          `atención a domicilio en Sucursal Pedernales con pago al recibir. ¿Me envías tu pin GPS y modelo de vehículo?`;
      }
    } else if (state.battery_brand === "bosch" && boCalc) {
      rawBubble = isNational && !isPedernales
        ? `Para ${veh}, la Bosch S4 ${boCalc.amp} sale $${boCalc.sinUsada.toFixed(2)} c/IVA ${batServiceNote}. ¿Confirmamos tu año exacto y ciudad para despachar?`
        : `Para ${veh}, la Bosch S4 ${boCalc.amp} sale $${boCalc.conUsada.toFixed(2)} (entregando tu usada) o $${boCalc.sinUsada.toFixed(2)} sin usada c/IVA, ${batServiceNote}. ¿Retiras en local o domicilio?`;
    } else if (state.battery_brand === "ecuador" && state.battery_trade_in === true && ecCalc && !isNational) {
      rawBubble =
        `Para ${veh}, la Batería Ecuador ${ecCalc.amp} sale exactamente $${ecCalc.conUsada.toFixed(2)} c/IVA (entregando tu usada), ${batServiceNote}. ¿Me envías tu ubicación o pasas por Vía al Carmen?`;
    } else if (/\b(amper(?:i?[ao]s?|aje))\b/i.test(low) && !rawVeh && !isGroup24Requested && ecCalc) {
      const p42Ec = priceWithPolicy(ecCalc.conUsadaBase, isNational, isPedernales).finalUsd;
      const p42Bo = priceWithPolicy(112.34, isNational, isPedernales).finalUsd;
      const p24Ec = priceWithPolicy(120.88, isNational, isPedernales).finalUsd;
      const p24Bo = priceWithPolicy(136.03, isNational, isPedernales).finalUsd;
      rawBubble =
        `En stock c/IVA (${isNational && !isPedernales ? batServiceNote : "con usada en Pedernales"}): auto Ecuador 62Ah HP $${p42Ec.toFixed(2)} / Bosch S4 55Ah $${p42Bo.toFixed(2)}, 4x4 Ecuador 85Ah HP $${p24Ec.toFixed(2)} / Bosch S4 64Ah $${p24Bo.toFixed(2)}. ¿Para qué modelo y año la buscas?`;
    } else if (ecCalc && boCalc) {
      const polBadge =
        isInvertedGroup42Vehicle && (polGuard.explicitInvertedInText || /\baveo\b/i.test(rawVeh))
          ? " (bornes invertidos 42 HP-I)"
          : "";
      const leadVeh = rawVeh ? `Para ${veh}${polBadge}: ` : "";
      const trailQ = rawVeh ? "¿Cuál prefieres?" : "¿Para qué modelo y año la buscas?";
      rawBubble = isNational && !isPedernales
        ? `${leadVeh}Batería Ecuador ${ecCalc.amp} en $${ecCalc.sinUsada.toFixed(2)} y Bosch S4 ${boCalc.amp} en $${boCalc.sinUsada.toFixed(2)} c/IVA ${batServiceNote}. ${trailQ}`
        : `${leadVeh}Batería Ecuador ${ecCalc.amp} en $${ecCalc.conUsada.toFixed(2)} (con usada; $${ecCalc.sinUsada.toFixed(2)} sin usada) y Bosch S4 ${boCalc.amp} en $${boCalc.conUsada.toFixed(2)} ($${boCalc.sinUsada.toFixed(2)} sin usada) c/IVA, ${batServiceNote}. ${trailQ}`;
    } else {
      const pEcMin = priceWithPolicy(99.71, isNational, isPedernales).finalUsd;
      const pBoMin = priceWithPolicy(112.34, isNational, isPedernales).finalUsd;
      rawBubble =
        `Baterías Ecuador HP desde $${pEcMin.toFixed(2)} y Bosch S4 HP desde $${pBoMin.toFixed(2)} c/IVA, ${batServiceNote}. ¿Para qué modelo y año la buscas?`;
    }
    if (isTruckBat) {
      skusUsed = skusUsed.filter((s) => !isCompactCarBatterySkuBlockedForTruck(s));
      if (skusUsed.length === 0) {
        skusUsed = isCargoTruckN150 ? ["030N150-SHD", "03031-SHD"] : ["03031-SHD", "03027-HP"];
      }
    }
    }
  }
  // 6B. Pedidos mixtos generales (canecas + cuartos/litros/galones resueltos dinámicamente sobre 426 SKUs)
  else if (state.order_lines.length > 0) {
    intentTag = "cotizacion_mixed_order";
    const baseCents = state.order_lines.reduce(
      (acc, l) => acc + Math.round(l.unitPriceUsd * 100) * l.qty,
      0
    );
    const baseUsd = Number((baseCents / 100).toFixed(2));
    const priced = priceWithPolicy(baseUsd, isNational, isPedernales);
    skusUsed = state.order_lines.map((l) => l.sku);
    state.quoted_total_usd = priced.finalUsd;
    state.sku_o_kit = skusUsed.join("+");
    state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "bajo_umbral_35";

    const parts = state.order_lines.map((l) => {
      const unitLbl = l.unit === "caneca" ? "can." : l.unit === "galon" ? "gal." : "qt/L";
      return `${l.qty}×${l.viscosity || l.sku} (${unitLbl})`;
    });
    const desc = parts.join(" + ");
    const hasBulkCaneca = state.order_lines.some((l) => l.unit === "caneca");

    const asksWhereStore = /\b(de\s+(?:qu[eé]|k)\s+parte\s+me\s+escribe|de\s+d[oó]nde\s+me\s+escribe|d[oó]nde\s+quedan)\b/i.test(low);
    const storePrefix = asksWhereStore ? "Te escribimos desde LíderPro Pedernales (Vía al Carmen). " : "";
    if (state.ciudad_entrega) {
      if (hasBulkCaneca) {
        state.escalated = true;
        state.sales_close_status = "ESCALATED_UNCONFIRMED";
        escalationPacket = {
          sessionId: params.sessionId,
          motivo: "Pedido mixto mayorista listo para despacho",
          ciudad: state.ciudad_entrega,
          vehiculoOFlota: state.vehiculo_modelo || "Taller / Flota",
          kitResumen: `${desc} — $${priced.finalUsd.toFixed(2)} c/IVA`,
          skus: skusUsed,
          totalCotizadoUsd: priced.finalUsd,
          ctwaClidPresent: Boolean(state.ctwa_clid),
          adId: state.ad_id,
          adTag: state.ad_tag,
          salesCloseStatus: "ESCALATED_UNCONFIRMED",
        };
      }
      const shipTxt = priced.freeShipping
        ? isPedernales
          ? "con entrega local gratis en Pedernales"
          : `con envío gratis a ${state.ciudad_entrega} (<48h)`
        : `para ${state.ciudad_entrega} (envío gratis en compras desde $35)`;
      rawBubble =
        `${storePrefix}Listo: ${desc} salen $${priced.finalUsd.toFixed(2)} c/IVA ${shipTxt} y factura SRI. ` +
        `¿Me pasas nombre o RUC y dirección para coordinarlo?`;
    } else {
      const shipTxt = priced.freeShipping
        ? shipNote
        : "en bodega (envío gratis en compras desde $35)";
      rawBubble =
        `${storePrefix}Tu pedido de ${desc} sale $${priced.finalUsd.toFixed(2)} c/IVA ${shipTxt}. ` +
        `¿A qué ciudad te lo enviamos?`;
    }
  }
  // 6E. Refrigerantes orgánicos MANNOL AF12+ / G12+ / G11 (Caso #19 y AD-A01 — stock real 426 SKUs)
  else if (state.product_domain === "refrigerante") {
    intentTag = "cotizacion_refrigerante";
    const cool = resolveCatalogCoolantSkus(params.catalog, state.coolant_spec ?? "af12_g12");
    const afGal = getSkuPrice(skuMap, "012MN4012-5", 23.45);
    const afLit = getSkuPrice(skuMap, "012MN4012-1", 5.5);
    const g11Gal = getSkuPrice(skuMap, "012MN4011-5", 21.25);
    const g11Lit = getSkuPrice(skuMap, "012MN4011-1", 5.05);
    const chosenGalUsd = resolveExactSriCatalogPrice(cool.galonRow ?? undefined) || afGal;
    const asksStore = /\b(fotos?\s+del\s+local|d[oó]nde\s+quedan|v[ií]a\s+al\s+carmen)\b/i.test(low);
    const storeNote = asksStore ? " Estamos en Vía al Carmen, Pedernales." : "";
    skusUsed = [
      cool.galonRow?.sku || "012MN4012-5",
      cool.litroRow?.sku || "012MN4012-1",
      "012MN4016-5",
      "012MN4011-5",
    ];
    state.quoted_total_usd = chosenGalUsd;
    state.sku_o_kit = cool.galonRow?.sku || "012MN4012-5";
    rawBubble =
      `En stock MANNOL: AF12+/G12+ (Rojo/Naranja 5 años) a $${afLit.toFixed(2)} (1L) o $${afGal.toFixed(2)} (garrafa 5L), ` +
      `y G11 (Azul/Verde 3 años) a $${g11Lit.toFixed(2)} (1L) o $${g11Gal.toFixed(2)} (5L) c/IVA (envío gratis en compras desde $35).${storeNote} ` +
      `¿Qué color y cantidad necesitas?`;
  }
  // 6C. Transmisión automática ATF / CVT (resuelto sobre 426 SKUs)
  else if (state.product_domain === "atf_cvt") {
    intentTag = "cotizacion_atf_cvt";
    const row = resolveCatalogAtfSku(params.catalog, state.atf_spec, state.marca_solicitada);
    if (row) {
      const qty = Math.max(1, state.litros_totales ?? 1);
      const unitUsd = resolveExactSriCatalogPrice(row);
      const baseUsd = Number(((Math.round(unitUsd * 100) * qty) / 100).toFixed(2));
      const priced = priceWithPolicy(baseUsd, isNational, isPedernales);
      skusUsed = [row.sku];
      state.quoted_total_usd = priced.finalUsd;
      state.sku_o_kit = row.sku;
      state.litros_totales = qty;
      state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "bajo_umbral_35";
      const cityTxt = state.ciudad_entrega
        ? priced.freeShipping
          ? `con envío gratis a ${state.ciudad_entrega} (<48h)`
          : `para ${state.ciudad_entrega} (desde $35 el envío es gratis)`
        : priced.freeShipping
          ? shipNote
          : "(desde $35 envío gratis nacional)";
      const qtyTxt = qty > 1 ? `${qty}L salen $${priced.finalUsd.toFixed(2)} c/IVA ($${unitUsd.toFixed(2)}/L)` : `sale $${priced.finalUsd.toFixed(2)} c/IVA el litro`;
      const askTxt = state.ciudad_entrega
        ? "¿Te lo dejamos separado con tus datos?"
        : "¿Cuántos litros necesitas y a qué ciudad?";
      rawBubble = `En transmisión automática tenemos ${row.name}: ${qtyTxt} ${cityTxt}. ${askTxt}`;
    } else {
      const pD3 = resolveExactSriCatalogPrice(resolveCatalogAtfSku(params.catalog, "dexron_iii", "MANNOL") ?? undefined);
      const pD6 = resolveExactSriCatalogPrice(resolveCatalogAtfSku(params.catalog, "dexron_vi", "MANNOL") ?? undefined);
      const pUlv = resolveExactSriCatalogPrice(resolveCatalogAtfSku(params.catalog, "ulv", "MANNOL") ?? undefined);
      const pCvt = resolveExactSriCatalogPrice(resolveCatalogAtfSku(params.catalog, "cvt", "MANNOL") ?? undefined);
      rawBubble =
        `Manejamos MANNOL ATF Dexron III ($${(pD3 || 11.75).toFixed(2)}/L), Dexron VI ($${(pD6 || 16.05).toFixed(2)}/L), ULV ($${(pUlv || 15.3).toFixed(2)}/L) y CVT Nissan ($${(pCvt || 23.8).toFixed(2)}/L). ` +
        "¿Cuál especificación pide tu caja y cuántos litros necesitas?";
    }
  }
  // 6D. Motos 4T (aceites JASO MA/MA2 4-Takt exclusivamente — jamás aceite de auto/diésel)
  else if (state.product_domain === "moto_4t") {
    intentTag = "cotizacion_moto_4t";
    const row = resolveCatalogMoto4tSku(params.catalog, state.viscosidad, state.marca_solicitada);
    if (row) {
      const qty = Math.max(1, state.litros_totales ?? 1);
      const unitUsd = resolveExactSriCatalogPrice(row);
      const baseUsd = Number(((Math.round(unitUsd * 100) * qty) / 100).toFixed(2));
      const priced = priceWithPolicy(baseUsd, isNational, isPedernales);
      skusUsed = [row.sku];
      state.quoted_total_usd = priced.finalUsd;
      state.sku_o_kit = row.sku;
      state.litros_totales = qty;
      state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "bajo_umbral_35";
      const cityTxt = state.ciudad_entrega
        ? priced.freeShipping
          ? `con envío gratis a ${state.ciudad_entrega} (<48h)`
          : `para ${state.ciudad_entrega} (sumando hasta $35 llevas envío gratis)`
        : priced.freeShipping
          ? shipNote
          : "(desde $35 envío gratis a todo Ecuador)";
      const qtyTxt = qty > 1 ? `${qty}L salen $${priced.finalUsd.toFixed(2)} c/IVA ($${unitUsd.toFixed(2)}/L)` : `sale $${priced.finalUsd.toFixed(2)} c/IVA el litro`;
      const askTxt = state.ciudad_entrega
        ? "¿Confirmamos esa cantidad para despacho?"
        : "¿Cuántos litros necesitas y a qué ciudad?";
      rawBubble = `Para moto 4T (embrague húmedo JASO MA/MA2) tenemos ${row.name}: ${qtyTxt} ${cityTxt}. ${askTxt}`;
    } else {
      const pMn4t = resolveExactSriCatalogPrice(resolveCatalogMoto4tSku(params.catalog, "10W-40", "MANNOL") ?? undefined);
      const pMotul = resolveExactSriCatalogPrice(resolveCatalogMoto4tSku(params.catalog, "10W-40", "MOTUL") ?? undefined);
      const pAroil = resolveExactSriCatalogPrice(resolveCatalogMoto4tSku(params.catalog, "20W-50", "AROIL") ?? undefined);
      rawBubble =
        `Para moto 4T tenemos MANNOL 4-Takt 10W-40 ($${(pMn4t || 14.35).toFixed(2)}/L), MOTUL Moto 5000 10W-40 ($${(pMotul || 7.99).toFixed(2)}/L) y AROIL 4T 20W-50 ($${(pAroil || 4.8).toFixed(2)}/L). ¿Cuál prefieres?`;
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
  // 9. Regla «Precio Base Primero, 1 Sola Pregunta Después» en Ice-Breakers CTWA y consultas de "Precio" Turno 1
  else if (
    state.turn_count === 1 &&
    state.ad_tag &&
    ["AD-B14", "AD-B10", "AD-B12", "AD-B06", "AD-B13", "AD-V13-BAT", "AD-V13-4X4", "AD-V13-5W30", "AD-V13-7L", "AD-A10", "AD-A16", "AD-A01"].includes(state.ad_tag) &&
    !state.vehiculo_modelo
  ) {
    intentTag = `ad_hook_${state.ad_tag.toLowerCase()}`;
    if (state.ad_tag === "AD-B14") {
      const shd31Row = skuMap.get("03031-SHD");
      const shd31Base = shd31Row ? Math.round((Math.round((shd31Row.base_price_no_iva || shd31Row.quoted_pvp_iva / 1.15) * 100) * 70 * 115) / 10000) / 100 : 168.25;
      const shd31Nat = priceWithPolicy(shd31Base, true, false).finalUsd;
      skusUsed = ["03031-SHD"];
      state.quoted_total_usd = shd31Nat;
      rawBubble =
        `Batería Ecuador 31 SHD 105Ah sale $${shd31Nat.toFixed(2)} c/IVA con ENVÍO GRATIS a todo Ecuador (<48h) y factura SRI (también tenemos línea HP en 50Ah, 62Ah, 65Ah y 85Ah). ¿Para qué marca, modelo, año y ciudad la buscas?`;
    } else if (state.ad_tag === "AD-B10") {
      const ec27Row = skuMap.get("03027-HP");
      const bo27Row = skuMap.get("02727HPS4");
      const ec27Base = ec27Row ? Math.round((Math.round((ec27Row.base_price_no_iva || ec27Row.quoted_pvp_iva / 1.15) * 100) * 70 * 115) / 10000) / 100 : 146.97;
      const bo27Base = bo27Row ? Math.round((Math.round((bo27Row.base_price_no_iva || bo27Row.quoted_pvp_iva / 1.15) * 100) * 80 * 115) / 10000) / 100 : 163.26;
      const ec27Nat = priceWithPolicy(ec27Base, true, true).finalUsd;
      const bo27Nat = priceWithPolicy(bo27Base, true, true).finalUsd;
      skusUsed = ["03027-HP", "02727HPS4"];
      state.quoted_total_usd = ec27Nat;
      rawBubble =
        `Baterías Grupo 27 HP para camionetas con ENVÍO GRATIS a todo Ecuador: Ecuador 27 HP 95Ah $${ec27Nat.toFixed(2)} y Bosch S4 27 HP 88Ah $${bo27Nat.toFixed(2)} c/IVA (también tenemos Grupo 42 HP, 24 HP y 31 SHD para camiones). ¿Para qué marca, modelo, año y ciudad la necesitas?`;
    } else if (state.ad_tag === "AD-V13-BAT" || state.ad_tag === "AD-A10") {
      const ec42Row = skuMap.get("03042-HP");
      const bo42Row = skuMap.get("02742HPIS4");
      const ec42Con = ec42Row ? Math.round((Math.round((ec42Row.base_price_no_iva || ec42Row.quoted_pvp_iva / 1.15) * 100) * 65 * 115) / 10000) / 100 : 99.71;
      const bo42Con = bo42Row ? Math.round((Math.round((bo42Row.base_price_no_iva || bo42Row.quoted_pvp_iva / 1.15) * 100) * 75 * 115) / 10000) / 100 : 112.33;
      skusUsed = ["03042-HP", "02742HPIS4"];
      state.quoted_total_usd = ec42Con;
      rawBubble =
        `Batería Ecuador 42 HP 62Ah $${ec42Con.toFixed(2)} y Bosch 42 HP S4 55Ah $${bo42Con.toFixed(2)} c/IVA (precio entregando tu batería usada en parte de pago); ` +
        `instalación y chequeo de carga sin costo en nuestro local de Vía al Carmen (Pedernales). ¿Para qué marca, modelo y año la buscas?`;
    } else if (state.ad_tag === "AD-V13-4X4") {
      const ec24Row = skuMap.get("03024-HP-I");
      const bo24Row = skuMap.get("02724HPS4");
      const ec24Con = ec24Row ? Math.round((Math.round((ec24Row.base_price_no_iva || ec24Row.quoted_pvp_iva / 1.15) * 100) * 65 * 115) / 10000) / 100 : 120.88;
      const bo24Con = bo24Row ? Math.round((Math.round((bo24Row.base_price_no_iva || bo24Row.quoted_pvp_iva / 1.15) * 100) * 75 * 115) / 10000) / 100 : 136.02;
      skusUsed = ["03024-HP-I", "02724HPS4"];
      state.quoted_total_usd = ec24Con;
      rawBubble =
        `Grupo 24 HP 4x4: Batería Ecuador 24 HP 85Ah $${ec24Con.toFixed(2)} y Bosch 24 HP S4 64Ah $${bo24Con.toFixed(2)} c/IVA (precio entregando tu batería usada en parte de pago); ` +
        `instalación y chequeo de carga sin costo en Vía al Carmen (Pedernales). ¿Para qué marca, modelo y año la buscas?`;
    } else if (state.ad_tag === "AD-V13-5W30" || state.ad_tag === "AD-A16") {
      skusUsed = ["COMBO-MANNOL-1B"];
      state.quoted_total_usd = c5w30Base;
      rawBubble =
        `Combo Alemán MANNOL 5W-30 (garrafa 5L) + Filtro Advance + Cockpit Care sale $${c5w30Base.toFixed(2)} c/IVA ` +
        `en Pedernales (envío local gratis en compras desde $35). ¿Para qué modelo y año lo buscas?`;
    } else if (state.ad_tag === "AD-A01") {
      const afGal = getSkuPrice(skuMap, "012MN4012-5", 23.45);
      const afLit = getSkuPrice(skuMap, "012MN4012-1", 5.5);
      skusUsed = ["012MN4012-5", "012MN4011-5"];
      state.quoted_total_usd = afGal;
      rawBubble =
        `Refrigerantes MANNOL AF12+/G12+ desde $${afLit.toFixed(2)} (1L) y $${afGal.toFixed(2)} (garrafa 5L) c/IVA ` +
        `(envío local gratis en compras desde $35). ¿Para qué modelo y año lo buscas?`;
    } else if (state.ad_tag === "AD-V13-7L") {
      skusUsed = ["COMBO-MANNOL-2A", "COMBO-MANNOL-2B"];
      state.quoted_total_usd = c15w40KitBase;
      rawBubble =
        `Kit Exacto 7L Turbo Diésel + Filtro Advance + Regalo sale $${c15w40KitBase.toFixed(2)} (15W-40) ` +
        `o $${c5w40Base.toFixed(2)} (5W-40 sintético) c/IVA en Pedernales (envío local gratis en compras desde $35). ¿Para qué modelo y año lo buscas?`;
    } else if (state.ad_tag === "AD-B12") {
      const p15 = priceWithPolicy(c15Base, true, false).finalUsd;
      const p10 = priceWithPolicy(c10Base, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-3A", "COMBO-MANNOL-3B"];
      state.quoted_total_usd = p15;
      rawBubble =
        `Canecas 20L MANNOL con filtro pesado salen desde $${p15.toFixed(0)} (15W-40) y $${p10.toFixed(2)} (10W-40) c/IVA ` +
        `(envío gratis en compras desde $35 a todo Ecuador). ¿Cuántas necesitas y a qué ciudad van?`;
    } else if (state.ad_tag === "AD-B06") {
      const p540 = priceWithPolicy(c5w40Base, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-2B"];
      state.quoted_total_usd = p540;
      rawBubble =
        `Kit MANNOL 5W-40 Turbo Diésel (7L) + filtro Advance + regalo sale $${p540.toFixed(2)} c/IVA ` +
        `(envío gratis en compras desde $35 en <48h). ¿Para qué modelo y año lo buscas?`;
    } else {
      const p7l = priceWithPolicy(c15w40KitBase, true, false).finalUsd;
      skusUsed = ["COMBO-MANNOL-2A"];
      state.quoted_total_usd = p7l;
      rawBubble =
        `Kit 4x4 MANNOL 15W-40 (7L) + filtro Advance + regalo sale $${p7l.toFixed(2)} c/IVA ` +
        `(envío gratis en compras desde $35 a todo Ecuador). ¿Para qué modelo y año lo buscas?`;
    }
  }
  // 9B. Consulta directa de "Precio" / "Info" sin vehículo aún -> Precio Base Primero + 1 Sola Pregunta Después
  else if (
    !state.vehiculo_modelo &&
    !state.viscosidad &&
    !state.wants_battery &&
    /\b(precio|precios|peecio|cu[aá]nto\s+(?:cuesta|vale|sale)|valores|info(?:rmaci[oó]n)?|cotizar)\b/i.test(low)
  ) {
    intentTag = "consulta_precio_base_primero";
    const ec42RowBase = skuMap.get("03042-HP");
    const ec42ConBase = ec42RowBase ? Math.round((Math.round((ec42RowBase.base_price_no_iva || ec42RowBase.quoted_pvp_iva / 1.15) * 100) * 65 * 115) / 10000) / 100 : 99.71;
    skusUsed = ["COMBO-MANNOL-1B", "03042-HP"];
    state.quoted_total_usd = c5w30Base;
    rawBubble =
      `Combos MANNOL + filtro desde $${c20w50Base.toFixed(2)} (5L) / $${c5w30Base.toFixed(2)} (5W-30 5L) y Baterías HP desde $${ec42ConBase.toFixed(2)} (62Ah con usada) c/IVA ` +
      `(envío local gratis en compras desde $35). ¿Para qué marca, modelo y año lo buscas?`;
  }
  // 10. Cotización determinista por vehículo / viscosidad / caneca con memoria anti-repetición
  else if (state.vehiculo_modelo || state.viscosidad || state.wants_caneca || state.tipo_motor_combustible === "hibrido") {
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
      const activeOilFitSpec = state.fitment_spec_id
        ? ECUADOR_FLEET_FITMENT_2026.find((s) => s.id === state.fitment_spec_id) || null
        : null;
      const wetBeltGuard = evaluateWetBeltStrict5w30Guard(
        activeOilFitSpec,
        state.viscosidad || normalizeViscosity(low)
      );
      // Compatibilidad estricta gasolina / híbrido vs Pickups/SUV Diésel (`D-Max`, `Hilux`, `BT-50`, `Amarok`, `H-1`, `Montero Diesel` + Olas 2/3)
      // PROHIBIDO recomendar `5W-30 5L` de gasolina a pickups/SUV diésel -> mapear siempre a Kit Diésel 7L (15W-40 / 10W-40 / 5W-40)!
      const isPickupOrSuvDiesel =
        state.tipo_motor_combustible === "diesel" &&
        (Boolean(activeOilFitSpec && activeOilFitSpec.crankcaseLiters >= 5.3) ||
          Boolean(
            state.vehiculo_modelo &&
              /\b(d[-\s]?max|dimax|dmx|hilux|bt[-\s]?50|amarok|h[-\s]?1|starex|staria|porter|h-?100|pregio|k2700|k3000|sunray|hiace|urvan|montero|ranger|frontier|np300|navara|l\s*200|sportero|fortuner|prado|wingle|rich\s*[67]|tunland|view\s*cs2|vigus|boarding|hunter|jac\s*t[689]|terralord|maxus|mahindra|trailblazer|sorento|santa\s*fe|terracan|patrol|master)\b/i.test(
                state.vehiculo_modelo
              )
          ));
      const userExplicitlyAsked5w30Tdi = /\b5\s*w\s*-?\s*30\b.*\btdi\b|\btdi\b.*\b5\s*w\s*-?\s*30\b|\bpoer\b/i.test(low);
      let visc = wetBeltGuard.active ? "5W-30" : state.viscosidad;
      if (wetBeltGuard.active) {
        state.viscosidad = "5W-30";
      }
      if (!wetBeltGuard.active && isPickupOrSuvDiesel && visc === "5W-30" && !userExplicitlyAsked5w30Tdi) {
        visc = null; // Purga 5W-30 heredado de anuncio gasolina (ej. AD-A16 / wa:****9013)
      }
      if (!visc) {
        if (state.tipo_motor_combustible === "hibrido") {
          visc = "0W-20";
        } else if (state.tipo_motor_combustible === "gasolina") {
          if (/400[.,]?000/.test(low)) {
            visc = "20W-50";
          } else if (activeOilFitSpec?.viscosityOem === "20W-50") {
            visc = "20W-50";
          } else if (
            activeOilFitSpec?.viscosityOem === "10W-40" ||
            (activeOilFitSpec?.viscosityOem === "5W-40" && activeOilFitSpec?.viscosityHighMileageOrAlt === "10W-40")
          ) {
            visc = "10W-40";
          } else {
            visc = "5W-30";
          }
        } else if (
          state.ad_tag === "AD-B06" ||
          (state.tipo_motor_combustible === "diesel" && (state.vehiculo_anio ?? activeOilFitSpec?.yearEnd ?? 0) >= 2018)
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
      if ((state.tipo_motor_combustible === "gasolina" || state.tipo_motor_combustible === "hibrido") && visc === "15W-40") {
        visc = "5W-30";
      }
      if (isPickupOrSuvDiesel && (!state.litros_totales || state.litros_totales < 7)) {
        state.litros_totales = 7;
      }

      // Verificación honesta en los 426 SKUs: si la viscosidad pedida (ej. 0W-20) tiene 0 SKUs en bodega,
      // jamás inventar precio ni recomendar 15W-40 diésel; ofrecer alternativa sintética 5W-30 real de catálogo.
      const exactCatalogMatches = findCatalogSkusByViscosity(params.catalog, visc, {
        fuel: state.tipo_motor_combustible,
      });
      if (exactCatalogMatches.length === 0) {
        intentTag = "sin_stock_viscosidad";
        const isToyotaLexus = Boolean(state.vehiculo_modelo && /toyota|lexus/i.test(state.vehiculo_modelo));
        const altSku = isToyotaLexus ? "012MN7709-4" : "COMBO-MANNOL-1B";
        const altRow = skuMap.get(altSku);
        const altBase = altRow ? resolveExactSriCatalogPrice(altRow) : c5w30Base;
        const priced = priceWithPolicy(altBase, isNational, isPedernales);
        skusUsed = [altSku];
        state.quoted_total_usd = priced.finalUsd;
        state.sku_o_kit = altSku;
        state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "por_definir";
        const veh = state.vehiculo_modelo || (state.tipo_motor_combustible === "hibrido" ? "tu híbrido" : "tu motor gasolina");
        const cityTxt = state.ciudad_entrega
          ? `con envío gratis a ${state.ciudad_entrega} (<48h)`
          : shipNote;
        const altLabel = isToyotaLexus
          ? "MANNOL Toyota/Lexus OEM 5W-30 (5L)"
          : "combo MANNOL Energy JP 5W-30 (5L + filtro)";
        const askTxt = state.ciudad_entrega
          ? "¿Tu manual acepta 5W-30 para reservártelo?"
          : "¿Tu manual acepta 5W-30 y en qué ciudad estás?";
        rawBubble =
          `En este momento no tenemos ${visc} en bodega para ${veh}. Si tu manual admite sintético 5W-30 gasolina, ` +
          `tenemos ${altLabel} en $${priced.finalUsd.toFixed(2)} c/IVA ${cityTxt}. ${askTxt}`;
      } else if (
        visc === "10W-30" ||
        visc === "80W-90" ||
        visc === "75W-90" ||
        visc === "85W-140" ||
        (visc === "5W-30" && (state.tipo_motor_combustible === "diesel" || /\btdi\b|\bpoer\b/i.test(low))) ||
        (state.marca_solicitada && !["MANNOL", "FANFARO"].includes(state.marca_solicitada)) ||
        (/\b(?:solo\s+)?(?:un\s+|1\s+|el\s+)?gal[oó]n\b|\bgarrafa\b|\bno\s+quiero\s+el\s+(?:combo|kit|de\s*\$?\s*97)/i.test(
          low
        ) &&
          !/\bcombo\b|\bkit\b/i.test(low))
      ) {
        // Resolución directa sobre los 426 SKUs reales (ej. 5W-30 Diésel TDI 012MN7909-5, 10W-30, 80W-90 o galón suelto sin combo)
        const galRow = resolveCatalogUnitSku(params.catalog, {
          viscosity: visc,
          unit: "galon",
          brand: state.marca_solicitada,
          fuel: state.tipo_motor_combustible,
        });
        const litRow = resolveCatalogUnitSku(params.catalog, {
          viscosity: visc,
          unit: "litro",
          brand: state.marca_solicitada,
          fuel: state.tipo_motor_combustible,
        });
        const explicitSingleGallon =
          (/\b(?:solo\s+)?(?:un\s+|1\s+|el\s+)?gal[oó]n\b|\bgarrafa\b|\bno\s+quiero\s+el\s+(?:combo|kit|de\s*\$?\s*97)/i.test(
            low
          ) &&
            !/\b(2|dos|3|tres)\s*galon/i.test(low));
        const baseLiters = galRow && /5\s*l/i.test(`${galRow.name} ${galRow.presentation || ""}`) ? 5 : 4;
        const desiredLiters = explicitSingleGallon ? baseLiters : (state.litros_totales ?? baseLiters);

        if (galRow) {
          const extraQty = litRow ? Math.max(0, desiredLiters - baseLiters) : 0;
          const totalLiters = baseLiters + extraQty;
          const galUnitUsd = resolveExactSriCatalogPrice(galRow);
          const litUnitUsd = litRow ? resolveExactSriCatalogPrice(litRow) : 0;
          const baseCents =
            Math.round(galUnitUsd * 100) +
            (litRow ? Math.round(litUnitUsd * 100) * extraQty : 0);
          const baseTotal = Number((baseCents / 100).toFixed(2));
          const priced = priceWithPolicy(baseTotal, isNational, isPedernales);
          skusUsed = extraQty > 0 && litRow ? [galRow.sku, litRow.sku] : [galRow.sku];
          state.quoted_total_usd = priced.finalUsd;
          state.sku_o_kit = skusUsed.join("+");
          state.litros_totales = totalLiters;
          state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "bajo_umbral_35";
          const veh = state.vehiculo_modelo ? `Para ${state.vehiculo_modelo}` : `En ${visc}`;
          const nameHasLiters = /\b[45]\s*l\b/i.test(galRow.name);
          const extraTxt =
            extraQty > 0
              ? ` ($${galUnitUsd.toFixed(2)}) + ${extraQty}×1L ($${litUnitUsd.toFixed(2)} c/u) [${totalLiters}L]`
              : nameHasLiters
                ? ""
                : ` (${baseLiters}L)`;
          const shipTxt = state.ciudad_entrega
            ? priced.freeShipping
              ? isPedernales
                ? "en Pedernales (domicilio gratis o retiro Vía al Carmen)"
                : `con envío gratis a ${state.ciudad_entrega} (<48h)`
              : `para ${state.ciudad_entrega} (envío gratis en compras desde $35)`
            : priced.freeShipping
              ? shipNote
              : "(envío gratis en compras desde $35)";
          const askTxt = state.ciudad_entrega
            ? "¿Te lo dejamos separado?"
            : "¿En qué ciudad te lo entregamos?";
          rawBubble = `${veh}: ${galRow.name}${extraTxt} sale $${priced.finalUsd.toFixed(2)} c/IVA ${shipTxt}. ${askTxt}`;
        } else if (litRow) {
          const qty = Math.max(1, desiredLiters);
          const litUnitUsd = resolveExactSriCatalogPrice(litRow);
          const baseTotal = Number(((Math.round(litUnitUsd * 100) * qty) / 100).toFixed(2));
          const priced = priceWithPolicy(baseTotal, isNational, isPedernales);
          skusUsed = [litRow.sku];
          state.quoted_total_usd = priced.finalUsd;
          state.sku_o_kit = litRow.sku;
          state.litros_totales = qty;
          state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "bajo_umbral_35";
          const cityTxt = state.ciudad_entrega ? ` para ${state.ciudad_entrega}` : "";
          const askTxt = state.ciudad_entrega
            ? "¿Confirmamos esos litros para despacho?"
            : "¿En qué ciudad estás?";
          rawBubble =
            `Tenemos ${litRow.name} a $${litUnitUsd.toFixed(2)}/L (${qty}L = $${priced.finalUsd.toFixed(2)} c/IVA${cityTxt}). ${askTxt}`;
        }
      } else {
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
        } else if (visc === "10W-40") {
          if (
            state.tipo_motor_combustible === "gasolina" &&
            (state.litros_totales ?? 0) >= 6 &&
            skuMap.has("COMBO-MANNOL-2C")
          ) {
            comboSku = "COMBO-MANNOL-2C";
            comboBase = getSkuPrice(skuMap, "COMBO-MANNOL-2C", 65.9);
            extraSku = "012MN7501-1";
            extraPrice = getSkuPrice(skuMap, "012MN7501-1", l10w40);
            baseLiters = 6;
          } else {
            comboSku = "COMBO-MANNOL-1A";
            comboBase = c10w40Base;
            extraSku = "012MN7501-1";
            extraPrice = getSkuPrice(skuMap, "012MN7501-1", l10w40);
            baseLiters = 5;
          }
        }

        const isCompact4LBracket =
          !isPickupOrSuvDiesel &&
          baseLiters === 5 &&
          Boolean(activeOilFitSpec && activeOilFitSpec.crankcaseLiters > 0 && activeOilFitSpec.crankcaseLiters <= 4.2) &&
          !/\b[5-9]\s*(?:litros?|lts?)\b/i.test(low);
        const wetBeltNotice = wetBeltGuard.active
          ? wetBeltGuard.blockedThickViscosity
            ? " (correa bañada en aceite: bloqueado 20W-50/15W-40, exclusivo 5W-30 sintético)"
            : " (correa húmeda: estricto 5W-30 sintético)"
          : "";

        const desiredLiters =
          (state.tipo_motor_combustible === "gasolina" || state.tipo_motor_combustible === "hibrido") &&
          visc === "5W-30" &&
          (!state.litros_totales || state.litros_totales === 7)
            ? 5
            : isPickupOrSuvDiesel
            ? Math.max(7, state.litros_totales ?? 7)
            : state.litros_totales ?? baseLiters;
        const extraQty = Math.max(0, desiredLiters - baseLiters);
        const totalLiters = baseLiters + extraQty;
        const baseCents = Math.round(comboBase * 100) + extraQty * Math.round(extraPrice * 100);
        const baseTotal = Number((baseCents / 100).toFixed(2));
        const priced = priceWithPolicy(baseTotal, isNational, isPedernales);

        skusUsed = extraQty > 0 ? [comboSku, extraSku] : [comboSku];
        state.quoted_total_usd = priced.finalUsd;
        state.sku_o_kit = skusUsed.join("+");
        state.litros_totales = isCompact4LBracket ? 4 : totalLiters;
        state.flete_cotizado = priced.freeShipping ? "envio_gratis_incluido" : "por_definir";

        const veh = (state.vehiculo_modelo || "tu motor") + wetBeltNotice;
        const litTxt = extraQty > 0 ? ` (${totalLiters}L exactos)` : isCompact4LBracket ? " (galón)" : ` (${totalLiters}L)`;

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
            `$${priced.finalUsd.toFixed(2)} c/IVA ${cityShipPhrase(priced.freeShipping)}. ` +
            (isPedernales
              ? `¿Pasas retirando en Vía al Carmen o te lo enviamos a domicilio en Pedernales?`
              : `¿Te lo dejo reservado con tu nombre y dirección?`);
        } else {
          rawBubble =
            `Para ${veh}: combo MANNOL ${visc}${litTxt} + filtro Advance + regalo sale ` +
            `$${priced.finalUsd.toFixed(2)} c/IVA ${shipNote}. ¿En qué ciudad te lo entregamos?`;
        }
      }
    }
  }
  // 11. Saludo orgánico natural (solo en Turno 1; jamás reiniciar conversación en turnos posteriores)
  else if (state.turn_count > 1) {
    intentTag = "continuacion_contextual";
    if (state.vehiculo_modelo) {
      rawBubble = `Seguimos con tu ${state.vehiculo_modelo}. ¿Confirmamos el pedido para retirar en local o envío, o necesitas sumar otro producto?`;
    } else if (state.quoted_total_usd !== null && state.quoted_total_usd > 0) {
      rawBubble = `Tenemos tu cotización de $${state.quoted_total_usd.toFixed(2)} c/IVA lista. ¿Retiras en Pedernales o prefieres envío a domicilio?`;
    } else {
      rawBubble = "Claro, te ayudo enseguida. ¿Qué vehículo o producto exacto necesitas para pasarte el precio con IVA?";
    }
  } else {
    intentTag = "saludo_organico";
    rawBubble =
      `Combos MANNOL + filtro desde $${c20w50Base.toFixed(2)} (5L) y Baterías Ecuador desde $89.74 (55Ah con usada) c/IVA ` +
      `(envío local gratis en compras desde $35). ¿Para qué modelo y año cotizamos?`;
  }

  state.quoted_skus = skusUsed;
  const primarySlugRow = skusUsed
    .map((s) => skuMap.get(s.toUpperCase()))
    .find((row) => Boolean(row?.slug));
  const resolvedWebUrl: string | null = primarySlugRow?.slug
    ? `https://www.liderpropedernales.com/productos/${toAsciiSlugSegment(primarySlugRow.slug)}`
    : intentTag.startsWith("cotizacion_") || intentTag === "saludo_organico"
      ? "https://www.liderpropedernales.com/encuentra-tu-producto"
      : null;

  let bubbleWithWeb = rawBubble;
  if (
    resolvedWebUrl &&
    !bubbleWithWeb.includes("liderpropedernales.com") &&
    !state.awaiting_payment_order &&
    intentTag !== "comprobante_pendiente_verificacion"
  ) {
    const candidate = `${bubbleWithWeb.trim()} Ficha: ${resolvedWebUrl}`;
    if (candidate.length <= MAX_BUBBLE_CHARS) {
      bubbleWithWeb = candidate;
    } else {
      const shortUrl = resolvedWebUrl.replace(/^https:\/\/www\./, "");
      const candidateShort = `${bubbleWithWeb.trim()} ${shortUrl}`;
      if (candidateShort.length <= MAX_BUBBLE_CHARS) {
        bubbleWithWeb = candidateShort;
      }
    }
  }

  const singleQBubble = enforceSingleTrailingQuestion(bubbleWithWeb);
  const rawBubbles = enforceMicroBubbles(singleQBubble, MAX_BUBBLES_PER_TURN);
  const guarded = validateAndRepairClosingReply({
    reply: rawBubbles.join("\n\n"),
    userMessage: normalizedUserText,
    funnelStage: state.awaiting_payment_order ? "cierre_pedido_pendiente_datos" : undefined,
    turnCount: state.turn_count,
    orderCreated: false,
    comprobanteRecibido: intentTag === "comprobante_pendiente_verificacion",
    escalatedToHuman: state.escalated,
    isPedernalesLocal: isPedernales,
    quotedTotalUsd: state.quoted_total_usd,
    itemSummary: state.vehiculo_modelo || (skusUsed.length > 0 ? skusUsed.join(" + ") : null),
  });
  const bubbles = enforceMicroBubbles(guarded.reply, MAX_BUBBLES_PER_TURN);
  const reply = bubbles.join("\n\n");
  const maxBubbleChars = Math.max(...bubbles.map((b) => b.length));

  const lowReply = reply.toLowerCase();
  const repeatedKnownQuestion =
    (Boolean(priorCity) &&
      (lowReply.includes("en qué ciudad") ||
        lowReply.includes("a qué ciudad") ||
        lowReply.includes("retira en pedernales"))) ||
    (Boolean(priorVehicle) &&
      (lowReply.includes("qué camioneta") ||
        lowReply.includes("qué vehículo") ||
        lowReply.includes("para qué modelo y año")));

  const qualifiedLeadReady = Boolean(
    state.quoted_total_usd !== null &&
      state.quoted_total_usd > 0 &&
      (state.ciudad_entrega ||
        state.vehiculo_modelo ||
        state.qty_15w40 > 0 ||
        state.order_lines.length > 0 ||
        state.product_domain !== null)
  );

  return {
    bubbles,
    reply,
    maxBubbleChars,
    quotedTotalUsd: state.quoted_total_usd,
    skusUsed,
    webUrl: resolvedWebUrl,
    intentTag,
    escalated: state.escalated,
    escalationPacket,
    repeatedKnownQuestion,
    qualifiedLeadReady,
    urgentLocalPedernales,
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

/**
 * Coordinador atómico sin estado en RAM (modelo Postgres `last_inbound_nonce` + `last_inbound_at`).
 * Utilizado para certificar concurrencia Serverless multi-instancia sin memoria compartida.
 */
export interface AtomicBurstStoreAdapter {
  registerInbound(sessionId: string, text: string): Promise<{ messageId: number; nonce: number }>;
  claimIfWinner(
    sessionId: string,
    expectedNonce: number
  ): Promise<{
    won: boolean;
    status: "winner" | "superseded";
    currentNonce: number;
    consolidatedText: string | null;
    burstMessageIds: number[];
    messageCount: number;
  }>;
}

export async function coordinateAtomicInboundBurst(params: {
  sessionId: string;
  text: string;
  windowMs: number;
  store: AtomicBurstStoreAdapter;
}): Promise<{
  status: "winner" | "superseded";
  won: boolean;
  nonce: number;
  currentNonce: number;
  consolidatedText: string | null;
  burstMessageIds: number[];
  messageCount: number;
}> {
  const reg = await params.store.registerInbound(params.sessionId, params.text);
  await new Promise((resolve) => setTimeout(resolve, params.windowMs));
  const claim = await params.store.claimIfWinner(params.sessionId, reg.nonce);
  return {
    status: claim.status,
    won: claim.won,
    nonce: reg.nonce,
    currentNonce: claim.currentNonce,
    consolidatedText: claim.consolidatedText,
    burstMessageIds: claim.burstMessageIds,
    messageCount: claim.messageCount,
  };
}
