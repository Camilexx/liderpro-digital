// node --test tests/miloBlindGeneralization.test.mjs (Node >= 22.18 type stripping nativo)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MAX_BUBBLE_CHARS,
  coordinateAtomicInboundBurst,
  hasRoboticOrLeakedTone,
  runMiloHumanizerTurn,
} from "../src/lib/miloHumanizerV2.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CATALOG = JSON.parse(
  fs.readFileSync(path.join(__dirname, "../src/data/privatePricing.server.json"), "utf8")
);

function runBlindChat(sessionId, turns) {
  let state = null;
  const results = [];
  for (let i = 0; i < turns.length; i++) {
    const res = runMiloHumanizerTurn({
      sessionId,
      userText: turns[i],
      catalog: CATALOG,
      prevState: state,
    });
    state = res.state;
    assert.ok(res.bubbles.length >= 1 && res.bubbles.length <= 2, `${sessionId} T${i + 1}: >2 burbujas`);
    for (const b of res.bubbles) {
      assert.ok(b.length <= MAX_BUBBLE_CHARS, `${sessionId} T${i + 1}: ${b.length}c > ${MAX_BUBBLE_CHARS}`);
      assert.equal(hasRoboticOrLeakedTone(b), false, `${sessionId} T${i + 1}: tono robótico/fuga: ${b}`);
    }
    assert.equal(res.repeatedKnownQuestion, false, `${sessionId} T${i + 1}: repitió pregunta conocida: ${res.reply}`);
    results.push(res);
  }
  return { results, state, last: results[results.length - 1] };
}

