/**
 * Reglas inquebrantables de logística y reloj real America/Guayaquil para MILO / Hermes (V3.0):
 *   1. Neutralidad de Transporte: prohibido nombrar cooperativas, Servientrega, Tramaco ni flotas específicas.
 *      Usar únicamente "envío a tu ciudad / dirección acordada" o "despacho nacional coordinado".
 *   2. Reloj Real America/Guayaquil (UTC-5, sin DST):
 *      - Lun–Vie hasta 16:30 EC → despacho el mismo día permitido.
 *      - Sáb hasta 12:00 EC     → despacho el mismo día permitido.
 *      - Después de corte o Dom → prohibido decir "hoy mismo"; usar:
 *        "dejarlo separado hoy en bodega y despacharlo en el primer turno hábil con guía".
 *   3. Erradicación del Zombie Mute Lock (V3.0):
 *      - `human_takeover_until` (TTL duro de 90 min) desacoplado de `needs_human`.
 *      - Cuando `human_takeover_until < NOW()`, Milo retoma automáticamente la atención.
 *      - `needs_human` con `escalated_at` vencido (> 12h) también auto-libera sin bloquear indefinidamente.
 *
 * Sin dependencias de Next.js: testeable directamente con `node --test`.
 */

export const AFTER_HOURS_DISPATCH_PHRASE =
  "dejarlo separado hoy en bodega y despacharlo en el primer turno hábil con foto de tu guía apenas salga a ruta";

export const SAME_DAY_DISPATCH_PHRASE = "despacharlo hoy mismo con foto de tu guía apenas salga a ruta";

export const HUMAN_ESCALATION_MUTE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const HUMAN_NEEDS_HUMAN_TTL_MS = 12 * 60 * 60 * 1000; // TTL duro 12h para escalaciones sin cierre
export const HUMAN_TAKEOVER_DEFAULT_MS = 90 * 60 * 1000; // TTL duro 90 min (desacoplado de needs_human)
export const HUMAN_TAKEOVER_ANTIGHOST_MS = 15 * 60 * 1000; // 15 min sin respuesta humana en horario comercial -> recepción asistida

const PEDERNALES_LOCAL_ZONES_RX =
  /\b(pedernales|cojim[ií]es|atahualpa|10\s+de\s+agosto|diez\s+de\s+agosto|v[ií]a\s+al\s+carmen|malec[oó]n|la\s+chorrera|pedernales\s+centro)\b/i;

/**
 * True cuando la ciudad/sector corresponde a sede local Pedernales o zonas urbanas cercanas.
 * En zona local está PROHIBIDO hablar de "foto de guía" o "despacho interprovincial".
 */
export function isPedernalesLocalCity(city?: string | null): boolean {
  const raw = String(city || "").trim();
  if (!raw) return false;
  const ascii = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return PEDERNALES_LOCAL_ZONES_RX.test(ascii);
}

export interface HumanMuteState {
  needsHuman?: boolean | null;
  escalatedAt?: string | Date | null;
  lastHumanInterventionAt?: string | Date | null;
  humanTakeoverUntil?: string | Date | null;
}

export interface HumanMuteVerdict {
  muted: boolean;
  reason: string | null;
  humanTakeoverActive?: boolean;
  expiredTakeoverAutoResumed?: boolean;
  expiredEscalationAutoResumed?: boolean;
}

function parseTimestampMs(raw?: string | Date | null): number {
  if (!raw) return Number.NaN;
  return raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
}

/**
 * HUMAN_ESCALATION_MUTE_LOCK (V3.0 Anti-Zombie):
 * - Desacopla `human_takeover_until` (TTL duro 90 min) de `needs_human`.
 * - Si `human_takeover_until` está vigente (`> now`), pausa a Milo (`humanTakeoverActive: true`).
 * - Si `human_takeover_until` ya expiró (`<= now`) y no existe una escalación fresca `< 12h`,
 *   Milo retoma automáticamente la conversación (`muted: false`, `expiredTakeoverAutoResumed: true`),
 *   incluso si un registro legado tenía `needs_human = TRUE` atascado sin `escalated_at`.
 * - Si `needs_human = TRUE` tiene `escalated_at` con antigüedad `>= 12h`, auto-libera (`expiredEscalationAutoResumed: true`).
 */
