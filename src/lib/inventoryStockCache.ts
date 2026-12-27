/**
 * MILO V3.0 — Caché RAM de Inventario de Bodega Pedernales (TTL 60s) + Sustitución Inteligente.
 *
 * - Auto-siembra `inventory_stock` en `IN_STOCK` para todos los SKUs activos HP/SHD y Mannol/Advance
 *   (`0` SKUs `-FE` activos: todos los `-FE` y `ECOVLBAT` quedan en `RETIRED` con `stock_qty = 0`).
 * - Lectura O(1) en RAM con TTL 60s (`stale-while-revalidate` fail-safe si Postgres tarda).
 * - Sustitución automática a SKU equivalente en stock si el primario se marca `OUT_OF_STOCK`
 *   (ej. via comando Telegram `/agotado 03042-HP` -> pivota a `02742HPIS4` Bosch S4).
 *
 * Sin dependencias de Next.js: testeable directamente con `node --test`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function isRetiredFeBatterySkuLocal(sku: string): boolean {
  const s = (sku || "").trim().toUpperCase();
  return /^0\d{3,4}-?FE(?:[A-Z0-9-]*)$/.test(s) || /FES3$/.test(s);
}

let cachedCatalogJson: CatalogItemLike[] | null = null;
function loadDefaultCatalog(): CatalogItemLike[] {
  if (cachedCatalogJson) return cachedCatalogJson;
  const candidatePaths = [
    path.resolve(process.cwd(), "src/data/privatePricing.server.json"),
    (() => {
      try {
        return path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../data/privatePricing.server.json");
      } catch {
        return "";
      }
    })(),
  ].filter(Boolean);
  for (const p of candidatePaths) {
    if (fs.existsSync(p)) {
      cachedCatalogJson = JSON.parse(fs.readFileSync(p, "utf8")) as CatalogItemLike[];
      return cachedCatalogJson;
    }
  }
  return [];
}

export type InventoryStockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "RETIRED";

export interface InventoryStockRow {
  sku: string;
  excelCode: string | null;
  stockQty: number;
  reservedQty: number;
  minAlertQty: number;
  status: InventoryStockStatus;
  updatedAt: string;
  updatedBy: string;
  source: string;
}

export interface CatalogItemLike {
  sku: string;
  name?: string;
  brand?: string;
  category?: string;
  presentation?: string;
  excel_code?: string;
  retail_hidden?: boolean;
}

export const STOCK_CACHE_TTL_MS = 60_000;
export const DEFAULT_SEED_STOCK_QTY = 10;
export const DEFAULT_MIN_ALERT_QTY = 2;

export interface InventoryStockDbAdapter {
  fetchAll(): Promise<InventoryStockRow[]>;
  fetchBySkus?(skus: string[]): Promise<InventoryStockRow[]>;
  releaseExpiredReservations?(now?: Date): Promise<number>;
  upsertMany(rows: Array<{
    sku: string;
    excelCode?: string | null;
    stockQty: number;
    reservedQty?: number;
    minAlertQty?: number;
    status: InventoryStockStatus;
    updatedBy: string;
    source: string;
  }>): Promise<number>;
  updateSingle(params: {
    sku: string;
    stockQty: number;
    status: InventoryStockStatus;
    updatedBy: string;
    source: string;
  }): Promise<InventoryStockRow | null>;
}

/**
 * Mapa de equivalencias deterministas en bodega Pedernales (100% HP/SHD y Mannol/Advance, 0 -FE).
 * Si un SKU principal queda agotado (`OUT_OF_STOCK` o `available <= 0`), Milo sustituye automáticamente.
 */
