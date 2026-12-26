/**
 * Única Fuente de Verdad de Facturación de Baterías — LíderPro Pedernales (Orden #125 · Caja Titi / Géne).
 *
 * Tasas bloqueadas por el sistema contable SRI de LíderPro:
 *  - Baterías BOSCH (todos los modelos/amperajes):
 *      * CON entrega de batería usada: 25% de descuento (TOPE MÁXIMO ESTRICTO; PROHIBIDO 30%)
 *      * SIN entrega de batería usada: 20% de descuento
 *  - Baterías ECUADOR (todos los modelos/amperajes):
 *      * CON entrega de batería usada: 35% de descuento
 *      * SIN entrega de batería usada: 30% de descuento
 *
 * Fórmula exacta de caja SRI:
 *   Total Factura = round2(SubtotalListaSinIVA * (1 - descuento) * 1.15)
 *   (equivalente al centavo a round2(PVPListaConIVAExacto * (1 - descuento))).
 *
 * Sin dependencias de Next.js: importable desde `node --test`, `hermesCatalog.ts`, `miloHumanizerV2.ts` y `miloTools.ts`.
 */

export const ECUADOR_IVA_RATE = 0.15;

export const OFFICIAL_BATTERY_DISCOUNT_RATES = Object.freeze({
  bosch: Object.freeze({
    withTradeInPct: 25,
    withoutTradeInPct: 20,
    maxAllowedPct: 25,
  }),
  ecuador: Object.freeze({
    withTradeInPct: 35,
    withoutTradeInPct: 30,
    maxAllowedPct: 35,
  }),
});

export interface BatteryCatalogLikeRow {
  sku: string;
  brand?: string;
  category?: string;
  name: string;
  presentation?: string;
  base_price_no_iva?: number;
  price_with_iva_raw?: number;
  quoted_pvp_iva?: number;
  retail_hidden?: boolean;
}

