import { OFFICIAL_BANK_ACCOUNT } from "@/data/businessConfig";
import {
  cancelPendingReactivationTouches,
  getCustomer,
  getDbStorageMode,
  getLatestOrderNeedingReceipt,
  insertMessage,
  insertPaymentReceiptRecordV3,
  isPaymentReceiptReferenceDuplicate,
  markOrderReceiptPendingVerification,
  notifyReceiptPendingVerification,
  recordConversionEvent,
  sendTelegramAlert,
  sendTelegramMediaAlert,
  upsertStructuredOrderV3,
  type ChannelType,
  type OrderRecord,
} from "@/lib/hermesDb";
import { sendLifecycleCapiEvent } from "@/lib/metaCapi";
import {
  buildCajaExecutiveCardHtml,
  buildCajaExecutiveInlineKeyboard,
  evaluateReceiptAntifraud5Rules,
  type ReceiptAntifraudVerdict,
} from "@/lib/miloCheckoutMachine";
import { isPedernalesLocalCity } from "@/lib/miloLogisticsPolicy";
import type { AutomotiveVisionAnalysis } from "@/lib/miloVisionEngine";
import { extractReceiptFieldsV3 } from "@/lib/miloVisionSchemaV3";

export interface IncomingReceiptParams {
  sessionId: string;
  channel: ChannelType;
  mediaId?: string | null;
  mimeType?: string | null;
  filename?: string | null;
  caption?: string | null;
  userDisplayText?: string;
  buffer?: Buffer | null;
  visionAnalysis?: AutomotiveVisionAnalysis | null;
}

export interface IncomingReceiptResult {
  handled: boolean;
  duplicateBlocked: boolean;
  reply: string;
  order: OrderRecord | null;
  antifraud?: ReceiptAntifraudVerdict;
  capiQualifiedLeadSent?: boolean;
  cajaCardHtml?: string;
  messageId: number | null;
  notifications?: {
    adminWaSent: boolean;
    counterWaSent: boolean;
    telegramSent: boolean;
  };
  dbStorageMode: "postgres" | "local_fallback";
}

/**
 * Flujo anti-fraude determinístico V3 al recibir un comprobante de transferencia (foto o PDF):
 * - Extrae `{ banco, monto, fecha, referencia, destino }` desde Vision V3 (o caption).
 * - Si no había orden abierta, crea automáticamente la fila real en `orders` (`RECEIPT_UPLOADED`)
 *   sin perder nunca el comprobante.
 * - Ejecuta 5 checks antifraude y bloquea doble gasto (`UNIQUE(lower(bank_origin), lower(reference_number))`).
 * - JAMÁS confirma acreditación ni autoriza despacho automáticamente: responde confirmando recepción
 *   sujeta a verificación bancaria, dispara `QualifiedLead` a Meta CAPI y envía Ficha Ejecutiva de Caja
 *   a Telegram con botones 1-click `[✅ Confirmar Acreditación (Despachar)]` / `[⚠️ Observar Pago]`.
 */
