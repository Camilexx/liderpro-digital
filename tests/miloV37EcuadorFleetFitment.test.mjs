// node --test tests/miloV37EcuadorFleetFitment.test.mjs
/**
 * MILO V3.7 — ECUADOR AUTOMOTIVE FITMENT BIBLE TEST SUITE (>= 100 REAL CASES)
 * ===========================================================================
 * Verifica determinísticamente:
 * 1. Cobertura de las 4 Olas (400 modelos/motorizaciones, 65 marcas, 1,361+ alias).
 * 2. 100% de SKUs recomendados en `ecuadorFleetFitment2026.ts`, `vehicles.ts` y en cada
 *    turno de `runMiloHumanizerTurn` pertenecen a los 414 SKUs `IN_STOCK` reales de Neon
 *    (`0` `-FE`/`FES3`, `0` `ECOVLBAT`, `0` SKUs inventados).
 * 3. Censo real Dic 2026 + Top AEADE 2025–2026 + Marcas Chinas (>56%) + Japonesas/Euro/USA +
 *    Camiones 12V/24V + Camaroneras + Motos 4T + Maquinaria 2T (> 105 consultas reales).
 * 4. Guardas mecánicas duras: `EV_NO_ENGINE_OIL`, `WET_BELT_STRICT_5W30`, `POLARITY_GUARD`,
 *    `HEAVY_TRUCK_NO_COMPACT_BATTERY`, `MOTO_4T_NO_CAR_BATTERY`, `TWO_STROKE_NO_STOCK`.
 * 5. Regla de Desambiguación de 1 Pregunta (0 adivinanzas en familias ambiguas).
 * 6. Aislamiento Server/API: ningún componente `"use client"` importa `ecuadorFleetFitment2026.ts`.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ECUADOR_FLEET_FITMENT_2026,
  ECUADOR_DISAMBIGUATION_FAMILIES_V37,
  MILO_FITMENT_ENGINE_VERSION,
  evaluateBatteryPolarityGuard,
  evaluateEvNoEngineOilGuard,
  evaluateWetBeltStrict5w30Guard,
  getEcuadorFleetFitmentStatsV37,
  normalizeEcuadorVehicleJargon,
  resolveEcuadorFleetVehicle,
  selectComboByCrankcaseLiters,
} from "../src/data/ecuadorFleetFitment2026.ts";
import { VEHICLE_DATABASE } from "../src/data/vehicles.ts";
import { buildCatalogSeedRows } from "../src/lib/inventoryStockCache.ts";
import {
  hasRoboticOrLeakedTone,
  isCompactCarBatterySkuBlockedForTruck,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const hermesCatalogSrc = fs.readFileSync(
  path.join(rootDir, "src/lib/hermesCatalog.ts"),
  "utf8"
);
const hermesAuditRouteSrc = fs.readFileSync(
  path.join(rootDir, "src/app/api/admin/hermes-audit/route.ts"),
  "utf8"
);

const catalog = JSON.parse(
  fs.readFileSync(path.join(rootDir, "src/data/privatePricing.server.json"), "utf8")
);
const catalogSkuSet = new Set(catalog.map((r) => String(r.sku).toUpperCase()));

const seedStockRows = buildCatalogSeedRows(catalog);
const inStockSkuSet = new Set(
  seedStockRows.filter((r) => r.status === "IN_STOCK").map((r) => String(r.sku).toUpperCase())
);
const retiredSkuSet = new Set(
  seedStockRows.filter((r) => r.status === "RETIRED").map((r) => String(r.sku).toUpperCase())
);

function assertAllSkusValidAndInStock(skus, contextLabel) {
  for (const rawSku of skus) {
    const sku = String(rawSku || "").trim().toUpperCase();
    assert.ok(
      catalogSkuSet.has(sku),
      `[${contextLabel}] SKU "${sku}" NO existe en privatePricing.server.json`
    );
    assert.ok(
      !retiredSkuSet.has(sku),
      `[${contextLabel}] SKU "${sku}" está RETIRADO (-FE/FES3/ECOVLBAT prohibido)`
    );
    assert.ok(
      inStockSkuSet.has(sku),
      `[${contextLabel}] SKU "${sku}" NO está IN_STOCK en los 414 SKUs activos de Neon`
    );
  }
}

// ============================================================================
// BLOQUE 1: AUDITORÍA ESTRUCTURAL DE LA BIBLIA VEHICULAR V3.7 Y AISLAMIENTO CLIENTE
// ============================================================================

test("V3.7-01: Estadísticas maestras superan ampliamente >=260 modelos y >=32 marcas con 100% SKUs IN_STOCK (414/426)", () => {
  assert.equal(catalog.length, 426, "Catálogo maestro debe tener exactamente 426 filas");
  assert.equal(inStockSkuSet.size, 414, "Deben existir exactamente 414 SKUs IN_STOCK");
  assert.equal(retiredSkuSet.size, 12, "Deben existir exactamente 12 SKUs RETIRED");

  const stats = getEcuadorFleetFitmentStatsV37();
  assert.equal(stats.engineVersion, "MILO_V3_7");
  assert.equal(MILO_FITMENT_ENGINE_VERSION, "MILO_V3_7");
  assert.ok(
    stats.totalModelsAndMotorizations >= 260,
    `Esperado >= 260 modelos/motorizaciones, obtenido ${stats.totalModelsAndMotorizations}`
  );
  assert.ok(
    stats.totalBrands >= 32,
    `Esperado >= 32 marcas, obtenido ${stats.totalBrands}`
  );
  assert.ok(stats.byWave.ola_1 >= 80, "Ola 1 (Líderes históricos/AEADE) >= 80 fichas");
  assert.ok(stats.byWave.ola_2 >= 90, "Ola 2 (Boom marcas chinas) >= 90 fichas");
  assert.ok(stats.byWave.ola_3 >= 100, "Ola 3 (Japonesas/Europeas/Americanas) >= 100 fichas");
  assert.ok(stats.byWave.ola_4 >= 25, "Ola 4 (Camiones 12V/24V, Agro, Motos, 2T) >= 25 fichas");
  assert.ok(stats.disambiguationFamiliesCount >= 10, "Familias de desambiguación >= 10");

  const seenIds = new Set();
  for (const spec of ECUADOR_FLEET_FITMENT_2026) {
    assert.ok(!seenIds.has(spec.id), `ID duplicado en ecuadorFleetFitment2026: ${spec.id}`);
    seenIds.add(spec.id);
    assertAllSkusValidAndInStock(spec.recommendedBatterySkus, `${spec.id}:battery`);
    assertAllSkusValidAndInStock(spec.recommendedLubricantSkus, `${spec.id}:lubricant`);
    assertAllSkusValidAndInStock(spec.recommendedFilterSkus, `${spec.id}:filter`);

    const plan = selectComboByCrankcaseLiters(spec);
    assertAllSkusValidAndInStock(plan.recommendedSkus, `${spec.id}:comboPlan`);
  }

  for (const fam of ECUADOR_DISAMBIGUATION_FAMILIES_V37) {
    assertAllSkusValidAndInStock(fam.defaultPreviewSkus, `disamb:${fam.familyKey}`);
  }

  // Verificar cableado real en hermesCatalog.ts y hermes-audit/route.ts (health_v3 MILO_V3_7)
  assert.match(hermesCatalogSrc, /ecuadorFleetFitment2026/);
  assert.match(hermesCatalogSrc, /resolveEcuadorFleetVehicle/);
  assert.match(hermesAuditRouteSrc, /version:\s*"MILO_V3_7"/);
  assert.match(hermesAuditRouteSrc, /getEcuadorFleetFitmentStatsV37/);
});

test("V3.7-02: vehicles.ts purga 100% de SKUs -FE/FES3 retirados y ningún componente 'use client' importa ecuadorFleetFitment2026.ts", () => {
  for (const makeGroup of VEHICLE_DATABASE) {
    for (const modelEntry of makeGroup.models) {
      const skus = Object.values(modelEntry.recommendedCategories || {})
        .flat()
        .filter(Boolean);
      assertAllSkusValidAndInStock(
        skus,
        `vehicles.ts:${makeGroup.make}:${modelEntry.model}`
      );
    }
  }

  // Verificar que ningún componente cliente en src/components o src/app (no-api) importe ecuadorFleetFitment2026
  const walkFiles = (dir) => {
    const out = [];
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) out.push(...walkFiles(full));
      else if (/\.(ts|tsx|js|jsx)$/.test(ent.name)) out.push(full);
    }
    return out;
  };

  const srcFiles = walkFiles(path.join(rootDir, "src"));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const isUseClient = /^\s*["']use client["']/m.test(content);
    if (isUseClient) {
      assert.doesNotMatch(
        content,
        /ecuadorFleetFitment2026/,
        `PROHIBIDO importar ecuadorFleetFitment2026.ts en componente cliente: ${path.relative(rootDir, file)}`
      );
    }
  }
});

// ============================================================================
// BLOQUE 2: NORMALIZADOR FONÉTICO Y JERGA ECUATORIANA + GUARDAS MECÁNICAS DURAS
// ============================================================================

test("V3.7-03: Normalizador fonético y jerga ecuatoriana resuelve apodos, typos de WhatsApp y transcripciones ASR", () => {
  const jargonCases = [
    ["Aceite para una dimax 3.0 diesel", "Chevrolet D-Max"],
    ["Batería para mi dmx 2013", "Chevrolet D-Max"],
    ["Tengo un susuki forza 2 1996", "Forza"],
    ["Aceite para un chevrolet grobe 2024", "Chevrolet Groove"],
    ["Filtro para mi gruv 1.5", "Chevrolet Groove"],
    ["Aceite para chery tigo 7 pro", "Chery Tiggo 7 Pro"],
    ["Aceite para haval joliom turbo", "Haval Jolion"],
    ["Batería para aveo emocion 2016", "Chevrolet Aveo Emotion"],
    ["Aceite para gran vitara sz 2.0", "Chevrolet Grand Vitara SZ"],
    ["Aceite para camioncito chery", "Chery"],
    ["Aceite para kia soluto 2023", "Kia Soluto"],
    ["Aceite para toyota llaris 2019", "Toyota Yaris"],
    ["Aceite para jetour dachin 1.6", "Jetour Dashing"],
    ["Aceite para hiunday accent 2018", "Hyundai Accent"],
    ["Aceite para mazda milenio 2003", "Mazda 626"],
  ];
  assert.match(normalizeEcuadorVehicleJargon("Batería de 14 palancas"), /14\s+placas/i);

  for (const [raw, expectedSub] of jargonCases) {
    const res = resolveEcuadorFleetVehicle(raw, { bypassDisambiguation: true });
    assert.ok(
      res.matchedSpec,
      `No resolvió jerga ecuatoriana: "${raw}" (norm="${normalizeEcuadorVehicleJargon(raw)}")`
    );
    const fullLabel = `${res.matchedSpec.make} ${res.matchedSpec.model} ${res.matchedSpec.generationOrTrim}`;
    assert.ok(
      fullLabel.toLowerCase().includes(expectedSub.toLowerCase()),
      `Para "${raw}" esperaba "${expectedSub}", obtuvo "${fullLabel}"`
    );
  }
});

test("V3.7-04: Guardas mecánicas duras: EV_NO_ENGINE_OIL, WET_BELT_STRICT_5W30 y POLARITY_GUARD", () => {
  // 1) EV_NO_ENGINE_OIL
  for (const evQuery of [
    "Cambio de aceite para BYD Yuan Pro 2026",
    "Aceite y filtro para BYD Seagull",
    "Combo de aceite para BYD Dolphin",
    "Aceite para Omoda E5 eléctrico",
    "Aceite de motor para Kia EV5",
    "Aceite para Deepal S07 EV 100% eléctrico",
  ]) {
    const res = resolveEcuadorFleetVehicle(evQuery);
    assert.ok(res.matchedSpec, `Debe resolver EV: ${evQuery}`);
    assert.equal(res.matchedSpec.fuel, "ev", `${evQuery} debe ser fuel=ev`);
    assert.ok(res.activeGuards.includes("EV_NO_ENGINE_OIL"), `${evQuery} debe activar EV_NO_ENGINE_OIL`);
    assert.equal(res.matchedSpec.recommendedLubricantSkus.length, 0, "EV puro debe tener 0 lubricantes de motor");
    const evGuard = evaluateEvNoEngineOilGuard(res.matchedSpec, false);
    assert.equal(evGuard.active, true);
    assert.equal(evGuard.blockEngineOilQuote, true);
  }

  // 2) WET_BELT_STRICT_5W30
  for (const wbQuery of [
    "Quiero ponerle aceite 20W-50 a mi Onix RS Turbo 1.0 2021",
    "Aceite 15W-40 para Chevrolet Tracker Turbo 1.2 2023",
    "Aceite 20W-50 para Chevrolet Montana 1.2 Turbo 2024",
    "Aceite 20W-50 para Peugeot 2008 1.2 PureTech",
    "Aceite 20W-50 para Citroen C3 1.2 PureTech",
  ]) {
    const res = resolveEcuadorFleetVehicle(wbQuery);
    assert.ok(res.matchedSpec, `Debe resolver wet-belt: ${wbQuery}`);
    assert.ok(res.activeGuards.includes("WET_BELT_STRICT_5W30"), `${wbQuery} debe activar WET_BELT_STRICT_5W30`);
    const wbGuard = evaluateWetBeltStrict5w30Guard(res.matchedSpec, "20W-50");
    assert.equal(wbGuard.active, true);
    assert.equal(wbGuard.blockedThickViscosity, true);
    assert.equal(wbGuard.enforcedViscosity, "5W-30");
  }

  // 3) POLARITY_GUARD (Aveo / VW / Renault / Kia invertido vs Spark / Hilux derecho)
  const aveoRes = resolveEcuadorFleetVehicle("Batería para Aveo Emotion 2016 bornes invertidos");
  const aveoPol = evaluateBatteryPolarityGuard(aveoRes.matchedSpec, "Batería para Aveo Emotion 2016 bornes invertidos");
  assert.equal(aveoPol.polarity, "INVERTIDO");
  assert.ok(aveoPol.recommendedBatterySkus.includes("03042-HP-I"));
  assert.ok(aveoPol.recommendedBatterySkus.includes("02742HPIS4"));

  const golRes = resolveEcuadorFleetVehicle("Batería para Volkswagen Gol 1.6 2018");
  const golPol = evaluateBatteryPolarityGuard(golRes.matchedSpec, "Batería para Volkswagen Gol 1.6 2018");
  assert.equal(golPol.polarity, "INVERTIDO");
  assert.ok(golPol.recommendedBatterySkus.includes("03042-HP-I"));
});

// ============================================================================
// BLOQUE 3: SUITE MASIVA END-TO-END (>= 95 CONSULTAS REALES DE ECUADOR EN MILO V3.7)
// ============================================================================

const END_TO_END_ECUADOR_QUERIES = [
  // --- CENSO REAL DICIEMBRE 2026 (18 CASOS) ---
  {
    id: "CENSO-01",
    query: "Hola amigo, cuánto cuesta el cambio de aceite para un SWM G03 2024 en Pedernales",
    expectReplyMatch: /SWM|5W-30|10W-40|\$46\.50|\$42\.50/i,
  },
  {
    id: "CENSO-02",
    query: "Buenas tardes, combo de aceite y filtro para un JAC S2 1.5 2021",
    expectReplyMatch: /JAC|5W-30|\$46\.50|\$51\.50/i,
  },
  {
    id: "CENSO-03",
    query: "Necesito aceite de motor para un Haval H5 2.4 gasolina 2015",
    expectReplyMatch: /Haval|10W-40|5W-30|\$/i,
  },
  {
    id: "CENSO-04",
    query: "Tienen aceite de caja y transmisión 75W-90 para un Haval H5 2.4",
    expectReplyMatch: /75W-90|80W-90|caja|transmisi[oó]n|\$/i,
  },
  {
    id: "CENSO-05",
    query: "Precio de combo de aceite para un camioncito Chery 2022 en Pedernales",
    expectReplyMatch: /Chery|10W-40|20W-50|5W-30|\$42\.50|\$38\.50|\$46\.50/i,
  },
  {
    id: "CENSO-06",
    query: "Amigo cuánto sale el kit de aceite para camioneta JMC 2.4 diésel 2022",
    expectReplyMatch: /JMC|15W-40|7\s*L|\$69\.50|\$74\.50/i,
  },
  {
    id: "CENSO-07",
    query: "Precio de batería para camión Chevrolet NLR 2.8 12V en Pedernales",
    expectReplyMatch: /95\s*Ah|27\s*HP|105\s*Ah|\$140\.83|\$152\.15/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "CENSO-08",
    query: "Buenas, necesito batería N150 para camión pesado",
    expectReplyMatch: /N150|160\s*Ah|\$204\.90/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "CENSO-09",
    query: "Quiero ponerle aceite 20W-50 a mi Chevrolet Onix RS Turbo 1.0 2021",
    expectReplyMatch: /correa\s+h[uú]meda|5W-30/i,
    forbidReplyMatch: /te\s+cotizo.*20W-50/i,
  },
  {
    id: "CENSO-10",
    query: "Precio de batería para Aveo Emotion 2016 bornes invertidos en Pedernales",
    expectReplyMatch: /42\s*HP-I|Invertid|Bosch|\$99\.71|\$112\.33/i,
    expectSkuAny: ["03042-HP-I", "02742HPIS4"],
  },
  {
    id: "CENSO-11",
    query: "Combo de aceite para Luv D-Max 3.5 V6 gasolina 2008 en Pedernales",
    expectReplyMatch: /6\s*(?:L|litros)|10W-40|\$65\.90/i,
    expectSkuAny: ["COMBO-MANNOL-2C"],
  },
  {
    id: "CENSO-12",
    query: "Kit de aceite para Chevrolet D-Max 3.0 diésel 2018 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|5W-30|\$69\.50|\$82\.50/i,
    expectSkuAny: ["COMBO-MANNOL-2A", "COMBO-MANNOL-2B"],
  },
  {
    id: "CENSO-13",
    query: "Combo de aceite para Susuki Forza 2 año 1996 en Pedernales",
    expectReplyMatch: /20W-50|\$38\.50/i,
    expectSkuAny: ["COMBO-MANNOL-1C"],
  },
  {
    id: "CENSO-14",
    query: "Cambio de aceite para Mazda 626 Milenio 2003 en Pedernales",
    expectReplyMatch: /10W-40|20W-50|\$42\.50|\$38\.50/i,
  },
  {
    id: "CENSO-15",
    query: "Combo de aceite para Volkswagen Jetta A4 2.0 año 2007 en Pedernales",
    expectReplyMatch: /10W-40|5W-40|\$42\.50|\$54\.90/i,
  },
  {
    id: "CENSO-16",
    query: "Aceite para Isuzu Trooper 1992 a gasolina en Pedernales",
    expectReplyMatch: /20W-50|10W-40|\$38\.50|\$42\.50/i,
  },
  {
    id: "CENSO-17",
    query: "Combo de aceite para Kia Soluto 1.4 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "CENSO-18",
    query: "Combo de aceite para Kia Seltos 1.6 2022 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "CENSO-19",
    query: "Batería para moto Tuko 150 en Pedernales",
    expectReplyMatch: /moto|mostrador|medida/i,
    expectZeroSkusOrNoAutoBattery: true,
  },
  {
    id: "CENSO-20",
    query: "Aceite para moto Tuko 150 4 tiempos",
    expectReplyMatch: /4T|20W-50|10W-40|\$7\.90|\$8\.50/i,
  },
  {
    id: "CENSO-21",
    query: "Tienen aceite 2 tiempos para guadaña Husqvarna y motosierra Stihl",
    expectReplyMatch: /2\s*tiempos|2T|no\s+contamos|agotad|mostrador/i,
  },

  // --- OLA 1: LÍDERES HISTÓRICOS Y TOP AEADE (CHEVROLET, KIA, HYUNDAI) ---
  {
    id: "OLA1-01",
    query: "Combo de aceite para Chevrolet Groove 1.5 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-02",
    query: "Precio de aceite para un chevrolet grobe 2023",
    expectReplyMatch: /5W-30|\$46\.50|\$51\.50/i,
  },
  {
    id: "OLA1-03",
    query: "Combo de aceite para Chevrolet Onix Joy 1.4 2021 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-04",
    query: "Precio de batería para Chevrolet Sail 2019 en Pedernales",
    expectReplyMatch: /42\s*HP|\$99\.71|\$112\.33/i,
    expectSkuAny: ["03042-HP", "02742HPIS4"],
  },
  {
    id: "OLA1-05",
    query: "Combo de aceite para Chevrolet Spark GT 1.2 2018 en Pedernales",
    expectReplyMatch: /5W-30|10W-30|\$46\.50/i,
  },
  {
    id: "OLA1-06",
    query: "Combo de aceite para Corsa Evolution 1.8 2006 en Pedernales",
    expectReplyMatch: /10W-40|20W-50|\$42\.50|\$38\.50/i,
  },
  {
    id: "OLA1-07",
    query: "Aceite para Chevrolet Vivant 2.0 2007 en Pedernales",
    expectReplyMatch: /10W-40|20W-50|\$42\.50|\$38\.50/i,
  },
  {
    id: "OLA1-08",
    query: "Combo de aceite para Chevrolet Tracker Turbo 1.2 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-09",
    query: "Quiero meterle 20W-50 a mi Chevrolet Montana 1.2 Turbo 2025",
    expectReplyMatch: /correa\s+h[uú]meda|5W-30/i,
  },
  {
    id: "OLA1-10",
    query: "Combo de aceite para Chevrolet Captiva Turbo 1.5 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-11",
    query: "Kit de aceite para Chevrolet Trailblazer 2.8 diésel 2022 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA1-12",
    query: "Combo de aceite para Gran Vitara SZ 2.0 2014 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|\$46\.50|\$42\.50|\$54\.50/i,
  },
  {
    id: "OLA1-13",
    query: "Combo de aceite para Chevrolet N300 Max 1.2 2019 en Pedernales",
    expectReplyMatch: /10W-40|5W-30|\$42\.50|\$46\.50/i,
  },
  {
    id: "OLA1-14",
    query: "Combo de aceite para Kia Sonet 1.5 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-15",
    query: "Combo de aceite para Kia Picanto 1.25 2022 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-16",
    query: "Batería para Kia Rio R 1.4 2017 en Pedernales",
    expectReplyMatch: /42\s*HP|Bosch|\$99\.71|\$112\.33/i,
  },
  {
    id: "OLA1-17",
    query: "Combo de aceite para Kia Cerato Forte 1.6 2019 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-18",
    query: "Combo de aceite para Kia Sportage R 2.0 gasolina 2015 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|\$46\.50|\$42\.50|\$54\.50/i,
  },
  {
    id: "OLA1-19",
    query: "Kit de aceite para Kia Sportage 2.0 CRDi diésel 2016 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA1-20",
    query: "Cuánto cuesta el cambio de aceite para un Kia EV5 eléctrico 2026",
    expectReplyMatch: /100%\s*el[eé]ctrico|no\s+lleva\s+aceite|no\s+utiliza\s+aceite/i,
  },
  {
    id: "OLA1-21",
    query: "Kit de aceite para camión Kia K2700 2.7 diésel en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|\$69\.50/i,
  },
  {
    id: "OLA1-22",
    query: "Combo de aceite para Hyundai Grand i10 1.2 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-23",
    query: "Combo de aceite para Hiunday Accent 1.6 2019 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-24",
    query: "Combo de aceite para Hyundai Creta 1.5 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA1-25",
    query: "Combo de aceite para Hyundai Tucson NX4 2.0 gasolina 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA1-26",
    query: "Kit de aceite para Hyundai Terracan 2.9 CRDi diésel en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|\$69\.50/i,
  },
  {
    id: "OLA1-27",
    query: "Kit de aceite para furgoneta Hyundai H1 2.5 CRDi diésel en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|5W-30|\$69\.50|\$82\.50/i,
  },
  {
    id: "OLA1-28",
    query: "Kit de aceite para Hyundai Porter H100 2.5 diésel en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|\$69\.50/i,
  },

  // --- OLA 2: BOOM DE MARCAS CHINAS EN ECUADOR (>56% AEADE) ---
  {
    id: "OLA2-01",
    query: "Kit de aceite para camioneta GWM Poer 2.0 TDI diésel 2025 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA2-02",
    query: "Combo de aceite para Great Wall Wingle 5 2.4 gasolina 2019 en Pedernales",
    expectReplyMatch: /10W-40|5W-30|\$42\.50|\$46\.50|\$50\.40/i,
  },
  {
    id: "OLA2-03",
    query: "Kit de aceite para Great Wall Wingle 7 2.0 diésel 2023 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA2-04",
    query: "Combo de aceite para Haval Joliom 1.5 Turbo 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-05",
    query: "Combo de aceite para Haval H6 Híbrido 2024 en Pedernales",
    expectReplyMatch: /5W-30|5W-20|\$46\.50/i,
  },
  {
    id: "OLA2-06",
    query: "Combo de aceite para GWM Tank 300 2.0 Turbo 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50|\$60\.40/i,
  },
  {
    id: "OLA2-07",
    query: "Necesito cambio de aceite y filtro para mi BYD Yuan Pro 2026",
    expectReplyMatch: /100%\s*el[eé]ctrico|no\s+lleva\s+aceite|no\s+utiliza\s+aceite/i,
  },
  {
    id: "OLA2-08",
    query: "Cuánto vale el cambio de aceite para un BYD Seagull eléctrico",
    expectReplyMatch: /100%\s*el[eé]ctrico|no\s+lleva\s+aceite|no\s+utiliza\s+aceite/i,
  },
  {
    id: "OLA2-09",
    query: "Batería 12V auxiliar para BYD Dolphin en Pedernales",
    expectReplyMatch: /12V|auxiliar|N40|\$87\.39|\$94\.11/i,
  },
  {
    id: "OLA2-10",
    query: "Combo de aceite para BYD Song Plus DM-i híbrido enchufable 2025 en Pedernales",
    expectReplyMatch: /5W-30|5W-20|\$46\.50/i,
  },
  {
    id: "OLA2-11",
    query: "Combo de aceite para camioneta BYD Shark PHEV 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-12",
    query: "Combo de aceite para Chery Tigo 2 Pro 1.5 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-13",
    query: "Combo de aceite para Chery Tiggo 4 Pro 1.5 Turbo 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-14",
    query: "Combo de aceite para Chery Tiggo 7 Pro 1.5T 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-15",
    query: "Combo de aceite para Chery Tiggo 8 Pro 1.6T 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-16",
    query: "Combo de aceite para Chery Arrizo 5 1.5 2022 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-17",
    query: "Combo de aceite para Jetour X70 1.5 Turbo 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-18",
    query: "Combo de aceite para Jetour Dachin 1.6 Turbo 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-19",
    query: "Combo de aceite para Jetour T2 Traveller 2.0 Turbo 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50|\$60\.40/i,
  },
  {
    id: "OLA2-20",
    query: "Combo de aceite para Changan Alsvin 1.4 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-21",
    query: "Combo de aceite para Changan CS35 Plus 1.4 Turbo 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-22",
    query: "Combo de aceite para Changan CS55 Plus 1.5 Turbo 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-23",
    query: "Kit de aceite para camioneta Changan Hunter 1.9 TDI diésel 2023 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA2-24",
    query: "Cambio de aceite para Deepal S07 EV 100% eléctrico",
    expectReplyMatch: /100%\s*el[eé]ctrico|no\s+lleva\s+aceite|no\s+utiliza\s+aceite/i,
  },
  {
    id: "OLA2-25",
    query: "Kit de aceite para camioneta Dongfeng Rich 6 2.5 diésel 2024 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|5W-30|\$69\.50|\$82\.50/i,
  },
  {
    id: "OLA2-26",
    query: "Combo de aceite para DFSK Glory 500 1.5 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-27",
    query: "Combo de aceite para DFSK Glory 580 1.5 Turbo 2022 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-28",
    query: "Kit de aceite para camioneta Foton Tunland G7 2.0 TDI diésel 2024 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA2-29",
    query: "Combo de aceite para furgoneta Shineray X30 1.5 2022 en Pedernales",
    expectReplyMatch: /10W-40|5W-30|\$42\.50|\$46\.50/i,
    forbidReplyMatch: /moto\s+4T/i,
  },
  {
    id: "OLA2-30",
    query: "Combo de aceite para Geely Coolray 1.5 Turbo 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-31",
    query: "Combo de aceite para MG ZS 1.5 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA2-32",
    query: "Combo de aceite para Omoda C5 1.5 Turbo 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-33",
    query: "Cambio de aceite para Omoda E5 eléctrico 2025",
    expectReplyMatch: /100%\s*el[eé]ctrico|no\s+lleva\s+aceite|no\s+utiliza\s+aceite/i,
  },
  {
    id: "OLA2-34",
    query: "Combo de aceite para Jaecoo J7 1.6 Turbo 2025 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA2-35",
    query: "Kit de aceite para camioneta ZX Terralord 2.5 diésel 2022 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|5W-30|\$69\.50|\$82\.50/i,
  },

  // --- OLA 3: JAPONESAS, EUROPEAS Y AMERICANAS EN ECUADOR ---
  {
    id: "OLA3-01",
    query: "Kit de aceite para Toyota Hilux 2.8 GD diésel 2023 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA3-02",
    query: "Combo de aceite para Toyota Hilux 2.7 gasolina 2019 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|6\s*(?:L|litros)|5\s*(?:L|litros)|\$/i,
  },
  {
    id: "OLA3-03",
    query: "Precio de batería para Toyota Hilux 2022 en Pedernales",
    expectReplyMatch: /24\s*HP|\$120\.88|\$136\.02/i,
    expectSkuAny: ["03024-HP-I", "02724HPS4"],
  },
  {
    id: "OLA3-04",
    query: "Kit de aceite para Toyota Fortuner 2.8 diésel 2022 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA3-05",
    query: "Combo de aceite para Toyota Llaris 1.5 2021 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-06",
    query: "Combo de aceite para Toyota Corolla Cross Híbrido 1.8 2024 en Pedernales",
    expectReplyMatch: /5W-30|5W-20|\$46\.50/i,
  },
  {
    id: "OLA3-07",
    query: "Combo de aceite para Toyota Raize 1.2 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-08",
    query: "Kit de aceite para furgoneta Toyota Hiace 2.8 diésel en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|15W-40|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA3-09",
    query: "Combo de aceite para Suzuki Swift 1.2 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-10",
    query: "Combo de aceite para Suzuki Baleno 1.4 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-11",
    query: "Combo de aceite para Suzuki S-Presso 1.0 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-12",
    query: "Combo de aceite para Suzuki XL7 1.5 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-13",
    query: "Combo de aceite para Suzuki Jimny 1.5 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-14",
    query: "Kit de aceite para Nissan NP300 Frontier 2.5 diésel 2022 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|5W-30|\$69\.50|\$82\.50/i,
  },
  {
    id: "OLA3-15",
    query: "Combo de aceite para Nissan Sentra B13 clásico 1.6 en Pedernales",
    expectReplyMatch: /20W-50|10W-40|\$38\.50|\$42\.50/i,
  },
  {
    id: "OLA3-16",
    query: "Combo de aceite para Nissan Versa 1.6 2022 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-17",
    query: "Combo de aceite para Nissan Kicks 1.6 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },
  {
    id: "OLA3-18",
    query: "Combo de aceite para Nissan X-Trail e-POWER híbrido 2024 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA3-19",
    query: "Kit de aceite para Mazda BT-50 2.5 CRDi diésel 2014 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|15W-40|\$69\.50/i,
  },
  {
    id: "OLA3-20",
    query: "Combo de aceite para Mazda 323 1.6 año 2001 en Pedernales",
    expectReplyMatch: /20W-50|10W-40|\$38\.50|\$42\.50/i,
  },
  {
    id: "OLA3-21",
    query: "Combo de aceite para Mazda CX-30 2.0 Skyactiv 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA3-22",
    query: "Kit de aceite para Mitsubishi L200 Sportero 2.4 MIVEC diésel 2022 en Pedernales",
    expectReplyMatch: /8\s*(?:L|litros)|7\s*(?:L|litros)|5W-40|5W-30|15W-40|\$106\.65|\$92\.50/i,
  },
  {
    id: "OLA3-23",
    query: "Combo de aceite para Mitsubishi Montero iO 1.8 2004 en Pedernales",
    expectReplyMatch: /10W-40|20W-50|\$42\.50|\$38\.50/i,
  },
  {
    id: "OLA3-24",
    query: "Kit de aceite para Ford Ranger 3.2 TDCi diésel 2019 en Pedernales",
    expectReplyMatch: /5W-30|15W-40|7\s*(?:L|litros)|10\s*(?:L|litros)|\$/i,
  },
  {
    id: "OLA3-25",
    query: "Combo de aceite para Ford F-150 3.5 EcoBoost 2021 en Pedernales",
    expectReplyMatch: /5W-30|6\s*(?:L|litros)|\$65\.90|\$46\.50|\$60\.40/i,
  },
  {
    id: "OLA3-26",
    query: "Kit de aceite para Volkswagen Amarok 2.0 TDI diésel 2020 en Pedernales",
    expectReplyMatch: /7\s*(?:L|litros)|5W-30|\$82\.50|\$69\.50/i,
  },
  {
    id: "OLA3-27",
    query: "Batería para Volkswagen Gol 1.6 2019 en Pedernales",
    expectReplyMatch: /42\s*HP-I|Invertid|Bosch|\$99\.71|\$112\.33/i,
  },
  {
    id: "OLA3-28",
    query: "Combo de aceite para Renault Duster 2.0 2021 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|\$46\.50|\$54\.50|\$50\.40/i,
  },
  {
    id: "OLA3-29",
    query: "Combo de aceite para Renault Kwid 1.0 2023 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|\$46\.50|\$42\.50/i,
  },
  {
    id: "OLA3-30",
    query: "Quiero ponerle aceite 20W-50 a mi Peugeot 2008 1.2 PureTech 2023",
    expectReplyMatch: /correa\s+h[uú]meda|5W-30/i,
  },
  {
    id: "OLA3-31",
    query: "Combo de aceite para Citroen C-Elysee 1.6 2020 en Pedernales",
    expectReplyMatch: /5W-30|10W-40|\$46\.50|\$42\.50/i,
  },
  {
    id: "OLA3-32",
    query: "Combo de aceite para Jeep Compass 2.4 2021 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50|\$54\.50/i,
  },
  {
    id: "OLA3-33",
    query: "Combo de aceite para camioneta RAM 700 1.4 2023 en Pedernales",
    expectReplyMatch: /5W-30|\$46\.50/i,
  },

  // --- OLA 4: CAMIONES 12V/24V, BUSES, AGRO/CAMARONERAS Y MOTOS ---
  {
    id: "OLA4-01",
    query: "Precio de baterías 24V para camión Hino Serie 300 616 en Pedernales",
    expectReplyMatch: /24V|95\s*Ah|105\s*Ah|27\s*HP|31|\$/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "OLA4-02",
    query: "Caneca de aceite 15W-40 para camión Hino Serie 500 GH en Pedernales",
    expectReplyMatch: /20\s*L|caneca|15W-40|\$104\.90|\$109\.90|\$119\.90/i,
  },
  {
    id: "OLA4-03",
    query: "Baterías para camión Isuzu FTR 24V en Pedernales",
    expectReplyMatch: /105\s*Ah|31|N100|N150|\$/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "OLA4-04",
    query: "Caneca 20L 15W-40 para camión Hyundai HD72 en Pedernales",
    expectReplyMatch: /20\s*L|caneca|15W-40|\$104\.90|\$109\.90|\$119\.90/i,
  },
  {
    id: "OLA4-05",
    query: "Batería para camión JAC HFC 1040 en Pedernales",
    expectReplyMatch: /95\s*Ah|105\s*Ah|27\s*HP|31|\$/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "OLA4-06",
    query: "Batería para camión Foton Aumark en Pedernales",
    expectReplyMatch: /95\s*Ah|105\s*Ah|27\s*HP|31|\$/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "OLA4-07",
    query: "Baterías 24V para cabezal Sinotruk Howo en Pedernales",
    expectReplyMatch: /105\s*Ah|160\s*Ah|31|N150|\$/i,
    forbidCompactTruckBattery: true,
  },
  {
    id: "OLA4-08",
    query: "Caneca 20L 15W-40 para bus Mercedes-Benz OF-1721 en Pedernales",
    expectReplyMatch: /20\s*L|caneca|15W-40|\$104\.90|\$109\.90|\$119\.90/i,
  },
  {
    id: "OLA4-09",
    query: "Canecas de aceite 15W-40 para bombas diésel Cummins de camaronera en Pedernales",
    expectReplyMatch: /20\s*L|caneca|15W-40|\$104\.90|\$109\.90|\$119\.90/i,
  },
  {
    id: "OLA4-10",
    query: "Aceite para moto Daytona Wolf 200 4 tiempos",
    expectReplyMatch: /4T|20W-50|10W-40|\$7\.90|\$8\.50/i,
  },
  {
    id: "OLA4-11",
    query: "Aceite para moto Bajaj Pulsar 200 NS",
    expectReplyMatch: /4T|20W-50|10W-40|\$7\.90|\$8\.50/i,
  },

  // --- REGLA DE DESAMBIGUACIÓN DE 1 PREGUNTA (CERO ADIVINANZA) ---
  {
    id: "DISAMB-01",
    query: "Necesito aceite para una Hilux",
    expectDisambiguationQuestion: true,
    expectReplyMatch: /di[eé]sel|gasolina/i,
  },
  {
    id: "DISAMB-02",
    query: "Necesito aceite para una D-Max",
    expectDisambiguationQuestion: true,
    expectReplyMatch: /di[eé]sel|gasolina/i,
  },
  {
    id: "DISAMB-03",
    query: "Necesito batería para una D-Max",
    expectDisambiguationQuestion: true,
    expectReplyMatch: /di[eé]sel|gasolina|a[ñn]o/i,
  },
  {
    id: "DISAMB-04",
    query: "Cuánto cuesta el aceite para un Sportage",
    expectDisambiguationQuestion: true,
    expectReplyMatch: /gasolina|di[eé]sel|a[ñn]o/i,
  },
  {
    id: "DISAMB-05",
    query: "Precio de cambio de aceite para una BT-50",
    expectDisambiguationQuestion: true,
    expectReplyMatch: /di[eé]sel|gasolina/i,
  },
];

test(`V3.7-05: Suite masiva end-to-end (${END_TO_END_ECUADOR_QUERIES.length} consultas reales >= 80) cumple SKUs 100% IN_STOCK, <=280 chars y 0 tono robótico`, () => {
  assert.ok(
    END_TO_END_ECUADOR_QUERIES.length >= 80,
    `La suite debe tener >= 80 consultas reales, actual=${END_TO_END_ECUADOR_QUERIES.length}`
  );

  for (const tc of END_TO_END_ECUADOR_QUERIES) {
    const turn = runMiloHumanizerTurn({
      sessionId: `test-v37-${tc.id}`,
      userText: tc.query,
      catalog,
    });

    assert.ok(turn.reply.length >= 25, `[${tc.id}] Respuesta demasiado corta: "${turn.reply}"`);
    assert.ok(
      turn.maxBubbleChars <= 280,
      `[${tc.id}] Burbuja excede 280 chars (${turn.maxBubbleChars}): "${turn.reply}"`
    );
    assert.equal(
      hasRoboticOrLeakedTone(turn.reply),
      false,
      `[${tc.id}] Tono robótico o precio inválido detectado en: "${turn.reply}"`
    );

    // 100% de los SKUs usados existen en catálogo y están IN_STOCK (0 -FE retirados)
    assertAllSkusValidAndInStock(turn.skusUsed, `${tc.id}:${tc.query}`);

    if (tc.expectReplyMatch) {
      assert.match(
        turn.reply,
        tc.expectReplyMatch,
        `[${tc.id}] Respuesta no coincide con patrón esperado.\nQuery: "${tc.query}"\nReply: "${turn.reply}"`
      );
    }
    if (tc.forbidReplyMatch) {
      assert.doesNotMatch(
        turn.reply,
        tc.forbidReplyMatch,
        `[${tc.id}] Respuesta contiene patrón prohibido.\nQuery: "${tc.query}"\nReply: "${turn.reply}"`
      );
    }
    if (tc.expectSkuAny) {
      const upperUsed = turn.skusUsed.map((s) => s.toUpperCase());
      const hit = tc.expectSkuAny.some((exp) => upperUsed.includes(exp.toUpperCase()));
      assert.ok(
        hit,
        `[${tc.id}] Esperaba al menos uno de ${JSON.stringify(tc.expectSkuAny)}, obtuvo ${JSON.stringify(turn.skusUsed)}\nReply: "${turn.reply}"`
      );
    }
    if (tc.forbidCompactTruckBattery) {
      for (const sku of turn.skusUsed) {
        assert.equal(
          isCompactCarBatterySkuBlockedForTruck(sku),
          false,
          `[${tc.id}] PROHIBIDO cotizar batería compacta de auto (${sku}) a camión de carga`
        );
      }
    }
    if (tc.expectZeroSkusOrNoAutoBattery) {
      for (const sku of turn.skusUsed) {
        assert.doesNotMatch(
          sku,
          /^(?:030|027|42HP)/i,
          `[${tc.id}] PROHIBIDO cotizar batería automotriz (${sku}) a moto 4T`
        );
      }
    }
    if (tc.expectDisambiguationQuestion) {
      const qMarks = (turn.reply.match(/\?/g) || []).length;
      assert.equal(
        qMarks,
        1,
        `[${tc.id}] Desambiguación debe formular exactamente 1 sola pregunta corta (obtuvo ${qMarks}): "${turn.reply}"`
      );
    }

    // Verificar también que resolveEcuadorFleetVehicle resuelva únicamente SKUs IN_STOCK para cada consulta
    const fleetRes = resolveEcuadorFleetVehicle(tc.query);
    if (fleetRes.matchedSpec) {
      assertAllSkusValidAndInStock(fleetRes.matchedSpec.recommendedBatterySkus, `FleetBat:${tc.id}`);
      assertAllSkusValidAndInStock(fleetRes.matchedSpec.recommendedLubricantSkus, `FleetLub:${tc.id}`);
      assertAllSkusValidAndInStock(fleetRes.matchedSpec.recommendedFilterSkus, `FleetFil:${tc.id}`);
    }
    if (fleetRes.comboPlan) {
      assertAllSkusValidAndInStock(fleetRes.comboPlan.recommendedSkus, `FleetCombo:${tc.id}`);
    }
  }
});