export interface BatteryBillingBreakdown {
  sku: string;
  name: string;
  presentation: string;
  batteryBrand: "ecuador" | "bosch";
  basePriceNoIva: number;
  listPriceIva: number;
  discountPctWithTradeIn: number;
  discountPctWithoutTradeIn: number;
  subtotalNoIvaWithTradeIn: number;
  subtotalNoIvaWithoutTradeIn: number;
  priceWithTradeIn: number;
  priceWithoutTradeIn: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function normalizeAsciiLower(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function isRetiredFeBatterySku(sku: string | null | undefined): boolean {
  return /^030.*-FE(?:-I)?$/i.test(String(sku || "").trim());
}

export function classifyBatteryBrand(item: BatteryCatalogLikeRow): "ecuador" | "bosch" | null {
  if (
    !item ||
    !item.sku ||
    item.sku.toUpperCase() === "ECOVLBAT" ||
    item.retail_hidden ||
    isRetiredFeBatterySku(item.sku)
  ) {
    return null;
  }
  const skuUpper = item.sku.toUpperCase();
  const brandNorm = normalizeAsciiLower(item.brand || "");
  const catNorm = normalizeAsciiLower(item.category || "");
  const nameNorm = normalizeAsciiLower(item.name || "");

  const isBattery =
    catNorm === "baterias" ||
    /\bbateria\b/.test(nameNorm) ||
    skuUpper.startsWith("030") ||
    skuUpper.startsWith("027") ||
    skuUpper === "42HPS4";
  if (!isBattery) return null;

  if (brandNorm.includes("bosch") || skuUpper.startsWith("027") || skuUpper === "42HPS4") {
    return "bosch";
  }
  if (brandNorm.includes("ecuador") || skuUpper.startsWith("030")) {
    return "ecuador";
  }
  return null;
}

export interface UnifiedCatalogPricing {
  sku: string;
  kind: "battery" | "catalog";
  basePriceNoIva: number;
  exactSriPriceIva: number;
  effectiveUnitPriceIva: number;
  batteryBreakdown: BatteryBillingBreakdown | null;
}

/**
 * Precio exacto de caja SRI (Lista s/IVA * 1.15) en centavos enteros.
 * Cero redondeo comercial inflado (.00/.50/.90) y cero deriva IEEE-754.
 */
export function computeExactSriPriceIva(basePriceNoIva: number): number {
  if (!Number.isFinite(basePriceNoIva) || basePriceNoIva <= 0) return 0;
  const baseCents = Math.round(round2(basePriceNoIva) * 100);
  return Math.round((baseCents * 115) / 100) / 100;
}

/**
 * Resuelve el precio unitario exacto c/IVA SRI de cualquier SKU del catálogo unificado:
 * - Combos oficiales (`COMBO-*`): respeta el precio exacto del combo (`price_with_iva_raw`).
 * - Lubricantes, filtros, refrigerantes, aditivos y lista base de baterías: `base_price_no_iva * 1.15` al centavo SRI.
 */
export function computeExactSriCatalogPrice(item: BatteryCatalogLikeRow): number {
  if (!item) return 0;
  const skuUpper = String(item.sku || "").toUpperCase();
  if (
    skuUpper.startsWith("COMBO-") &&
    typeof item.price_with_iva_raw === "number" &&
    Number.isFinite(item.price_with_iva_raw) &&
    item.price_with_iva_raw > 0
  ) {
    return round2(item.price_with_iva_raw);
  }
  if (typeof item.base_price_no_iva === "number" && Number.isFinite(item.base_price_no_iva) && item.base_price_no_iva > 0) {
    return computeExactSriPriceIva(item.base_price_no_iva);
  }
  if (typeof item.price_with_iva_raw === "number" && Number.isFinite(item.price_with_iva_raw) && item.price_with_iva_raw > 0) {
    return round2(item.price_with_iva_raw);
  }
  if (typeof item.quoted_pvp_iva === "number" && Number.isFinite(item.quoted_pvp_iva) && item.quoted_pvp_iva > 0) {
    return round2(item.quoted_pvp_iva);
  }
  return 0;
}

/**
 * Motor único compartido (Excel == Web == QuoteBasket == Milo == Caja Titi).
 */
export function resolveUnifiedCatalogPricing(item: BatteryCatalogLikeRow): UnifiedCatalogPricing | null {
  if (!item || !item.sku) return null;
  const batteryBreakdown = computeBatteryBilling(item);
  if (batteryBreakdown) {
    return {
      sku: item.sku,
      kind: "battery",
      basePriceNoIva: batteryBreakdown.basePriceNoIva,
      exactSriPriceIva: batteryBreakdown.listPriceIva,
      effectiveUnitPriceIva: batteryBreakdown.priceWithTradeIn,
      batteryBreakdown,
    };
  }
  const exactSriPriceIva = computeExactSriCatalogPrice(item);
  if (exactSriPriceIva <= 0) return null;
  const basePriceNoIva =
    typeof item.base_price_no_iva === "number" && Number.isFinite(item.base_price_no_iva) && item.base_price_no_iva > 0
      ? round2(item.base_price_no_iva)
      : round2(exactSriPriceIva / (1 + ECUADOR_IVA_RATE));
  return {
    sku: item.sku,
    kind: "catalog",
    basePriceNoIva,
    exactSriPriceIva,
    effectiveUnitPriceIva: exactSriPriceIva,
    batteryBreakdown: null,
  };
}

export function formatOfficialBatteryDiscountLabel(brand: "bosch" | "ecuador"): string {
  const r = OFFICIAL_BATTERY_DISCOUNT_RATES[brand];
  return brand === "bosch"
    ? `Bosch (-${r.withTradeInPct}% entregando usada / -${r.withoutTradeInPct}% sin usada)`
    : `Baterías Ecuador (-${r.withTradeInPct}% entregando usada / -${r.withoutTradeInPct}% sin usada)`;
}

/**
 * Calcula los precios finales exactos de caja SRI (CON usada y SIN usada) para cualquier batería del catálogo oficial.
 * Jamás aplica >25% a Bosch ni redondeos inflados que descuadren la factura de Titi.
 */
export function computeBatteryBilling(item: BatteryCatalogLikeRow): BatteryBillingBreakdown | null {
  const batteryBrand = classifyBatteryBrand(item);
  if (!batteryBrand) return null;

  let basePriceNoIva = 0;
  if (typeof item.base_price_no_iva === "number" && Number.isFinite(item.base_price_no_iva) && item.base_price_no_iva > 0) {
    basePriceNoIva = round2(item.base_price_no_iva);
  } else if (typeof item.price_with_iva_raw === "number" && Number.isFinite(item.price_with_iva_raw) && item.price_with_iva_raw > 0) {
    basePriceNoIva = round2(item.price_with_iva_raw / (1 + ECUADOR_IVA_RATE));
  } else if (typeof item.quoted_pvp_iva === "number" && Number.isFinite(item.quoted_pvp_iva) && item.quoted_pvp_iva > 0) {
    basePriceNoIva = round2(item.quoted_pvp_iva / (1 + ECUADOR_IVA_RATE));
  } else {
    return null;
  }

  const rates = OFFICIAL_BATTERY_DISCOUNT_RATES[batteryBrand];
  const discountPctWithTradeIn = rates.withTradeInPct;
  const discountPctWithoutTradeIn = rates.withoutTradeInPct;

  const listPriceIva = round2(basePriceNoIva * (1 + ECUADOR_IVA_RATE));
  const subtotalNoIvaWithTradeIn = round2(basePriceNoIva * (1 - discountPctWithTradeIn / 100));
  const subtotalNoIvaWithoutTradeIn = round2(basePriceNoIva * (1 - discountPctWithoutTradeIn / 100));

  // Fórmula exacta de caja SRI en centavos enteros (cero deriva IEEE-754):
  // Subtotal Lista * (1 - descuento) * 1.15 IVA
  const baseCents = Math.round(basePriceNoIva * 100);
  const priceWithTradeIn = Math.round((baseCents * (100 - discountPctWithTradeIn) * 115) / 10000) / 100;
  const priceWithoutTradeIn = Math.round((baseCents * (100 - discountPctWithoutTradeIn) * 115) / 10000) / 100;

  return {
    sku: item.sku,
    name: item.name,
    presentation: item.presentation || "",
    batteryBrand,
    basePriceNoIva,
    listPriceIva,
    discountPctWithTradeIn,
    discountPctWithoutTradeIn,
    subtotalNoIvaWithTradeIn,
    subtotalNoIvaWithoutTradeIn,
    priceWithTradeIn,
    priceWithoutTradeIn,
  };
}

export interface RecommendedBatteryPairResult {
  ecuador: BatteryBillingBreakdown | null;
  bosch: BatteryBillingBreakdown | null;
  groupLabel: string;
  recommendedQty: number;
  voltageSystem: "12V" | "24V_SERIE";
  totalWithTradeInUsd: number | null;
  totalWithoutTradeInUsd: number | null;
}

/**
 * Selecciona los SKUs recomendados (Ecuador + Bosch) según el vehículo detectado
 * para que Milo cotice siempre con el amperaje/grupo correcto y cálculo dinámico exacto.
 * Camiones pesados diésel 24V (Howo, Sinotruk, Hino, volqueta, cabezal) requieren 2 x 03031-SHD (105Ah) en serie.
 */
export function resolveRecommendedBatteryPair(
  catalog: BatteryCatalogLikeRow[],
  vehicleLabel?: string | null
): RecommendedBatteryPairResult {
  const vNorm = normalizeAsciiLower(vehicleLabel || "");
  const isHeavyDieselPickup = /\b(d[-\s]?max|dimax|hilux|bt[-\s]?50|ranger|frontier|l200|amarok|poer|wingle|fortuner|prado|montero|patrol|land\s*cruiser|f-?150)\b/.test(
    vNorm
  );
  const isTruckHeavy24v = /\b(24\s*v(?:oltios?)?|hino|dutro|gh|npr|nkr|fvr|canter|camion|volqueta|sinotruk|howo|tracto(?:camion|mula)?|cabezal)\b/.test(
    vNorm
  );

  let ecSku = "03042-HP";
  let boSku: string | null = "02742HPIS4";
  let groupLabel = "62Ah HP / 55Ah S4 (Grupo 42)";
  let recommendedQty = 1;
  let voltageSystem: "12V" | "24V_SERIE" = "12V";

  if (isTruckHeavy24v) {
    ecSku = "03031-SHD";
    boSku = null;
    groupLabel = "2 x 03031-SHD (105Ah SHD · 24V serie)";
    recommendedQty = 2;
    voltageSystem = "24V_SERIE";
  } else if (isHeavyDieselPickup) {
    ecSku = "03024-HP-I";
    boSku = "02724HPS4";
    groupLabel = "85Ah HP / 64Ah S4 (Grupo 24)";
  }

  const bySku = new Map<string, BatteryCatalogLikeRow>();
  for (const row of catalog) {
    if (row?.sku && !row.retail_hidden && !isRetiredFeBatterySku(row.sku)) {
      bySku.set(row.sku.toUpperCase(), row);
    }
  }

  const ecRow = bySku.get(ecSku) || catalog.find((r) => classifyBatteryBrand(r) === "ecuador") || null;
  const boRow = boSku
    ? bySku.get(boSku) || catalog.find((r) => classifyBatteryBrand(r) === "bosch") || null
    : null;

  const ecBilled = ecRow ? computeBatteryBilling(ecRow) : null;
  const boBilled = boRow ? computeBatteryBilling(boRow) : null;

  return {
    ecuador: ecBilled,
    bosch: boBilled,
    groupLabel,
    recommendedQty,
    voltageSystem,
    totalWithTradeInUsd: ecBilled ? round2(ecBilled.priceWithTradeIn * recommendedQty) : null,
    totalWithoutTradeInUsd: ecBilled ? round2(ecBilled.priceWithoutTradeIn * recommendedQty) : null,
  };
}
