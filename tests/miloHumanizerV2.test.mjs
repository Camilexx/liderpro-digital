// node --test tests/miloHumanizerV2.test.mjs (Node >= 22.18 type stripping nativo)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  InboundMessageDebouncer,
  MAX_BUBBLE_CHARS,
  classifyInboundImageIntent,
  hasRoboticOrLeakedTone,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";
import { sendLifecycleCapiEvent } from "../src/lib/metaCapi.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

const TWENTY_HISTORIC_CHATS = [
  {
    id: "wa:****3098",
    adTag: null,
    turns: [{ text: "Hola buenas tardes me podría ayudar con precio de aceite 5w30 y 10w30 Mannol gracias" }],
  },
  {
    id: "wa:****4433",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_4433",
    turns: [{ text: "[AD-B12] Proforma de Canecas 20L para taller o flota" }],
  },
  {
    id: "wa:****4398",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_4398",
    turns: [
      { text: "Gracias." },
      { text: "A eites mannol" },
      { text: "15w40" },
      { text: "Por canecas" },
      { text: "Para varios vehículos por mayor y descuentos" },
      { text: "5 canecas 4 de 15w401 de 10w40" },
      { text: "Envío a cuenca" },
    ],
  },
  {
    id: "wa:****3351",
    adTag: "AD-B13",
    adId: "120255987815660368",
    ctwaClid: "CLID_3351",
    turns: [{ text: "Información" }, { text: "Great wimgle 7 4x4 a disel" }],
  },
  {
    id: "wa:****0340",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_0340",
    turns: [{ text: "[AD-B12] Cotizar combo Caneca 20L + filtros con envío <48h" }],
  },
  {
    id: "wa:****6008",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_6008",
    turns: [{ text: "[AD-B12] Cotizar combo Caneca 20L + filtros con envío <48h" }],
  },
  {
    id: "wa:****9190",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_9190",
    turns: [
      { text: "[AD-B12] Cotizar combo Caneca 20L + filtros con envío <48h" },
      { text: "Buenas noches no es carro pequeño es un bus 2009 Hino fg Le saludo desde quito el valle de los chillos" },
      { text: "Hino j08c 20 litros" },
    ],
  },
  {
    id: "wa:****4063",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_4063",
    turns: [
      { text: "Hola aceite valvoline" },
      { text: "Chevrolet 2006 Gasolina" },
      { text: "Jama" },
      { text: "Yo quiero aceite valvoline" },
      { text: "10w30" },
    ],
  },
  {
    id: "wa:****4455",
    adTag: "AD-B06",
    adId: "120255987815760368",
    ctwaClid: "CLID_4455",
    turns: [
      { text: "[AD-B06] Cotizar MANNOL 5W-40 + filtro para mi vehículo" },
      { text: "Chévere dimax Año 2011 Diesel" },
      { text: "En 3 semanas tengo él mantenimiento" },
      { text: "Es para quito sería por cooperativa flota invabura oficina de Tumbaco" },
    ],
  },
  {
    id: "wa:****4341",
    adTag: "AD-B13",
    adId: "120255987815660368",
    ctwaClid: "CLID_4341",
    turns: [
      { text: "disculpen no están ubicados y como venden promociones de que decirte magno" },
      { text: "¿Cómo es el pago? ¿Pago con tu entrega o hay que depositar primero?" },
      { text: "El precio tiene el galón de 15.40 y 20.50 con firma en Magnol, hoy 10.30." },
    ],
  },
  {
    id: "wa:****2366",
    adTag: "AD-B13",
    adId: "120255987815660368",
    ctwaClid: "CLID_2366",
    turns: [{ text: "[AD-B13] Cotizar Kit 7L para D-Max / Hilux con envío <48h" }],
  },
  {
    id: "wa:****2516",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_2516",
    turns: [
      { text: "[AD-B12] Cotizar combo Caneca 20L + filtros con envío <48h" },
      { text: "Necesito FANFARO" },
    ],
  },
  {
    id: "wa:****2976",
    adTag: null,
    turns: [
      { text: "Hola." },
      { text: "Talvez aceite api ck-4 y acea E11 en 5w40 o 10w30" },
      { text: "Es izuzu 2026 4x2 manual a diésel" },
      { text: '[Comprobante adjunto: foto.jpg — "Este es o otro"]', isImage: true, caption: "Este es o otro" },
      { text: "Quiero ver fotito" },
      { text: '[Comprobante adjunto: foto2.jpg — "Así quiero"]', isImage: true, caption: "Así quiero" },
    ],
  },
  {
    id: "wa:****7292",
    adTag: null,
    turns: [
      { text: "Para una bt50 4x4 2012 a diesel que vale" },
      { text: "El combo de aceite filtro que sale" },
      { text: "2.5" },
      { text: "Se van dos galones" },
    ],
  },
  {
    id: "wa:****3263",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_3263",
    turns: [
      { text: "[AD-B12] Proforma de Canecas 20L para taller o flota" },
      { text: "10w 40\n16 w40" },
    ],
  },
  {
    id: "wa:****7234",
    adTag: "AD-B06",
    adId: "120255987815760368",
    ctwaClid: "CLID_7234",
    turns: [
      { text: "[AD-B06] Cotizar MANNOL 5W-40 + filtro para mi vehículo" },
      { text: "Buenas tardes es una ford ranger 3.2 4x4 2019 diesel" },
      { text: "Lleva 9 litros" },
      { text: "Que specification tiene el aceite" },
      { text: "Mmm solo tienen en pedernale" },
      { text: "Guayaquil" },
    ],
  },
  {
    id: "wa:****1102",
    adTag: "AD-B06",
    adId: "120255987815760368",
    ctwaClid: "CLID_1102",
    turns: [
      { text: "[AD-B06] Cotizar MANNOL 5W-40 + filtro para mi vehículo" },
      { text: "Chevrolet Dimax\n2019\nDiesel" },
    ],
  },
  {
    id: "wa:****5203",
    adTag: "AD-B13",
    adId: "120255987815660368",
    ctwaClid: "CLID_5203",
    turns: [
      { text: "[AD-B13] Cotizar Kit 7L para D-Max / Hilux con envío <48h" },
      { text: "Buenas tardes Toyota Hilux Vigo 2011 2.7 Gasolina Necesito en 5w30" },
    ],
  },
  {
    id: "wa:****4813",
    adTag: "AD-B06",
    adId: "120255987815760368",
    ctwaClid: "CLID_4813",
    turns: [
      { text: "[AD-B06] Cotizar MANNOL 5W-40 + filtro para mi vehículo" },
      { text: "Dong Feng rich 6 año 2023 diesel" },
      { text: "Gracias el 5w30 par a diesel disponen ?" },
    ],
  },
  {
    id: "wa:****1985",
    adTag: "AD-B12",
    adId: "120255987815710368",
    ctwaClid: "CLID_1985",
    turns: [
      { text: "[AD-B12] Proforma de Canecas 20L para taller o flota" },
      { text: "Para vehículos pesados ," },
      { text: "Camiones Sinotruk Fotón Weichai Poer camioneta Glory 560" },
      { text: "Sinotruk tg5 240 Weichai k1 3300 Poer año 2026 Fotón aurmark 3,5 motor 4jb1 Glory 560 año 2025" },
      { text: "Y pago contra entrega" },
    ],
  },
];

