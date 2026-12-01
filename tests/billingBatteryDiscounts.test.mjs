import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ECUADOR_IVA_RATE,
  OFFICIAL_BATTERY_DISCOUNT_RATES,
  classifyBatteryBrand,
  computeBatteryBilling,
  computeExactSriPriceIva,
  computeExactSriCatalogPrice,
  resolveUnifiedCatalogPricing,
  resolveRecommendedBatteryPair,
} from "../src/lib/batteryBilling.ts";
import { runMiloHumanizerTurn } from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

test("CANDADO BLOQUEANTE #125 — Tasas oficiales inamovibles: Bosch 25%/20% (PROHIBIDO >25%) y Ecuador 35%/30%", () => {
  assert.equal(ECUADOR_IVA_RATE, 0.15);
  assert.equal(OFFICIAL_BATTERY_DISCOUNT_RATES.bosch.withTradeInPct, 25);
  assert.equal(OFFICIAL_BATTERY_DISCOUNT_RATES.bosch.withoutTradeInPct, 20);
  assert.equal(OFFICIAL_BATTERY_DISCOUNT_RATES.bosch.maxAllowedPct, 25);
  assert.equal(OFFICIAL_BATTERY_DISCOUNT_RATES.ecuador.withTradeInPct, 35);
  assert.equal(OFFICIAL_BATTERY_DISCOUNT_RATES.ecuador.withoutTradeInPct, 30);
});

test("CANDADO BLOQUEANTE #125 — 100% de SKUs Bosch y Ecuador del catálogo cumplen fórmula SRI exacta al centavo", () => {
  const activeBatteries = catalog.filter((r) => classifyBatteryBrand(r) !== null);
  assert.ok(activeBatteries.length >= 35, `Esperadas >=35 baterías activas, encontradas ${activeBatteries.length}`);

  let boschCount = 0;
  let ecuadorCount = 0;

  for (const row of activeBatteries) {
    const billed = computeBatteryBilling(row);
    assert.ok(billed, `Debe calcular facturación para SKU ${row.sku}`);
    assert.ok(billed.basePriceNoIva > 0, `basePriceNoIva > 0 para ${row.sku}`);

    if (billed.batteryBrand === "bosch") {
      boschCount++;
      assert.equal(billed.discountPctWithTradeIn, 25, `Bosch ${row.sku}: CON usada DEBE ser 25% (prohibido 30%)`);
      assert.equal(billed.discountPctWithoutTradeIn, 20, `Bosch ${row.sku}: SIN usada DEBE ser 20%`);
      assert.ok(billed.discountPctWithTradeIn <= 25, `Bosch ${row.sku}: jamás > 25%`);
    } else {
      ecuadorCount++;
      assert.equal(billed.discountPctWithTradeIn, 35, `Ecuador ${row.sku}: CON usada DEBE ser 35%`);
      assert.equal(billed.discountPctWithoutTradeIn, 30, `Ecuador ${row.sku}: SIN usada DEBE ser 30%`);
    }

    // Invariante matemática de caja SRI en centavos enteros: Subtotal Lista * (1 - desc) * 1.15
    const baseCents = Math.round(billed.basePriceNoIva * 100);
    const expectedCon = Math.round((baseCents * (100 - billed.discountPctWithTradeIn) * 115) / 10000) / 100;
    const expectedSin = Math.round((baseCents * (100 - billed.discountPctWithoutTradeIn) * 115) / 10000) / 100;

    assert.equal(billed.priceWithTradeIn, expectedCon, `${row.sku}: precio CON usada debe cuadrar al centavo`);
    assert.equal(billed.priceWithoutTradeIn, expectedSin, `${row.sku}: precio SIN usada debe cuadrar al centavo`);

    // Equivalencia al centavo con PVP Lista c/IVA exacto * (1 - desc) (tolerancia <= $0.01 por redondeo intermedio)
    const viaPvpCon = round2(billed.listPriceIva * (1 - billed.discountPctWithTradeIn / 100));
    const viaPvpSin = round2(billed.listPriceIva * (1 - billed.discountPctWithoutTradeIn / 100));
    assert.ok(Math.abs(billed.priceWithTradeIn - viaPvpCon) <= 0.02, `${row.sku}: divergencia CON usada vs PVP c/IVA`);
    assert.ok(Math.abs(billed.priceWithoutTradeIn - viaPvpSin) <= 0.02, `${row.sku}: divergencia SIN usada vs PVP c/IVA`);

    // Regla dura: precio CON usada SIEMPRE estrictamente menor que precio SIN usada
    assert.ok(
      billed.priceWithTradeIn < billed.priceWithoutTradeIn,
      `${row.sku}: precio con usada ($${billed.priceWithTradeIn}) debe ser < sin usada ($${billed.priceWithoutTradeIn})`
    );
  }

  assert.ok(boschCount >= 10, `Esperados >=10 SKUs Bosch, hallados ${boschCount}`);
  assert.ok(ecuadorCount >= 20, `Esperados >=20 SKUs Ecuador, hallados ${ecuadorCount}`);
});