export const SKU_EQUIVALENCE_FALLBACKS: Record<string, string[]> = {
  "03042-HP": ["02742HPIS4", "42HPS4", "03065-HP", "03042-HP-I"],
  "03042-HP-I": ["02742HPIS4", "03042-HP", "03065-HP"],
  "02742HPIS4": ["03042-HP", "03042-HP-I", "42HPS4"],
  "42HPS4": ["03042-HP", "02742HPIS4"],
  "03065-HP": ["02724HPS4", "03042-HP", "03066-HP"],
  "03066-HP": ["03065-HP", "02724HPS4", "03024-HP-I"],
  "03024-HP-I": ["02724HPIS4", "02724HPS4", "03027-HP-I"],
  "02724HPS4": ["03024-HP-I", "02724HPIS4", "03065-HP"],
  "02724HPIS4": ["03024-HP-I", "02724HPS4"],
  "03027-HP": ["02727HPS4", "03027-HP-I", "03031-SHD"],
  "03027-HP-I": ["02727HPIS4", "03027-HP", "03031-SHD"],
  "02727HPS4": ["03027-HP", "02727HPIS4"],
  "02727HPIS4": ["03027-HP-I", "02727HPS4"],
  "03031-SHD": ["030N100-SHD-I", "03027-HP"],
  "030N100-SHD-I": ["03031-SHD", "03027-HP-I"],
  "03034-HP": ["02734HPS4", "03034-HP-I", "03024-HP-I"],
  "03034-HP-I": ["02734HPS4", "03034-HP"],
  "030N40-HP": ["030N40-HP-I", "030NS40-HP", "03042-HP"],
  "030N40-HP-I": ["030N40-HP", "030NS40-HP-I", "03042-HP-I"],
  "030NS40-HP": ["030N40-HP", "030NS40-HP-I"],
  "03036-HP": ["03042-HP", "030N40-HP", "02742HPIS4"],
  "COMBO-MANNOL-1B": ["012MN7709-4", "COMBO-MANNOL-1A"],
  "COMBO-MANNOL-1A": ["012MN7501-4", "COMBO-MANNOL-1B"],
  "COMBO-MANNOL-1C": ["012MN7404-4A", "COMBO-MANNOL-1A"],
  "COMBO-MANNOL-2A": ["COMBO-MANNOL-2B", "012MN7104-5", "012MN7104-1"],
  "COMBO-MANNOL-2B": ["COMBO-MANNOL-2A", "012MN7904-5", "012MN7904-1"],
  "COMBO-MANNOL-3A": ["COMBO-MANNOL-3B", "012MN7104-20"],
  "COMBO-MANNOL-3B": ["COMBO-MANNOL-3A", "012MN7105-20"],
};

interface CacheState {
  map: Map<string, InventoryStockRow>;
  loadedAtMs: number;
  seeded: boolean;
}

const g = globalThis as unknown as {
  __miloStockCache?: CacheState;
  __miloStockMemStore?: Map<string, InventoryStockRow>;
};

export function isRetiredCatalogSku(row: CatalogItemLike): boolean {
  const sku = (row.sku || "").trim().toUpperCase();
  if (!sku) return true;
  if (row.retail_hidden === true) return true;
  if (sku === "ECOVLBAT") return true;
  if (isRetiredFeBatterySkuLocal(sku)) return true;
  return false;
}

export function deriveStockStatus(stockQty: number, reservedQty = 0, minAlertQty = DEFAULT_MIN_ALERT_QTY, retired = false): InventoryStockStatus {
  if (retired) return "RETIRED";
  const available = Math.max(0, stockQty - reservedQty);
  if (available <= 0) return "OUT_OF_STOCK";
  if (available <= minAlertQty) return "LOW_STOCK";
  return "IN_STOCK";
}

export function buildCatalogSeedRows(
  catalog: CatalogItemLike[] = loadDefaultCatalog(),
  nowIso: string = new Date().toISOString()
): InventoryStockRow[] {
  const seen = new Set<string>();
  const rows: InventoryStockRow[] = [];
  for (const item of catalog) {
    const sku = (item.sku || "").trim().toUpperCase();
    if (!sku || seen.has(sku)) continue;
    seen.add(sku);
    const retired = isRetiredCatalogSku(item);
    rows.push({
      sku,
      excelCode: item.excel_code ? String(item.excel_code).trim() : null,
      stockQty: retired ? 0 : DEFAULT_SEED_STOCK_QTY,
      reservedQty: 0,
      minAlertQty: DEFAULT_MIN_ALERT_QTY,
      status: retired ? "RETIRED" : "IN_STOCK",
      updatedAt: nowIso,
      updatedBy: "catalog_seed_v3",
      source: "catalog_seed",
    });
  }
  return rows;
}

function getMemStore(): Map<string, InventoryStockRow> {
  if (!g.__miloStockMemStore) {
    g.__miloStockMemStore = new Map<string, InventoryStockRow>();
    for (const row of buildCatalogSeedRows()) {
      g.__miloStockMemStore.set(row.sku, row);
    }
  }
  return g.__miloStockMemStore;
}

