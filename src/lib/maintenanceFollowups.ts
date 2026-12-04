/**
 * CRM Recordatorios de Mantenimiento 24h-Window-Safe — LíderPro Pedernales.
 * Detecta intención de compra/mantenimiento futuro ("en 3 semanas", "quincena", "próximo mes", etc.),
 * persiste en Neon Postgres (`scheduled_followups`) y despacha recordatorios 3 días antes a las 08:30 EC
 * respetando estrictamente la ventana de 24h de Meta Cloud API (0 errores 131047):
 *   - <= 23.5h desde último mensaje entrante -> mensaje libre WhatsApp
 *   - >  23.5h y plantilla UTILITY aprobada  -> plantilla oficial Meta Cloud API
 *   - >  23.5h sin plantilla aprobada        -> tarjeta Telegram/Mostrador con enlace 1-clic wa.me
 */

export const QUOTE_FOLLOWUP_DELAY_HOURS = 18;
export const MAX_META_FREE_WINDOW_HOURS = 23.0;
export const EC_COMMERCIAL_START_MINUTES = 8 * 60; // 08:00 EC
export const EC_COMMERCIAL_END_MINUTES = 20 * 60 + 30; // 20:30 EC

function getEcuadorTimeParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  minutesOfDay: number;
} {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => Number.parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const rawHour = get("hour");
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = get("minute");
  return { year, month, day, hour, minute, minutesOfDay: hour * 60 + minute };
}

export function isEcuadorCommercialHours(now: Date = new Date()): boolean {
  const { minutesOfDay } = getEcuadorTimeParts(now);
  return minutesOfDay >= EC_COMMERCIAL_START_MINUTES && minutesOfDay <= EC_COMMERCIAL_END_MINUTES;
}

export function computeCommercialQuoteFollowupDueAt(lastInboundAt: Date): Date {
  const ec = getEcuadorTimeParts(lastInboundAt);
  const m = ec.minutesOfDay;
  // America/Guayaquil es UTC-5 todo el año
  const makeEcDate = (dayOffset: number, hour: number, minute: number) =>
    new Date(Date.UTC(ec.year, ec.month - 1, ec.day + dayOffset, hour + 5, minute, 0, 0));

  // 08:00..10:30 EC -> 19:45 EC del mismo día
  if (m >= 8 * 60 && m <= 10 * 60 + 30) {
    return makeEcDate(0, 19, 45);
  }
  // 10:31..14:00 EC -> 08:15 EC del día siguiente
  if (m >= 10 * 60 + 31 && m <= 14 * 60) {
    return makeEcDate(1, 8, 15);
  }
  // 14:01..23:59 EC -> exactamente +18.0h (08:01..17:59 EC del día siguiente)
  if (m >= 14 * 60 + 1) {
    return new Date(lastInboundAt.getTime() + QUOTE_FOLLOWUP_DELAY_HOURS * 3600000);
  }
  // 00:00..07:59 EC -> si +18h <= 20:15 EC del mismo día usa +18h; si pasa de 20:15 EC agenda 19:45 EC del mismo día
  const plus18 = new Date(lastInboundAt.getTime() + QUOTE_FOLLOWUP_DELAY_HOURS * 3600000);
  const plus18Ec = getEcuadorTimeParts(plus18);
  const sameEcDay =
    plus18Ec.year === ec.year && plus18Ec.month === ec.month && plus18Ec.day === ec.day;
  if (sameEcDay && plus18Ec.minutesOfDay <= 20 * 60 + 15) {
    return plus18;
  }
  return makeEcDate(0, 19, 45);
}

export type MaintenanceServiceType =
  | "cambio_aceite"
  | "bateria"
  | "kit_diesel_7l"
  | "refrigerante_filtros"
  | "mantenimiento_general"
  | "seguimiento_cotizacion_18h";

export type FollowupDispatchChannel =
  | "WHATSAPP_24H_FREEFORM"
  | "META_UTILITY_TEMPLATE"
  | "TELEGRAM_1CLICK_WA_ME";

export interface DetectedFollowupIntent {
  detected: boolean;
  matchedPhrase: string;
  targetDate: string; // YYYY-MM-DD
  reminderDate: string; // YYYY-MM-DD (3 días antes)
  daysAhead: number;
  serviceType: MaintenanceServiceType;
  estimatedValueUsd: number;
}

export interface Window24hDecision {
  inside24hWindow: boolean;
  hoursSinceLastInbound: number;
  channel: FollowupDispatchChannel;
  preventsMetaError131047: boolean;
  templateName: string | null;
}

export interface ScheduledFollowupRecord {
  id?: number;
  phoneOrSession: string;
  customerPhone: string;
  customerName: string | null;
  vehicleLabel: string | null;
  serviceType: MaintenanceServiceType;
  sourceMessage: string;
  matchedPhrase: string;
  targetDate: string;
  reminderDate: string;
  estimatedValueUsd: number;
  lastInboundAt: string;
  status: string;
  dispatchChannel?: FollowupDispatchChannel | null;
}

