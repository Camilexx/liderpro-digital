import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  approveOrderPayment,
  buildApprovedDispatchMessage,
  buildRejectedPaymentMessage,
  confirmCustomerClosePaid,
  getCustomer,
  getPgInventoryStockAdapter,
  getRecentMessages,
  insertMessage,
  recordConversionEvent,
  rejectOrderPayment,
  resolveCustomerHumanEscalation,
  sendTelegramAlert,
  sendWhatsAppTextDirect,
  setCustomerHumanTakeover,
  type ChannelType,
} from "@/lib/hermesDb";
import { generateHermesReply } from "@/lib/hermesEngine";
import { handleTelegramStockCommand } from "@/lib/inventoryStockCache";
import { sendLifecycleCapiEvent } from "@/lib/metaCapi";
import { escapeTelegramHtml, formatRecentTranscriptForAlert } from "@/lib/miloB2bCloser";
import { HUMAN_TAKEOVER_DEFAULT_MS } from "@/lib/miloLogisticsPolicy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function answerTelegramCallback(callbackQueryId: string, text: string): Promise<void> {
  const token = (process.env.TELEGRAM_BOT_TOKEN || process.env.JARVIS_TELEGRAM_BOT_TOKEN || "").trim();
  if (!token || !callbackQueryId) return;
  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text: text.slice(0, 190) }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

