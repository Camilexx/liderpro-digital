#!/usr/bin/env python3
"""
ORDEN #165-B — Suite de Regresión Forense sobre los 6 Chats Reales Críticos de LíderPro Pedernales.

Reproduce las entradas exactas de los casos reales #19, #52, #31, #43, #21 y #54
(+ invariantes anexos #04, #07, #26, #27, #38 y job scheduled_followups 18h <= 23h Meta)
invocando directamente el motor TypeScript de producción (`liderpro-digital/src/lib/*`).

Requisitos de aprobación:
  - 6/6 casos PASS obligatorios
  - 0 alucinaciones de precio fuera de la tabla oficial SRI (`privatePricing.server.json`)
"""

from __future__ import annotations

import json
import math
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List, Set

REPO_ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = REPO_ROOT / "src" / "data" / "privatePricing.server.json"


def build_valid_sri_price_set(catalog_rows: List[Dict[str, Any]]) -> Set[float]:
    """Calcula el universo exacto de precios SRI válidos (combos, unidades, baterías -35/-30/-25/-20 y +$5 nacional)."""
    valid: Set[float] = {0.0, 35.0}
    unit_prices: List[float] = []

    for row in catalog_rows:
        if not isinstance(row, dict) or row.get("retail_hidden"):
            continue
        sku = str(row.get("sku") or "").upper()
        if sku == "ECOVLBAT":
            continue

        base_no_iva = row.get("base_price_no_iva")
        raw_iva = row.get("price_with_iva_raw")
        quoted_iva = row.get("quoted_pvp_iva")

        if sku.startswith("COMBO-") and isinstance(raw_iva, (int, float)) and raw_iva > 0:
            p_iva = round(float(raw_iva) + 1e-9, 2)
        elif isinstance(base_no_iva, (int, float)) and base_no_iva > 0:
            base_cents = round(float(base_no_iva) * 100)
            p_iva = round((base_cents * 115) / 100) / 100.0
        elif isinstance(raw_iva, (int, float)) and raw_iva > 0:
            p_iva = round(float(raw_iva) + 1e-9, 2)
        else:
            p_iva = round(float(quoted_iva or 0), 2)

        if p_iva > 0:
            valid.add(p_iva)
            unit_prices.append(p_iva)
            if p_iva >= 35.0:
                valid.add(round(p_iva + 5.0, 2))
            for qty in (2, 3, 4, 5, 6, 7, 8, 9):
                tot = round(p_iva * qty, 2)
                valid.add(tot)
                if tot >= 35.0:
                    valid.add(round(tot + 5.0, 2))

        cat = str(row.get("category") or "").lower()
        brand = str(row.get("brand") or "").lower()
        if cat == "baterias" and isinstance(base_no_iva, (int, float)) and base_no_iva > 0:
            base_cents = round(float(base_no_iva) * 100)
            pcts = (25, 20) if "bosch" in brand or sku.startswith("027") else (35, 30)
            for pct in pcts:
                bp = round((base_cents * (100 - pct) * 115) / 10000) / 100.0
                valid.add(bp)
                valid.add(round(bp + 5.0, 2))
                for qty in (2, 3, 4):
                    valid.add(round(bp * qty, 2))

    # Sumas exactas de pedidos mixtos reales (ej. taller Caso #26: 20W-50 + 10W-30 + 80W-90)
    by_sku = {str(r.get("sku", "")).upper(): r for r in catalog_rows if isinstance(r, dict)}

    def sri_sku(code: str) -> float:
        r = by_sku.get(code.upper(), {})
        b = r.get("base_price_no_iva")
        if isinstance(b, (int, float)) and b > 0:
            return round((round(float(b) * 100) * 115) / 100) / 100.0
        return round(float(r.get("price_with_iva_raw") or r.get("quoted_pvp_iva") or 0), 2)

    mix_26 = round(sri_sku("012MN7404-4A") + sri_sku("012MN7512-4A") + sri_sku("012MN8106-4"), 2)
    mix_26_alt = round(sri_sku("012MN7404-4A") + sri_sku("012MN7512-4A") + sri_sku("012MN8107-4"), 2)
    for m in (mix_26, mix_26_alt):
        if m > 0:
            valid.add(m)
            valid.add(round(m + 5.0, 2))

    return valid