export function resetInMemoryStockStoreForTests(catalog?: CatalogItemLike[]): Map<string, InventoryStockRow> {
  g.__miloStockMemStore = new Map<string, InventoryStockRow>();
  for (const row of buildCatalogSeedRows(catalog)) {
    g.__miloStockMemStore.set(row.sku, row);
  }
  invalidateInventoryStockCache();
  return g.__miloStockMemStore;
}

export function invalidateInventoryStockCache(): void {
  if (g.__miloStockCache) {
    g.__miloStockCache.loadedAtMs = 0;
  }
}

export function getAvailableQtyFromRow(row: InventoryStockRow | null | undefined): number {
  if (!row) return 0;
  if (row.status === "RETIRED" || row.status === "OUT_OF_STOCK") return 0;
  return Math.max(0, Number(row.stockQty || 0) - Number(row.reservedQty || 0));
}

export function isSkuAvailableInStock(
  sku: string,
  stockMap?: Map<string, InventoryStockRow> | null
): boolean {
  const clean = (sku || "").trim().toUpperCase();
  if (!clean) return false;
  if (isRetiredFeBatterySkuLocal(clean) || clean === "ECOVLBAT") return false;
  const map = stockMap ?? g.__miloStockCache?.map ?? getMemStore();
  const row = map.get(clean);
  if (!row) return true; // Fail-safe para SKUs nuevos aún no sembrados
  return getAvailableQtyFromRow(row) > 0;
}

export interface EquivalentSkuResolution {
  requestedSku: string;
  resolvedSku: string;
  substituted: boolean;
  availableQty: number;
  reason: string | null;
}

/**
 * Cruza un SKU solicitado contra `inventory_stock` (caché 60s):
 * - Si está disponible (`available > 0`), devuelve el mismo SKU.
 * - Si está `OUT_OF_STOCK` o `RETIRED`, busca automáticamente el primer SKU equivalente en stock.
 */
export function resolveInStockEquivalentSku(
  requestedSku: string,
  stockMap?: Map<string, InventoryStockRow> | null
): EquivalentSkuResolution {
  const clean = (requestedSku || "").trim().toUpperCase();
  const map = stockMap ?? g.__miloStockCache?.map ?? getMemStore();
  const primaryRow = map.get(clean);
  if (clean && !isRetiredFeBatterySkuLocal(clean) && clean !== "ECOVLBAT") {
    const avail = primaryRow ? getAvailableQtyFromRow(primaryRow) : DEFAULT_SEED_STOCK_QTY;
    if (avail > 0) {
      return {
        requestedSku: clean,
        resolvedSku: clean,
        substituted: false,
        availableQty: avail,
        reason: null,
      };
    }
  }

  const candidates = SKU_EQUIVALENCE_FALLBACKS[clean] || [];
  for (const alt of candidates) {
    const altKey = alt.toUpperCase();
    if (isRetiredFeBatterySkuLocal(altKey)) continue;
    const altRow = map.get(altKey);
    const altAvail = altRow ? getAvailableQtyFromRow(altRow) : 0;
    if (altAvail > 0) {
      return {
        requestedSku: clean,
        resolvedSku: altKey,
        substituted: true,
        availableQty: altAvail,
        reason: `primary_${primaryRow?.status || "OUT_OF_STOCK"}_substituted_with_${altKey}`,
      };
    }
  }

  return {
    requestedSku: clean,
    resolvedSku: clean,
    substituted: false,
    availableQty: 0,
    reason: "out_of_stock_no_equivalent",
  };
}