test("Catálogo productivo cargado tiene exactamente 426 SKUs", () => {
  assert.equal(CATALOG.length, 426);
});

test("Replay de los 20 chats históricos reales en TypeScript: 100% <=280c, 0 repeticiones, 0 tono robótico y 100% exactitud", () => {
  let totalBubbles = 0;
  let totalChars = 0;
  let ctwaTotal = 0;
  let ctwaHookWithPrice = 0;
  let escalatedPipelineUsd = 0;
  let confirmedPaidUsd = 0;

  for (const chat of TWENTY_HISTORIC_CHATS) {
    let state = null;
    const replies = [];
    if (chat.adTag) ctwaTotal++;

    for (let i = 0; i < chat.turns.length; i++) {
      const t = chat.turns[i];
      const res = runMiloHumanizerTurn({
        sessionId: chat.id,
        userText: t.text,
        catalog: CATALOG,
        prevState: state,
        referral:
          i === 0 && chat.adTag
            ? { adId: chat.adId, adTag: chat.adTag, ctwaClid: chat.ctwaClid }
            : null,
        isImageAttachment: Boolean(t.isImage),
        imageCaption: t.caption ?? null,
      });
      state = res.state;
      replies.push(res.reply);

      assert.ok(res.bubbles.length >= 1 && res.bubbles.length <= 2, `${chat.id} T${i + 1}: max 2 burbujas`);
      for (const b of res.bubbles) {
        totalBubbles++;
        totalChars += b.length;
        assert.ok(b.length <= MAX_BUBBLE_CHARS, `${chat.id} T${i + 1}: burbuja ${b.length}c > ${MAX_BUBBLE_CHARS}`);
        assert.equal(hasRoboticOrLeakedTone(b), false, `${chat.id} T${i + 1}: tono robótico/fuga detectado: ${b}`);
      }
      assert.equal(res.repeatedKnownQuestion, false, `${chat.id} T${i + 1}: repitió pregunta ya contestada: ${res.reply}`);
    }

    if (chat.adTag && replies[0].includes("$")) ctwaHookWithPrice++;

    const joined = replies.join(" ").toLowerCase();
    // Invariantes forenses exactos por caso real crítico:
    if (chat.id === "wa:****7234") {
      // 9L = 7L ($92.50) + 2x1L ($14.15 exacto SRI = $28.30) + $5 nacional = $125.80
      assert.ok(joined.includes("125.80"), `Ranger 9L debe cotizar $125.80 exacto SRI, recibido: ${joined}`);
      assert.equal(state.litros_totales, 9);
    }
    if (chat.id === "wa:****5203") {
      // Hilux 2.7 Gasolina 5W-30 -> JAMÁS recomendar 15W-40 diésel en turno 2
      assert.ok(!replies[1].toLowerCase().includes("15w-40"), `Hilux gasolina recibió 15W-40: ${replies[1]}`);
      assert.ok(replies[1].toLowerCase().includes("5w-30"), `Hilux gasolina debe cotizar 5W-30: ${replies[1]}`);
    }
    if (chat.id === "wa:****4398") {
      assert.ok(joined.includes("633.50"), `Cuenca 5 canecas debe cotizar $633.50: ${joined}`);
      assert.equal(state.sales_close_status, "ESCALATED_UNCONFIRMED");
      escalatedPipelineUsd += state.quoted_total_usd;
    }
    if (chat.id === "wa:****4455") {
      assert.ok(joined.includes("97.50"), `Quito D-Max 5W-40 debe cotizar $97.50: ${joined}`);
      assert.equal(state.sales_close_status, "ESCALATED_UNCONFIRMED");
      escalatedPipelineUsd += state.quoted_total_usd;
    }
    if (chat.id === "wa:****4063") {
      assert.ok(!joined.includes("038lub-pc10w30-0100"), "SKU falso Valvoline no permitido");
      assert.ok(joined.includes("5.55"), "Valvoline 10W-30 solo en litro $5.55 exacto SRI");
    }
    if (chat.id === "wa:****2516") {
      assert.ok(!joined.includes("filtro de fanaro"), "Alucinación filtro de fanaro prohibida");
      assert.ok(joined.includes("sct"), "Debe explicar equivalencia SCT/MANNOL");
    }
    if (chat.id === "wa:****3351") {
      assert.ok(!joined.includes("chevrolet wingle"), "Wingle 7 es Great Wall, no Chevrolet");
      assert.ok(joined.includes("great wall wingle 7"), "Debe reconocer Great Wall Wingle 7");
    }
    if (chat.id === "wa:****3263") {
      assert.ok(!joined.includes("16 canecas"), "16 w40 es typo de 15W-40, no 16 canecas");
    }
    if (chat.id === "wa:****2976") {
      assert.ok(!joined.includes("banco pichincha"), "Foto de envase jamás debe pedir comprobante bancario");
    }
    if (chat.id === "wa:****9190") {
      assert.ok(replies[2].toLowerCase().includes("quito"), "Debe recordar ciudad Quito sin volver a preguntarla");
    }

    // Confirmar que ningún chat queda como CLOSED_PAID automáticamente sin confirmación del operador
    assert.notEqual(state.sales_close_status, "CLOSED_PAID");
    if (state.sales_close_status === "CLOSED_PAID") {
      confirmedPaidUsd += state.quoted_total_usd || 0;
    }
  }

  assert.equal(ctwaHookWithPrice, ctwaTotal, "100% de chats CTWA deben incluir precio gancho en Turno 1");
  assert.equal(Number(escalatedPipelineUsd.toFixed(2)), 731.0);
  assert.equal(confirmedPaidUsd, 0);
  const avgChars = Number((totalChars / totalBubbles).toFixed(1));
  assert.ok(avgChars <= 220, `Promedio de caracteres esperado <=220c, obtenido ${avgChars}`);
});

