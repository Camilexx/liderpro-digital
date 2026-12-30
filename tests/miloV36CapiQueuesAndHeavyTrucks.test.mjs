import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildLifecycleCapiPayload,
  sendLifecycleCapiEvent,
} from "../src/lib/metaCapi.ts";
import {
  detectCargoTruckBatterySpec,
  isCompactCarBatterySkuBlockedForTruck,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

test("V3.6 Caso 1 — Camiones ligeros y pesados (NLR, NPR, NHR, NKR, FTR, N150, Hino, 300, 500, JMC, Sinotruk, JAC camión, Foton camión): BLOQUEO TOTAL de baterías compactas 42Ah–62Ah", () => {
  const truckPrompts = [
    { msg: "Buenas, necesito batería para un Chevrolet NLR 2020 en Pedernales", expectAsk12v24v: true },
    { msg: "Precio de batería para camión NPR 2019 en Quito", expectAsk12v24v: false },
    { msg: "Busco batería para un camión NHR diésel en Pedernales", expectAsk12v24v: true },
    { msg: "Necesito batería para Chevrolet NKR en Santo Domingo", expectAsk12v24v: false },
    { msg: "Cotíceme batería para un Isuzu FTR 2021", expectAsk12v24v: false },
    { msg: "Tienen batería N150 para camión pesado?", expectAsk12v24v: true },
    { msg: "Batería para camión Hino Dutro en Manta", expectAsk12v24v: false },
    { msg: "Necesito batería para un camión Serie 300", expectAsk12v24v: false },
    { msg: "Cotización de batería para Hino 500 en Guayaquil", expectAsk12v24v: false },
    { msg: "Buenas tardes, batería para un JMC camión 2022 en Pedernales", expectAsk12v24v: true },
    { msg: "Precio de baterías para Sinotruk 2023", expectAsk12v24v: false },
    { msg: "Busco batería para JAC camión HFC 1040 en Esmeraldas", expectAsk12v24v: true },
    { msg: "Necesito batería para Foton camión Aumark en Quito", expectAsk12v24v: true },
  ];

  for (const item of truckPrompts) {
    const spec = detectCargoTruckBatterySpec(item.msg);
    assert.equal(spec.isCargoTruck, true, `Debe detectar camión de carga en: ${item.msg}`);

    const turn = runMiloHumanizerTurn({
      sessionId: "wa:593991112233",
      userText: item.msg,
      catalog,
    });

    assert.ok(turn.skusUsed.length >= 1, `Debe retornar SKU pesado para: ${item.msg}`);
    for (const sku of turn.skusUsed) {
      assert.equal(
        isCompactCarBatterySkuBlockedForTruck(sku),
        false,
        `PROHIBIDO cotizar SKU compacto (${sku}) en camión: ${item.msg}`
      );
      assert.ok(
        ["03027-HP", "02727HPS4", "03031-SHD", "030N100-SHD-I", "030N150-SHD"].includes(sku),
        `SKU fuera de línea pesada (${sku}) para: ${item.msg}`
      );
    }

    // Cero menciones a 42Ah, 45Ah, 50Ah, 55Ah o 62Ah
    assert.doesNotMatch(
      turn.reply,
      /\b(42|45|50|55|62)\s*Ah\b|\$99\.71|\$112\.3[34]/i,
      `Respuesta filtró amperaje/precio compacto de auto en '${item.msg}': ${turn.reply}`
    );

    if (item.expectAsk12v24v) {
      assert.match(
        turn.reply,
        /12\s*V.*24\s*V|1\s+bater[ií]a.*2/i,
        `Camión ligero/mediano o N150 debe consultar sistema 12V vs 24V en '${item.msg}': ${turn.reply}`
      );
    }
  }
});

test("V3.6 Caso 2 — Incluso si el cliente de un camión NLR viene de un anuncio compacto [AD-A10] o menciona 55Ah/62Ah, Milo bloquea 42Ah–62Ah y corrige a línea pesada 27-HP / 31-SHD", () => {
  const t1 = runMiloHumanizerTurn({
    sessionId: "wa:593994445566",
    userText: "[AD-A10] Hola, quiero la batería de 62Ah de la promoción",
    catalog,
    referral: { adTag: "AD-A10" },
  });
  const t2 = runMiloHumanizerTurn({
    sessionId: "wa:593994445566",
    userText: "Es para mi camión Chevrolet NLR 2021 en Pedernales",
    catalog,
    prevState: t1.state,
  });

  for (const sku of t2.skusUsed) {
    assert.equal(isCompactCarBatterySkuBlockedForTruck(sku), false);
  }
  assert.ok(
    t2.skusUsed.includes("03027-HP") && t2.skusUsed.includes("03031-SHD"),
    `Esperado 03027-HP + 03031-SHD para NLR, obtenido: ${t2.skusUsed.join(",")}`
  );
  assert.doesNotMatch(t2.reply, /\b(55|62)\s*Ah\b/i);
  assert.match(t2.reply, /12\s*V.*24\s*V/i);
});

test("V3.6 Caso 3 — No falsos positivos: JAC S2, Tank 300 y presupuestos '$300' NO se clasifican como camiones pesados", () => {
  assert.equal(detectCargoTruckBatterySpec("Es para un JAC S2 2021 a gasolina").isCargoTruck, false);
  assert.equal(detectCargoTruckBatterySpec("Tengo un GWM Tank 300 2024").isCargoTruck, false);
  assert.equal(detectCargoTruckBatterySpec("Tengo $300 para aceite de mi Chevrolet Sail").isCargoTruck, false);
});

test("V3.6 Caso 4 — Meta CAPI Purchase soporta alias `phone`, captura `fbtrace_id` / `events_received` y mantiene idempotencia determinista de `event_id`", async () => {
  const nowSec = 1_798_640_000;
  const p1 = buildLifecycleCapiPayload(
    {
      phone: "593981012333",
      eventName: "Purchase",
      valueUsd: 150.9,
      currency: "USD",
      ctwaClid: "ARAkCtwaTestMostradorV36",
      closeStatus: "CLOSED_PAID",
    },
    {},
    nowSec
  );
  const p2 = buildLifecycleCapiPayload(
    {
      from: "+593 98 101 2333",
      eventName: "Purchase",
      valueUsd: 150.9,
      currency: "USD",
      ctwaClid: "ARAkCtwaTestMostradorV36",
      closeStatus: "CLOSED_PAID",
    },
    {},
    nowSec + 120
  );
  assert.equal(p1.data[0].event_id, p2.data[0].event_id, "Doble clic mismo día/monto/ctwa genera idéntico event_id");
  assert.equal(p1.data[0].user_data.ctwa_clid, "ARAkCtwaTestMostradorV36");
  assert.equal(p1.data[0].custom_data?.value, 150.9);
  assert.equal(p1.data[0].custom_data?.currency, "USD");

  const res = await sendLifecycleCapiEvent(
    {
      phone: "593981012333",
      eventName: "Purchase",
      valueUsd: 150.9,
      currency: "USD",
      ctwaClid: "ARAkCtwaTestMostradorV36",
      closeStatus: "CLOSED_PAID",
    },
    {
      META_CAPI_DRY_RUN: "false",
      META_CAPI_ACCESS_TOKEN: "tok_v36_unit",
      META_DATASET_ID: "1841181450502602",
    },
    async () =>
      new Response(
        JSON.stringify({ events_received: 1, messages: [], fbtrace_id: "AbCdEfTraceV36_99" }),
        { status: 200, headers: { "content-type": "application/json" } }
      ),
    nowSec
  );

  assert.equal(res.ok, true);
  assert.equal(res.dryRun, false);
  assert.equal(res.status, 200);
  assert.equal(res.eventsReceived, 1);
  assert.equal(res.fbtraceId, "AbCdEfTraceV36_99");
});