export function evaluateHumanEscalationMuteLock(
  state: HumanMuteState | null | undefined,
  now: Date = new Date()
): HumanMuteVerdict {
  if (!state) return { muted: false, reason: null, humanTakeoverActive: false };
  const nowMs = now.getTime();
  const takeoverUntilMs = parseTimestampMs(state.humanTakeoverUntil);
  const escalatedAtMs = parseTimestampMs(state.escalatedAt);
  const lastIntervMs = parseTimestampMs(state.lastHumanInterventionAt);

  // 1. Pausa manual desde Telegram (`human_takeover_until` con TTL duro 90 min)
  if (Number.isFinite(takeoverUntilMs)) {
    if (takeoverUntilMs > nowMs) {
      return {
        muted: true,
        reason: "HUMAN_ESCALATION_MUTE_LOCK:human_takeover_active",
        humanTakeoverActive: true,
      };
    }
    // `human_takeover_until` expiró: solo mantener mute si hubo una escalación explícita posterior y vigente (<12h)
    const hasFreshEscalationAfterTakeover =
      state.needsHuman === true &&
      Number.isFinite(escalatedAtMs) &&
      escalatedAtMs > takeoverUntilMs &&
      nowMs - escalatedAtMs < HUMAN_NEEDS_HUMAN_TTL_MS;
    if (!hasFreshEscalationAfterTakeover) {
      return {
        muted: false,
        reason: null,
        humanTakeoverActive: false,
        expiredTakeoverAutoResumed: true,
      };
    }
  }

  // 2. `needs_human = TRUE` con TTL máximo de 12h sobre `escalated_at` (erradica Zombie Lock perpetuo)
  if (state.needsHuman === true) {
    if (Number.isFinite(escalatedAtMs)) {
      if (nowMs - escalatedAtMs >= HUMAN_NEEDS_HUMAN_TTL_MS) {
        return {
          muted: false,
          reason: null,
          humanTakeoverActive: false,
          expiredEscalationAutoResumed: true,
        };
      }
      return {
        muted: true,
        reason: "HUMAN_ESCALATION_MUTE_LOCK:needs_human_active",
        humanTakeoverActive: false,
      };
    }
    return {
      muted: true,
      reason: "HUMAN_ESCALATION_MUTE_LOCK:needs_human_active",
      humanTakeoverActive: false,
    };
  }

  // 3. Ventana reciente de escalación / intervención manual (sin takeover expirado)
  if (Number.isFinite(escalatedAtMs) && nowMs - escalatedAtMs >= 0 && nowMs - escalatedAtMs < HUMAN_ESCALATION_MUTE_WINDOW_MS) {
    return {
      muted: true,
      reason: "HUMAN_ESCALATION_MUTE_LOCK:escalated_within_24h",
      humanTakeoverActive: false,
    };
  }
  if (Number.isFinite(lastIntervMs) && nowMs - lastIntervMs >= 0 && nowMs - lastIntervMs < HUMAN_ESCALATION_MUTE_WINDOW_MS) {
    return {
      muted: true,
      reason: "HUMAN_ESCALATION_MUTE_LOCK:manual_intervention_within_24h",
      humanTakeoverActive: true,
    };
  }

  return { muted: false, reason: null, humanTakeoverActive: false };
}

export interface EcuadorClock {
  weekday: string; // "Mon".."Sun"
  hour: number;
  minute: number;
  minutesOfDay: number;
}

export function getEcuadorClock(now: Date = new Date()): EcuadorClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Guayaquil",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === "weekday")?.value || "Mon";
  let hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  if (hour === 24) hour = 0;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return { weekday, hour, minute, minutesOfDay: hour * 60 + minute };
}

/** True únicamente en horario comercial Pedernales (Lun–Sáb 08:00–18:00 EC). */
export function isEcuadorCommercialHoursPolicy(now: Date = new Date()): boolean {
  const clk = getEcuadorClock(now);
  if (clk.weekday === "Sun") return false;
  return clk.minutesOfDay >= 8 * 60 && clk.minutesOfDay < 18 * 60;
}

export interface AntiGhostingVerdict {
  shouldReactivateAssistedReception: boolean;
  reason: string;
  unansweredMinutes: number;
  assistedReceptionReply: string | null;
}

/**
 * Guardia Anti-Ghosting en `human_takeover` (V3.5):
 * Si un cliente en pausa humana escribió hace >= 15 min en horario comercial EC
 * sin una respuesta humana posterior, reactiva a Milo en modo recepción asistida
 * en vez de dejar al cliente en silencio absoluto.
 */