test("Clasificador foto de producto vs comprobante de pago", () => {
  assert.equal(
    classifyInboundImageIntent({ caption: "Este es o otro", hasPendingPaymentOrder: false }),
    "product_reference_photo"
  );
  assert.equal(
    classifyInboundImageIntent({ caption: "Así quiero", hasPendingPaymentOrder: false }),
    "product_reference_photo"
  );
  assert.equal(
    classifyInboundImageIntent({ caption: "Ya transferí al Pichincha", hasPendingPaymentOrder: false }),
    "payment_receipt"
  );
  assert.equal(
    classifyInboundImageIntent({ caption: "", hasPendingPaymentOrder: true }),
    "payment_receipt"
  );
});

test("InboundMessageDebouncer agrupa ráfaga rápida (<2.5s) en 1 solo turno consolidado", async () => {
  // Ventana escalada (40ms / 90ms) para validar el algoritmo exacto de consolidación sin frenar la suite
  const debouncer = new InboundMessageDebouncer({ silenceMs: 40, maxWindowMs: 90 });
  const p1 = debouncer.enqueue("wa:593900001102", "Chevrolet Dimax");
  await new Promise((r) => setTimeout(r, 15));
  const p2 = debouncer.enqueue("wa:593900001102", "2019");
  await new Promise((r) => setTimeout(r, 15));
  const p3 = debouncer.enqueue("wa:593900001102", "Diesel");

  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1, null);
  assert.equal(r2, null);
  assert.equal(r3, "Chevrolet Dimax\n2019\nDiesel");
  assert.equal(debouncer.pendingCount(), 0);
});

test("Flujo ESCALATED_UNCONFIRMED -> CLOSED_PAID solo dispara Purchase CAPI v26.0 tras cobro confirmado (dry_run=true)", async () => {
  const blocked = await sendLifecycleCapiEvent(
    {
      from: "593986624455",
      eventName: "Purchase",
      valueUsd: 97.5,
      ctwaClid: "CLID_4455",
      adId: "120255987815760368",
      closeStatus: "ESCALATED_UNCONFIRMED",
    },
    {}
  );
  assert.equal(blocked.ok, false);
  assert.equal(blocked.skipped, "purchase_requires_closed_paid");

  const paidDry = await sendLifecycleCapiEvent(
    {
      from: "593986624455",
      eventName: "Purchase",
      valueUsd: 97.5,
      ctwaClid: "CLID_4455",
      adId: "120255987815760368",
      closeStatus: "CLOSED_PAID",
    },
    {}
  );
  assert.equal(paidDry.ok, true);
  assert.equal(paidDry.dryRun, true);
  assert.equal(paidDry.graphVersion, "v26.0");
});