const SPANISH_NUMBERS: Record<string, number> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  quince: 15,
  veinte: 20,
  treinta: 30,
};

const SPANISH_MONTHS: Record<string, number> = {
  enero: 1,
  febrero: 2,
  marzo: 3,
  abril: 4,
  mayo: 5,
  junio: 6,
  julio: 7,
  agosto: 8,
  septiembre: 9,
  setiembre: 9,
  octubre: 10,
  noviembre: 11,
  diciembre: 12,
};

function normText(raw: string): string {
  return (raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function toIsoDate(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysUtc(base: Date, days: number): Date {
  const out = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}

function parseQtyToken(tok: string): number {
  const n = Number.parseInt(tok, 10);
  if (Number.isFinite(n) && n > 0) return n;
  return SPANISH_NUMBERS[tok] ?? 1;
}

export function inferMaintenanceServiceType(text: string): {
  serviceType: MaintenanceServiceType;
  defaultValueUsd: number;
} {
  const norm = normText(text);
  if (/\b(bateria|amper|arranque|alternador|bosch|ecuador)\b/.test(norm)) {
    return { serviceType: "bateria", defaultValueUsd: 89.74 };
  }
  if (/\b(hilux|dmax|d-max|7\s*litros|siete litros|15w40|15w-40|5w40|5w-40|diesel)\b/.test(norm)) {
    return { serviceType: "kit_diesel_7l", defaultValueUsd: 69.5 };
  }
  if (/\b(aceite|mannol|5w30|5w-30|10w30|10w-30|sintetico|cambio de aceite|lubricante)\b/.test(norm)) {
    return { serviceType: "cambio_aceite", defaultValueUsd: 46.5 };
  }
  if (/\b(refrigerante|radiador|filtro|filtros)\b/.test(norm)) {
    return { serviceType: "refrigerante_filtros", defaultValueUsd: 32.0 };
  }
  return { serviceType: "mantenimiento_general", defaultValueUsd: 55.0 };
}

/**
 * Detecta expresiones naturales de mantenimiento o compra diferida y calcula
 * `targetDate` y `reminderDate` (3 días antes).
 */
export function detectMaintenanceFollowupIntent(
  rawText: string,
  referenceDate: Date = new Date(),
  quotedTotalUsd?: number | null
): DetectedFollowupIntent | null {
  const norm = normText(rawText);
  if (!norm || norm.length < 4) return null;

  // Descartar preguntas urgentes de hoy mismo sin horizonte futuro
  const base = new Date(
    Date.UTC(referenceDate.getUTCFullYear(), referenceDate.getUTCMonth(), referenceDate.getUTCDate())
  );

  let daysAhead: number | null = null;
  let matchedPhrase = "";

  // 1. "en X semanas" / "dentro de X semanas" / "en dos semanas"
  const mWeeks = norm.match(
    /\b(?:en|dentro de|para|de aqui a)\s+(\d+|un|una|dos|tres|cuatro|cinco|seis)\s+semanas?\b/
  );
  if (mWeeks) {
    const qty = Math.min(24, Math.max(1, parseQtyToken(mWeeks[1])));
    daysAhead = qty * 7;
    matchedPhrase = mWeeks[0];
  }

  // 2. "en X días" / "en 15 dias"
  if (daysAhead === null) {
    const mDays = norm.match(
      /\b(?:en|dentro de|de aqui a)\s+(\d+|cinco|siete|ocho|diez|quince|veinte|treinta)\s+dias?\b/
    );
    if (mDays) {
      const qty = Math.min(180, Math.max(4, parseQtyToken(mDays[1])));
      if (qty >= 4) {
        daysAhead = qty;
        matchedPhrase = mDays[0];
      }
    }
  }

  // 3. "quincena" / "la proxima quincena" / "cuando cobre"
  if (daysAhead === null && /\b(quincena|cuando cobre|dia de pago|fin de mes)\b/.test(norm)) {
    const mQ = norm.match(/\b(quincena|cuando cobre|dia de pago|fin de mes)\b/);
    matchedPhrase = mQ ? mQ[0] : "quincena";
    const day = base.getUTCDate();
    if (matchedPhrase === "fin de mes") {
      const endOfMonth = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0));
      let diff = Math.round((endOfMonth.getTime() - base.getTime()) / 86400000);
      if (diff < 4) {
        const nextEnd = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 2, 0));
        diff = Math.round((nextEnd.getTime() - base.getTime()) / 86400000);
      }
      daysAhead = diff;
    } else {
      // Próxima quincena: día 15 o día 30 del mes en curso / siguiente
      let target: Date;
      if (day <= 11) {
        target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 15));
      } else if (day <= 26) {
        const lastDay = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
        target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Math.min(30, lastDay)));
      } else {
        target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 15));
      }
      daysAhead = Math.max(4, Math.round((target.getTime() - base.getTime()) / 86400000));
    }
  }

  // 4. "el próximo mes" / "en un mes" / "en 2 meses" / "mes que viene"
  if (daysAhead === null) {
    const mMonths = norm.match(
      /\b(?:proximo mes|mes que viene|siguiente mes|en\s+(\d+|un|una|dos|tres)\s+mes(?:es)?)\b/
    );
    if (mMonths) {
      const qty = mMonths[1] ? Math.min(6, Math.max(1, parseQtyToken(mMonths[1]))) : 1;
      daysAhead = qty * 30;
      matchedPhrase = mMonths[0];
    }
  }

  // 5. "para el 20 de diciembre" / "el 5 de enero"
  if (daysAhead === null) {
    const mDate = norm.match(
      /\b(?:para el|el|desde el)\s+(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre)\b/
    );
    if (mDate) {
      const dayNum = Math.min(28, Math.max(1, Number.parseInt(mDate[1], 10)));
      const monthNum = SPANISH_MONTHS[mDate[2]];
      const year = base.getUTCFullYear();
      let candidate = new Date(Date.UTC(year, monthNum - 1, dayNum));
      if (candidate.getTime() <= base.getTime() + 3 * 86400000) {
        candidate = new Date(Date.UTC(year + 1, monthNum - 1, dayNum));
      }
      daysAhead = Math.round((candidate.getTime() - base.getTime()) / 86400000);
      matchedPhrase = mDate[0];
    }
  }

  if (daysAhead === null || daysAhead < 4) return null;

  const target = addDaysUtc(base, daysAhead);
  const reminderOffset = Math.max(1, daysAhead - 3);
  const reminder = addDaysUtc(base, reminderOffset);
  const { serviceType, defaultValueUsd } = inferMaintenanceServiceType(rawText);
  const estVal =
    quotedTotalUsd && Number.isFinite(quotedTotalUsd) && quotedTotalUsd > 0
      ? Number(quotedTotalUsd.toFixed(2))
      : defaultValueUsd;

  return {
    detected: true,
    matchedPhrase,
    targetDate: toIsoDate(target),
    reminderDate: toIsoDate(reminder),
    daysAhead,
    serviceType,
    estimatedValueUsd: estVal,
  };
}

