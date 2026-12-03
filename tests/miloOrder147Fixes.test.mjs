import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  runMiloHumanizerTurn,
  normalizeEcuadorianHumanCopy,
  hasRoboticOrLeakedTone,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf-8")
);
const hermesCatalogSrc = fs.readFileSync(
  path.join(__dirname, "../src/lib/hermesCatalog.ts"),
  "utf-8"
);

// === BUG 1: Auto "no prende / varado / sin batería" -> SIEMPRE baterías domicilio gratis ($89.74 / $112.33), 0 aceite ===
test("147-01: Chevrolet Sail 'no prende / varada' en Pedernales cotiza baterías ($89.74/$112.33), JAMÁS aceite", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_01",
    userText: "Hola buenas noches, estoy varada con mi Chevrolet Sail 2019 bajo la lluvia por el malecón de Pedernales, no prende.",
    catalog,
  });
  assert.match(t1.reply, /\$89\.74/);
  assert.match(t1.reply, /\$112\.33/);
  assert.match(t1.reply, /domicilio\s+gratis/i);
  assert.doesNotMatch(t1.reply, /aceite|mannol|5w-?30|\$46\.50/i);
  assert.doesNotMatch(t1.reply, /lo confirmo en el cat[aá]logo/i);
});

test("147-02: Turno 2 emergencia Sail confirmando batería usada devuelve precio exacto $89.74 y JAMÁS 'lo confirmo en el catálogo'", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_02",
    userText: "Estoy varada con mi Chevrolet Sail 2019 en Pedernales, no prende.",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "s147_02",
    userText: "Sí entrego la batería vieja. ¿Cuánto me sale la Ecuador con instalación aquí mismo?",
    catalog,
    prevState: t1.state,
  });
  assert.match(t2.reply, /\$89\.74/);
  assert.match(t2.reply, /35%/);
  assert.doesNotMatch(t2.reply, /lo confirmo en el cat[aá]logo/i);
});

test("147-03: Auto 'sin batería / no arranca' sin marca también activa emergencia eléctrica con $89.74/$112.33", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_03",
    userText: "Me quedé sin batería en Pedernales, mi carro no arranca.",
    catalog,
  });
  assert.match(t1.reply, /\$89\.74/);
  assert.match(t1.reply, /\$112\.33/);
  assert.doesNotMatch(t1.reply, /aceite|mannol/i);
});

// === BUG 2: Flota 3 baterías 65Ah ($320.67) + confirmación transferencia SIN reset 'Hola! Qué gusto saludarte' ===
test("147-04: Flota camaronera cotiza 3 baterías Ecuador 65Ah dejando 3 usadas = $320.67 exactos c/IVA", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_04",
    userText: "Buenos días, administro una camaronera cerca de Pedernales y necesito cotizar 3 baterías de 65 amperios Ecuador entregando las 3 usadas, con factura electrónica SRI.",
    catalog,
  });
  assert.match(t1.reply, /\$320\.67/);
  assert.match(t1.reply, /\$106\.89/);
  assert.match(t1.reply, /65Ah|65\s*Ah/i);
  assert.equal(t1.quotedTotalUsd, 320.67);
});

test("147-05: Turno 2 confirmación transferencia en flota mantiene memoria ($320.67) y pide RUC/comprobante (0 reset saludo)", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_05",
    userText: "Necesito cotizar 3 baterías de 65 amperios Ecuador entregando las 3 usadas en Pedernales, con factura SRI.",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "s147_05",
    userText: "Excelente, emitimos transferencia bancaria y pasamos retirando hoy en Vía al Carmen.",
    catalog,
    prevState: t1.state,
  });
  assert.match(t2.reply, /\$320\.67/);
  assert.match(t2.reply, /RUC/i);
  assert.match(t2.reply, /comprobante/i);
  assert.doesNotMatch(t2.reply, /^¡?hola[!,.]?\s*qu[eé]\s+gusto\s+saludarte/i);
});

test("147-06: Flota 2 baterías Bosch S4 64Ah con usadas calcula 2 x $136.02 = $272.04 y conserva tope 25% Bosch", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_06",
    userText: "Cotízame 2 baterías Bosch de 64 amperios entregando las 2 usadas en Pedernales.",
    catalog,
  });
  assert.match(t1.reply, /\$272\.04/);
  assert.match(t1.reply, /25%/);
  assert.doesNotMatch(t1.reply, /35%|30%/);
});

