import assert from "node:assert/strict";
import test from "node:test";
import { normalizeEcuadorianHumanCopy } from "../src/lib/miloHumanizerV2.ts";

test("bloquea 35% en Bosch y exige 25% máximo", () => {
  const fixed = normalizeEcuadorianHumanCopy(
    "Te llevas la Bosch S4 de 64 amperios con el descuento por entrega usada (35% sobre PVP con IVA)."
  );
  assert.doesNotMatch(fixed, /35%/);
  assert.match(fixed, /25%/);
});

test("bloquea $5.55 en combo MANNOL 5W-30 + filtro Advance", () => {
  const fixed = normalizeEcuadorianHumanCopy(
    "El combo incluye aceite alemán MANNOL 5W-30 + filtro Advance + regalo. El precio total con IVA es de *$5.55*."
  );
  assert.doesNotMatch(fixed, /5\.55/);
  assert.match(fixed, /46\.50/);
});

test("elimina fuga de prompt '(Sólo 1 línea)' y frase robótica 'entiendo que urgente es'", () => {
  const a = normalizeEcuadorianHumanCopy("¿Es gasolina o diésel? (Sólo 1 línea).");
  assert.doesNotMatch(a, /1\s*l[ií]nea/i);
  const b = normalizeEcuadorianHumanCopy("Segundo, entiendo que urgente es. En 10 minutos instalamos.");
  assert.doesNotMatch(b, /entiendo que urgente es/i);
  assert.match(b, /te resolvemos de inmediato/i);
});