/**
 * Regla de Oro Anti-Error 131047 de Meta WhatsApp Cloud API:
 * Jamás disparar texto libre fuera de la ventana de 24h del último mensaje del cliente.
 */
export function evaluateMeta24hWindow(
  lastInboundAtIso: string | null | undefined,
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env
): Window24hDecision {
  const lastMs = lastInboundAtIso ? Date.parse(lastInboundAtIso) : Number.NaN;
  const hours = Number.isFinite(lastMs)
    ? Math.max(0, (now.getTime() - lastMs) / 3600000)
    : 999;
  const inside24h = hours <= MAX_META_FREE_WINDOW_HOURS;
  const tpl = (env.META_WA_UTILITY_TEMPLATE_NAME || "").trim() || null;

  if (inside24h) {
    return {
      inside24hWindow: true,
      hoursSinceLastInbound: Number(hours.toFixed(2)),
      channel: "WHATSAPP_24H_FREEFORM",
      preventsMetaError131047: true,
      templateName: null,
    };
  }
  if (tpl) {
    return {
      inside24hWindow: false,
      hoursSinceLastInbound: Number(hours.toFixed(2)),
      channel: "META_UTILITY_TEMPLATE",
      preventsMetaError131047: true,
      templateName: tpl,
    };
  }
  return {
    inside24hWindow: false,
    hoursSinceLastInbound: Number(hours.toFixed(2)),
    channel: "TELEGRAM_1CLICK_WA_ME",
    preventsMetaError131047: true,
    templateName: null,
  };
}

export interface Quote18hFollowupPlan {
  shouldSchedule: boolean;
  dueAtIso: string;
  targetDate: string;
  reminderDate: string;
  matchedPhrase: string;
  estimatedValueUsd: number;
  serviceType: "seguimiento_cotizacion_18h";
}

/**
 * Planifica 1 único seguimiento cortés y no invasivo a las 18 horas para leads en
 * `producto_cotizado` (o intención diferida corta como Caso #27 "Mañana hago el depósito")
 * sin cierre, dentro de la ventana gratuita <= 23.0h de Meta (0 costo Meta).
 */