// === BUG 3: Mazda BT-50 / D-Max / Hilux 64Ah/65Ah SIEMPRE Grupo 24 ($136.02 Bosch / $106.89 Ecuador), JAMÁS 55Ah ($112.33) ===
test("147-07: Mazda BT-50 pidiendo Bosch S4 64 amperios cotiza Grupo 24 ($136.02 / $145.09), JAMÁS 55Ah ($112.33)", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_07",
    userText: "Buenas, ¿tienen batería Bosch S4 de 64 amperios para Mazda BT-50 en Pedernales?",
    catalog,
  });
  assert.match(t1.reply, /\$136\.02/);
  assert.match(t1.reply, /\$145\.09/);
  assert.doesNotMatch(t1.reply, /55Ah|\$112\.33|\$89\.74/i);
});

test("147-08: Turno 2 Mazda BT-50 confirmando entrega de usada mantiene Grupo 24 ($136.02), JAMÁS baja a 55Ah ($112.33)", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_08",
    userText: "Buenas, ¿tienen batería Bosch S4 de 64 amperios para Mazda BT-50 en Pedernales?",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "s147_08",
    userText: "Listo gracias, para la quincena apenas cobre paso por Vía al Carmen por esa batería Bosch dejando mi usada.",
    catalog,
    prevState: t1.state,
  });
  assert.match(t2.reply, /\$136\.02/);
  assert.doesNotMatch(t2.reply, /55Ah|\$112\.33/i);
});

test("147-09: Chevrolet D-Max y Toyota Hilux 4x4 mantienen siempre Grupo 24 ($106.89 Ecuador / $136.02 Bosch)", () => {
  const dmax = runMiloHumanizerTurn({
    sessionId: "s147_09a",
    userText: "Necesito batería para mi Chevrolet D-Max 2021 diésel en Pedernales.",
    catalog,
  });
  const hilux = runMiloHumanizerTurn({
    sessionId: "s147_09b",
    userText: "Precio de batería para Toyota Hilux 2022 en Pedernales.",
    catalog,
  });
  for (const r of [dmax, hilux]) {
    assert.match(r.reply, /\$106\.89/);
    assert.match(r.reply, /\$136\.02/);
    assert.doesNotMatch(r.reply, /55Ah|\$112\.33|\$89\.74/i);
  }
});

// === BUG 4: Taxista / urgencia en Pedernales -> instalación express 10-15 min en local, ZERO <48h envío nacional ===
test("147-10: Taxista en Pedernales preguntando minutos de instalación recibe 10 a 15 minutos express y ZERO <48h", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_10",
    userText: "Amigo estoy trabajando en mi taxi Aveo en el centro de Pedernales y la batería ya no da más.",
    catalog,
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "s147_10",
    userText: "De una, necesito volver a trabajar ya. ¿En cuántos minutos la instalan en el local?",
    catalog,
    prevState: t1.state,
  });
  assert.match(t2.reply, /10\s*a\s*15\s*minutos/i);
  assert.doesNotMatch(t2.reply, /48h|30\s*a\s*45|env[ií]o\s+nacional/i);
});

test("147-11: Cliente en Pedernales cotizando combo 5W-30 NO recibe '<48h' ni 'envío gratis a Pedernales (<48h)'", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_11",
    userText: "Hola, ¿cuánto cuesta el cambio completo de aceite sintético 5W-30 para un Kia Rio 2020 en Pedernales?",
    catalog,
  });
  assert.match(t1.reply, /\$46\.50/);
  assert.doesNotMatch(t1.reply, /48h/i);
});

// === BUG 5: Solicitud doble (aceite 5W-30 + revisar batería) -> cotiza AMBOS ($46.50 + escaneo $0 gratis) ===
test("147-12: Solicitud doble Chevrolet Tracker (revisar batería + cambiar aceite 5W-30) cotiza $46.50 Y escaneo $0 GRATIS", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_12",
    userText: "Mañana salgo temprano de Pedernales a Quito en una Chevrolet Tracker 2022. ¿Me pueden revisar batería y cambiar aceite 5W-30 hoy?",
    catalog,
  });
  assert.match(t1.reply, /\$46\.50/);
  assert.match(t1.reply, /escaneo.*bater[ií]a.*\$0\s*GRATIS|bater[ií]a.*gratis/i);
  assert.match(t1.reply, /alternador/i);
});