export function setInMemorySkuStock(params: {
  sku: string;
  stockQty: number;
  status?: InventoryStockStatus;
  updatedBy?: string;
  source?: string;
}): InventoryStockRow | null {
  const clean = (params.sku || "").trim().toUpperCase();
  if (!clean) return null;
  const store = getMemStore();
  const existing = store.get(clean);
  const retired = isRetiredFeBatterySkuLocal(clean) || clean === "ECOVLBAT";
  const safeQty = retired ? 0 : Math.max(0, Math.floor(Number(params.stockQty) || 0));
  const reserved = existing?.reservedQty ?? 0;
  const minAlert = existing?.minAlertQty ?? DEFAULT_MIN_ALERT_QTY;
  const status: InventoryStockStatus = retired
    ? "RETIRED"
    : params.status || deriveStockStatus(safeQty, reserved, minAlert, false);

  const next: InventoryStockRow = {
    sku: clean,
    excelCode: existing?.excelCode ?? null,
    stockQty: safeQty,
    reservedQty: reserved,
    minAlertQty: minAlert,
    status,
    updatedAt: new Date().toISOString(),
    updatedBy: params.updatedBy || "telegram_cmd",
    source: params.source || "telegram",
  };
  store.set(clean, next);
  if (g.__miloStockCache) {
    g.__miloStockCache.map.set(clean, next);
  }
  return next;
}

export async function getStockMapCached60s(
  adapter?: InventoryStockDbAdapter | null,
  options?: { forceRefresh?: boolean; nowMs?: number }
): Promise<Map<string, InventoryStockRow>> {
  const nowMs = options?.nowMs ?? Date.now();
  if (
    !options?.forceRefresh &&
    g.__miloStockCache &&
    g.__miloStockCache.map.size > 0 &&
    nowMs - g.__miloStockCache.loadedAtMs < STOCK_CACHE_TTL_MS
  ) {
    return g.__miloStockCache.map;
  }

  if (adapter) {
    try {
      let rows = await adapter.fetchAll();
      if (rows.length === 0) {
        const seedRows = buildCatalogSeedRows();
        await adapter.upsertMany(
          seedRows.map((r) => ({
            sku: r.sku,
            excelCode: r.excelCode,
            stockQty: r.stockQty,
            reservedQty: r.reservedQty,
            minAlertQty: r.minAlertQty,
            status: r.status,
            updatedBy: r.updatedBy,
            source: r.source,
          }))
        );
        rows = seedRows;
      }
      const nextMap = new Map<string, InventoryStockRow>();
      for (const r of rows) {
        nextMap.set(r.sku.toUpperCase(), r);
      }
      g.__miloStockCache = { map: nextMap, loadedAtMs: nowMs, seeded: true };
      return nextMap;
    } catch (err) {
      console.warn(
        "[InventoryStockCache] db_read_fallback_ram:",
        err instanceof Error ? err.message : String(err)
      );
      if (g.__miloStockCache && g.__miloStockCache.map.size > 0) {
        return g.__miloStockCache.map;
      }
    }
  }

  const mem = getMemStore();
  g.__miloStockCache = { map: new Map(mem), loadedAtMs: nowMs, seeded: true };
  return g.__miloStockCache.map;
}

/**
 * Bypass directo a Neon/Postgres para transiciones críticas de Checkout (`PAYMENT_PENDING`)
 * y comandos `/agotado`:
 * - Libera automáticamente reservas blandas vencidas (`stock_reserved_until < NOW()`).
 * - Ejecuta lectura directa indexada (`WHERE sku = ANY($1::text[])`) evitando caché RAM obsoleta
 *   entre lambdas serverless de Vercel, incluyendo SKUs equivalentes en una sola consulta.
 */
