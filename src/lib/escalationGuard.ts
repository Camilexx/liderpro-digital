/**
 * ESCALATION GUARD — Máquina de Estados Anti-Escalamiento Prematuro (LíderPro Pedernales).
 *
 * Bloquea por código cualquier derivación temprana a local/humano en Turnos 1–2 o ante
 * consultas de ubicación/instalación/stock/precio frío.
 *
 * Protocolo `Cotizar + Reservar Turno en Mostrador` para clientes locales de Pedernales:
 * Milo califica vehículo, entrega precio exacto + beneficio (chequeo de alternador e instalación
 * gratis en local) y pregunta:
 *   "¿Te lo dejo separado en mostrador de Vía al Carmen a tu nombre para hoy o mañana? Dime a qué hora aproximada pasas."
 *
 * Solo habilita pre-orden (`PRESENCIAL_RESERVATION` o `NATIONAL_DISPATCH_READY`) y alerta ejecutiva
 * a Mostrador cuando se cumple al menos una de las 4 compuertas cerradas:
 *   (a) CLOSING_COMMITTED (confirma reserva de retiro/instalación presencial o intención de transferencia/compra)
 *   (b) PAYMENT_RECEIPT_VERIFICATION (envía comprobante bancario)
 *   (c) EXPLICIT_HUMAN_REQUEST (pide explícitamente hablar con una persona/asesor/encargado o reclamo)
 *   (d) UNMAPPED_DIAGNOSTIC_LIMIT (>= 2 intentos diagnósticos fallidos en vehículo fuera de catálogo)
 *
 * Sin dependencias de Next.js: 100% testeable directamente con `node --test`.
 */

import type { AutomotiveVisionCategory } from "@/lib/miloVisionEngine";

export type PreOrderHandoffKind =
  | "NONE"
  | "PRESENCIAL_RESERVATION"
  | "NATIONAL_DISPATCH_READY"
  | "PAYMENT_RECEIPT_VERIFICATION"
  | "EXPLICIT_HUMAN_REQUEST"
  | "UNMAPPED_DIAGNOSTIC_LIMIT";

export type ClosingFlowState =
  | "QUALIFYING"
  | "QUOTED_AWAITING_COMMIT"
  | "CLOSING_COMMITTED"
  | "ESCALATED";

export interface EscalationPolicyInput {
  turnCount: number;
  userText: string;
  isPedernalesLocal: boolean;
  isNationalLead: boolean;
  hasQualifiedVehicle: boolean;
  quotedTotalUsd: number | null;
  matchedSkusCount: number;
  paymentReceiptReceived?: boolean;
  visionCategory?: AutomotiveVisionCategory | null;
  unmappedVehicleDetected?: boolean;
  unmappedDiagnosticAttempts?: number;
  hasConfirmedOrder?: boolean;
  isMotoBatteryCounterCheck?: boolean;
}

export interface EscalationPolicyVerdict {
  allowEscalation: boolean;
  blockedReason: string | null;
  handoffKind: PreOrderHandoffKind;
  closingState: ClosingFlowState;
  preOrderType: "PRESENCIAL_RESERVATION" | "NATIONAL_DISPATCH_READY" | null;
  nextUnmappedDiagnosticAttempts: number;
  isLocationOrInstallQuery: boolean;
  isClosingCommitted: boolean;
  isExplicitHumanRequest: boolean;
}

export interface WarmQuoteEligibilityInput {
  turnCount: number;
  customerPhone: string;
  hasVehicleMakeOrModel: boolean;
  hasVehicleYear: boolean;
  modalityConfirmed: boolean; // Local Pedernales o Envío Nacional / Ciudad confirmada
  quotedTotalUsd: number | null;
  matchedSkusCount: number;
  escalatedToHuman: boolean;
  orderCreated: boolean;
  intentTag: string;
}

export interface WarmQuoteEligibilityVerdict {
  eligible: boolean;
  reason: string;
}

export const LOCAL_COUNTER_RESERVATION_QUESTION =
  "¿Te lo dejo separado en mostrador de Vía al Carmen a tu nombre para hoy o mañana? Dime a qué hora aproximada pasas.";

