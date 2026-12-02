import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCustomerReminderMessage,
  buildOneClickWaMeUrl,
  detectMaintenanceFollowupIntent,
  evaluateMeta24hWindow,
} from "../src/lib/maintenanceFollowups.ts";

const REF = new Date("2026-12-02T15:00:00Z");

test("detecta 'en 3 semanas' para cambio de aceite y programa recordatorio 3 días antes", () => {
  const res = detectMaintenanceFollowupIntent(
    "Gracias Milo, ahorita todavía aguanto pero en 3 semanas me toca el cambio de aceite MANNOL 5W-30",
    REF,
    46.5
  );
  assert.ok(res?.detected);
  assert.equal(res.targetDate, "2026-12-23");
  assert.equal(res.reminderDate, "2026-12-20");
  assert.equal(res.serviceType, "cambio_aceite");
  assert.equal(res.estimatedValueUsd, 46.5);
});

test("detecta 'para la quincena' y calcula próxima quincena (15 dic) con aviso el 12 dic", () => {
  const res = detectMaintenanceFollowupIntent(
    "Anotado el precio de la batería Bosch S4, para la quincena paso por Vía al Carmen",
    REF,
    112.33
  );
  assert.ok(res?.detected);
  assert.equal(res.targetDate, "2026-12-15");
  assert.equal(res.reminderDate, "2026-12-12");
  assert.equal(res.serviceType, "bateria");
  assert.equal(res.estimatedValueUsd, 112.33);
});

test("detecta 'próximo mes' para kit diésel Hilux 7 litros", () => {
  const res = detectMaintenanceFollowupIntent(
    "Buenazo, el próximo mes hago el mantenimiento de mi Hilux diésel 7 litros",
    REF,
    69.5
  );
  assert.ok(res?.detected);
  assert.equal(res.targetDate, "2027-01-01");
  assert.equal(res.reminderDate, "2026-12-29");
  assert.equal(res.serviceType, "kit_diesel_7l");
});

test("protección estricta ventana 24h Meta Cloud API (0 errores 131047)", () => {
  const now = new Date("2026-12-20T13:30:00Z");
  // Dentro de 24h (hace 6h) -> texto libre WhatsApp
  const d1 = evaluateMeta24hWindow("2026-12-20T07:30:00Z", now, {});
  assert.equal(d1.inside24hWindow, true);
  assert.equal(d1.channel, "WHATSAPP_24H_FREEFORM");
  assert.equal(d1.preventsMetaError131047, true);

  // Fuera de 24h (hace 18 días) SIN plantilla UTILITY -> tarjeta 1-clic Telegram wa.me
  const d2 = evaluateMeta24hWindow("2026-12-02T15:00:00Z", now, {});
  assert.equal(d2.inside24hWindow, false);
  assert.equal(d2.channel, "TELEGRAM_1CLICK_WA_ME");
  assert.equal(d2.preventsMetaError131047, true);

  // Fuera de 24h CON plantilla UTILITY aprobada -> plantilla oficial Meta
  const d3 = evaluateMeta24hWindow("2026-12-02T15:00:00Z", now, {
    META_WA_UTILITY_TEMPLATE_NAME: "liderpro_recordatorio_mantenimiento",
  });
  assert.equal(d3.inside24hWindow, false);
  assert.equal(d3.channel, "META_UTILITY_TEMPLATE");
  assert.equal(d3.templateName, "liderpro_recordatorio_mantenimiento");
  assert.equal(d3.preventsMetaError131047, true);
});

test("construye mensaje natural de Milo y enlace 1-clic wa.me", () => {
  const msg = buildCustomerReminderMessage({
    customerName: "Carlos Zambrano",
    vehicleLabel: "Toyota Hilux 2020",
    serviceType: "kit_diesel_7l",
    targetDate: "2026-12-23",
  });
  assert.match(msg, /Milo de LíderPro Pedernales/);
  assert.match(msg, /2026-12-23/);
  const url = buildOneClickWaMeUrl("+593 99 123 4567", msg);
  assert.ok(url.startsWith("https://wa.me/593991234567?text="));
});