export async function handleIncomingPaymentReceipt(
  params: IncomingReceiptParams
): Promise<IncomingReceiptResult> {
  const startedAt = Date.now();
  const storageMode = getDbStorageMode();
  await cancelPendingReactivationTouches(params.sessionId, "PAYMENT_RECEIPT_UNDER_REVIEW");

  const [existingPendingOrder, customer] = await Promise.all([
    getLatestOrderNeedingReceipt(params.sessionId),
    getCustomer(params.sessionId),
  ]);

  const userLogText =
    params.userDisplayText?.trim() ||
    `[Comprobante adjunto: ${params.filename || params.mediaId || "imagen/PDF"}${
      params.caption ? ` — "${params.caption.slice(0, 120)}"` : ""
    }]`;

  const ocr = params.visionAnalysis
    ? extractReceiptFieldsV3(params.visionAnalysis)
    : {
        bankOrigin: null,
        bankDestination: null,
        destinationAcctLast4: null,
        beneficiaryNameVisible: null,
        amountUsd: null,
        referenceNumber: null,
        txDatetimeRaw: null,
        currency: "USD",
        tamperWarning: false,
        confidence: 0.65,
      };

  // Verificar doble gasto ANTES de insertar
  const alreadyExistsRef = await isPaymentReceiptReferenceDuplicate(ocr.bankOrigin, ocr.referenceNumber);

  // Si el cliente transfirió antes de crear ORDER_DRAFT, creamos la fila real en `orders` en estado RECEIPT_UPLOADED
  let targetOrder: OrderRecord | null = existingPendingOrder;
  const fallbackQuoteUsd =
    customer?.commercialState?.checkoutDraft?.totalUsd ??
    customer?.commercialState?.humanizerState?.quoted_total_usd ??
    customer?.commercialState?.escalationContext?.confirmedSubtotalUsd ??
    customer?.lastQuote?.options?.[0]?.totalUsd ??
    ocr.amountUsd ??
    null;

  if (!targetOrder && (ocr.amountUsd || fallbackQuoteUsd)) {
    const draft = customer?.commercialState?.checkoutDraft;
    const isPedLocal = isPedernalesLocalCity(customer?.city ?? draft?.shippingCity ?? null);
    const itemsJson =
      draft?.items && draft.items.length > 0
        ? draft.items
        : customer?.commercialState?.cartItems && customer.commercialState.cartItems.length > 0
        ? customer.commercialState.cartItems.map((c) => ({
            sku: c.sku,
            name: c.name,
            qty: c.qty || 1,
            unitPriceIva: c.unitPriceIva,
          }))
        : [
            {
              sku: customer?.commercialState?.humanizerState?.quoted_skus?.[0] || "PEDIDO-TRANSFERENCIA",
              name:
                customer?.commercialState?.escalationContext?.confirmedSummary ||
                "Pedido con comprobante adjunto (pendiente detalle SRI)",
              qty: 1,
              unitPriceIva: Number((fallbackQuoteUsd ?? ocr.amountUsd ?? 0).toFixed(2)),
            },
          ];

    targetOrder = await upsertStructuredOrderV3({
      sessionId: params.sessionId,
      customerName: draft?.sriLegalName ?? customer?.name ?? null,
      phone: params.sessionId.startsWith("wa:") ? params.sessionId.slice(3).replace(/\D/g, "") : null,
      vehicle: customer?.activeVehicle ?? null,
      itemsJson,
      totalUsd: Number((fallbackQuoteUsd ?? ocr.amountUsd ?? 0).toFixed(2)),
      deliveryAddress:
        draft?.shippingAddress
          ? `${draft.shippingCity || customer?.city || "Ecuador"} — ${draft.shippingAddress}`
          : customer?.city || "Por confirmar",
      paymentMethod: "Transferencia Banco Pichincha",
      status: "payment_pending_verification",
      paymentStatus: "pending_verification",
      checkoutState: "RECEIPT_UPLOADED",
      fulfillmentMode: draft?.fulfillmentMode ?? (isPedLocal ? "PICKUP_WITHOUT_TRADE_IN" : "NATIONAL_SHIPPING"),
      batteryTradeIn: draft?.batteryTradeIn ?? null,
      sriIdType: draft?.sriIdType ?? null,
      sriIdNumber: draft?.sriIdNumber ?? null,
      sriLegalName: draft?.sriLegalName ?? customer?.name ?? null,
      sriEmail: draft?.sriEmail ?? null,
      shippingCity: draft?.shippingCity ?? customer?.city ?? null,
      shippingReference: draft?.shippingReference ?? null,
      pickupEtaSlot: draft?.pickupEtaSlot ?? null,
      adId: customer?.adId ?? null,
      adTag: customer?.adTag ?? null,
      ctwaClid: customer?.ctwaClid ?? null,
    });
  }

  const dualJudge = params.visionAnalysis?.extracted?.dualJudge ?? null;
  const antifraud = evaluateReceiptAntifraud5Rules({
    bankOrigin: ocr.bankOrigin,
    bankDestination: ocr.bankDestination,
    destinationAcctLast4: ocr.destinationAcctLast4,
    beneficiaryNameVisible: ocr.beneficiaryNameVisible,
    amountUsd: ocr.amountUsd,
    expectedTotalUsd: targetOrder?.totalUsd ?? fallbackQuoteUsd,
    referenceNumber: ocr.referenceNumber,
    txDatetimeRaw: ocr.txDatetimeRaw,
    ocrConfidence: ocr.confidence,
    tamperWarning: ocr.tamperWarning,
    isDuplicateReference: alreadyExistsRef,
    dualJudgeAgreed: dualJudge?.triggered ? dualJudge.agreed : undefined,
    dualJudgeProvider: dualJudge?.secondaryProvider ?? null,
    dualJudgeDiscrepancies: dualJudge?.discrepancies ?? [],
  });

  // Persistir registro en payment_receipts (UNIQUE bloquea doble gasto a nivel Postgres)
  const receiptInsert = await insertPaymentReceiptRecordV3({
    orderId: targetOrder?.id ?? null,
    sessionId: params.sessionId,
    mediaId: params.mediaId ?? null,
    mimeType: params.mimeType ?? null,
    bankOrigin: ocr.bankOrigin,
    destinationAcctLast4: ocr.destinationAcctLast4,
    amountUsd: ocr.amountUsd,
    referenceNumber: ocr.referenceNumber,
    txDatetimeRaw: ocr.txDatetimeRaw,
    ocrConfidence: ocr.confidence,
    antifraudChecksJson: {
      checks: antifraud.checks,
      flags: antifraud.flags,
      visionEngineVersion: "MILO_V3_4",
      visionProvider: params.visionAnalysis?.provider ?? null,
      dualJudge: dualJudge
        ? {
            triggered: dualJudge.triggered,
            executionMode: dualJudge.executionMode ?? null,
            primaryProvider: dualJudge.primaryProvider,
            secondaryProvider: dualJudge.secondaryProvider,
            primaryFamily: dualJudge.primaryFamily ?? null,
            secondaryFamily: dualJudge.secondaryFamily ?? null,
            crossFamilyIndependent: Boolean(dualJudge.crossFamilyIndependent),
            crossProviderIndependent: Boolean(dualJudge.crossProviderIndependent),
            agreed: dualJudge.agreed,
            discrepancies: dualJudge.discrepancies,
            elapsedMs: dualJudge.elapsedMs ?? null,
          }
        : null,
    },
    antifraudScore: antifraud.score,
    verificationStatus: alreadyExistsRef ? "DUPLICATE_BLOCKED" : "PENDING_CAJA",
  });

  const duplicateBlocked = alreadyExistsRef || receiptInsert.duplicateBlocked;

  if (duplicateBlocked) {
    await insertMessage({
      sessionId: params.sessionId,
      channel: params.channel,
      role: "user",
      content: userLogText,
      intentTag: "comprobante_duplicado_bloqueado",
    });

    const dupReply =
      `⚠️ Detectamos que el comprobante${ocr.bankOrigin ? ` de ${ocr.bankOrigin}` : ""}${
        ocr.referenceNumber ? ` (Ref. ${ocr.referenceNumber})` : ""
      } ya figura registrado previamente en nuestro sistema de caja.\n\n` +
      `Por seguridad no podemos reutilizar una referencia ya ingresada. Si realizaste una transferencia nueva, envíanos el comprobante vigente con su número de documento visible para validarlo.`;

    const savedDup = await insertMessage({
      sessionId: params.sessionId,
      channel: params.channel,
      role: "assistant",
      content: dupReply,
      latencyMs: Date.now() - startedAt,
      intentTag: "comprobante_duplicado_bloqueado",
    });

    const phoneDigits = params.sessionId.startsWith("wa:") ? params.sessionId.slice(3).replace(/\D/g, "") : "";
    const dupCardHtml = buildCajaExecutiveCardHtml({
      orderId: targetOrder?.id ?? 0,
      customerName: customer?.name ?? targetOrder?.customerName ?? null,
      phoneDigits,
      city: customer?.city ?? null,
      deliveryAddress: targetOrder?.deliveryAddress ?? null,
      sriIdNumber: customer?.commercialState?.checkoutDraft?.sriIdNumber ?? null,
      sriEmail: customer?.commercialState?.checkoutDraft?.sriEmail ?? null,
      itemsSummary:
        targetOrder?.itemsJson?.map((i) => `${i.qty || 1}x ${i.name}`).join(" + ") || "Sin orden previa",
      expectedTotalUsd: targetOrder?.totalUsd ?? ocr.amountUsd ?? 0,
      bankOrigin: ocr.bankOrigin,
      ocrAmountUsd: ocr.amountUsd,
      referenceNumber: ocr.referenceNumber,
      txDatetimeRaw: ocr.txDatetimeRaw,
      destinationAcctLast4: ocr.destinationAcctLast4,
      antifraud: {
        ...antifraud,
        duplicateBlocked: true,
        checks: { ...antifraud.checks, unique_ref_ok: false },
        semaphoreLabel: "🚨 BLOQUEADO — COMPROBANTE DUPLICADO",
      },
    });
    const tgSent = await sendTelegramAlert(dupCardHtml, { parseMode: "HTML" });

    return {
      handled: true,
      duplicateBlocked: true,
      reply: dupReply,
      order: targetOrder,
      antifraud: { ...antifraud, duplicateBlocked: true, checks: { ...antifraud.checks, unique_ref_ok: false } },
      capiQualifiedLeadSent: false,
      cajaCardHtml: dupCardHtml,
      messageId: savedDup.id,
      notifications: { adminWaSent: false, counterWaSent: false, telegramSent: tgSent },
      dbStorageMode: storageMode,
    };
  }

  if (!targetOrder) {
    await insertMessage({
      sessionId: params.sessionId,
      channel: params.channel,
      role: "user",
      content: userLogText,
      intentTag: "comprobante_pendiente_verificacion",
    });

    const noOrderReply =
      `¡Recibido${customer?.name ? `, ${customer.name}` : ""}! Veo que enviaste un comprobante, ` +
      `pero aún no tengo el monto ni los productos registrados en este chat.\n\n` +
      `Si ya transferiste a nuestra cuenta oficial de *${OFFICIAL_BANK_ACCOUNT.bank} (${OFFICIAL_BANK_ACCOUNT.accountNumber} — ${OFFICIAL_BANK_ACCOUNT.holderName})*, ` +
      `indícame los productos, tu Cédula/RUC, correo y ciudad para generar tu pedido y pasarlo a verificación de caja.`;

    const saved = await insertMessage({
      sessionId: params.sessionId,
      channel: params.channel,
      role: "assistant",
      content: noOrderReply,
      latencyMs: Date.now() - startedAt,
      intentTag: "comprobante_pendiente_verificacion",
    });

    return {
      handled: false,
      duplicateBlocked: false,
      reply: noOrderReply,
      order: null,
      antifraud,
      capiQualifiedLeadSent: false,
      messageId: saved.id,
      dbStorageMode: storageMode,
    };
  }

  const refLabel = [
    ocr.bankOrigin ? `Banco:${ocr.bankOrigin}` : "",
    ocr.referenceNumber ? `Ref:${ocr.referenceNumber}` : "",
    ocr.amountUsd ? `$${ocr.amountUsd.toFixed(2)}` : "",
    params.filename || "",
  ]
    .filter(Boolean)
    .join(" | ") || "Comprobante recibido";

  const updatedOrder =
    (await markOrderReceiptPendingVerification({
      orderId: targetOrder.id,
      mediaId: params.mediaId ?? null,
      reference: refLabel,
    })) || targetOrder;

  await insertMessage({
    sessionId: params.sessionId,
    channel: params.channel,
    role: "user",
    content: userLogText,
    intentTag: "comprobante_pendiente_verificacion",
  });

  // Disparo Meta CAPI `QualifiedLead` al subir comprobante real
  const phoneDigits = params.sessionId.startsWith("wa:")
    ? params.sessionId.slice(3).replace(/\D/g, "")
    : (updatedOrder.phone || "").replace(/\D/g, "");
  let capiQualifiedLeadSent = false;
  if (phoneDigits && updatedOrder.totalUsd > 0) {
    try {
      const capiRes = await sendLifecycleCapiEvent({
        from: phoneDigits,
        eventName: "QualifiedLead",
        valueUsd: updatedOrder.totalUsd,
        currency: "USD",
        city: customer?.city ?? customer?.commercialState?.checkoutDraft?.shippingCity ?? null,
        skus: updatedOrder.itemsJson.map((i) => i.sku),
        ctwaClid: updatedOrder.ctwaClid ?? customer?.ctwaClid ?? null,
        adId: updatedOrder.adId ?? customer?.adId ?? null,
        orderId: updatedOrder.id,
      });
      capiQualifiedLeadSent = Boolean(capiRes.ok && !capiRes.dryRun);
      await recordConversionEvent({
        sessionId: params.sessionId,
        eventName: "QualifiedLead",
        adId: updatedOrder.adId ?? customer?.adId ?? null,
        adTag: updatedOrder.adTag ?? customer?.adTag ?? null,
        ctwaClid: updatedOrder.ctwaClid ?? customer?.ctwaClid ?? null,
        valueUsd: updatedOrder.totalUsd,
        skusUsed: updatedOrder.itemsJson.map((i) => i.sku),
        metaCapiSent: capiQualifiedLeadSent,
      });
    } catch (capiErr) {
      console.warn("[MiloPayments] capi_qualified_lead_nonfatal:", capiErr instanceof Error ? capiErr.message : String(capiErr));
    }
  }

  // Enviar Ficha Ejecutiva de Caja 1-click a Telegram (`Confirmar Acreditación (Despachar)` / `Observar Pago`)
  const draft = customer?.commercialState?.checkoutDraft;
  const cajaCardHtml = buildCajaExecutiveCardHtml({
    orderId: updatedOrder.id,
    customerName: updatedOrder.customerName ?? customer?.name ?? null,
    phoneDigits,
    city: customer?.city ?? draft?.shippingCity ?? null,
    deliveryAddress: updatedOrder.deliveryAddress ?? null,
    sriIdNumber: draft?.sriIdNumber ?? null,
    sriEmail: draft?.sriEmail ?? null,
    itemsSummary: updatedOrder.itemsJson.map((i) => `${i.qty || 1}x ${i.name}`).join(" + "),
    expectedTotalUsd: updatedOrder.totalUsd,
    bankOrigin: ocr.bankOrigin,
    ocrAmountUsd: ocr.amountUsd,
    referenceNumber: ocr.referenceNumber,
    txDatetimeRaw: ocr.txDatetimeRaw,
    destinationAcctLast4: ocr.destinationAcctLast4,
    dualJudgeSummary: dualJudge?.triggered
      ? dualJudge.agreed
        ? `✅ Consenso${dualJudge.executionMode === "parallel_promise_all" ? " ⚡Paralelo" : ""}${
            dualJudge.crossProviderIndependent ? " Cross-Provider" : ""
          }${dualJudge.crossFamilyIndependent ? " Cross-Family" : ""} (${dualJudge.primaryProvider} + ${
            dualJudge.secondaryProvider || "juez2"
          })`
        : `⚠️ Discrepancia (${dualJudge.discrepancies.join(", ")})`
      : null,
    antifraud,
  });
  const cajaKb = buildCajaExecutiveInlineKeyboard({
    orderId: updatedOrder.id,
    phoneDigits,
  });

  let telegramSent = false;
  if (params.buffer && params.buffer.length > 0) {
    telegramSent = await sendTelegramMediaAlert({
      buffer: params.buffer,
      mimeType: params.mimeType || "image/jpeg",
      filename: params.filename || "comprobante.jpg",
      captionHtml: cajaCardHtml,
      replyMarkup: cajaKb,
    });
  } else {
    telegramSent = await sendTelegramAlert(cajaCardHtml, {
      parseMode: "HTML",
      replyMarkup: cajaKb,
    });
  }

  // También notificar canales WA internos si configurados (sin duplicar alerta Telegram básica)
  const legacyNotify = await notifyReceiptPendingVerification(updatedOrder).catch(() => ({
    adminWaSent: false,
    counterWaSent: false,
    telegramSent: false,
  }));

  const missingSriNote =
    !draft?.sriIdNumber || !draft?.sriEmail
      ? `\n\nPara agilizar tu factura electrónica SRI apenas se acredite, envíame tu Cédula/RUC, nombre y correo.`
      : "";

  // PROHIBICIÓN ABSOLUTA: Milo NUNCA confirma el pago ni autoriza despacho/retiro antes del clic de Caja
  const strictReply =
    `⏳ ¡Gracias${updatedOrder.customerName ? `, ${updatedOrder.customerName}` : ""}! ` +
    `Recibimos tu comprobante${ocr.referenceNumber ? ` (Ref. ${ocr.referenceNumber})` : ""} para el *Pedido #LP-${updatedOrder.id}* (*$${updatedOrder.totalUsd.toFixed(2)}* c/IVA).\n\n` +
    `Queda en *verificación bancaria con caja* (por seguridad, el despacho o retiro se autoriza al confirmar acreditación real). ` +
    `Apenas caja confirme, te notificamos por este mismo chat.${missingSriNote}`;

  const savedReply = await insertMessage({
    sessionId: params.sessionId,
    channel: params.channel,
    role: "assistant",
    content: strictReply,
    skusUsed: updatedOrder.itemsJson.map((i) => i.sku),
    quotedTotalUsd: updatedOrder.totalUsd,
    latencyMs: Date.now() - startedAt,
    intentTag: "comprobante_pendiente_verificacion",
  });

  return {
    handled: true,
    duplicateBlocked: false,
    reply: strictReply,
    order: updatedOrder,
    antifraud,
    capiQualifiedLeadSent,
    cajaCardHtml,
    messageId: savedReply.id,
    notifications: {
      adminWaSent: legacyNotify.adminWaSent,
      counterWaSent: legacyNotify.counterWaSent,
      telegramSent: telegramSent || legacyNotify.telegramSent,
    },
    dbStorageMode: storageMode,
  };
}