def extract_dollar_amounts(text: str) -> List[float]:
    amounts: List[float] = []
    for m in re.finditer(r"\$\s*(\d{1,4}(?:[.,]\d{1,2})?)", text):
        amounts.append(round(float(m.group(1).replace(",", ".")), 2))
    return amounts


NODE_ALIAS_LOADER_MJS = r"""
import fs from "node:fs";
import path from "node:path";
import { register } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";

const HOOK_CODE = `
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const SRC_ROOT = process.env.LIDERPRO_SRC_ROOT;

function resolveCandidate(basePath) {
  for (const cand of [basePath, basePath + ".ts", basePath + ".tsx", basePath + ".js", basePath + ".json", path.join(basePath, "index.ts")]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const target = resolveCandidate(path.join(SRC_ROOT, specifier.slice(2)));
    if (target) {
      const attrs = target.endsWith(".json") ? { type: "json" } : context.importAttributes;
      return nextResolve(pathToFileURL(target).href, { ...context, importAttributes: attrs });
    }
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const parentDir = path.dirname(fileURLToPath(context.parentURL));
    const target = resolveCandidate(path.resolve(parentDir, specifier));
    if (target) {
      const attrs = target.endsWith(".json") ? { type: "json" } : context.importAttributes;
      return nextResolve(pathToFileURL(target).href, { ...context, importAttributes: attrs });
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    return {
      format: "json",
      shortCircuit: true,
      source: fs.readFileSync(fileURLToPath(url), "utf8"),
    };
  }
  return nextLoad(url, context);
}
`;

register("data:text/javascript," + encodeURIComponent(HOOK_CODE), pathToFileURL("./"));
"""

