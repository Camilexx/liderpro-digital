import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getLiveInventoryStockMap60s,
  getPgInventoryStockAdapter,
  seedInventoryStockFromCatalog,
} from "@/lib/hermesDb";
import {
  deriveStockStatus,
  getAvailableQtyFromRow,
  isRetiredCatalogSku,
} from "@/lib/inventoryStockCache";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, "utf8");
  const b = Buffer.from(bStr, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isAuthorized(req: NextRequest): boolean {
  const adminKey = (process.env.HERMES_ADMIN_KEY || "").trim();
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const headerKey = (req.headers.get("x-hermes-admin-key") || "").trim();
  const auth = (req.headers.get("authorization") || "").trim();
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const cand = headerKey || bearer;
  if (!cand) return false;
  if (adminKey && safeEqual(adminKey, cand)) return true;
  if (cronSecret && bearer && safeEqual(cronSecret, bearer)) return true;
  return false;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  const stockMap = await getLiveInventoryStockMap60s(true);
  const rows = Array.from(stockMap.values());
  const inStock = rows.filter((r) => r.status === "IN_STOCK");
  const lowStock = rows.filter((r) => r.status === "LOW_STOCK");
  const outOfStock = rows.filter((r) => r.status === "OUT_OF_STOCK");
  const retired = rows.filter((r) => r.status === "RETIRED");

  return NextResponse.json({
    ok: true,
    summary: {
      totalSkus: rows.length,
      inStockCount: inStock.length,
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      retiredCount: retired.length,
    },
    alerts: [...outOfStock, ...lowStock].slice(0, 40).map((r) => ({
      sku: r.sku,
      status: r.status,
      stockQty: r.stockQty,
      reservedQty: r.reservedQty,
      availableQty: getAvailableQtyFromRow(r),
      updatedAt: r.updatedAt,
    })),
  });
}

export async function POST(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: {
    action?: string;
    updatedBy?: string;
    items?: Array<{ sku: string; excel_code?: string; stock_qty: number; min_alert_qty?: number }>;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }

  if (body.action === "seed_from_catalog") {
    const res = await seedInventoryStockFromCatalog(body.updatedBy || "api_inventory_seed");
    return NextResponse.json({ ok: true, action: "seed_from_catalog", ...res });
  }

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ ok: false, error: "items_required" }, { status: 400 });
  }

  const adapter = getPgInventoryStockAdapter();
  const normalized = body.items
    .filter((i) => typeof i.sku === "string" && i.sku.trim().length > 0)
    .map((i) => {
      const sku = i.sku.trim().toUpperCase();
      const retired = isRetiredCatalogSku({ sku });
      const qty = retired ? 0 : Math.max(0, Math.floor(Number(i.stock_qty) || 0));
      const minAlert = Math.max(0, Math.floor(Number(i.min_alert_qty ?? 2)));
      return {
        sku,
        excelCode: i.excel_code?.trim() || null,
        stockQty: qty,
        reservedQty: 0,
        minAlertQty: minAlert,
        status: deriveStockStatus(qty, 0, minAlert, retired),
        updatedBy: body.updatedBy || "excel_inventory_sync",
        source: "excel_sync",
      };
    });

  const upserted = adapter ? await adapter.upsertMany(normalized) : normalized.length;
  return NextResponse.json({ ok: true, upserted });
}