function normalizeAscii(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function detectExplicitHumanRequest(userText: string): boolean {
  const raw = (userText || "").trim().toLowerCase();
  if (raw === "milo_react_t1_advisor") return true;
  const norm = normalizeAscii(userText);
  return /\b(hablar\s+con\s+(?:un\s+)?(?:asesor|humano|encargado|gerente|dueno|persona|alguien)|pasame\s+con\s+(?:un\s+)?(?:asesor|humano|encargado|alguien|persona)|quiero\s+hablar\s+con\s+(?:una\s+)?persona|comunicarme\s+con\s+(?:un\s+)?(?:asesor|humano|persona)|atencion\s+humana|reclamo|queja|estafa|garantia\s+(?:falla|danada|no\s+sirve)|devolucion)\b/.test(
    norm
  );
}

export function detectLocationOrInstallQuestion(userText: string): boolean {
  const norm = normalizeAscii(userText);
  return /\b(en\s+donde\s+estan\s+ubicados|donde\s+estan\s+ubicados|donde\s+quedan|cual\s+es\s+(?:la\s+|su\s+)?direccion|ubicacion\s+del\s+local|tienen\s+local|instalan\s+(?:en\s+el\s+local|ahi|aqui)|cuanto\s+(?:se\s+)?demor|en\s+cuantos\s+minutos|horario\s+de\s+atencion|estan\s+abiertos)\b/.test(
    norm
  );
}

export function detectPresencialReservationCommit(userText: string): boolean {
  const norm = normalizeAscii(userText);
  return /\b(retiro\s+(?:en\s+)?(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|retirar\s+en\s+(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|paso\s+a\s+retirar|voy\s+(?:para\s+)?(?:el\s+|al\s+)?(?:local|mostrador|tienda)|compro\s+alla|si\s+(?:dejame|separamelo|separame|apartame|por\s+favor\s+separ)|dejamelo\s+separado|separamelo|separame|apartamelo|apartame|paso\s+(?:hoy|manana|a\s+las\s+\d|en\s+\d+\s*(?:min|hora)|por\s+la\s+(?:tarde|manana))|voy\s+(?:hoy|manana|a\s+las\s+\d|enseguida|para\s+alla)|confirmo\s+(?:para\s+)?(?:hoy|manana|retiro|instalacion)|reservame|agendame|a\s+las\s+\d{1,2}(?::\d{2})?\s*(?:am|pm|h)?\s*(?:paso|voy|llego)?|paso\s+a\s+las\s+\d{1,2})\b/.test(
    norm
  );
}

export function detectTransferOrDispatchCommit(userText: string): boolean {
  const norm = normalizeAscii(userText);
  return /\b(confirmo\s+(?:el\s+)?pedido|si\s+lo\s+quiero|me\s+lo\s+llevo|me\s+la\s+llevo|emitimos\s+transferencia|hacemos\s+transferencia|voy\s+a\s+transferir|ya\s+te\s+transfiero|pasame\s+la\s+cuenta|dame\s+la\s+cuenta|numero\s+de\s+cuenta|datos\s+para\s+(?:transferir|pagar)|enviamelo|mandamelo|despachamelo|procedemos\s+con\s+(?:el\s+pedido|la\s+compra))\b/.test(
    norm
  );
}

/**
 * Compuerta central anti-escalamiento prematuro.
 */
export function evaluateEscalationPolicy(input: EscalationPolicyInput): EscalationPolicyVerdict {
  const turnCount = Math.max(1, Number(input.turnCount) || 1);
  const prevAttempts = Math.max(0, Number(input.unmappedDiagnosticAttempts) || 0);
  const nextAttempts = input.unmappedVehicleDetected ? prevAttempts + 1 : prevAttempts;

  const isExplicitHuman = detectExplicitHumanRequest(input.userText);
  const isLocationOrInstall = detectLocationOrInstallQuestion(input.userText);
  const isPresencialCommit = detectPresencialReservationCommit(input.userText);
  const isTransferCommit = detectTransferOrDispatchCommit(input.userText);
  const isClosingCommitted = Boolean(input.hasConfirmedOrder) || isPresencialCommit || isTransferCommit;

  // Compuerta (c) prioritaria: Cliente pide explícitamente hablar con una persona/asesor (o pulsa botón `💬 Hablar con asesor`)
  // Nunca puede bloquearse por turno temprano (Turno 1-2) ni por foto borrosa previa.
  if (isExplicitHuman) {
    return {
      allowEscalation: true,
      blockedReason: null,
      handoffKind: "EXPLICIT_HUMAN_REQUEST",
      closingState: "ESCALATED",
      preOrderType: null,
      nextUnmappedDiagnosticAttempts: prevAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted,
      isExplicitHumanRequest: true,
    };
  }

  // Regla 0: Foto borrosa jamás escala al local (salvo solicitud explícita de humano arriba)
  if (input.visionCategory === "LOW_CLARITY_NEEDS_GUIDED_RETRY") {
    return {
      allowEscalation: false,
      blockedReason: "low_clarity_photo_guided_retry_only",
      handoffKind: "NONE",
      closingState: "QUALIFYING",
      preOrderType: null,
      nextUnmappedDiagnosticAttempts: prevAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted: false,
      isExplicitHumanRequest: false,
    };
  }

  // Compuerta (b): Comprobante de pago recibido -> SIEMPRE permitido (incluso en Turno 1-2)
  if (input.paymentReceiptReceived || input.visionCategory === "PAYMENT_RECEIPT") {
    return {
      allowEscalation: true,
      blockedReason: null,
      handoffKind: "PAYMENT_RECEIPT_VERIFICATION",
      closingState: "ESCALATED",
      preOrderType: input.isPedernalesLocal ? "PRESENCIAL_RESERVATION" : "NATIONAL_DISPATCH_READY",
      nextUnmappedDiagnosticAttempts: prevAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted: true,
      isExplicitHumanRequest: isExplicitHuman,
    };
  }

  // Compuerta (c2): Batería de moto sin SKU en catálogo -> SIEMPRE escalar a mostrador para confirmar medida de caja
  if (input.isMotoBatteryCounterCheck) {
    return {
      allowEscalation: true,
      blockedReason: null,
      handoffKind: "UNMAPPED_DIAGNOSTIC_LIMIT",
      closingState: "ESCALATED",
      preOrderType: input.isPedernalesLocal ? "PRESENCIAL_RESERVATION" : null,
      nextUnmappedDiagnosticAttempts: nextAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted: true,
      isExplicitHumanRequest: false,
    };
  }

  // Bloqueo duro: Preguntas de ubicación / instalación en local NUNCA escalan solas
  if (isLocationOrInstall && !isPresencialCommit && !isTransferCommit) {
    return {
      allowEscalation: false,
      blockedReason: "location_or_install_query_qualify_and_reserve_first",
      handoffKind: "NONE",
      closingState: input.quotedTotalUsd ? "QUOTED_AWAITING_COMMIT" : "QUALIFYING",
      preOrderType: null,
      nextUnmappedDiagnosticAttempts: nextAttempts,
      isLocationOrInstallQuery: true,
      isClosingCommitted: false,
      isExplicitHumanRequest: false,
    };
  }

  // Bloqueo duro Turnos 1-2: impedir derivaciones prematuras mientras Milo califica y cotiza
  if (turnCount <= 2) {
    // Excepción: reserva presencial explícita ("Retiro en el Local") o cierre en Turno 2 con cotización
    const hasQuoteAndCommitInTurn2 =
      isPresencialCommit ||
      (turnCount === 2 &&
        isClosingCommitted &&
        ((input.quotedTotalUsd !== null && input.quotedTotalUsd > 0) || input.matchedSkusCount > 0));
    if (!hasQuoteAndCommitInTurn2) {
      return {
        allowEscalation: false,
        blockedReason: turnCount === 1 ? "turn_1_hard_block" : "turn_2_early_escalation_block",
        handoffKind: "NONE",
        closingState: input.quotedTotalUsd ? "QUOTED_AWAITING_COMMIT" : "QUALIFYING",
        preOrderType: null,
        nextUnmappedDiagnosticAttempts: nextAttempts,
        isLocationOrInstallQuery: isLocationOrInstall,
        isClosingCommitted,
        isExplicitHumanRequest: false,
      };
    }
  }

  // Compuerta (a): CLOSING_COMMITTED (reserva presencial confirmada o intención real de transferencia/despacho)
  if (isClosingCommitted) {
    const preOrderType: "PRESENCIAL_RESERVATION" | "NATIONAL_DISPATCH_READY" =
      isPresencialCommit || (input.isPedernalesLocal && !input.isNationalLead)
        ? "PRESENCIAL_RESERVATION"
        : "NATIONAL_DISPATCH_READY";
    return {
      allowEscalation: true,
      blockedReason: null,
      handoffKind: preOrderType,
      closingState: "CLOSING_COMMITTED",
      preOrderType,
      nextUnmappedDiagnosticAttempts: nextAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted: true,
      isExplicitHumanRequest: false,
    };
  }

  // Compuerta (d): >2 intentos diagnósticos fallidos en vehículo fuera de catálogo
  if (input.unmappedVehicleDetected && nextAttempts > 2) {
    return {
      allowEscalation: true,
      blockedReason: null,
      handoffKind: "UNMAPPED_DIAGNOSTIC_LIMIT",
      closingState: "ESCALATED",
      preOrderType: input.isPedernalesLocal ? "PRESENCIAL_RESERVATION" : "NATIONAL_DISPATCH_READY",
      nextUnmappedDiagnosticAttempts: nextAttempts,
      isLocationOrInstallQuery: isLocationOrInstall,
      isClosingCommitted: false,
      isExplicitHumanRequest: false,
    };
  }

  return {
    allowEscalation: false,
    blockedReason: "awaiting_client_closing_commitment",
    handoffKind: "NONE",
    closingState: input.quotedTotalUsd ? "QUOTED_AWAITING_COMMIT" : "QUALIFYING",
    preOrderType: null,
    nextUnmappedDiagnosticAttempts: nextAttempts,
    isLocationOrInstallQuery: isLocationOrInstall,
    isClosingCommitted: false,
    isExplicitHumanRequest: false,
  };
}

/**
 * Protocolo `Cotizar + Reservar Turno en Mostrador` para clientes locales (Pedernales).
 * Nunca suelta al cliente diciendo "acércate al local" sin calificar, cotizar y ofrecer reserva de turno.
 */
export function buildLocalCounterReservationReply(params: {
  vehicleLabel?: string | null;
  productLabel?: string | null;
  quotedTotalUsd?: number | null;
  includeFreeAlternatorBenefit?: boolean;
}): string {
  const hasQuote = typeof params.quotedTotalUsd === "number" && Number.isFinite(params.quotedTotalUsd) && params.quotedTotalUsd > 0;
  const benefit = params.includeFreeAlternatorBenefit !== false
    ? "con chequeo de alternador e instalación gratis en nuestro local de Vía al Carmen (frente a la gasolinera)"
    : "en nuestro local de Vía al Carmen (frente a la gasolinera)";

  if (hasQuote) {
    const vehTxt = params.vehicleLabel ? ` para tu ${params.vehicleLabel}` : "";
    const prodTxt = params.productLabel || "tu repuesto exacto";
    return `${prodTxt}${vehTxt} sale $${Number(params.quotedTotalUsd).toFixed(2)} c/IVA ${benefit}. ${LOCAL_COUNTER_RESERVATION_QUESTION}`;
  }

  return (
    `Estamos en Pedernales (Vía al Carmen, frente a la gasolinera) y hacemos chequeo de alternador e instalación gratis en local. ` +
    `Dime marca, modelo y año de tu vehículo para darte el precio exacto y dejártelo separado en mostrador.`
  );
}

/**
 * Compuerta estricta para `Warm-Quote Alert`:
 * - PROHIBIDO disparar en Turno 1 (`turnCount < 2`).
 * - Exige vehículo/año calificado (o cotización verificada tras Turno >= 2) + modalidad (`Local` vs `Envío Nacional`).
 * - JAMÁS activa `needs_human`.
 */
export function evaluateWarmQuoteAlertEligibility(input: WarmQuoteEligibilityInput): WarmQuoteEligibilityVerdict {
  const digits = (input.customerPhone || "").replace(/\D/g, "");
  if (!/^593\d{8,10}$/.test(digits)) {
    return { eligible: false, reason: "non_ecuador_phone" };
  }
  if (input.escalatedToHuman || input.orderCreated) {
    return { eligible: false, reason: "already_escalated_or_ordered" };
  }
  if (["producto_sin_stock", "fuera_de_tema", "pregunta_ilogica", "low_clarity_guided_retry"].includes(input.intentTag)) {
    return { eligible: false, reason: `blocked_intent:${input.intentTag}` };
  }
  if (input.turnCount < 2) {
    return { eligible: false, reason: "blocked_turn_1_premature_warm_quote" };
  }
  if (!input.hasVehicleMakeOrModel || !input.hasVehicleYear) {
    return { eligible: false, reason: "missing_qualified_vehicle_and_year" };
  }
  if (!input.modalityConfirmed) {
    return { eligible: false, reason: "missing_delivery_modality_local_or_national" };
  }
  const hasQuote = typeof input.quotedTotalUsd === "number" && Number.isFinite(input.quotedTotalUsd) && input.quotedTotalUsd > 0;
  if (!hasQuote && input.matchedSkusCount === 0) {
    return { eligible: false, reason: "missing_quote_and_sku" };
  }
  return { eligible: true, reason: "qualified_vehicle_year_and_modality" };
}
