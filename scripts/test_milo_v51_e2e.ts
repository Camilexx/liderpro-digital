import assert from "node:assert/strict";
import privatePricing from "../src/data/privatePricing.server.json";
import { extractVehicleFromText } from "../src/lib/hermesCatalog";
import {
  dispatchWarmQuoteStaffAlert,
  flagCustomerHumanEscalation,
  isForeignB2bSupplierSpam,
  resolveEscalationStaffRecipients,
} from "../src/lib/hermesDb";
import { evaluateDeterministicEscalationSignal } from "../src/lib/hermesEngine";
import {
  getCatalogInventoryStats,
  resolveMulticategoryCatalogQuery,
} from "../src/lib/miloCatalogIndex";
import {
  runMiloHumanizerTurn,
  type CatalogPricingRow,
} from "../src/lib/miloHumanizerV2";

async function test3NumberEscalationAnd131047Fallback(): Promise<Record<string, unknown>> {
  const prevEnv = {
    GENE_NOTIFY_PHONE: process.env.GENE_NOTIFY_PHONE,
    COUNTER_NOTIFY_PHONE: process.env.COUNTER_NOTIFY_PHONE,
    ADMIN_NOTIFY_PHONE: process.env.ADMIN_NOTIFY_PHONE,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  };

  process.env.GENE_NOTIFY_PHONE = "593980000001";
  process.env.COUNTER_NOTIFY_PHONE = "593980000002";
  process.env.ADMIN_NOTIFY_PHONE = "593980000003";
  process.env.WHATSAPP_ACCESS_TOKEN = "test_token_v51_e2e";
  process.env.TELEGRAM_BOT_TOKEN = "test_tg_token_v51";
  process.env.TELEGRAM_CHAT_ID = "6693046113";

  const staff = resolveEscalationStaffRecipients();
  assert.equal(staff.length, 3, "Must resolve all 3 staff numbers (GN, Mostrador, Personal)");
  assert.deepEqual(
    staff.map((s) => s.role),
    ["GN", "Mostrador", "Personal"]
  );

  const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    calls.push({ url, body });

    // Simulate realistic 80ms network latency so we also verify real Promise.allSettled parallelism (<2s)
    await new Promise((r) => setTimeout(r, 80));

    // Simulate Meta Error 131047 (24h window closed) for Mostrador free-text, then 200 OK on template fallback
    if (url.includes("graph.facebook.com") && body.to === "593980000002" && body.type === "text") {
      return new Response(
        JSON.stringify({
          error: {
            message: "Re-engagement message: more than 24 hours have passed",
            type: "OAuthException",
            code: 131047,
          },
        }),
        { status: 400, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ ok: true, messages: [{ id: "wamid.e2e" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const t0 = Date.now();
    const res = await flagCustomerHumanEscalation({
      phoneOrSession: "593991234567",
      reason: "LEAD CALIENTE URGENCIA: Vehículo no prende en Pedernales",
      summary: "Mi Toyota Hilux 2021 no prende, necesito batería Ecuador 27 HP urgente",
      urgency: "alta",
      customerName: "Carlos Mendoza",
      customerPhone: "593991234567",
      city: "Pedernales",
      vehicleLabel: "Toyota Hilux 2021",
      quotedSummary: "1x Batería Ecuador 27 HP Tapa Roja [03027-HP] = $232.16 c/IVA",
      quotedTotalUsd: 232.16,
      sendLiveAlerts: true,
      forceRefresh: true,
    });
    const elapsed = Date.now() - t0;

    assert.equal(res.ok, true);
    assert.equal(res.adminWaSent, true);
    assert.equal(res.telegramSent, true);
    assert.ok(res.deliveryAudit, "Must return deliveryAudit");
    assert.ok(elapsed < 2000, `Parallel 3-number dispatch must finish < 2000ms (got ${elapsed}ms)`);
    assert.equal(res.deliveryAudit.recipients.length, 3);

    const byRole = Object.fromEntries(res.deliveryAudit.recipients.map((r) => [r.role, r]));
    assert.equal(byRole.GN.mode, "text");
    assert.equal(byRole.GN.httpStatus, 200);
    assert.equal(byRole.Mostrador.mode, "template_fallback_131047");
    assert.equal(byRole.Mostrador.metaErrorCode, 131047);
    assert.equal(byRole.Mostrador.httpStatus, 200);
    assert.equal(byRole.Mostrador.ok, true);
    assert.equal(byRole.Personal.mode, "text");
    assert.equal(byRole.Personal.httpStatus, 200);
    assert.equal(res.deliveryAudit.telegram.ok, true);
    assert.equal(res.deliveryAudit.telegram.httpStatus, 200);

    // Assert executive payload includes 1-tap wa.me link, Vehicle, SKU HP, price, and ZERO FE
    const gnCall = calls.find((c) => c.body.to === "593980000001" && c.body.type === "text");
    const gnText = String((gnCall?.body.text as { body?: string } | undefined)?.body || "");
    assert.ok(gnText.includes("https://wa.me/593991234567"), "Must include 1-tap wa.me client link");
    assert.ok(gnText.includes("Toyota Hilux 2021"), "Must include Vehicle");
    assert.ok(gnText.includes("03027-HP") && gnText.includes("232.16"), "Must include SKU HP and price");
    assert.ok(!/\b030\d{2}-FE\b/i.test(gnText), "Must contain ZERO FE SKUs");

    // Assert Mostrador template fallback used type=template
    const mostradorTpl = calls.find((c) => c.body.to === "593980000002" && c.body.type === "template");
    assert.ok(mostradorTpl, "Mostrador 131047 must trigger approved template call");

    // Assert Telegram mirror sent to 6693046113
    const tgCall = calls.find((c) => c.url.includes("api.telegram.org") && c.body.chat_id === "6693046113");
    assert.ok(tgCall, "Must send guaranteed Telegram mirror to 6693046113");

    return {
      elapsedMs: elapsed,
      recipients: res.deliveryAudit.recipients.map((r) => ({
        role: r.role,
        mode: r.mode,
        httpStatus: r.httpStatus,
        metaErrorCode: r.metaErrorCode,
        ok: r.ok,
      })),
      telegramStatus: res.deliveryAudit.telegram.httpStatus,
    };
  } finally {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function testDeterministicHotLeadTriggers(): Record<string, unknown> {
  const s1 = evaluateDeterministicEscalationSignal({
    cleanMessage: "Hola mi Kia Rio 2018 no prende en Pedernales, bateria descargada",
    city: "Pedernales",
    customerType: "particular",
    activeVehicle: { make: "Kia", model: "Rio", year: 2018 },
    quotedTotalUsd: 153.4,
    cartItemsCount: 1,
    selectedSkusLabel: "03042-HP",
    matchedSkusCount: 1,
    customerName: "Luis",
  });
  assert.ok(s1 && s1.urgency === "alta", "Urgency 'no prende' must escalate immediately");

  const s2 = evaluateDeterministicEscalationSignal({
    cleanMessage: "Cuanto cuesta la Bosch 24 HP para mi Chevrolet Sail 2020 y pasame la cuenta",
    city: "Pedernales",
    customerType: "particular",
    activeVehicle: { make: "Chevrolet", model: "Sail", year: 2020 },
    quotedTotalUsd: 181.37,
    cartItemsCount: 1,
    selectedSkusLabel: "02724HPS4",
    matchedSkusCount: 1,
    customerName: "Ana",
  });
  assert.ok(s2, "Marca/Modelo/Año + precio/cuenta must escalate immediately");

  const s3 = evaluateDeterministicEscalationSignal({
    cleanMessage: "Tienen en stock aceite Mannol 5W-40 y filtro para Toyota Hilux?",
    city: "Pedernales",
    customerType: "particular",
    activeVehicle: { make: "Toyota", model: "Hilux", year: 2021 },
    quotedTotalUsd: null,
    cartItemsCount: 0,
    selectedSkusLabel: "LP-LUR-018",
    matchedSkusCount: 2,
    customerName: "Pedro",
  });
  assert.ok(s3, "Specific stock inquiry must escalate immediately");

  return {
    scenario_no_prende: s1.reason,
    scenario_precio_cuenta: s2.reason,
    scenario_stock_aceite_filtro: s3.reason,
  };
}

async function testWeb400CatalogAndLiveHttp200(): Promise<Record<string, unknown>> {
  const stats = getCatalogInventoryStats();
  assert.ok(stats.totalSkus >= 400, `Catalog must have >= 400 SKUs (got ${stats.totalSkus})`);
  assert.ok(stats.retailActiveSkus >= 400, `Retail active SKUs must be >= 400 (got ${stats.retailActiveSkus})`);
  assert.ok(stats.nonBatterySkus >= 350, `Non-battery catalog must be >= 350 SKUs (got ${stats.nonBatterySkus})`);

  const queries = [
    "aceite diesel 15w40 camioneta",
    "refrigerante radiador rojo mannol",
    "limpia inyectores gasolina humo negro",
    "limpia frenos spray taller",
  ];

  const liveChecked: Array<{ query: string; sku: string; subCategory: string; url: string; status: number }> = [];
  for (const q of queries) {
    const res = resolveMulticategoryCatalogQuery(q, null);
    assert.ok(res && res.items.length > 0, `Milo must resolve non-battery query: ${q}`);
    const top = res.items[0];
    assert.ok(top.webUrl.startsWith("https://www.liderpropedernales.com/"), `Invalid webUrl: ${top.webUrl}`);
    const resp = await fetch(top.webUrl, {
      method: "GET",
      headers: { "User-Agent": "NexusMiloE2E/5.1" },
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(resp.status, 200, `Expected HTTP 200 for ${top.webUrl}, got ${resp.status}`);
    liveChecked.push({
      query: q,
      sku: top.sku,
      subCategory: top.subCategory,
      url: top.webUrl,
      status: resp.status,
    });
  }

  return { stats, liveChecked };
}

async function testOptionAHygieneVehiclesSpamPivotAndWarmQuote(): Promise<Record<string, unknown>> {
  // 1. Foreign B2B Supplier Spam filter (+86 blocked, +593 never blocked)
  const sp1 = isForeignB2bSupplierSpam({
    phone: "8618431219980",
    text: "Noticed you are on market of Great Wall auto parts. We are a Great Wall poer auto parts supplier with 20 years of experience. Please feel free to contact me if you have any demand.",
  });
  assert.equal(sp1.isSpam, true, "+86 English supplier pitch must be blocked");

  const sp2 = isForeignB2bSupplierSpam({
    phone: "8618431219980",
    text: "hi",
  });
  assert.equal(sp2.isSpam, true, "+86 follow-up 'hi' without Spanish buyer intent must be blocked");

  const spEc = isForeignB2bSupplierSpam({
    phone: "593991234567",
    text: "Hi, necesito repuestos para Great Wall Poer en Quito",
  });
  assert.equal(spEc.isSpam, false, "Ecuadorian +593 buyer must NEVER be blocked");

  // 2. Chery Tiggo 7 Pro 2023 & Volkswagen Gol 2010 mapped cleanly with 0 FE SKUs
  const tiggo = extractVehicleFromText("Chery Tiggo 7 Pro 2023 gasolina");
  assert.ok(tiggo.matchedEntry, "Chery Tiggo 7 Pro 2023 must match VEHICLE_DATABASE");
  assert.equal(tiggo.profile?.unmappedLabel, undefined, "Chery Tiggo 7 Pro must not be unmapped");
  assert.ok(
    (tiggo.matchedEntry.model.recommendedCategories.baterias || []).every((s) => !/FE/i.test(s)),
    "Chery Tiggo 7 Pro batteries must have ZERO FE SKUs"
  );

  const vwGol = extractVehicleFromText("Marca Volkswagen Gol sedan 2010 gasolina");
  assert.ok(vwGol.matchedEntry, "Volkswagen Gol 2010 must match VEHICLE_DATABASE");
  assert.equal(vwGol.profile?.unmappedLabel, undefined, "Volkswagen Gol 2010 must not be unmapped");
  assert.ok(
    (vwGol.matchedEntry.model.recommendedCategories.filtros || []).includes("078AO-2870"),
    "Volkswagen Gol must map real Advance oil filter 078AO-2870"
  );
  assert.ok(
    (vwGol.matchedEntry.model.recommendedCategories.baterias || []).every((s) => !/FE/i.test(s)),
    "Volkswagen Gol batteries must have ZERO FE SKUs"
  );

  // 3. Commercial pivot for pastillas de freno and llantas
  const catalogRows = (Array.isArray(privatePricing) ? privatePricing : []) as CatalogPricingRow[];
  const oosBrake = runMiloHumanizerTurn({
    sessionId: "e2e-oos-brake",
    userText: "Hola tienen pastillas de freno para mi D-Max 2022?",
    catalog: catalogRows,
  });
  assert.equal(oosBrake.intentTag, "producto_sin_stock", "Brake pads must set producto_sin_stock");
  assert.ok(/no manejamos.*pastillas/i.test(oosBrake.reply), "Must politely clarify brake pads are not carried");
  assert.ok(/mannol|bater[ií]as/i.test(oosBrake.reply), "Must pivot commercially to MANNOL kit or HP battery");

  const oosTire = runMiloHumanizerTurn({
    sessionId: "e2e-oos-tire",
    userText: "Disculpe venden llantas rin 17?",
    catalog: catalogRows,
  });
  assert.equal(oosTire.intentTag, "producto_sin_stock", "Tires must set producto_sin_stock");
  assert.ok(/no manejamos.*llantas/i.test(oosTire.reply), "Must politely clarify tires are not carried");
  assert.ok(/mannol|bater[ií]as/i.test(oosTire.reply), "Must pivot commercially to oil kit or HP battery");

  // 4. Warm-Quote Staff Alert (1x per session, Ecuador +593 only, clickable wa.me, [AD-B Nacional], no duplicate spam)
  const prevEnv = {
    COUNTER_NOTIFY_PHONE: process.env.COUNTER_NOTIFY_PHONE,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  };
  process.env.COUNTER_NOTIFY_PHONE = "593980000002";
  process.env.WHATSAPP_ACCESS_TOKEN = "test_token_warm_quote";
  process.env.TELEGRAM_BOT_TOKEN = "test_tg_warm_quote";
  process.env.TELEGRAM_CHAT_ID = "6693046113";

  const wqCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    wqCalls.push({ url, body });
    return new Response(JSON.stringify({ ok: true, messages: [{ id: "wamid.wq" }] }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const uniqueSess = `wa:593999887766-e2e-${Date.now()}`;
    const first = await dispatchWarmQuoteStaffAlert({
      sessionId: uniqueSess,
      customerPhone: "593999887766",
      customerName: "Roberto Quito",
      city: "Quito",
      adTag: "AD-B13",
      vehicleLabel: "Chery Tiggo 7 Pro 2023",
      matchedSkus: ["COMBO-MANNOL-1B", "012MN7914-1A"],
      quotedTotalUsd: 59.0,
      lastUserMessage: "[AD-B13] Cotizar kit para Tiggo 7 Pro 2023 en Quito",
      sendLiveAlerts: true,
    });
    assert.equal(first.sent, true, "First warm-quote alert for +593 must send");
    assert.equal(first.deduped, false);
    assert.equal(first.waSent, true);
    assert.equal(first.telegramSent, true);
    assert.ok(first.previewText?.includes("https://wa.me/593999887766"), "Must contain clickable wa.me link");
    assert.ok(first.previewText?.includes("[AD-B Nacional"), "Must tag national AD-B origin");

    const second = await dispatchWarmQuoteStaffAlert({
      sessionId: uniqueSess,
      customerPhone: "593999887766",
      customerName: "Roberto Quito",
      city: "Quito",
      adTag: "AD-B13",
      vehicleLabel: "Chery Tiggo 7 Pro 2023",
      matchedSkus: ["COMBO-MANNOL-1B"],
      quotedTotalUsd: 59.0,
      sendLiveAlerts: true,
    });
    assert.equal(second.sent, false, "Second warm-quote in same session must be deduplicated");
    assert.equal(second.deduped, true);

    const foreign = await dispatchWarmQuoteStaffAlert({
      sessionId: `wa:8618431219980-e2e-${Date.now()}`,
      customerPhone: "8618431219980",
      vehicleLabel: "Great Wall Poer",
      matchedSkus: ["COMBO-MANNOL-2B"],
      quotedTotalUsd: 92.5,
      sendLiveAlerts: true,
    });
    assert.equal(foreign.sent, false);
    assert.equal(foreign.skippedReason, "non_ecuador_phone");

    return {
      spam_cn_blocked: sp1.isSpam && sp2.isSpam,
      ecuador_allowed: !spEc.isSpam,
      tiggo_mapped: tiggo.matchedEntry.model.model,
      vw_gol_mapped: vwGol.matchedEntry.model.model,
      oos_brake_pivot: oosBrake.reply.slice(0, 120),
      oos_tire_pivot: oosTire.reply.slice(0, 120),
      warm_quote_first_sent: first.sent,
      warm_quote_second_deduped: second.deduped,
      warm_quote_calls_total: wqCalls.length,
    };
  } finally {
    globalThis.fetch = origFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function main() {
  const esc = await test3NumberEscalationAnd131047Fallback();
  const triggers = testDeterministicHotLeadTriggers();
  const catalog = await testWeb400CatalogAndLiveHttp200();
  const optA = await testOptionAHygieneVehiclesSpamPivotAndWarmQuote();
  console.log(
    JSON.stringify(
      {
        ok: true,
        e2e_suite: "MILO_V5_1_3NUMBER_131047_WEB400_OPTION_A",
        escalation_3number: esc,
        hot_lead_triggers: triggers,
        catalog_web400: catalog,
        option_a_closer_hygiene: optA,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error("E2E_FAIL:", err);
  process.exit(1);
});