export function buildQuote18hFollowupPlan(params: {
  funnelStage?: string | null;
  orderCreated?: boolean;
  salesCloseStatus?: string | null;
  quotedTotalUsd?: number | null;
  sourceMessage: string;
  lastInboundAt?: Date;
  alreadySentCount?: number;
}): Quote18hFollowupPlan | null {
  if (params.orderCreated || params.salesCloseStatus === "CLOSED_PAID") return null;
  if ((params.alreadySentCount ?? 0) >= 1) return null;

  const norm = normText(params.sourceMessage || "");
  const deferredDepositMatch = norm.match(
    /\b(manana\s+(?:q\s+pueda\s+)?(?:hago|le\s+hago|realizo|paso|transfiero|deposito|pago)|mas\s+tarde\s+(?:confirmo|transfiero|deposito|paso)|luego\s+(?:te\s+)?(?:confirmo|aviso|paso))\b/
  );
  const stage = (params.funnelStage || "").toLowerCase();
  const isQuotedLead =
    stage === "producto_cotizado" ||
    stage === "objecion" ||
    Boolean(deferredDepositMatch) ||
    (typeof params.quotedTotalUsd === "number" && Number.isFinite(params.quotedTotalUsd) && params.quotedTotalUsd > 0);

  if (!isQuotedLead) return null;

  const baseNow = params.lastInboundAt ?? new Date();
  const dueAt = computeCommercialQuoteFollowupDueAt(baseNow);
  const { defaultValueUsd } = inferMaintenanceServiceType(params.sourceMessage || "");
  const estVal =
    typeof params.quotedTotalUsd === "number" && Number.isFinite(params.quotedTotalUsd) && params.quotedTotalUsd > 0
      ? Number(params.quotedTotalUsd.toFixed(2))
      : defaultValueUsd;

  return {
    shouldSchedule: true,
    dueAtIso: dueAt.toISOString(),
    targetDate: toIsoDate(dueAt),
    reminderDate: toIsoDate(dueAt),
    matchedPhrase: deferredDepositMatch ? deferredDepositMatch[0] : "producto_cotizado_18h",
    estimatedValueUsd: estVal,
    serviceType: "seguimiento_cotizacion_18h",
  };
}

export function buildQuote18hFollowupMessage(rec: {
  customerName: string | null;
  vehicleLabel: string | null;
  estimatedValueUsd?: number | null;
}): string {
  const greetingName = rec.customerName ? ` ${rec.customerName.split(/\s+/)[0]}` : "";
  const veh = rec.vehicleLabel ? ` para ${rec.vehicleLabel}` : "";
  const priceTxt =
    typeof rec.estimatedValueUsd === "number" && Number.isFinite(rec.estimatedValueUsd) && rec.estimatedValueUsd > 0
      ? ` ($${rec.estimatedValueUsd.toFixed(2)} c/IVA)`
      : "";
  return (
    `Hola${greetingName}, te saluda Milo de LíderPro Pedernales. ` +
    `Dejé guardada tu cotización${veh}${priceTxt}; avísame si deseas que te la separemos hoy en bodega o si tienes alguna consulta.`
  );
}

export function buildCustomerReminderMessage(rec: {
  customerName: string | null;
  vehicleLabel: string | null;
  serviceType: MaintenanceServiceType;
  targetDate: string;
  estimatedValueUsd?: number | null;
}): string {
  if (rec.serviceType === "seguimiento_cotizacion_18h") {
    return buildQuote18hFollowupMessage({
      customerName: rec.customerName,
      vehicleLabel: rec.vehicleLabel,
      estimatedValueUsd: rec.estimatedValueUsd ?? null,
    });
  }
  const greetingName = rec.customerName ? ` ${rec.customerName.split(/\s+/)[0]}` : "";
  const veh = rec.vehicleLabel ? ` de tu ${rec.vehicleLabel}` : " de tu vehículo";
  const serviceLabel =
    rec.serviceType === "bateria"
      ? "el cambio de batería con instalación gratis"
      : rec.serviceType === "kit_diesel_7l"
      ? "el Kit Exacto 7 Litros MANNOL + filtro Advance"
      : rec.serviceType === "cambio_aceite"
      ? "el cambio de aceite sintético alemán MANNOL + filtro Advance + regalo"
      : "tu mantenimiento preventivo";
  return (
    `Hola${greetingName}, te saluda Milo de LíderPro Pedernales (Vía al Carmen). ` +
    `Te recuerdo con cariño que en 3 días (${rec.targetDate}) tenías previsto ${serviceLabel}${veh}. ` +
    `¿Te lo dejamos separado en mostrador o coordinamos instalación a domicilio sin costo?`
  );
}

export function buildOneClickWaMeUrl(customerPhone: string, prefillText: string): string {
  const digits = (customerPhone || "").replace(/\D/g, "");
  const encoded = encodeURIComponent(prefillText);
  return `https://wa.me/${digits}?text=${encoded}`;
}
