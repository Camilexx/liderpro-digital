import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  runMiloHumanizerTurn,
  normalizeEcuadorianHumanCopy,
  hasInvalidBatteryDiscountPrice,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf-8")
);

test("151-01: hasInvalidBatteryDiscountPrice detecta $67.30 y cualquier batería < $85.00", () => {
  assert.equal(
    hasInvalidBatteryDiscountPrice("Con batería usada entrega: Batería Ecuador 55Ah $67.30 c/IVA (25% de descuento)."),
    true
  );
  assert.equal(
    hasInvalidBatteryDiscountPrice("Batería Ecuador 55Ah $89.74 (-25% con usada)"),
    true
  );
  assert.equal(
    hasInvalidBatteryDiscountPrice("Para tu Chevrolet Sail: Batería Ecuador 55Ah $89.74 (-35% con usada) o Bosch S4 55Ah $112.33 (-25% con usada) c/IVA."),
    false
  );
});

test("151-02: normalizeEcuadorianHumanCopy preserva -35% de Ecuador cuando Bosch -25% está en la misma oración", () => {
  const input =
    "Para tu Chevrolet Sail: Batería Ecuador 55Ah $89.74 (-35% con usada) o Bosch S4 55Ah $112.33 (-25% con usada) c/IVA.";
  const out = normalizeEcuadorianHumanCopy(input);
  assert.match(out, /Ecuador 55Ah \$89\.74 \(-35% con usada\)/);
  assert.match(out, /Bosch S4 55Ah \$112\.33 \(-25% con usada\)/);
  assert.doesNotMatch(out, /\$67\.30/);
});

test("151-03: Emergencia Chevrolet Sail Turno 1 + Turno 2 confirmando usada devuelve $89.74 exacto y JAMÁS $67.30 ni < $85", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s151_03",
    userText: "Estoy varada con mi Chevrolet Sail 2019 en Pedernales, no prende.",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "s151_03",
    userText: "Sí entrego la batería vieja. ¿Cuánto me sale la Ecuador con instalación aquí mismo?",
    catalog,
    prevState: t1.state,
  });
  for (const r of [t1.reply, t2.reply]) {
    assert.equal(hasInvalidBatteryDiscountPrice(r), false, `Precio inválido detectado en: ${r}`);
    assert.doesNotMatch(r, /\$67\.30/);
  }
  assert.match(t1.reply, /Ecuador 55Ah \$89\.74 \(-35%/);
  assert.match(t2.reply, /\$89\.74/);
  assert.match(t2.reply, /-35%/);
});

test("151-04: Todos los grupos oficiales 55Ah y 64Ah/65Ah devuelven precios exactos SRI (>= $89.74, 0 < $85.00)", () => {
  const prompts = [
    "Precio batería para Chevrolet Sail 2019 en Pedernales.",
    "Precio batería Bosch S4 para Suzuki Grand Vitara 2018 en Pedernales.",
    "Necesito batería para mi Chevrolet D-Max 2021 diésel en Pedernales.",
    "¿Tienen batería Bosch S4 de 64 amperios para Mazda BT-50 en Pedernales?",
  ];
  const expected = [/\$89\.74.*\$96\.64/, /\$112\.33.*\$119\.82/, /\$106\.89.*\$115\.12/, /\$136\.02.*\$145\.09/];
  prompts.forEach((p, idx) => {
    const res = runMiloHumanizerTurn({ sessionId: `s151_04_${idx}`, userText: p, catalog });
    assert.match(res.reply, expected[idx]);
    assert.equal(hasInvalidBatteryDiscountPrice(res.reply), false, `Precio < $85 en: ${res.reply}`);
  });
});