NODE_HARNESS_MJS = r"""
import fs from "node:fs";
import path from "node:path";
import {
  classifyInboundImageTwoStage,
  normalizeEcuadorianHumanCopy,
  normalizeVoiceAsrArtifacts,
  runMiloHumanizerTurn,
  validateAndRepairClosingReply,
} from "@/lib/miloHumanizerV2";
import {
  buildCustomerReminderMessage,
  buildQuote18hFollowupPlan,
  evaluateMeta24hWindow,
} from "@/lib/maintenanceFollowups";
import {
  cancelPendingQuoteFollowups,
  getCustomer,
  listDueScheduledFollowups,
  markScheduledFollowupDispatched,
  upsertScheduledFollowup,
} from "@/lib/hermesDb";
import { generateHermesReply } from "@/lib/hermesEngine";

const catalog = JSON.parse(fs.readFileSync(path.join(process.env.LIDERPRO_SRC_ROOT, "data/privatePricing.server.json"), "utf8"));

async function main() {
  const out = {};

  // --- CASO #19: Candado Anti-Guía Falsa + Refrigerantes MANNOL AF12+/G12+/G11 + Fotos del local ---
  const c19_coolant = runMiloHumanizerTurn({
    sessionId: "reg165b_c19",
    userText: "Buenas tardes, ¿tienen refrigerante MANNOL AF12+ o G12+ y G11? ¿Me pasan fotos del local?",
    catalog,
  });
  const c19_fake_guard = validateAndRepairClosingReply({
    reply: "¡Listo amigo! Acabo de generar tu guía de envío y tu pedido ya fue despachado a tu ciudad.",
    userMessage: "Envíamelo a Portoviejo calle 15 de Abril, luego veo cómo pago",
    funnelStage: "producto_cotizado",
    turnCount: 2,
    orderCreated: false,
    comprobanteRecibido: false,
    isPedernalesLocal: false,
    quotedTotalUsd: 23.45,
    itemSummary: "1x MANNOL Refrigerante AF12+ Rojo 5L",
  });
  out.case19 = {
    coolantReply: c19_coolant.reply,
    coolantSkus: c19_coolant.skusUsed,
    guardedFakeReply: c19_fake_guard.reply,
    guardRepaired: c19_fake_guard.repaired,
    guardReasons: c19_fake_guard.reasons,
  };

  // --- CASO #52: Candado Anti-Truncamiento (< 25 chars "Perfecto, Emerson.") en Cierre / Dirección ---
  const c52_t1 = runMiloHumanizerTurn({
    sessionId: "reg165b_c52",
    userText: "[AD-B13] Cotizar Kit 7L para D-Max / Hilux con envío <48h",
    catalog,
    referral: { adId: "120255987815660368", adTag: "AD-B13" },
  });
  const c52_t2 = runMiloHumanizerTurn({
    sessionId: "reg165b_c52",
    userText: "Chevrolet D-Max 2017 diésel en Santo Domingo",
    catalog,
    prevState: c52_t1.state,
  });
  const c52_t3 = runMiloHumanizerTurn({
    sessionId: "reg165b_c52",
    userText: "Emerson Cedeño, dirección Avenida Quito y calle Río Toachi. ¿Cuánto sería el precio?",
    catalog,
    prevState: c52_t2.state,
  });
  const c52_trunc_guard = validateAndRepairClosingReply({
    reply: "Perfecto, Emerson.",
    userMessage: "Emerson Cedeño, dirección Avenida Quito y calle Río Toachi. ¿Cuánto sería el precio?",
    funnelStage: "cierre_pedido_pendiente_datos",
    turnCount: 3,
    orderCreated: false,
    comprobanteRecibido: false,
    isPedernalesLocal: false,
    quotedTotalUsd: c52_t2.quotedTotalUsd,
    itemSummary: "Combo MANNOL 15W-40 (7L) + Filtro Advance",
  });
  out.case52 = {
    turn3Reply: c52_t3.reply,
    quotedTotalUsd: c52_t2.quotedTotalUsd,
    truncatedRepairedReply: c52_trunc_guard.reply,
    truncatedRepaired: c52_trunc_guard.repaired,
    truncatedReasons: c52_trunc_guard.reasons,
  };

  // --- CASO #31: Clasificador de Imágenes en Dos Etapas (FOTO_PRODUCTO_REPUESTO vs COMPROBANTE_TRANSFERENCIA) ---
  const c31_stage = classifyInboundImageTwoStage({
    caption: "Este es o otro",
    filename: "whatsapp_image.jpg",
    mimeType: "image/jpeg",
    hasPendingPaymentOrder: false, // Incluso si antes hubo needsHuman, NO hay orden pendiente de comprobante
    visionSummary: "Foto de producto: envase garrafa de aceite motor diésel 15W-40 para camión Isuzu",
    visionLooksLikeReceipt: false,
  });
  const c31_receipt_stage = classifyInboundImageTwoStage({
    caption: "",
    filename: "adjunto.jpg",
    mimeType: "image/jpeg",
    hasPendingPaymentOrder: true,
    visionSummary: "Comprobante de transferencia exitosa Banco Pichincha por $69.50",
    visionLooksLikeReceipt: true,
  });
  const c31_prev = runMiloHumanizerTurn({
    sessionId: "reg165b_c31",
    userText: "Buenas tengo un camión Isuzu diésel aquí en Pedernales",
    catalog,
  });
  const c31_photo_turn = runMiloHumanizerTurn({
    sessionId: "reg165b_c31",
    userText: "Este es o otro [Análisis visual foto cliente: envase aceite diésel 15W-40]",
    catalog,
    prevState: c31_prev.state,
    isImageAttachment: true,
    imageCaption: "Este es o otro envase aceite diésel 15W-40 Isuzu",
    imageFilename: "whatsapp_image.jpg",
  });
  out.case31 = {
    productClass: c31_stage,
    receiptClass: c31_receipt_stage,
    photoReply: c31_photo_turn.reply,
    photoIntent: c31_photo_turn.intentTag,
    photoSkus: c31_photo_turn.skusUsed,
  };

  // --- CASO #43: Protocolo de Urgencia Local Pedernales (needs_human=true + Pin GPS WhatsApp + modelo + 15 min + pago al recibir) ---
  const c43_engine = await generateHermesReply(
    "[AD-A10] Necesito batería urgente a domicilio en Pedernales",
    [],
    {
      sessionId: "wa:593900000043",
      channel: "whatsapp",
      customerName: "Carlos",
      customerPhone: "593900000043",
      adAttribution: {
        adId: "120255987814910368",
        adTag: "AD-A10",
        ctwaClid: "CLID_TEST_43",
        adHeadline: "Baterías a domicilio gratis Pedernales",
      },
      persist: true,
      timeoutMs: 1500,
    }
  );
  const c43_db_cust = await getCustomer("wa:593900000043");
  out.case43 = {
    reply: c43_engine.reply,
    bubbles: c43_engine.bubbles,
    escalatedToHuman: c43_engine.escalatedToHuman,
    dbNeedsHuman: Boolean(c43_db_cust?.needsHuman),
    quotedTotalUsd: c43_engine.quotedTotalUsd,
  };

  // --- CASO #21 (+ #38 ASR, #04 Hilux gasolina, #26 Multi-viscosidad, #07 Cero Reset Saludo) ---
  const c21_turn = runMiloHumanizerTurn({
    sessionId: "reg165b_c21",
    userText: "Amigo tengo una Great Wall Poer diésel en Pedernales, solo quiero 1 galón de 5W-30 TDI, no quiero el combo de $97.50",
    catalog,
  });
  const c38_asr = normalizeVoiceAsrArtifacts("Hola buenas mi camioneta Hilux es a 10");
  const c38_addr_safe = normalizeVoiceAsrArtifacts("Vivo en la calle 10 de agosto en Pedernales");
  const c04_hilux = runMiloHumanizerTurn({
    sessionId: "reg165b_c04",
    userText: "Buenas tardes Toyota Hilux Vigo 2012 2.7 gasolina necesito aceite 5W-30 en Pedernales",
    catalog,
  });
  const c26_multi = runMiloHumanizerTurn({
    sessionId: "reg165b_c26",
    userText: "Buenas de k parte me escribe, necesito galones de 20W-50, 10W-30 y 80W-90",
    catalog,
  });
  const c07_t2 = runMiloHumanizerTurn({
    sessionId: "reg165b_c07",
    userText: "¿Me entregan un comprobante real del pedido y factura?",
    catalog,
    prevState: c21_turn.state,
  });
  const unit_scrub = normalizeEcuadorianHumanCopy("El galón (1L) de 5W-40 cuesta $14.15 y 1 galón de 1 litro.");
  out.case21 = {
    poerReply: c21_turn.reply,
    poerSkus: c21_turn.skusUsed,
    poerTotal: c21_turn.quotedTotalUsd,
    asrNormalized: c38_asr,
    asrAddressSafe: c38_addr_safe,
    hiluxGasReply: c04_hilux.reply,
    multiViscReply: c26_multi.reply,
    multiViscSkus: c26_multi.skusUsed,
    turn2ProofReply: c07_t2.reply,
    unitScrubbed: unit_scrub,
  };

  // --- CASO #54 (+ Rebote Turno 1 "Precio" + Amperios + $35 aclaración + Follow-up 18h en ventana <= 23h Meta) ---
  const c54_t1 = runMiloHumanizerTurn({
    sessionId: "reg165b_c54",
    userText: "[AD-A10] Precio",
    catalog,
    referral: { adId: "120255987814910368", adTag: "AD-A10" },
  });
  const c54_bare_price = runMiloHumanizerTurn({
    sessionId: "reg165b_c54_bare",
    userText: "Precio",
    catalog,
  });
  const c54_t2_amps = runMiloHumanizerTurn({
    sessionId: "reg165b_c54",
    userText: "De cuantos Amperias tiene",
    catalog,
    prevState: c54_t1.state,
  });
  const c54_t3_35 = runMiloHumanizerTurn({
    sessionId: "reg165b_c54",
    userText: "Quiero 1 batería de $35",
    catalog,
    prevState: c54_t2_amps.state,
  });

  // Prueba integral de scheduled_followups a las 18h (Caso #27 "Mañana hago el depósito") dentro de <= 23.0h
  const t0 = new Date("2026-12-03T14:00:00.000Z");
  const plan18 = buildQuote18hFollowupPlan({
    funnelStage: "producto_cotizado",
    orderCreated: false,
    quotedTotalUsd: 74.5,
    sourceMessage: "Listo amigo mañana q pueda hacer el depósito le aviso",
    lastInboundAt: t0,
    alreadySentCount: 0,
  });
  const saved1 = await upsertScheduledFollowup({
    phoneOrSession: "wa:593900000027",
    customerPhone: "593900000027",
    customerName: "Luis",
    vehicleLabel: "Chevrolet D-Max 2020",
    serviceType: plan18.serviceType,
    sourceMessage: "Listo amigo mañana q pueda hacer el depósito le aviso",
    matchedPhrase: plan18.matchedPhrase,
    targetDate: plan18.targetDate,
    reminderDate: plan18.reminderDate,
    estimatedValueUsd: plan18.estimatedValueUsd,
    lastInboundAt: t0.toISOString(),
    dueAt: plan18.dueAtIso,
  });
  const dueAt17h = await listDueScheduledFollowups("2026-12-04T07:00:00.000Z"); // +17h -> aún NO vence
  const dueAt18h5 = await listDueScheduledFollowups("2026-12-04T08:30:00.000Z"); // +18.5h -> SÍ vence
  const win18h5 = evaluateMeta24hWindow(t0.toISOString(), new Date("2026-12-04T08:30:00.000Z"), {});
  const win23h2 = evaluateMeta24hWindow(t0.toISOString(), new Date("2026-12-04T13:12:00.000Z"), {}); // 23.2h -> FUERA de 23.0h
  const msg18h = buildCustomerReminderMessage({
    customerName: "Luis",
    vehicleLabel: "Chevrolet D-Max 2020",
    serviceType: "seguimiento_cotizacion_18h",
    targetDate: plan18.targetDate,
    estimatedValueUsd: 74.5,
  });
  await markScheduledFollowupDispatched(saved1.id, "SENT_WHATSAPP", "WHATSAPP_24H_FREEFORM");
  const savedDupAfterSent = await upsertScheduledFollowup({
    phoneOrSession: "wa:593900000027",
    customerPhone: "593900000027",
    customerName: "Luis",
    vehicleLabel: "Chevrolet D-Max 2020",
    serviceType: "seguimiento_cotizacion_18h",
    sourceMessage: "Ok gracias",
    matchedPhrase: "producto_cotizado_18h",
    targetDate: plan18.targetDate,
    reminderDate: plan18.reminderDate,
    estimatedValueUsd: 74.5,
    lastInboundAt: "2026-12-04T09:00:00.000Z",
  });

  // Cancelación automática si convierte antes de las 18h
  await upsertScheduledFollowup({
    phoneOrSession: "wa:593900000028",
    customerPhone: "593900000028",
    customerName: "Ana",
    vehicleLabel: "Toyota Hilux",
    serviceType: "seguimiento_cotizacion_18h",
    sourceMessage: "Precio aceite",
    matchedPhrase: "producto_cotizado_18h",
    targetDate: plan18.targetDate,
    reminderDate: plan18.reminderDate,
    estimatedValueUsd: 69.5,
    lastInboundAt: t0.toISOString(),
    dueAt: plan18.dueAtIso,
  });
  await cancelPendingQuoteFollowups("wa:593900000028");
  const dueAfterCancel = await listDueScheduledFollowups("2026-12-04T08:30:00.000Z");

  out.case54 = {
    t1AdReply: c54_t1.reply,
    barePriceReply: c54_bare_price.reply,
    t2AmpsReply: c54_t2_amps.reply,
    t3Clarify35Reply: c54_t3_35.reply,
    followup18h: {
      plan: plan18,
      dueCountAt17h: dueAt17h.filter((r) => r.phoneOrSession === "wa:593900000027").length,
      dueCountAt18h5: dueAt18h5.filter((r) => r.phoneOrSession === "wa:593900000027").length,
      win18h5,
      win23h2,
      msg18h,
      reScheduleBlockedAfterSent: savedDupAfterSent.saved === false,
      cancelledLeadDueCount: dueAfterCancel.filter((r) => r.phoneOrSession === "wa:593900000028").length,
    },
  };

  process.stdout.write("__JSON_START__" + JSON.stringify(out) + "__JSON_END__\n");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
"""