export async function fetchFreshStockBySkusDirect(
  skus: string[],
  adapter?: InventoryStockDbAdapter | null,
  options?: { releaseExpired?: boolean; now?: Date }
): Promise<{
  stockMap: Map<string, InventoryStockRow>;
  releasedExpiredCount: number;
  bypassedRamCache: boolean;
}> {
  const expanded = new Set<string>();
  for (const raw of skus || []) {
    const clean = (raw || "").trim().toUpperCase();
    if (!clean) continue;
    expanded.add(clean);
    for (const alt of SKU_EQUIVALENCE_FALLBACKS[clean] || []) {
      expanded.add(alt.toUpperCase());
    }
  }
  const targetList = Array.from(expanded);
  let releasedExpiredCount = 0;

  if (adapter && options?.releaseExpired !== false && typeof adapter.releaseExpiredReservations === "function") {
    try {
      releasedExpiredCount = await adapter.releaseExpiredReservations(options?.now ?? new Date());
    } catch (err) {
      console.warn(
        "[InventoryStockCache] release_expired_reservations_nonfatal:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  if (adapter && targetList.length > 0 && typeof adapter.fetchBySkus === "function") {
    try {
      const rows = await adapter.fetchBySkus(targetList);
      const freshMap = new Map<string, InventoryStockRow>();
      for (const r of rows) {
        const key = r.sku.toUpperCase();
        freshMap.set(key, r);
        if (g.__miloStockCache) {
          g.__miloStockCache.map.set(key, r);
        }
      }
      return { stockMap: freshMap, releasedExpiredCount, bypassedRamCache: true };
    } catch (err) {
      console.warn(
        "[InventoryStockCache] direct_indexed_read_fallback:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }

  if (adapter) {
    const fullMap = await getStockMapCached60s(adapter, { forceRefresh: true });
    return { stockMap: fullMap, releasedExpiredCount, bypassedRamCache: true };
  }

  return { stockMap: new Map(getMemStore()), releasedExpiredCount, bypassedRamCache: false };
}

export interface TelegramStockCommandResult {
  handled: boolean;
  ok: boolean;
  command: "agotado" | "disponible" | "stock" | "stock-bajo" | null;
  sku?: string;
  row?: InventoryStockRow | null;
  replyText: string;
}

/**
 * Parser determinístico de comandos rápidos de inventario por Telegram:
 * - `/agotado <SKU>` -> marca `OUT_OF_STOCK` (`stock_qty = 0`)
 * - `/disponible <SKU> [qty]` -> marca `IN_STOCK` (`stock_qty = qty || 10`)
 * - `/stock <SKU> [qty]` -> consulta stock actual o actualiza a `qty`
 * - `/stock-bajo` -> lista SKUs `OUT_OF_STOCK` o `LOW_STOCK`
 */
export async function handleTelegramStockCommand(
  rawText: string,
  adapter?: InventoryStockDbAdapter | null,
  updatedBy = "telegram_operator"
): Promise<TelegramStockCommandResult> {
  const text = String(rawText || "").trim();
  const cmdMatch = text.match(/^\/(agotado|disponible|stock-bajo|stock)(?:@\w+)?(?:\s+(.*))?$/i);
  if (!cmdMatch) {
    return { handled: false, ok: false, command: null, replyText: "" };
  }

  const cmd = cmdMatch[1].toLowerCase() as "agotado" | "disponible" | "stock" | "stock-bajo";
  const argStr = (cmdMatch[2] || "").trim();

  if (adapter && typeof adapter.releaseExpiredReservations === "function") {
    await adapter.releaseExpiredReservations(new Date()).catch((err) => {
      console.warn(
        "[InventoryStockCache] tg_cmd_release_expired_nonfatal:",
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  if (cmd === "stock-bajo") {
    const stockMap = await getStockMapCached60s(adapter, { forceRefresh: true });
    const alerts = Array.from(stockMap.values())
      .filter((r) => r.status === "OUT_OF_STOCK" || r.status === "LOW_STOCK")
      .sort((a, b) => a.stockQty - b.stockQty)
      .slice(0, 25);
    if (alerts.length === 0) {
      return {
        handled: true,
        ok: true,
        command: "stock-bajo",
        replyText: "✅ Bodega Pedernales: 0 SKUs agotados o en stock bajo.",
      };
    }
    const lines = alerts.map(
      (r) =>
        `• <code>${r.sku}</code> — <b>${r.status}</b> (disp: ${getAvailableQtyFromRow(r)} / tot: ${r.stockQty} / res: ${r.reservedQty})`
    );
    return {
      handled: true,
      ok: true,
      command: "stock-bajo",
      replyText: `📦 <b>ALERTAS DE STOCK BODEGA PEDERNALES (${alerts.length})</b>\n${lines.join("\n")}`,
    };
  }

  const parts = argStr.split(/\s+/).filter(Boolean);
  const rawSku = (parts[0] || "").toUpperCase();
  if (!rawSku) {
    return {
      handled: true,
      ok: false,
      command: cmd,
      replyText: `⚠️ Uso: <code>/${cmd} &lt;SKU&gt;${cmd !== "agotado" ? " [cantidad]" : ""}</code> (ej. <code>/agotado 03042-HP</code>)`,
    };
  }

  if (isRetiredFeBatterySkuLocal(rawSku) || rawSku === "ECOVLBAT") {
    return {
      handled: true,
      ok: false,
      command: cmd,
      sku: rawSku,
      replyText: `🚫 El SKU <code>${rawSku}</code> está <b>RETIRED</b> (línea -FE prohibida). Solo se manejan baterías HP/SHD.`,
    };
  }

  const directBefore = await fetchFreshStockBySkusDirect([rawSku], adapter, { releaseExpired: false });
  const stockMap = directBefore.stockMap;
  const existing = stockMap.get(rawSku);

  if (cmd === "stock" && parts.length === 1) {
    if (!existing) {
      return {
        handled: true,
        ok: false,
        command: "stock",
        sku: rawSku,
        replyText: `❌ SKU <code>${rawSku}</code> no encontrado en <code>inventory_stock</code>.`,
      };
    }
    const avail = getAvailableQtyFromRow(existing);
    const equiv = avail <= 0 ? resolveInStockEquivalentSku(rawSku, stockMap) : null;
    const equivNote =
      equiv?.substituted ? `\n🔁 Sustituto automático activo: <code>${equiv.resolvedSku}</code> (disp: ${equiv.availableQty})` : "";
    return {
      handled: true,
      ok: true,
      command: "stock",
      sku: rawSku,
      row: existing,
      replyText:
        `📦 <b>Stock <code>${rawSku}</code></b>\n` +
        `• Estado: <b>${existing.status}</b>\n` +
        `• Físico: ${existing.stockQty} | Reservado: ${existing.reservedQty} | Disponible: <b>${avail}</b>${equivNote}`,
    };
  }

  let nextQty: number;
  let nextStatus: InventoryStockStatus;
  if (cmd === "agotado") {
    nextQty = 0;
    nextStatus = "OUT_OF_STOCK";
  } else if (cmd === "disponible") {
    const parsedQty = parts[1] !== undefined ? Number(parts[1]) : DEFAULT_SEED_STOCK_QTY;
    nextQty = Number.isFinite(parsedQty) && parsedQty > 0 ? Math.floor(parsedQty) : DEFAULT_SEED_STOCK_QTY;
    nextStatus = deriveStockStatus(nextQty, existing?.reservedQty ?? 0, existing?.minAlertQty ?? DEFAULT_MIN_ALERT_QTY, false);
  } else {
    const parsedQty = Number(parts[1]);
    if (!Number.isFinite(parsedQty) || parsedQty < 0) {
      return {
        handled: true,
        ok: false,
        command: "stock",
        sku: rawSku,
        replyText: `⚠️ Cantidad inválida para <code>${rawSku}</code>. Ej: <code>/stock ${rawSku} 0</code> o <code>/stock ${rawSku} 8</code>.`,
      };
    }
    nextQty = Math.floor(parsedQty);
    nextStatus = deriveStockStatus(nextQty, existing?.reservedQty ?? 0, existing?.minAlertQty ?? DEFAULT_MIN_ALERT_QTY, false);
  }

  let updated: InventoryStockRow | null = null;
  if (adapter) {
    updated = await adapter.updateSingle({
      sku: rawSku,
      stockQty: nextQty,
      status: nextStatus,
      updatedBy,
      source: "telegram_cmd",
    });
  } else {
    updated = setInMemorySkuStock({
      sku: rawSku,
      stockQty: nextQty,
      status: nextStatus,
      updatedBy,
      source: "telegram_cmd",
    });
  }
  invalidateInventoryStockCache();

  const refreshedDirect = await fetchFreshStockBySkusDirect([rawSku], adapter, { releaseExpired: false });
  const equiv = nextStatus === "OUT_OF_STOCK" ? resolveInStockEquivalentSku(rawSku, refreshedDirect.stockMap) : null;
  const equivNote = equiv?.substituted
    ? `\n🔁 Milo pivotará automáticamente a <code>${equiv.resolvedSku}</code> (disp: ${equiv.availableQty}).`
    : "";

  return {
    handled: true,
    ok: Boolean(updated),
    command: cmd,
    sku: rawSku,
    row: updated,
    replyText: updated
      ? `✅ <b>Stock actualizado:</b> <code>${rawSku}</code> → <b>${updated.status}</b> (qty: ${updated.stockQty})${equivNote}`
      : `❌ No se pudo actualizar <code>${rawSku}</code> (no existe en catálogo).`,
  };
}