function isAuthorizedTelegramChat(chatId: number | string | undefined): boolean {
  if (chatId === undefined || chatId === null) return false;
  const rawAllowed = [
    process.env.TELEGRAM_CHAT_ID || process.env.JARVIS_TELEGRAM_CHAT_ID || "6693046113",
    process.env.TELEGRAM_OPERATIONS_GROUP_ID || "",
  ]
    .join(",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return rawAllowed.includes(String(chatId).trim());
}

/**
 * Webhook Telegram Operativo Milo V3.0:
 * 1. Comandos rápidos de bodega Pedernales:
 *    - `/agotado <SKU>`
 *    - `/disponible <SKU> [qty]`
 *    - `/stock <SKU> [qty]`
 *    - `/stock-bajo`
 * 2. Botones 1-click de Caja / Operación:
 *    - `lp:approve_order:<orderId>` -> Confirmar Acreditación (Despachar) + CAPI `Purchase`
 *    - `lp:observe_order:<orderId>` -> Observar Pago (pide comprobante válido al cliente)
 *    - `lp:bot:<phone>` -> Devolver a Milo + re-procesar mensaje/foto pendiente (`wa:****9641` fix)
 *    - `lp:h:<phone>` -> Historial últimos 8 mensajes
 * 3. Reply humano directo a tarjetas -> envía por WhatsApp oficial + pausa 90 min (sin Zombie Lock).
 */
function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  const expectedSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (expectedSecret) {
    const provided = (req.headers.get("x-telegram-bot-api-secret-token") || "").trim();
    if (!provided || !safeTokenEqual(provided, expectedSecret)) {
      return NextResponse.json({ ok: false, error: "forbidden" }, { status: 403 });
    }
  }
  const smokeDryRun = req.headers.get("x-milo-smoke-dry-run") === "1" && Boolean(expectedSecret);

  let update: {
    message?: {
      text?: string;
      chat?: { id?: number };
      from?: { username?: string; first_name?: string };
      reply_to_message?: { text?: string; caption?: string };
    };
    callback_query?: {
      id?: string;
      data?: string;
      from?: { username?: string; first_name?: string };
      message?: { chat?: { id?: number } };
    };
  };
  try {
    update = (await req.json()) as typeof update;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  // 1. Callbacks Inline (Caja 1-click + Devolver a Milo + Historial)
  if (update.callback_query?.data) {
    const cb = update.callback_query;
    const chatId = cb.message?.chat?.id;
    if (!isAuthorizedTelegramChat(chatId)) {
      return NextResponse.json({ ok: true, ignored: "unauthorized_chat" });
    }
    const operator = cb.from?.username || cb.from?.first_name || "telegram_caja";
    const data = cb.data || "";

    const approveMatch = data.match(/^lp:approve_order:(\d+)$/);
    if (approveMatch) {
      const orderId = Number(approveMatch[1]);
      const approved = await approveOrderPayment(orderId, operator);
      if (!approved) {
        await answerTelegramCallback(cb.id || "", `Pedido #${orderId} no encontrado.`);
        return NextResponse.json({ ok: true, action: "approve_order", found: false });
      }
      const dispatchMessage = buildApprovedDispatchMessage(approved);
      const msgChannel: ChannelType = approved.sessionId.startsWith("wa:") ? "whatsapp" : "demo_web";
      await insertMessage({
        sessionId: approved.sessionId,
        channel: msgChannel,
        role: "assistant",
        content: dispatchMessage,
        skusUsed: approved.itemsJson.map((i) => i.sku),
        quotedTotalUsd: approved.totalUsd,
        intentTag: "pago_verificado_despacho",
      });
      const waTarget = approved.sessionId.startsWith("wa:") ? approved.sessionId.slice(3).replace(/\D/g, "") : (approved.phone || "");
      const waSent = waTarget ? await sendWhatsAppTextDirect(waTarget, dispatchMessage) : false;
      await confirmCustomerClosePaid({
        sessionId: approved.sessionId,
        confirmedUsd: approved.totalUsd,
        operatorNote: `tg_1click_approve by ${operator} order #${approved.id}`,
      });
      const capiPurchase = await sendLifecycleCapiEvent({
        from: waTarget,
        eventName: "Purchase",
        valueUsd: approved.totalUsd,
        currency: "USD",
        skus: approved.itemsJson.map((i) => i.sku),
        ctwaClid: approved.ctwaClid ?? null,
        adId: approved.adId ?? null,
        orderId: approved.id,
        closeStatus: "CLOSED_PAID",
      });
      await recordConversionEvent({
        sessionId: approved.sessionId,
        eventName: "Purchase",
        adId: approved.adId ?? null,
        adTag: approved.adTag ?? null,
        ctwaClid: approved.ctwaClid ?? null,
        valueUsd: approved.totalUsd,
        skusUsed: approved.itemsJson.map((i) => i.sku),
        metaCapiSent: Boolean(capiPurchase.ok && !capiPurchase.dryRun),
      });
      await answerTelegramCallback(cb.id || "", `✅ Pedido #LP-${orderId} aprobado y despachado!`);
      await sendTelegramAlert(
        `🟢 <b>ACREDITACIÓN CONFIRMADA — PEDIDO #LP-${orderId}</b>\n` +
          `• Aprobado por: <code>${escapeTelegramHtml(operator)}</code>\n` +
          `• Monto: <b>$${approved.totalUsd.toFixed(2)} c/IVA</b> · Cliente notificado WA: ${waSent ? "✅" : "⚠️"}\n` +
          `• Meta CAPI <code>Purchase</code>: ${capiPurchase.ok ? "✅ enviado" : "⚠️ pendiente"}\n` +
          `• 📦 <b>LISTO PARA ALISTAR / DESPACHAR:</b> ${escapeTelegramHtml(approved.deliveryAddress || "Pedernales")}`,
        { parseMode: "HTML" }
      );
      return NextResponse.json({ ok: true, action: "approve_order", orderId, waSent, capiPurchase });
    }

    const observeMatch = data.match(/^lp:observe_order:(\d+)$/);
    if (observeMatch) {
      const orderId = Number(observeMatch[1]);
      const rejected = await rejectOrderPayment(orderId, "Observado por caja en verificación bancaria", operator);
      if (!rejected) {
        await answerTelegramCallback(cb.id || "", `Pedido #${orderId} no encontrado.`);
        return NextResponse.json({ ok: true, action: "observe_order", found: false });
      }
      const msgText = buildRejectedPaymentMessage(rejected, "El comprobante está en observación por caja (no refleja acreditación completa todavía)");
      await insertMessage({
        sessionId: rejected.sessionId,
        channel: "whatsapp",
        role: "assistant",
        content: msgText,
        quotedTotalUsd: rejected.totalUsd,
        intentTag: "pago_rechazado_reintento",
      });
      const waTarget = rejected.sessionId.startsWith("wa:") ? rejected.sessionId.slice(3).replace(/\D/g, "") : (rejected.phone || "");
      const waSent = waTarget ? await sendWhatsAppTextDirect(waTarget, msgText) : false;
      await answerTelegramCallback(cb.id || "", `⚠️ Pedido #LP-${orderId} observado; cliente notificado.`);
      await sendTelegramAlert(
        `🟡 <b>PAGO OBSERVADO — PEDIDO #LP-${orderId}</b> (por <code>${escapeTelegramHtml(operator)}</code>). Cliente notificado por WA: ${waSent ? "✅" : "⚠️"}.`,
        { parseMode: "HTML" }
      );
      return NextResponse.json({ ok: true, action: "observe_order", orderId, waSent });
    }

    const botMatch = data.match(/^lp:bot:(\d{9,15})$/);
    if (botMatch) {
      const digits = botMatch[1];
      const sessionId = `wa:${digits}`;
      const [existing, recent] = await Promise.all([
        getCustomer(sessionId),
        getRecentMessages(sessionId, 8),
      ]);
      const res = await resolveCustomerHumanEscalation(sessionId);
      let reengaged = false;
      const lastMsg = recent.length > 0 ? recent[recent.length - 1] : null;
      if (lastMsg && lastMsg.role === "user" && Date.now() - Date.parse(lastMsg.createdAt) <= 60 * 60 * 1000) {
        const trailingUsers: string[] = [];
        for (let i = recent.length - 1; i >= 0; i--) {
          if (recent[i].role === "user") trailingUsers.unshift(recent[i].content);
          else break;
        }
        const pendingPrompt = trailingUsers.join(" | ").trim();
        if (pendingPrompt) {
          const hermes = await generateHermesReply(pendingPrompt, [], {
            sessionId,
            channel: "whatsapp",
            customerName: existing?.name ?? null,
            customerPhone: digits,
            skipPersistUserMessage: true,
            timeoutMs: 9000,
          });
          reengaged = await sendWhatsAppTextDirect(digits, hermes.reply);
        }
      }
      await answerTelegramCallback(cb.id || "", reengaged ? "🤖 Milo retomó y respondió mensaje pendiente!" : "🤖 Control devuelto a Milo.");
      await sendTelegramAlert(
        `🤖 <b>Control devuelto a Milo</b> para <code>+${digits}</code> · Toques reactivados: ${res.resumedTouches ?? 0} · Re-enganche inmediato: ${reengaged ? "✅ enviado" : "sin pendientes"}`,
        { parseMode: "HTML" }
      );
      return NextResponse.json({ ok: true, action: "return_to_milo", sessionId, reengaged });
    }

    const histMatch = data.match(/^lp:h:(\d{9,15})$/);
    if (histMatch) {
      const digits = histMatch[1];
      const recent = await getRecentMessages(`wa:${digits}`, 8);
      const transcript = formatRecentTranscriptForAlert(recent, 8);
      await answerTelegramCallback(cb.id || "", "📜 Historial enviado");
      await sendTelegramAlert(
        `📜 <b>HISTORIAL <code>+${digits}</code></b>\n${escapeTelegramHtml(transcript)}`,
        { parseMode: "HTML" }
      );
      return NextResponse.json({ ok: true, action: "history", digits });
    }

    await answerTelegramCallback(cb.id || "", "Acción recibida.");
    return NextResponse.json({ ok: true, unhandledCallback: data });
  }

  // 2. Mensajes de texto: Comandos de Stock (`/agotado`, `/disponible`, `/stock`, `/stock-bajo`) o Reply directo
  const msg = update.message;
  if (!msg?.text || !isAuthorizedTelegramChat(msg.chat?.id)) {
    return NextResponse.json({ ok: true, ignored: true });
  }
  const text = msg.text.trim();
  const operator = msg.from?.username || msg.from?.first_name || "telegram_operator";

  const stockCmd = await handleTelegramStockCommand(text, getPgInventoryStockAdapter(), operator);
  if (stockCmd.handled) {
    if (!smokeDryRun) {
      await sendTelegramAlert(stockCmd.replyText, { parseMode: "HTML" });
    }
    return NextResponse.json({
      ok: stockCmd.ok,
      command: stockCmd.command,
      sku: stockCmd.sku,
      row: stockCmd.row,
      smokeDryRun,
    });
  }

  // Reply humano directo a una tarjeta de cliente -> WhatsApp Oficial + pausa 90m (0 Zombie Lock)
  const parentText = msg.reply_to_message?.text || msg.reply_to_message?.caption || "";
  const phoneInParent = parentText.match(/\+?(\d{11,15})/);
  if (phoneInParent && text.length > 0 && !text.startsWith("/")) {
    const digits = phoneInParent[1];
    const sessionId = `wa:${digits}`;
    const sent = await sendWhatsAppTextDirect(digits, text);
    if (sent) {
      await setCustomerHumanTakeover(sessionId, HUMAN_TAKEOVER_DEFAULT_MS);
      await insertMessage({
        sessionId,
        channel: "whatsapp",
        role: "assistant",
        content: text,
        intentTag: "human_telegram_reply",
      });
      await sendTelegramAlert(
        `✅ Enviado a <code>+${digits}</code> (Milo en pausa 90 min — auto-retoma al vencer).`,
        { parseMode: "HTML" }
      );
    }
    return NextResponse.json({ ok: sent, action: "reply_bridge", sessionId });
  }

  return NextResponse.json({ ok: true, handled: false });
}