export function evaluateHumanTakeoverAntiGhosting(params: {
  lastClientMsgAt?: string | Date | null;
  lastHumanReplyAt?: string | Date | null;
  isMedia?: boolean;
  now?: Date;
}): AntiGhostingVerdict {
  const now = params.now ?? new Date();
  const commercial = isEcuadorCommercialHoursPolicy(now);
  if (!commercial) {
    return {
      shouldReactivateAssistedReception: false,
      reason: "outside_commercial_hours_ec",
      unansweredMinutes: 0,
      assistedReceptionReply: null,
    };
  }
  const clientMs = parseTimestampMs(params.lastClientMsgAt);
  if (!Number.isFinite(clientMs)) {
    return {
      shouldReactivateAssistedReception: false,
      reason: "first_unanswered_message_timer_started",
      unansweredMinutes: 0,
      assistedReceptionReply: null,
    };
  }
  const humanMs = parseTimestampMs(params.lastHumanReplyAt);
  if (Number.isFinite(humanMs) && humanMs >= clientMs) {
    return {
      shouldReactivateAssistedReception: false,
      reason: "human_replied_after_client",
      unansweredMinutes: 0,
      assistedReceptionReply: null,
    };
  }
  const elapsedMs = Math.max(0, now.getTime() - clientMs);
  const unansweredMinutes = Math.floor(elapsedMs / 60_000);
  if (elapsedMs >= HUMAN_TAKEOVER_ANTIGHOST_MS) {
    const noun = params.isMedia ? "foto/archivo" : "mensaje";
    return {
      shouldReactivateAssistedReception: true,
      reason: `unanswered_${unansweredMinutes}m_in_commercial_hours`,
      unansweredMinutes,
      assistedReceptionReply:
        `Tomé nota de tu ${noun} para priorizarlo ahora mismo con nuestro mostrador en Vía al Carmen (Pedernales). ` +
        `Enseguida te confirman por aquí; si estás cerca del local también puedes escribir directo al mostrador: https://wa.me/593983893231`,
    };
  }
  return {
    shouldReactivateAssistedReception: false,
    reason: `waiting_human_${unansweredMinutes}m_under_15m`,
    unansweredMinutes,
    assistedReceptionReply: null,
  };
}

/** True únicamente en Lun–Vie <= 16:30 EC o Sáb <= 12:00 EC. Domingo siempre false. */
export function isWithinSameDayDispatchWindowEC(now: Date = new Date()): boolean {
  const clk = getEcuadorClock(now);
  if (clk.weekday === "Sun") return false;
  if (clk.weekday === "Sat") return clk.minutesOfDay <= 12 * 60;
  return clk.minutesOfDay <= 16 * 60 + 30;
}

export function getDispatchTimingPhraseEC(now: Date = new Date()): string {
  return isWithinSameDayDispatchWindowEC(now)
    ? SAME_DAY_DISPATCH_PHRASE
    : AFTER_HOURS_DISPATCH_PHRASE;
}

/**
 * Neutraliza cualquier mención a flotas/cooperativas/couriers específicos, elimina promesas
 * de "despacho hoy mismo" cuando la hora real en America/Guayaquil supera el corte hábil,
 * y prohíbe menciones a "foto de guía / envío interprovincial" cuando el destino es Pedernales local.
 */
