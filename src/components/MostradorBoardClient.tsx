"use client";

import { useCallback, useEffect, useState } from "react";
import type { MostradorLeadRow } from "@/lib/hermesDb";

interface Props {
  token: string;
  initialLeads: MostradorLeadRow[];
}

function formatEcTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("es-EC", {
      timeZone: "America/Guayaquil",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(d);
  } catch {
    return iso.slice(0, 16);
  }
}

export default function MostradorBoardClient({ token, initialLeads }: Props) {
  const [leads, setLeads] = useState<MostradorLeadRow[]>(initialLeads);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filterMode, setFilterMode] = useState<"pending" | "all">("pending");
  const [lastSync, setLastSync] = useState<string>(() => formatEcTimestamp(new Date().toISOString()));
  const [soldDrafts, setSoldDrafts] = useState<Record<string, string>>({});

  const refreshLeads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/mostrador/leads?days=7&k=${encodeURIComponent(token)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { ok?: boolean; leads?: MostradorLeadRow[] };
        if (data.ok && Array.isArray(data.leads)) {
          setLeads(data.leads);
          setLastSync(formatEcTimestamp(new Date().toISOString()));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    const id = setInterval(() => {
      void refreshLeads();
    }, 30_000);
    return () => clearInterval(id);
  }, [refreshLeads]);

  const handleMarkAttended = async (lead: MostradorLeadRow, action: "attended" | "sold") => {
    const rowKey = `${lead.sessionId}:${lead.orderId ?? 0}`;
    setBusyKey(rowKey);
    try {
      const rawUsd = soldDrafts[rowKey];
      const parsedUsd = rawUsd ? Number(rawUsd.replace(",", ".")) : lead.quotedTotalUsd;
      const res = await fetch(`/api/mostrador/leads?k=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: lead.sessionId,
          orderId: lead.orderId,
          action,
          soldUsd: Number.isFinite(parsedUsd) ? parsedUsd : lead.quotedTotalUsd,
          operator: "mostrador_web",
        }),
      });
      if (res.ok) {
        await refreshLeads();
      }
    } finally {
      setBusyKey(null);
    }
  };

  const visibleLeads =
    filterMode === "all"
      ? leads
      : leads.filter((l) => l.boardStatus !== "VENDIDO" && l.boardStatus !== "ATENDIDO");

  const pendingCount = leads.filter(
    (l) => l.boardStatus !== "VENDIDO" && l.boardStatus !== "ATENDIDO"
  ).length;
  const closedCount = leads.length - pendingCount;

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 px-3 py-4 sm:px-6 max-w-2xl mx-auto">
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3 mb-4">
        <div>
          <p className="text-[11px] uppercase tracking-[0.16em] text-amber-400 font-semibold">
            LíderPro Pedernales · Mostrador en Vivo
          </p>
          <h1 className="text-lg sm:text-xl font-bold text-white">
            Leads Calientes &amp; Retiros (7 días)
          </h1>
          <p className="text-xs text-slate-400">
            Actualizado {lastSync} EC · Auto-refresco 30s
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refreshLeads()}
          disabled={loading}
          className="shrink-0 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-100 active:scale-95 disabled:opacity-50"
        >
          {loading ? "Cargando..." : "↻ Actualizar"}
        </button>
      </header>

      <div className="grid grid-cols-2 gap-2 mb-4">
        <button
          type="button"
          onClick={() => setFilterMode("pending")}
          className={`rounded-xl px-3 py-2.5 text-sm font-semibold border transition ${
            filterMode === "pending"
              ? "bg-amber-500/20 border-amber-400 text-amber-200"
              : "bg-slate-900/70 border-slate-800 text-slate-400"
          }`}
        >
          Pendientes ({pendingCount})
        </button>
        <button
          type="button"
          onClick={() => setFilterMode("all")}
          className={`rounded-xl px-3 py-2.5 text-sm font-semibold border transition ${
            filterMode === "all"
              ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
              : "bg-slate-900/70 border-slate-800 text-slate-400"
          }`}
        >
          Todos 7d ({leads.length} · {closedCount} cerrados)
        </button>
      </div>

      {visibleLeads.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6 text-center text-sm text-slate-400">
          No hay clientes pendientes en esta vista.
        </div>
      ) : (
        <div className="space-y-3">
          {visibleLeads.map((lead) => {
            const rowKey = `${lead.sessionId}:${lead.orderId ?? 0}`;
            const isBusy = busyKey === rowKey;
            const isDone = lead.boardStatus === "VENDIDO" || lead.boardStatus === "ATENDIDO";
            const badgeClass =
              lead.boardStatus === "VENDIDO"
                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                : lead.boardStatus === "ATENDIDO"
                ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                : lead.isLocalPickup
                ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                : "bg-rose-500/20 text-rose-300 border-rose-500/40";

            return (
              <article
                key={rowKey}
                className={`rounded-2xl border p-4 shadow-sm ${
                  isDone
                    ? "border-slate-800 bg-slate-900/40 opacity-80"
                    : "border-slate-700/80 bg-[#0D1424]"
                }`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        {lead.pickupCode}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${badgeClass}`}>
                        {lead.boardStatus}
                      </span>
                      {lead.city ? (
                        <span className="text-[11px] text-slate-400">📍 {lead.city}</span>
                      ) : null}
                    </div>
                    <h2 className="text-base font-bold text-white mt-1">
                      {lead.customerName || "Cliente WhatsApp"}
                    </h2>
                    <p className="text-xs font-mono text-slate-300">
                      {lead.phoneDisplay} · {formatEcTimestamp(lead.updatedAt)} EC
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-lg font-extrabold text-emerald-400">
                      {lead.quotedTotalUsd !== null && lead.quotedTotalUsd > 0
                        ? `$${lead.quotedTotalUsd.toFixed(2)}`
                        : "Cotizar"}
                    </p>
                    <p className="text-[10px] text-slate-400">c/IVA</p>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950/70 border border-slate-800/80 p-2.5 text-xs text-slate-200 space-y-1 mb-3">
                  {lead.vehicleLabel ? (
                    <p>
                      <span className="text-slate-400">Vehículo:</span> <strong>{lead.vehicleLabel}</strong>
                    </p>
                  ) : null}
                  <p>
                    <span className="text-slate-400">Repuesto / Motivo:</span> {lead.itemSummary}
                  </p>
                  {lead.lastClientMessage ? (
                    <p className="text-slate-400 italic truncate">
                      Último msg: &ldquo;{lead.lastClientMessage}&rdquo;
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <a
                    href={lead.waMeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm py-2.5 px-3 text-center active:scale-95"
                  >
                    📲 WhatsApp Cliente
                  </a>
                  {!isDone ? (
                    <div className="flex-1 flex gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder={
                          lead.quotedTotalUsd !== null && lead.quotedTotalUsd > 0
                            ? lead.quotedTotalUsd.toFixed(2)
                            : "$ USD"
                        }
                        value={soldDrafts[rowKey] ?? ""}
                        onChange={(e) =>
                          setSoldDrafts((prev) => ({ ...prev, [rowKey]: e.target.value }))
                        }
                        aria-label="Monto vendido USD"
                        className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2 py-2 text-xs text-white font-mono"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleMarkAttended(lead, "sold")}
                        className="flex-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm py-2.5 px-3 active:scale-95 disabled:opacity-50"
                      >
                        {isBusy ? "Guardando..." : "✅ Atendido / Vendido en Caja"}
                      </button>
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300">
                      ✅ Registrado en Caja
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