test("147-13: Solicitud doble Toyota Fortuner (aceite sintético + revisión batería) cotiza combo Y chequeo gratis", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_13",
    userText: "Hola, quiero saber cuánto cuesta el mantenimiento de aceite sintético 5W-30 y revisión de batería para una Toyota Fortuner en Pedernales.",
    catalog,
  });
  assert.match(t1.reply, /\$46\.50/);
  assert.match(t1.reply, /\$0\s*GRATIS/i);
  assert.match(t1.reply, /\$106\.89/);
});

// === BUG 6: Cero paréntesis robóticos internos '(Sólo esa duda...)' + mensajes pre-llenados Meta Ads ===
test("147-14: Normalizador elimina '(Sólo esa duda para buscar el kit correcto)' y '(Sólo necesito esa especificación...)'", () => {
  const dirty1 = "¿Es gasolina o diésel el motor del Tucson 2021? (Sólo esa duda para buscar el kit correcto).";
  const dirty2 = "¿Me confirmas gasolina o diésel? (Sólo necesito esa especificación para buscar el aceite).";
  const clean1 = normalizeEcuadorianHumanCopy(dirty1);
  const clean2 = normalizeEcuadorianHumanCopy(dirty2);
  assert.doesNotMatch(clean1, /\(s[oó]lo/i);
  assert.doesNotMatch(clean2, /\(s[oó]lo/i);
  assert.equal(hasRoboticOrLeakedTone(dirty1), true);
  assert.equal(hasRoboticOrLeakedTone(clean1), false);
});

test("147-15: Mensaje pre-llenado Meta Ad V13 Baterías Domicilio [AD-V13-BAT] atribuye y cotiza $89.74 / $112.33", () => {
  assert.match(hermesCatalogSrc, /adTag:\s*"AD-V13-BAT"/);
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_15",
    userText: "[AD-V13-BAT] Hola Milo, vi el anuncio de Baterías a domicilio GRATIS en Pedernales.",
    catalog,
  });
  assert.equal(t1.state.ad_tag, "AD-V13-BAT");
  assert.match(t1.reply, /\$89\.74/);
  assert.match(t1.reply, /\$112\.33/);
});

test("147-16: Mensaje pre-llenado Meta Ad V13 Camionetas 4x4 Grupo 24 [AD-V13-4X4] atribuye y cotiza $106.89 / $136.02", () => {
  assert.match(hermesCatalogSrc, /adTag:\s*"AD-V13-4X4"/);
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_16",
    userText: "[AD-V13-4X4] Hola Milo, vi el anuncio de Baterías Grupo 24 para camionetas 4x4 en Pedernales.",
    catalog,
  });
  assert.equal(t1.state.ad_tag, "AD-V13-4X4");
  assert.match(t1.reply, /\$106\.89/);
  assert.match(t1.reply, /\$136\.02/);
});

test("147-17: Mensaje pre-llenado Meta Ad V13 Combo MANNOL 5W-30 [AD-V13-5W30] atribuye y cotiza $46.50 c/IVA", () => {
  assert.match(hermesCatalogSrc, /adTag:\s*"AD-V13-5W30"/);
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_17",
    userText: "[AD-V13-5W30] Hola Milo, vi el anuncio del Combo Alemán MANNOL 5W-30 a $46.50 en Pedernales.",
    catalog,
  });
  assert.equal(t1.state.ad_tag, "AD-V13-5W30");
  assert.match(t1.reply, /\$46\.50/);
  assert.doesNotMatch(t1.reply, /48h/i);
});

test("147-18: Mensaje pre-llenado Meta Ad V13 Kit Exacto 7L Diésel [AD-V13-7L] atribuye y cotiza $69.50 / $92.50", () => {
  assert.match(hermesCatalogSrc, /adTag:\s*"AD-V13-7L"/);
  const t1 = runMiloHumanizerTurn({
    sessionId: "s147_18",
    userText: "[AD-V13-7L] Hola Milo, vi el anuncio del Kit Exacto 7 Litros MANNOL Turbo Diésel en Pedernales.",
    catalog,
  });
  assert.equal(t1.state.ad_tag, "AD-V13-7L");
  assert.match(t1.reply, /\$69\.50/);
  assert.match(t1.reply, /\$92\.50/);
});
