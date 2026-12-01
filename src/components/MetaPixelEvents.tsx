"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { emitSingleDedupMetaContact } from "@/lib/analytics";

const ATTRIB_STORAGE_KEY = "lp_meta_attrib_v1";
const ATTRIB_LS_KEY = "lp_meta_attrib_7d_v1";
const ATTRIB_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días exactos
const ATTRIB_KEYS = ["fbclid", "utm_source", "utm_medium", "utm_campaign", "utm_content", "ad_id"] as const;

function createEventId(prefix: string): string {
  return `lp_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function setFbcCookieIfFbclid(fbclid: string): void {
  if (!fbclid || typeof document === "undefined") return;
  try {
    const existing = document.cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("_fbc="));
    if (existing && existing.includes(fbclid)) return;
    const fbcVal = `fb.1.${Date.now()}.${fbclid}`;
    const maxAgeSec = 7 * 24 * 60 * 60;
    document.cookie = `_fbc=${encodeURIComponent(fbcVal)}; path=/; max-age=${maxAgeSec}; SameSite=Lax`;
  } catch {
    // cookie bloqueada
  }
}

function captureAndPersistAttribution(): Record<string, string> {
  if (typeof window === "undefined") return {};
  let stored: Record<string, string> = {};
  const now = Date.now();

  // 1. Leer persistencia 7 días desde localStorage (si no ha expirado)
  try {
    const rawLs = window.localStorage.getItem(ATTRIB_LS_KEY);
    if (rawLs) {
      const parsed = JSON.parse(rawLs) as { data?: Record<string, string>; expiresAt?: number };
      if (parsed && parsed.data && typeof parsed.expiresAt === "number" && parsed.expiresAt > now) {
        stored = { ...parsed.data };
      } else {
        window.localStorage.removeItem(ATTRIB_LS_KEY);
      }
    }
  } catch {
    // localStorage bloqueado
  }

  // 2. Fusionar con sessionStorage actual (tiene precedencia sobre localStorage anterior)
  try {
    const raw = window.sessionStorage.getItem(ATTRIB_STORAGE_KEY);
    if (raw) {
      const sess = JSON.parse(raw) as Record<string, string>;
      stored = { ...stored, ...sess };
    }
  } catch {
    // sessionStorage bloqueado
  }

  // 3. Capturar nuevos parámetros desde URL actual
  const params = new URLSearchParams(window.location.search);
  let changed = false;
  for (const k of ATTRIB_KEYS) {
    const v = (params.get(k) || "").trim();
    if (v && stored[k] !== v) {
      stored[k] = v;
      changed = true;
    }
  }

  if (stored.fbclid) {
    setFbcCookieIfFbclid(stored.fbclid);
  }

  if (changed || Object.keys(stored).length > 0) {
    try {
      window.sessionStorage.setItem(ATTRIB_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // sessionStorage bloqueado en navegación privada
    }
    try {
      window.localStorage.setItem(
        ATTRIB_LS_KEY,
        JSON.stringify({ data: stored, savedAt: now, expiresAt: now + ATTRIB_TTL_MS })
      );
    } catch {
      // localStorage bloqueado en navegación privada
    }
  }
  return stored;
}

function resolveRouteViewContent(pathname: string): { content_name: string; content_category: string } | null {
  if (pathname.startsWith("/productos/")) {
    return { content_name: pathname.replace("/productos/", ""), content_category: "Producto" };
  }
  if (pathname === "/productos") return { content_name: "Catalogo Productos", content_category: "Catalogo" };
  if (pathname.startsWith("/baterias") || pathname.startsWith("/emergencia-bateria")) {
    return { content_name: "Baterias Ecuador y Bosch", content_category: "Baterias" };
  }
  if (pathname.startsWith("/lubricantes")) return { content_name: "Lubricantes MANNOL y Mobil", content_category: "Lubricantes" };
  if (pathname.startsWith("/filtros")) return { content_name: "Filtros Advance", content_category: "Filtros" };
  if (pathname.startsWith("/encuentra-tu-producto")) return { content_name: "Buscador Vehicular", content_category: "Buscador" };
  if (pathname.startsWith("/b2b")) return { content_name: "Flotas y Camaroneras B2B", content_category: "B2B" };
  return null;
}

export default function MetaPixelEvents() {
  const pathname = usePathname() || "/";
  const isFirstRender = useRef(true);

  useEffect(() => {
    const attrib = captureAndPersistAttribution();
    // Si navegó internamente sin query params pero traía fbclid/utm/ad_id en sesión, preservar en URL
    if (Object.keys(attrib).length > 0 && typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        let mutated = false;
        for (const k of ATTRIB_KEYS) {
          if (attrib[k] && !url.searchParams.has(k)) {
            url.searchParams.set(k, attrib[k]);
            mutated = true;
          }
        }
        if (mutated) {
          window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
        }
      } catch {
        // Ignorar errores de history API
      }
    }

    const fbq = (window as unknown as { fbq?: (...args: unknown[]) => void }).fbq;
    if (typeof fbq !== "function") return;

    if (isFirstRender.current) {
      isFirstRender.current = false;
    } else {
      fbq("track", "PageView", {}, { eventID: createEventId("pv") });
    }

    const vc = resolveRouteViewContent(pathname);
    if (vc) {
      fbq(
        "track",
        "ViewContent",
        { ...vc, currency: "USD" },
        { eventID: createEventId("vc_route") }
      );
    }
  }, [pathname]);

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      const anchor = target?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href") || "";

      // 1. Propagar fbclid / utm_campaign / ad_id en enlaces internos del sitio
      if (href.startsWith("/") && !href.startsWith("//") && !href.startsWith("/#")) {
        const attrib = captureAndPersistAttribution();
        if (Object.keys(attrib).length > 0) {
          try {
            const nextUrl = new URL(href, window.location.origin);
            let changed = false;
            for (const k of ATTRIB_KEYS) {
              if (attrib[k] && !nextUrl.searchParams.has(k)) {
                nextUrl.searchParams.set(k, attrib[k]);
                changed = true;
              }
            }
            if (changed) {
              anchor.setAttribute("href", `${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`);
            }
          } catch {
            // No bloquear navegación
          }
        }
        return;
      }

      if (!/(wa\.me|api\.whatsapp\.com|^tel:)/i.test(href)) return;

      // 2. Enlaces WhatsApp: propagar contexto de campaña/anuncio en ?text= sin duplicar
      if (/(wa\.me|api\.whatsapp\.com)/i.test(href)) {
        const attrib = captureAndPersistAttribution();
        const tagPart = attrib.ad_id
          ? `[AD-${attrib.ad_id}]`
          : attrib.utm_campaign
          ? `[WEB-${attrib.utm_campaign.slice(0, 28)}]`
          : "";
        if (tagPart) {
          try {
            const waUrl = new URL(href);
            const curText = waUrl.searchParams.get("text") || "Hola LiderPro Pedernales, deseo cotizar.";
            if (!curText.includes(tagPart)) {
              waUrl.searchParams.set("text", `${tagPart} ${curText}`);
              anchor.setAttribute("href", waUrl.toString());
            }
          } catch {
            // Mantener href intacto
          }
        }
      }

      // 3. Emitir exactamente 1 evento Contact deduplicado (0 Lead falsos en frontend)
      emitSingleDedupMetaContact({
        content_name: href.startsWith("tel:") ? "Telefono_Directo" : "WhatsApp_Directo",
        content_category: "Contacto_Directo",
        eventIdPrefix: "wa_link",
      });
    };

    document.addEventListener("click", onDocClick, true);
    return () => document.removeEventListener("click", onDocClick, true);
  }, []);

  return null;
}
