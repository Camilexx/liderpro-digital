import type { Metadata } from "next";
import MostradorBoardClient from "@/components/MostradorBoardClient";
import { listMostradorLeads } from "@/lib/hermesDb";
import { isAuthorizedMostradorToken } from "@/lib/mostradorAuth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Mostrador en Vivo · LíderPro Pedernales",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function MostradorPage({
  searchParams,
}: {
  searchParams: Promise<{ k?: string }>;
}) {
  const params = await searchParams;
  const token = (params?.k || "").trim();

  if (!isAuthorizedMostradorToken(token)) {
    return (
      <main className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-800 bg-[#0D1424] p-6 text-center space-y-2">
          <p className="text-xs uppercase tracking-widest text-amber-400 font-semibold">
            LíderPro Pedernales
          </p>
          <h1 className="text-lg font-bold text-white">Acceso restringido a Mostrador</h1>
          <p className="text-sm text-slate-400">
            Abre este tablero desde el enlace operativo autorizado de mostrador (`?k=...`).
          </p>
        </div>
      </main>
    );
  }

  const leads = await listMostradorLeads(7);
  return <MostradorBoardClient token={token} initialLeads={leads} />;
}