class TestMilo54ChatsRegression165B(unittest.TestCase):
    results: Dict[str, Any] = {}
    valid_prices: Set[float] = set()

    @classmethod
    def setUpClass(cls) -> None:
        with open(CATALOG_PATH, "r", encoding="utf-8") as fh:
            catalog_rows = json.load(fh)
        cls.valid_prices = build_valid_sri_price_set(catalog_rows)

        with tempfile.TemporaryDirectory() as tmpdir:
            tmp_path = Path(tmpdir)
            loader_path = tmp_path / "alias_loader.mjs"
            harness_path = tmp_path / "runner_165b.mjs"
            loader_path.write_text(NODE_ALIAS_LOADER_MJS, encoding="utf-8")
            harness_path.write_text(NODE_HARNESS_MJS, encoding="utf-8")

            env = dict(os.environ)
            # Aislar DB local y bloquear llamadas externas (0 costo, 0 alertas reales durante el test)
            for k in (
                "DATABASE_URL",
                "DATABASE_URL_POOLED",
                "POSTGRES_URL",
                "NVIDIA_API_KEY",
                "NVIDIA_API_KEY_2",
                "NVIDIA_API_KEY_3",
                "NVIDIA_API_KEY_4",
                "TELEGRAM_BOT_TOKEN",
                "HERMES_TELEGRAM_BOT_TOKEN",
            ):
                env[k] = ""
            env["TMPDIR"] = tmpdir
            env["LIDERPRO_SRC_ROOT"] = str(REPO_ROOT / "src")

            proc = subprocess.run(
                [
                    "node",
                    "--experimental-strip-types",
                    "--import",
                    loader_path.as_uri(),
                    str(harness_path),
                ],
                cwd=str(REPO_ROOT),
                env=env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            if proc.returncode != 0:
                raise RuntimeError(
                    f"Node harness exit={proc.returncode}\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
                )
            m = re.search(r"__JSON_START__(.*)__JSON_END__", proc.stdout, re.S)
            if not m:
                raise RuntimeError(f"Salida inválida del harness Node:\nSTDOUT:{proc.stdout}\nSTDERR:{proc.stderr}")
            cls.results = json.loads(m.group(1))

    def assertAllPricesVerifiedSri(self, text: str, context_label: str) -> None:
        found = extract_dollar_amounts(text)
        self.assertGreater(len(found), 0, f"[{context_label}] Debe incluir precio real c/IVA en: {text}")
        for val in found:
            matched = any(math.isclose(val, ok, abs_tol=0.02) for ok in self.valid_prices)
            self.assertTrue(
                matched,
                f"[{context_label}] ALUCINACIÓN DE PRECIO FUERA DE TABLA SRI: ${val:.2f} en '{text}'",
            )

    def test_01_case_19_anti_fake_tracking_and_mannol_coolants(self) -> None:
        """Caso #19: Prohibido 'guía generada / pedido despachado' sin orden/pago + stock real refrigerantes AF12+/G12+/G11."""
        c19 = self.results["case19"]
        guarded = c19["guardedFakeReply"]
        self.assertTrue(c19["guardRepaired"])
        self.assertIn("blocked_fake_tracking_or_dispatch", c19["guardReasons"])
        self.assertNotRegex(guarded.lower(), r"acabo de generar tu gu[ií]a|gu[ií]a generada|pedido.*despachado")
        self.assertGreaterEqual(len(guarded), 25)
        self.assertIn("$23.45", guarded)
        self.assertIn("2216090525", guarded)
        self.assertAllPricesVerifiedSri(guarded, "Caso #19 Guard")

        coolant_reply = c19["coolantReply"]
        self.assertRegex(coolant_reply, r"AF12\+|G12\+")
        self.assertIn("G11", coolant_reply)
        self.assertIn("$23.45", coolant_reply)
        self.assertIn("$21.25", coolant_reply)
        self.assertIn("Vía al Carmen", coolant_reply)
        self.assertAllPricesVerifiedSri(coolant_reply, "Caso #19 Coolants")

    def test_02_case_52_anti_truncation_closing_address(self) -> None:
        """Caso #52: Prohibido truncamiento < 25 chars ('Perfecto, Emerson.') en cierre/dirección; devuelve resumen + total + paso único."""
        c52 = self.results["case52"]
        for label, reply in (("Turn3", c52["turn3Reply"]), ("TruncGuard", c52["truncatedRepairedReply"])):
            self.assertGreaterEqual(len(reply.strip()), 25, f"[{label}] Respuesta truncada: {reply}")
            self.assertIn("$74.50", reply, f"[{label}] Falta total exacto c/IVA ($74.50): {reply}")
            self.assertIn("2216090525", reply, f"[{label}] Falta paso único de pago: {reply}")
            self.assertAllPricesVerifiedSri(reply, f"Caso #52 {label}")
        self.assertTrue(c52["truncatedRepaired"])
        self.assertIn("repaired_truncated_closing_reply", c52["truncatedReasons"])

    def test_03_case_31_two_stage_image_classifier_isuzu_local(self) -> None:
        """Caso #31: Clasifica FOTO_PRODUCTO_REPUESTO vs COMPROBANTE_TRANSFERENCIA y cotiza 15W-40 Isuzu sin bloquear chat."""
        c31 = self.results["case31"]
        self.assertEqual(c31["productClass"]["stage1"], "FOTO_PRODUCTO_REPUESTO")
        self.assertEqual(c31["productClass"]["finalCategory"], "FOTO_PRODUCTO_REPUESTO")
        self.assertEqual(c31["productClass"]["detectedViscosity"], "15W-40")
        self.assertEqual(c31["receiptClass"]["finalCategory"], "COMPROBANTE_TRANSFERENCIA")

        reply = c31["photoReply"]
        self.assertEqual(c31["photoIntent"], "foto_producto_referencia")
        self.assertIn("15W-40", reply)
        self.assertIn("$69.50", reply)
        self.assertNotRegex(reply.lower(), r"verificaci[oó]n con administraci[oó]n|recib[ií] tu comprobante")
        self.assertAllPricesVerifiedSri(reply, "Caso #31 Isuzu Foto")

    def test_04_case_43_pedernales_urgency_gps_and_15min_cod(self) -> None:
        """Caso #43: Urgencia en Pedernales activa needs_human=true Y pide en ese mismo mensaje pin GPS WhatsApp + modelo para despacho 15 min pago al recibir."""
        c43 = self.results["case43"]
        self.assertTrue(c43["escalatedToHuman"], "Debe activar escalamiento humano inmediato")
        self.assertTrue(c43["dbNeedsHuman"], "Debe persistir needs_human=true")
        reply = c43["reply"]
        self.assertIn("$89.74", reply)
        self.assertIn("$112.33", reply)
        self.assertRegex(reply.lower(), r"pin de ubicaci[oó]n gps.*whatsapp")
        self.assertRegex(reply.lower(), r"modelo.*veh[ií]culo")
        self.assertRegex(reply.lower(), r"15\s*min")
        self.assertRegex(reply.lower(), r"pago al recibir")
        self.assertEqual(reply.count("?"), 1, f"Debe hacer 1 sola pregunta clara: {reply}")
        self.assertAllPricesVerifiedSri(reply, "Caso #43 Urgencia Pedernales")

    def test_05_case_21_immutable_units_poer_tdi_asr_and_memory(self) -> None:
        """Caso #21 (+ #04, #07, #26, #38): Galón 5W-30 TDI real ($70.85 5L, 0 'galón (1L)', 0 combo $97.50), ASR 'a 10' -> diésel y 0 reset saludo."""
        c21 = self.results["case21"]
        poer = c21["poerReply"]
        self.assertIn("012MN7909-5", c21["poerSkus"])
        self.assertIn("$70.85", poer)
        self.assertNotIn("97.50", poer)
        self.assertNotRegex(poer.lower(), r"gal[oó]n\s*\(\s*1\s*l")
        self.assertAllPricesVerifiedSri(poer, "Caso #21 Poer 5W-30 TDI")

        # ASR "a 10" -> diésel sin dañar "10 de agosto"
        self.assertIn("a diésel", c21["asrNormalized"].lower())
        self.assertIn("10 de agosto", c21["asrAddressSafe"].lower())
        self.assertNotIn("diésel", c21["asrAddressSafe"].lower())

        # Hilux gasolina jamás 15W-40 (#04), multi-viscosidad (#26), cero reset saludo turno >= 2 (#07)
        self.assertIn("5W-30", c21["hiluxGasReply"])
        self.assertNotIn("15W-40", c21["hiluxGasReply"])
        self.assertIn("Pedernales", c21["multiViscReply"])
        self.assertEqual(len(c21["multiViscSkus"]), 3)
        self.assertAllPricesVerifiedSri(c21["multiViscReply"], "Caso #26 Multi-Viscosidad")
        self.assertNotRegex(c21["turn2ProofReply"].lower(), r"^[¡!]?hola.*bienvenid")
        self.assertIn("SRI", c21["turn2ProofReply"])
        self.assertNotRegex(c21["unitScrubbed"].lower(), r"gal[oó]n\s*\(\s*1\s*l|gal[oó]n de 1 litro")

    def test_06_case_54_price_first_one_question_amps_and_18h_followup(self) -> None:
        """Caso #54 (+ Rebote T1 + Caso #27): Precio base + Ah/L en línea 1 + 'envío local gratis en compras desde $35' + máx 1 pregunta + followup 18h <= 23h."""
        c54 = self.results["case54"]
        for label, reply in (
            ("T1 Ad Icebreaker", c54["t1AdReply"]),
            ("T1 Bare Precio", c54["barePriceReply"]),
            ("T2 Amperios", c54["t2AmpsReply"]),
            ("T3 Aclaración $35", c54["t3Clarify35Reply"]),
        ):
            first_line = reply.splitlines()[0]
            self.assertIn("$", first_line, f"[{label}] Precio debe ir en la primera línea: {reply}")
            self.assertEqual(reply.count("?"), 1, f"[{label}] Máximo 1 pregunta permitida: {reply}")
            self.assertAllPricesVerifiedSri(reply, f"Caso #54 {label}")

        self.assertIn("compras desde $35", c54["t1AdReply"].lower())
        self.assertIn("55Ah", c54["t1AdReply"])
        self.assertIn("55Ah", c54["t2AmpsReply"])
        self.assertIn("64Ah-65Ah", c54["t2AmpsReply"])
        self.assertIn("$89.74", c54["t3Clarify35Reply"])
        self.assertIn("compra mínima", c54["t3Clarify35Reply"].lower())

        # Certificación Follow-up único 18h dentro de ventana <= 23.0h (0 costo Meta)
        fu = c54["followup18h"]
        self.assertTrue(fu["plan"]["shouldSchedule"])
        self.assertEqual(fu["plan"]["dueAtIso"], "2026-12-04T08:00:00.000Z")  # 14:00Z + 18h exactas
        self.assertEqual(fu["dueCountAt17h"], 0)
        self.assertEqual(fu["dueCountAt18h5"], 1)
        self.assertTrue(fu["win18h5"]["inside24hWindow"])
        self.assertEqual(fu["win18h5"]["channel"], "WHATSAPP_24H_FREEFORM")
        self.assertFalse(fu["win23h2"]["inside24hWindow"], "A las 23.2h (> 23h) debe bloquearse texto libre")
        self.assertTrue(fu["reScheduleBlockedAfterSent"], "Prohibido agendar un 2do seguimiento al mismo lead")
        self.assertEqual(fu["cancelledLeadDueCount"], 0, "Debe cancelar followup si el cliente cierra orden")
        self.assertAllPricesVerifiedSri(fu["msg18h"], "Caso #27 Mensaje 18h")


if __name__ == "__main__":
    unittest.main(verbosity=2)
