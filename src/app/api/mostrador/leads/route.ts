import { NextRequest, NextResponse } from "next/server";
import {
  listMostradorLeads,
  markMostradorLeadAttended,
} from "@/lib/hermesDb";
import { isAuthorizedMostradorToken } from "@/lib/mostradorAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function extractRequestToken(req: NextRequest): string {
  const queryK = (req.nextUrl.searchParams.get("k") || "").trim();
  if (queryK) return queryK;
  const headerK = (req.headers.get("x-mostrador-token") || "").trim();
  if (headerK) return headerK;
  const auth = (req.headers.get("authorization") || "").trim();
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

export async function GET(req: NextRequest) {
  const token = extractRequestToken(req);
  if (!isAuthorizedMostradorToken(token)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const daysRaw = Number(req.nextUrl.searchParams.get("days") || "7");
  const days = Number.isFinite(daysRaw) ? Math.max(1, Math.min(30, Math.floor(daysRaw))) : 7;
  try {
    const leads = await listMostradorLeads(days);
    return NextResponse.json(
      {
        ok: true,
        days,
        count: leads.length,
        generatedAt: new Date().toISOString(),
        leads,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("[MostradorAPI] GET error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ ok: false, error: "internal_error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const token = extractRequestToken(req);
  if (!isAuthorizedMostradorToken(token)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: {
    sessionId?: string;
    orderId?: number | null;
    action?: "attended" | "sold";
    soldUsd?: number | null;
    operator?: string | null;
    saleTimestampSec?: number | null;
    silentTelegram?: boolean;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  const sessionId = String(body.sessionId || "").trim();
  const orderId = typeof body.orderId === "number" && Number.isFinite(body.orderId) ? body.orderId : null;
  if (!sessionId && !orderId) {
    return NextResponse.json({ ok: false, error: "missing_session_or_order" }, { status: 400 });
  }

  try {
    const res = await markMostradorLeadAttended({
      sessionId: sessionId || null,
      orderId,
      action: body.action === "sold" ? "sold" : "attended",
      soldUsd: typeof body.soldUsd === "number" && Number.isFinite(body.soldUsd) ? body.soldUsd : null,
      operator: (body.operator || "mostrador_pedernales").trim().slice(0, 60),
      saleTimestampSec:
        typeof body.saleTimestampSec === "number" && Number.isFinite(body.saleTimestampSec)
          ? body.saleTimestampSec
          : null,
      silentTelegram: Boolean(body.silentTelegram),
    });
    return NextResponse.json({ ok: true, result: res }, { status: 200 });
  } catch (err) {
    console.error("[MostradorAPI] POST error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ ok: false, error: "update_failed" }, { status: 500 });
  }
}