export function sanitizeMiloLogisticsText(
  raw: string,
  now: Date = new Date(),
  opts?: { isPedernalesLocal?: boolean }
): string {
  let text = String(raw || "");

  // 1. Neutralidad de Transporte (cero menciones a cooperativas, Servientrega, Tramaco o flotas)
  text = text
    .replace(
      /\b(?:por|en|v[ií]a)\s+(?:cooperativas?\s+de\s+transporte|cooperativa\s*\/\s*servientrega\s*\/\s*tramaco|cooperativa\s+flota\s+[a-záéíóúñ]+(?:\s+[a-záéíóúñ]+)?|flota\s+[a-záéíóúñ]+|cooperativas?(?:\s+de\s+transporte)?(?:\s*,\s*servientrega(?:\s+o\s+tramaco)?)?|servientrega(?:\s*(?:,|\/|o|y)\s*tramaco)?|tramaco(?:\s*express)?|laarcourier|urbano\s+express|enetsa|reina\s+del\s+camino|trans\s+esmeraldas)\b/gi,
      "mediante despacho nacional coordinado"
    )
    .replace(
      /\b(?:cooperativa\s*\/\s*servientrega\s*\/\s*tramaco|servientrega|tramaco(?:\s*express)?|laarcourier|flota\s+imbabura|flota\s+invabura|reina\s+del\s+camino|trans\s+esmeraldas|cooperativas?\s+de\s+transporte|cooperativas?)\b/gi,
      "despacho nacional coordinado"
    )
    .replace(/\(\s*env[ií]o\s*<48h\s+mediante\s+despacho\s+nacional\s+coordinado\s*\)/gi, "(despacho nacional coordinado <48h)")
    .replace(/\benv[ií]o\s+mediante\s+despacho\s+nacional\s+coordinado\b/gi, "despacho nacional coordinado")
    .replace(/\bmediante\s+despacho\s+nacional\s+coordinado\s+mediante\s+despacho\s+nacional\s+coordinado\b/gi, "mediante despacho nacional coordinado");

  // 1B. Compuerta Sede Local Pedernales: prohibido hablar de guía de ruta / despacho interprovincial
  if (opts?.isPedernalesLocal) {
    text = text
      .replace(
        /\bcon\s+foto\s+de\s+(?:tu\s+)?gu[ií]a(?:\s+de\s+(?:ruta|env[ií]o|despacho))?(?:\s+apenas\s+salga\s+a\s+ruta)?/gi,
        "en nuestro local o entrega urbana en Pedernales"
      )
      .replace(
        /\b(?:foto\s+de\s+(?:tu\s+)?gu[ií]a(?:\s+de\s+(?:ruta|env[ií]o|despacho))?|gu[ií]a\s+de\s+(?:despacho|ruta|env[ií]o)(?:\s+interprovincial)?|transporte\s+interprovincial|despacho\s+nacional\s+coordinado)\b/gi,
        "retiro en local o entrega urbana en Pedernales"
      );
  }

  // 2. Reloj Real America/Guayaquil: fuera de corte prohibido prometer despacho/embalaje "hoy mismo"
  if (!isWithinSameDayDispatchWindowEC(now)) {
    text = text
      .replace(
        /\b(?:para\s+)?(?:despacharlo|despach[aá]rtelo|despachamos|envi[aá]rtelo|enviarlo|embalar(?:lo)?|salir\s+a\s+despachar)\s+hoy\s+mismo\b(?:\s+con\s+gu[ií]a)?/gi,
        (m) => {
          const phrase = opts?.isPedernalesLocal
            ? "dejarlo separado hoy en bodega y coordinar el retiro en local o entrega urbana en el primer turno hábil"
            : AFTER_HOURS_DISPATCH_PHRASE;
          return /^para\s+/i.test(m) ? `para ${phrase}` : phrase;
        }
      )
      .replace(
        /\bembala\s+tu\s+pedido\s+hoy\s+mismo\b/gi,
        "deja tu pedido separado hoy en bodega y lo despacha en el primer turno hábil"
      )
      .replace(
        /\bsale\s+a\s+coordinar\s+la\s+entrega\s+contigo\s+hoy\s+mismo\b/gi,
        "deja tu pedido separado hoy en bodega y coordina la entrega en el primer turno hábil"
      )
      .replace(/\bhoy\s+mismo\b/gi, "en el primer turno hábil");
  }

  return text.replace(/[ \t]{2,}/g, " ").trim();
}

export function buildNeutralFreightEscalationCopy(params: {
  customerName?: string | null;
  cityLabel: string;
  totalTxt: string;
  selectedSkusLabel?: string | null;
  now?: Date;
}): { howToHandle: string; suggestedReply: string } {
  const rawName = (params.customerName || "").trim();
  const safeName =
    rawName &&
    !/^[a-f0-9]{6,}$/i.test(rawName.replace(/\s+/g, "")) &&
    !/\d|_/.test(rawName) &&
    !/^(?:ad|user|usr|lead|wa|id)[-_:.]/i.test(rawName) &&
    rawName.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ]/g, "").length >= 2
      ? rawName
      : "";
  const greeting = safeName ? `Hola ${safeName}` : "¡Hola! Qué gusto saludarte";
  const timing = getDispatchTimingPhraseEC(params.now);
  const howToHandle =
    `1) Cotiza el flete exacto para ${params.selectedSkusLabel || "el kit cotizado"} (${params.totalTxt}) según peso y destino (${params.cityLabel}) sin prometer flota ni courier específico.\n` +
    `2) Envía el valor exacto del envío a tu ciudad / dirección acordada sin contradecir el precio del kit dado por Milo y pide los datos para despacho nacional coordinado.`;
  const suggestedReply =
    `${greeting}, soy el asesor de LíderPro Pedernales. Tu kit ya está listo (${params.totalTxt} c/IVA) y enseguida te confirmo el valor exacto del envío a tu ciudad (${params.cityLabel}) para ${timing}.`;
  return { howToHandle, suggestedReply };
}