test("CANDADO BLOQUEANTE #125 — Milo cotiza dinámicamente sin precios quemados y con grupo correcto por vehículo", () => {
  // Compacto (Grupo 42 55Ah)
  const pairCompact = resolveRecommendedBatteryPair(catalog, "Chevrolet Sail 2019");
  assert.equal(pairCompact.ecuador.sku, "03042-FE");
  assert.equal(pairCompact.ecuador.priceWithTradeIn, 89.74);
  assert.equal(pairCompact.ecuador.priceWithoutTradeIn, 96.64);
  assert.equal(pairCompact.bosch.sku, "02742HPIS4");
  assert.equal(pairCompact.bosch.priceWithTradeIn, 112.33);
  assert.equal(pairCompact.bosch.priceWithoutTradeIn, 119.82);

  // Pickup Diésel (Grupo 24 64-65Ah) — antes Milo cotizaba mal 55Ah!
  const pairPickup = resolveRecommendedBatteryPair(catalog, "Chevrolet D-Max");
  assert.equal(pairPickup.ecuador.sku, "03024-FE");
  assert.equal(pairPickup.ecuador.priceWithTradeIn, 106.89);
  assert.equal(pairPickup.ecuador.priceWithoutTradeIn, 115.12);
  assert.equal(pairPickup.bosch.sku, "02724HPS4");
  assert.equal(pairPickup.bosch.priceWithTradeIn, 136.02);
  assert.equal(pairPickup.bosch.priceWithoutTradeIn, 145.09);

  // Verificar que miloHumanizerV2 NO tiene ningún precio viejo quemado ($112.50 / $90.50)
  const humSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloHumanizerV2.ts"), "utf8");
  assert.ok(!humSrc.includes("$112.50"), "miloHumanizerV2.ts NO debe tener $112.50 quemado");
  assert.ok(!humSrc.includes("$90.50"), "miloHumanizerV2.ts NO debe tener $90.50 quemado");

  // Turno real Bosch S4 para Sail -> debe cotizar $112.33 (-25%) y $119.82 (-20%)
  const tBosch = runMiloHumanizerTurn({
    sessionId: "wa:593900000099",
    userText: "Precio de batería Bosch S4 para Chevrolet Sail en Pedernales",
    catalog,
  });
  assert.match(tBosch.reply, /\$112\.33/, `Debe cotizar Bosch 42 S4 exacto $112.33 (-25%), obtuvo: ${tBosch.reply}`);
  assert.match(tBosch.reply, /\$119\.82/, `Debe cotizar Bosch 42 S4 sin usada $119.82 (-20%), obtuvo: ${tBosch.reply}`);
  assert.doesNotMatch(tBosch.reply, /30%.*bosch|bosch.*30%/i, "Jamás ofrecer 30% en Bosch");
});

test("CANDADO BLOQUEANTE #127 — Paridad 4 Capas (Excel == Web == QuoteBasket == Milo == Caja SRI, $0.00 varianza)", () => {
  // 1. Todos los 426 SKUs cumplen exactitud SRI al centavo (cero commercialCeil markup inflado)
  assert.equal(catalog.length, 426, `Esperados 426 SKUs, encontrados ${catalog.length}`);
  for (const row of catalog) {
    const unified = resolveUnifiedCatalogPricing(row);
    assert.ok(unified, `Debe resolver precio unificado para SKU ${row.sku}`);
    const sri = computeExactSriCatalogPrice(row);
    if (!String(row.sku).toUpperCase().startsWith("COMBO-")) {
      const expected = computeExactSriPriceIva(row.base_price_no_iva);
      assert.equal(sri, expected, `SKU ${row.sku}: sri=${sri} vs base*1.15=${expected}`);
      assert.equal(row.quoted_pvp_iva, expected, `SKU ${row.sku}: quoted_pvp_iva debe cuadrar al centavo SRI (0 commercialCeil)`);
    } else {
      assert.equal(row.quoted_pvp_iva, row.price_with_iva_raw, `Combo ${row.sku}: quoted_pvp_iva == price_with_iva_raw`);
    }
  }

  // 2. Paridad byte-a-byte con espejos locales de operación (si existen en VPS)
  const mainRaw = fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8");
  for (const mirrorRel of [
    "../../01-liderpro-pedernales/config/private_pricing_catalog.json",
    "../../01-liderpro-pedernales/whatsapp-mcp-server/private_pricing_catalog.json",
  ]) {
    const abs = path.resolve(__dirname, mirrorRel);
    if (fs.existsSync(abs)) {
      assert.equal(fs.readFileSync(abs, "utf8"), mainRaw, `Espejo ${mirrorRel} debe ser idéntico byte-a-byte`);
    }
  }

  // 3. Verificación estática de cableado en las 4 capas (Web QuoteMeter + QuoteBasket + hermesCatalog + miloCatalogIndex)
  const quoteMeterSrc = fs.readFileSync(path.join(__dirname, "../src/app/api/quote-meter/route.ts"), "utf8");
  const basketCtxSrc = fs.readFileSync(path.join(__dirname, "../src/context/QuoteBasketContext.tsx"), "utf8");
  const basketDrawerSrc = fs.readFileSync(path.join(__dirname, "../src/components/QuoteBasketDrawer.tsx"), "utf8");
  const hermesCatSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesCatalog.ts"), "utf8");
  const miloIdxSrc = fs.readFileSync(path.join(__dirname, "../src/lib/miloCatalogIndex.ts"), "utf8");

  assert.ok(quoteMeterSrc.includes("resolveUnifiedCatalogPricing"), "quote-meter/route.ts debe usar resolveUnifiedCatalogPricing");
  assert.ok(!quoteMeterSrc.includes("function commercialCeil"), "quote-meter/route.ts NO debe aplicar commercialCeil");
  assert.ok(basketCtxSrc.includes("formatOfficialBatteryDiscountLabel"), "QuoteBasketContext.tsx debe usar batteryBilling.ts");
  assert.ok(basketDrawerSrc.includes("formatOfficialBatteryDiscountLabel"), "QuoteBasketDrawer.tsx debe usar batteryBilling.ts");
  assert.ok(hermesCatSrc.includes("computeExactSriCatalogPrice"), "hermesCatalog.ts debe usar computeExactSriCatalogPrice");
  assert.ok(miloIdxSrc.includes("computeExactSriCatalogPrice"), "miloCatalogIndex.ts debe usar computeExactSriCatalogPrice");
});
