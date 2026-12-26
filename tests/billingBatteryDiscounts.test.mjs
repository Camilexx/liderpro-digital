import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ECUADOR_IVA_RATE,
  OFFICIAL_BATTERY_DISCOUNT_RATES,
  isRetiredFeBatterySku,
  classifyBatteryBrand,
  computeBatteryBilling,
  computeExactSriPriceIva,
  computeExactSriCatalogPrice,
  resolveUnifiedCatalogPricing,
  resolveRecommendedBatteryPair,
} from "../src/lib/batteryBilling.ts";
import { BATTERY_AMP_TTL_MS, runMiloHumanizerTurn } from "../src/lib/miloHumanizerV2.ts";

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
  assert.equal(activeBatteries.length, 30, `Esperadas 30 baterías activas 100% HP/SHD/S4 (0 FE), encontradas ${activeBatteries.length}`);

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
  assert.ok(ecuadorCount >= 15, `Esperados >=15 SKUs Ecuador HP/SHD (tras retirar 10 -FE), hallados ${ecuadorCount}`);
});

test("CANDADO BLOQUEANTE #125 — Milo cotiza dinámicamente 100% HP/SHD (0 FE), 24V serie para camiones, sin precios quemados", () => {
  // 0. Filtro duro: 10/10 SKUs -FE retirados ocultos en catálogo y bloqueados en classifyBatteryBrand
  const feRows = catalog.filter((r) => isRetiredFeBatterySku(r.sku));
  assert.equal(feRows.length, 10, `Deben existir exactamente 10 SKUs -FE históricos, hallados ${feRows.length}`);
  for (const r of feRows) {
    assert.equal(r.retail_hidden, true, `SKU retirado ${r.sku} DEBE tener retail_hidden: true`);
    assert.equal(classifyBatteryBrand(r), null, `classifyBatteryBrand(${r.sku}) debe ser null`);
    assert.equal(
      classifyBatteryBrand({ ...r, retail_hidden: false }),
      null,
      `Filtro duro en batteryBilling.ts debe bloquear ${r.sku} incluso sin retail_hidden`
    );
  }
  const activeBatteries = catalog.filter((r) => classifyBatteryBrand(r) !== null);
  assert.ok(
    activeBatteries.every((r) => !isRetiredFeBatterySku(r.sku)),
    "Ninguna batería activa puede ser -FE (100% HP/SHD)"
  );

  // Compacto (Grupo 42 HP 62Ah / Bosch S4 55Ah — 100% HP)
  const pairCompact = resolveRecommendedBatteryPair(catalog, "Chevrolet Sail 2019");
  assert.equal(pairCompact.ecuador.sku, "03042-HP");
  assert.equal(pairCompact.ecuador.priceWithTradeIn, 99.71);
  assert.equal(pairCompact.ecuador.priceWithoutTradeIn, 107.38);
  assert.equal(pairCompact.bosch.sku, "02742HPIS4");
  assert.equal(pairCompact.bosch.priceWithTradeIn, 112.33);
  assert.equal(pairCompact.bosch.priceWithoutTradeIn, 119.82);
  assert.equal(pairCompact.recommendedQty, 1);
  assert.equal(pairCompact.voltageSystem, "12V");

  // Pickup Diésel (Grupo 24 HP 85Ah / Bosch S4 64Ah — 100% HP)
  const pairPickup = resolveRecommendedBatteryPair(catalog, "Chevrolet D-Max");
  assert.equal(pairPickup.ecuador.sku, "03024-HP-I");
  assert.equal(pairPickup.ecuador.priceWithTradeIn, 120.88);
  assert.equal(pairPickup.ecuador.priceWithoutTradeIn, 130.18);
  assert.equal(pairPickup.bosch.sku, "02724HPS4");
  assert.equal(pairPickup.bosch.priceWithTradeIn, 136.02);
  assert.equal(pairPickup.bosch.priceWithoutTradeIn, 145.09);
  assert.equal(pairPickup.recommendedQty, 1);
  assert.equal(pairPickup.voltageSystem, "12V");

  // Camiones pesados 24V (Howo / Hino / volqueta -> 2 x 03031-SHD 105Ah en serie)
  for (const truck of ["Sinotruk Howo 2022", "Camión Hino GH", "Volqueta 24V"]) {
    const pair24v = resolveRecommendedBatteryPair(catalog, truck);
    assert.equal(pair24v.ecuador.sku, "03031-SHD", `${truck} debe recomendar 03031-SHD`);
    assert.equal(pair24v.recommendedQty, 2, `${truck} requiere 2 baterías 12V en serie`);
    assert.equal(pair24v.voltageSystem, "24V_SERIE");
    assert.equal(pair24v.totalWithTradeInUsd, 312.46);
    assert.equal(pair24v.totalWithoutTradeInUsd, 336.5);

    const tTruck = runMiloHumanizerTurn({
      sessionId: `wa:24v:${truck}`,
      userText: `Precio de batería para ${truck} en Pedernales`,
      catalog,
    });
    assert.ok(tTruck.skusUsed.includes("03031-SHD"), `${truck} debe usar 03031-SHD`);
    assert.match(tTruck.reply, /2\s*x\s*03031-SHD/i, `${truck} debe cotizar 2 x 03031-SHD: ${tTruck.reply}`);
    assert.match(tTruck.reply, /24V\s*serie/i, `${truck} debe especificar 24V serie: ${tTruck.reply}`);
    assert.match(tTruck.reply, /\$312\.46/, `${truck} debe cotizar par exacto $312.46: ${tTruck.reply}`);
  }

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

test("CANDADO BLOQUEANTE V2.4 — Placas vehiculares jamás activan wants_battery y battery_amp_requested expira tras >12h", () => {
  // 1. Placas vehiculares (colombianas / extranjeras / matrícula) -> wants_battery === false
  const tForeignPlates = runMiloHumanizerTurn({
    sessionId: "wa:plates:co",
    userText: "Hola, estoy en Ecuador con un Chevrolet Spark de placas colombianas ABC-123 y busco aceite 10W-40",
    catalog,
  });
  assert.equal(
    tForeignPlates.state.wants_battery,
    false,
    `Placas vehiculares NO deben activar wants_battery, reply: ${tForeignPlates.reply}`
  );
  assert.doesNotMatch(tForeignPlates.intentTag, /bateria/i);

  // Conteo técnico real de placas internas ("13 placas") SÍ activa wants_battery
  const tTechPlates = runMiloHumanizerTurn({
    sessionId: "wa:plates:bat",
    userText: "Buenas, busco una de 13 placas para mi auto en Pedernales",
    catalog,
  });
  assert.equal(tTechPlates.state.wants_battery, true);

  // 2. Expiración de battery_amp_requested tras > 12h
  const t0 = 1_700_000_000_000;
  const turn1 = runMiloHumanizerTurn({
    sessionId: "wa:ttl:12h",
    userText: "Cotízame batería de 105 amperios en Pedernales",
    catalog,
    nowMs: t0,
  });
  assert.equal(turn1.state.battery_amp_requested, 105);
  assert.equal(turn1.state.battery_amp_updated_at_ms, t0);

  // Dentro de <12h (ej. +6h): conserva battery_amp_requested = 105
  const turnWithin12h = runMiloHumanizerTurn({
    sessionId: "wa:ttl:12h",
    userText: "¿Tienen envío a Quito?",
    catalog,
    prevState: turn1.state,
    nowMs: t0 + 6 * 60 * 60 * 1000,
  });
  assert.equal(turnWithin12h.state.battery_amp_requested, 105);

  // Pasadas >12h (+12h + 1s): expira battery_amp_requested -> null y no arrastra 105Ah a un auto compacto
  const turnAfter12h = runMiloHumanizerTurn({
    sessionId: "wa:ttl:12h",
    userText: "Hola, ¿y batería para mi Chevrolet Sail 2019 en Pedernales?",
    catalog,
    prevState: turn1.state,
    nowMs: t0 + BATTERY_AMP_TTL_MS + 1000,
  });
  assert.equal(turnAfter12h.state.battery_amp_requested, null);
  assert.equal(turnAfter12h.state.battery_group_code, null);
  assert.ok(turnAfter12h.skusUsed.includes("03042-HP"), `Sail tras >12h debe cotizar 03042-HP, obtuvo ${turnAfter12h.skusUsed}`);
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