test("Blind #1: 0W-20 Híbrido Toyota Corolla Cross en Manta — honesto sin stock 0W-20, 0 diésel, OEM 5W-30 $67.90", () => {
  const { last } = runBlindChat("wa:blind-01", [
    "Hola, necesito aceite 0W-20 para un Toyota Corolla Cross 2023 híbrido",
    "Envío a Manta",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "sin_stock_viscosidad");
  assert.ok(low.includes("no tenemos 0w-20"), `Debe ser honesto sobre 0W-20 sin stock: ${last.reply}`);
  assert.ok(!low.includes("15w-40"), `Jamás 15W-40 diésel en híbrido: ${last.reply}`);
  assert.ok(low.includes("5w-30"), `Debe ofrecer alternativa real 5W-30: ${last.reply}`);
  // 012MN7709-4 ($62.90) + $5.00 nacional Manta = $67.90
  assert.equal(last.quotedTotalUsd, 67.9);
  assert.deepEqual(last.skusUsed, ["012MN7709-4"]);
});

test("Blind #2: 0W-20 Gasolina Honda Civic en Machala — honesto sin stock 0W-20, combo 5W-30 $51.50", () => {
  const { last } = runBlindChat("wa:blind-02", [
    "Buenas, tienen 0w20 para Honda Civic 2021 gasolina en Machala?",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "sin_stock_viscosidad");
  assert.ok(low.includes("no tenemos 0w-20"));
  assert.ok(!low.includes("15w-40"));
  // COMBO-MANNOL-1B ($46.50) + $5.00 nacional Machala = $51.50
  assert.equal(last.quotedTotalUsd, 51.5);
  assert.deepEqual(last.skusUsed, ["COMBO-MANNOL-1B"]);
});

test("Blind #3: 10W-30 MANNOL gasolina Kia Sportage en Ambato — SKU 10W-30 real (no 10W-40) $42.50", () => {
  const { last } = runBlindChat("wa:blind-03", [
    "Quiero aceite 10W-30 Mannol para Kia Sportage 2018 gasolina",
    "Para Ambato",
  ]);
  const low = last.reply.toLowerCase();
  assert.ok(low.includes("10w-30"), `Debe cotizar 10W-30 real: ${last.reply}`);
  assert.ok(!low.includes("10w-40"), `No debe sustituir 10W-30 por 10W-40: ${last.reply}`);
  assert.ok(!low.includes("15w-40"), `Jamás 15W-40 a gasolina: ${last.reply}`);
  // 012MN7512-4A ($37.50) + $5.00 nacional Ambato = $42.50
  assert.equal(last.quotedTotalUsd, 42.5);
  assert.deepEqual(last.skusUsed, ["012MN7512-4A"]);
});

test("Blind #4: 10W-30 Mobil 6 litros gasolina Nissan Frontier en Loja — matemática exacta $47.90", () => {
  const { last } = runBlindChat("wa:blind-04", [
    "Busco Mobil 10W-30 para Nissan Frontier gasolina, lleva 6 litros, envío a Loja",
  ]);
  const low = last.reply.toLowerCase();
  assert.ok(low.includes("mobil") && low.includes("10w-30"), `Debe respetar marca Mobil 10W-30: ${last.reply}`);
  assert.ok(!low.includes("15w-40"));
  // 015MS04-10W30 ($27.90, 4L) + 2 * 015MS12-10W30 ($7.50) = $42.90 + $5.00 Loja = $47.90
  assert.equal(last.quotedTotalUsd, 47.9);
  assert.deepEqual(last.skusUsed, ["015MS04-10W30", "015MS12-10W30"]);
});

test("Blind #5: ATF Dexron VI 4 litros para caja automática en Ibarra — $71.00 c/IVA y envío gratis", () => {
  const { last } = runBlindChat("wa:blind-05", [
    "Hola, necesito 4 litros de aceite ATF Dexron VI para caja automática",
    "Soy de Ibarra",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "cotizacion_atf_cvt");
  assert.ok(low.includes("dexron vi"));
  // LP-LUR-031 ($16.50 * 4 = $66.00) + $5.00 nacional Ibarra = $71.00
  assert.equal(last.quotedTotalUsd, 71.0);
  assert.deepEqual(last.skusUsed, ["LP-LUR-031"]);
});

test("Blind #6: ATF Dexron III 2 litros en Manta (<$35) — $23.80 sin recargo oculto +$5", () => {
  const { last } = runBlindChat("wa:blind-06", [
    "Precio de 2 litros de ATF Dexron III para Manta",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "cotizacion_atf_cvt");
  assert.ok(low.includes("dexron iii"));
  // LP-LUR-030 ($11.90 * 2 = $23.80) < $35 => SIN recargo +$5
  assert.equal(last.quotedTotalUsd, 23.8);
  assert.deepEqual(last.skusUsed, ["LP-LUR-030"]);
});

test("Blind #7: Moto 4T Pulsar 200 Motul 10W-40 3 litros en Machala — $24.00 JASO MA/MA2, 0 aceite de auto", () => {
  const { last } = runBlindChat("wa:blind-07", [
    "Buenas, aceite Motul 10W-40 para moto 4T Pulsar 200, quiero 3 litros en Machala",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "cotizacion_moto_4t");
  assert.ok(low.includes("4t") && low.includes("motul"));
  assert.ok(!low.includes("15w-40"));
  // LP-LUR-002-4 ($8.00 * 3 = $24.00) < $35 => SIN recargo +$5
  assert.equal(last.quotedTotalUsd, 24.0);
  assert.deepEqual(last.skusUsed, ["LP-LUR-002-4"]);
});

test("Blind #8: Moto 4T MANNOL 10W-40 4 litros en Ambato — $63.00 c/IVA y envío gratis", () => {
  const { last } = runBlindChat("wa:blind-08", [
    "Tienen aceite 4 tiempos Mannol 10W-40 para moto? Quiero 4 litros",
    "Estoy en Ambato",
  ]);
  const low = last.reply.toLowerCase();
  assert.equal(last.intentTag, "cotizacion_moto_4t");
  assert.ok(low.includes("4-takt") || low.includes("4t"));
  assert.ok(!low.includes("15w-40"));
  // LP-LUR-015 ($14.50 * 4 = $58.00) + $5.00 Ambato = $63.00
  assert.equal(last.quotedTotalUsd, 63.0);
  assert.deepEqual(last.skusUsed, ["LP-LUR-015"]);
});

test("Blind #9: Pedido mixto canecas + cuartos en Loja (2 canecas 15W-40 + 4 cuartos 5W-30 = $305.00)", () => {
  const { last } = runBlindChat("wa:blind-09", [
    "Necesito 2 canecas 15W-40 y 4 cuartos 5W-30 para taller en Loja",
  ]);
  assert.equal(last.intentTag, "cotizacion_mixed_order");
  // 2 * COMBO-MANNOL-3A ($125.00) + 4 * 012MN7914-1A ($12.50) = $300.00 + $5.00 Loja = $305.00
  assert.equal(last.quotedTotalUsd, 305.0);
  assert.deepEqual(last.skusUsed, ["COMBO-MANNOL-3A", "012MN7914-1A"]);
  assert.equal(last.state.sales_close_status, "ESCALATED_UNCONFIRMED");
});

test("Blind #10: Pedido mixto caneca + cuartos multi-turno Ibarra ($202.50) vs Pedernales ($197.50)", () => {
  const { results, last } = runBlindChat("wa:blind-10-ibarra", [
    "Cotízame 1 caneca 10W-40 y 6 cuartos 10W-30",
    "Envío a Ibarra",
  ]);
  // Turno 1 sin ciudad: 1 * COMBO-MANNOL-3B ($128.50) + 6 * 012MN7512-1A ($11.50) = $197.50
  assert.equal(results[0].quotedTotalUsd, 197.5);
  // Turno 2 Ibarra: $197.50 + $5.00 nacional = $202.50
  assert.equal(last.quotedTotalUsd, 202.5);
  assert.deepEqual(last.skusUsed, ["COMBO-MANNOL-3B", "012MN7512-1A"]);
  assert.equal(last.state.sales_close_status, "ESCALATED_UNCONFIRMED");

  // Control Pedernales (misma orden sin recargo nacional +$5):
  const ped = runBlindChat("wa:blind-10-pedernales", [
    "Cotízame 1 caneca 10W-40 y 6 cuartos 10W-30 para Pedernales",
  ]);
  assert.equal(ped.last.quotedTotalUsd, 197.5);
});

test("Concurrencia Serverless (Postgres Atomic Debouncer): 4 requests paralelos sin RAM compartida -> 3 superseded, 1 ganador", async () => {
  // Emula tabla Postgres `customers` + `messages` compartida entre 4 invocaciones Serverless independientes
  let nextMsgId = 1;
  const pgMessages = [];
  const pgCustomers = new Map();

  const atomicPgStore = {
    async registerInbound(sessionId, text) {
      const id = nextMsgId++;
      pgMessages.push({ id, sessionId, role: "user", content: text });
      const row = pgCustomers.get(sessionId) || {
        lastInboundNonce: 0,
        lastClaimedNonce: 0,
        lastRepliedMessageId: 0,
      };
      row.lastInboundNonce += 1;
      pgCustomers.set(sessionId, row);
      return { messageId: id, nonce: row.lastInboundNonce };
    },
    async claimIfWinner(sessionId, expectedNonce) {
      const row = pgCustomers.get(sessionId);
      if (!row || row.lastInboundNonce !== expectedNonce || row.lastClaimedNonce >= expectedNonce) {
        return {
          won: false,
          status: "superseded",
          currentNonce: row ? row.lastInboundNonce : 0,
          consolidatedText: null,
          burstMessageIds: [],
          messageCount: 0,
        };
      }
      const msgs = pgMessages.filter(
        (m) => m.sessionId === sessionId && m.role === "user" && m.id > row.lastRepliedMessageId
      );
      row.lastClaimedNonce = expectedNonce;
      row.lastRepliedMessageId = msgs.length > 0 ? msgs[msgs.length - 1].id : row.lastRepliedMessageId;
      return {
        won: true,
        status: "winner",
        currentNonce: expectedNonce,
        consolidatedText: msgs.map((m) => m.content).join("\n"),
        burstMessageIds: msgs.map((m) => m.id),
        messageCount: msgs.length,
      };
    },
  };

  const sessionId = "wa:593999888777";
  const burstTexts = ["Toyota Corolla Cross", "2023", "híbrido 0W-20", "Manta"];
  let engineCalls = 0;

  // 4 invocaciones Serverless paralelas espaciadas 25ms, con ventana de debounce 90ms
  const outcomes = await Promise.all(
    burstTexts.map(async (txt, idx) => {
      await new Promise((r) => setTimeout(r, idx * 25));
      const res = await coordinateAtomicInboundBurst({
        sessionId,
        text: txt,
        windowMs: 90,
        store: atomicPgStore,
      });
      if (res.won && res.consolidatedText) {
        engineCalls += 1;
        const turn = runMiloHumanizerTurn({
          sessionId,
          userText: res.consolidatedText,
          catalog: CATALOG,
        });
        return { ...res, turn };
      }
      return { ...res, turn: null };
    })
  );

  const winners = outcomes.filter((o) => o.won);
  const superseded = outcomes.filter((o) => o.status === "superseded");
  assert.equal(winners.length, 1, "Debe haber exactamente 1 ganador atómico");
  assert.equal(superseded.length, 3, "Los otros 3 requests deben abortar como superseded");
  assert.equal(engineCalls, 1, "El motor Milo debe ejecutarse exactamente 1 vez");
  assert.equal(winners[0].nonce, 4);
  assert.equal(winners[0].messageCount, 4);
  assert.equal(winners[0].consolidatedText, "Toyota Corolla Cross\n2023\nhíbrido 0W-20\nManta");
  assert.equal(winners[0].turn.quotedTotalUsd, 67.9);
  assert.ok(winners[0].turn.bubbles.length <= 2);
  assert.ok(winners[0].turn.maxBubbleChars <= MAX_BUBBLE_CHARS);

  // Ráfaga posterior independiente: no debe arrastrar mensajes de la ráfaga 1
  const burst2 = await coordinateAtomicInboundBurst({
    sessionId,
    text: "También necesito 2 litros de ATF Dexron VI",
    windowMs: 40,
    store: atomicPgStore,
  });
  assert.equal(burst2.won, true);
  assert.equal(burst2.messageCount, 1);
  assert.equal(burst2.consolidatedText, "También necesito 2 litros de ATF Dexron VI");
});

test("Auditoría estática de producción: route.ts sin debouncer en RAM + hermesDb.ts con Postgres FOR UPDATE", () => {
  const routeSrc = fs.readFileSync(
    path.join(__dirname, "../src/app/api/webhook/whatsapp-hermes/route.ts"),
    "utf8"
  );
  const dbSrc = fs.readFileSync(path.join(__dirname, "../src/lib/hermesDb.ts"), "utf8");

  assert.ok(!routeSrc.includes("new InboundMessageDebouncer"), "route.ts NO debe usar InboundMessageDebouncer en RAM");
  assert.ok(routeSrc.includes("registerInboundBurstMessage"), "route.ts debe registrar ráfaga en Postgres");
  assert.ok(routeSrc.includes("claimInboundBurstIfWinner"), "route.ts debe reclamar ganador en Postgres");
  assert.ok(routeSrc.includes('status: "superseded"'), "route.ts debe devolver HTTP 200 status=superseded al abortar");

  assert.ok(dbSrc.includes("last_inbound_nonce"), "hermesDb.ts debe mantener columna monotónica last_inbound_nonce");
  assert.ok(dbSrc.includes("last_inbound_at"), "hermesDb.ts debe mantener columna last_inbound_at");
  assert.ok(dbSrc.includes("FOR UPDATE"), "hermesDb.ts debe usar bloqueo de fila FOR UPDATE en Postgres");
  assert.ok(dbSrc.includes("PG_DEBOUNCE_WINDOW_MS = 3000"), "ventana Postgres debe estar en 3.0s (3000ms)");
  assert.ok(routeSrc.includes("isInboundNonceStillCurrent"), "route.ts debe verificar frescura del nonce antes de enviar");
});
