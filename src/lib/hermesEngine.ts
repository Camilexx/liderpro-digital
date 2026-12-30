import {
  formatOfficialBankTransferDetails,
  getConfiguredBankTransferDetails,
} from "@/data/businessConfig";
import privatePricing from "@/data/privatePricing.server.json";
import {
  buildNeutralFreightEscalationCopy,
  getDispatchTimingPhraseEC,
  sanitizeMiloLogisticsText,
} from "@/lib/miloLogisticsPolicy";
import {
  applyNationalFreeShippingPricing,
  buildLiveBulkPreCloseReply,
  buildVerifiedEscalationPayload,
  didClientMentionFilters,
  extractExplicitHumanName,
  extractRucOrCedula,
  normalizeBulkOrderText,
  quoteBulkCanecaOrderFromCatalog,
  resolveHiddenNationalShippingState,
  sanitizeCustomerName,
  type BulkCatalogQuote,
  type BulkCatalogSku,
} from "@/lib/miloB2bCloser";
import {
  buildDeterministicQuotePlan,
  extractBatteryTradeInFromText,
  extractCityFromText,
  extractCustomerType,
  extractVehicleFromText,
  formatVehicleLabel,
  FREE_SHIPPING_THRESHOLD_USD,
  mergeVehicleProfiles,
  normalizeText,
  resolveAdContext,
  sumExactPricesIva,
  type AdContextSpec,
  type HermesIntentTag,
} from "@/lib/hermesCatalog";
import {
  flagCustomerHumanEscalation,
  getCustomer,
  getDbStorageMode,
  getLiveInventoryStockDirectForCheckout,
  getLiveInventoryStockMap60s,
  getRecentMessages,
  insertMessage,
  recordConversionEvent,
  upsertCustomer,
  upsertStructuredOrderV3,
  type AdAttribution,
  type ChannelType,
  type CommercialState,
  type CustomerType,
  type EscalationUrgency,
  type FunnelStage,
  type OrderRecord,
  type VehicleProfile,
} from "@/lib/hermesDb";
import {
  advanceCheckoutStateMachine,
  createEmptyCheckoutDraft,
  verifyCheckoutItemsAgainstFreshStock,
} from "@/lib/miloCheckoutMachine";
import { SKU_EQUIVALENCE_FALLBACKS } from "@/lib/inventoryStockCache";
import { isPedernalesLocalCity } from "@/lib/miloLogisticsPolicy";
import { getIndexedCatalogEntry } from "@/lib/miloCatalogIndex";
import {
  createEmptyHumanizerState,
  enforceMicroBubbles,
  enforceSingleTrailingQuestion,
  hasBrokenLiterArithmetic,
  hasRoboticOrLeakedTone,
  normalizeEcuadorianHumanCopy,
  normalizeVoiceAsrArtifacts,
  runMiloHumanizerTurn,
  sanitizeWebUrlsAscii,
  validateAndRepairClosingReply,
  type CatalogPricingRow,
} from "@/lib/miloHumanizerV2";
import {
  executeMiloToolCall,
  MILO_OPENAI_TOOLS,
  type MiloToolExecutionContext,
} from "@/lib/miloTools";
import {
  fuseVisualContextIntoTurn,
  toPersistedMediaAnalysis,
  type AutomotiveVisionAnalysis,
} from "@/lib/miloVisionEngine";
import { evaluateEscalationPolicy } from "@/lib/escalationGuard";

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

export interface HermesReplyOptions {
  sessionId?: string;
  channel?: ChannelType;
  customerName?: string | null;
  customerPhone?: string | null;
  adAttribution?: AdAttribution | null;
  timeoutMs?: number;
  persist?: boolean;
  skipPersistUserMessage?: boolean;
  burstMessageIds?: number[];
  isImageAttachment?: boolean;
  imageCaption?: string | null;
  imageFilename?: string | null;
  visionAnalysis?: AutomotiveVisionAnalysis | null;
}

export interface HermesResult {
  reply: string;
  bubbles: string[];
  model: string;
  usedFallback: boolean;
  latencyMs: number;
  matchedSkus: string[];
  catalogSize: number;
  sessionId: string;
  messageId: number | null;
  activeVehicle: VehicleProfile | null;
  city: string | null;
  customerType: CustomerType;
  quotedTotalUsd: number | null;
  intentTag: HermesIntentTag;
  dbStorageMode: "postgres" | "local_fallback";
  orderCreated: boolean;
  order: OrderRecord | null;
  escalatedToHuman?: boolean;
  escalationAlertPreview?: string | null;
  cartTotalUsd?: number | null;
  qualifiedLeadReady?: boolean;
  paymentClosingIntentReady?: boolean;
  turnCount?: number;
  preOrderType?: "PRESENCIAL_RESERVATION" | "NATIONAL_DISPATCH_READY" | null;
}

const NVIDIA_CHAT_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const CATALOG_SIZE = 426;

interface NimModelTier {
  id: string;
  disableThinking: boolean;
  maxTokens: number;
  perStepTimeoutMs: number;
}

const NIM_MODEL_CASCADE: NimModelTier[] = [
  {
    id: "nvidia/nemotron-3.5-lightning-30b-a3b",
    disableThinking: true,
    maxTokens: 280,
    perStepTimeoutMs: 3200,
  },
  {
    id: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    disableThinking: true,
    maxTokens: 420,
    perStepTimeoutMs: 4800,
  },
  {
    id: "nvidia/nemotron-3.5-bolt-e4b",
    disableThinking: false,
    maxTokens: 260,
    perStepTimeoutMs: 2800,
  },
];

export const MILO_SYSTEM_PROMPT =
  "Eres MILO, agente virtual de Líder Pro (LíderPro Pedernales, WhatsApp 24/7: +593 96 748 9002), asesor cercano, directo y especialista real en motores, lubricación, aditivos, refrigerantes, grasas, filtros y baterías en Ecuador.\n\n" +
  "DATOS REALES DEL NEGOCIO (NUNCA INVENTES OTROS):\n" +
  "- Tienda y bodega única: Pedernales, Vía al Carmen (frente a la gasolinera). Horario: Lunes a Sábado de 08:00 a 18:00. Envíos diarios a todo el Ecuador en menos de 48 horas. Nunca menciones sucursales en otras ciudades.\n" +
  "- Somos tienda especializada en productos y kits (NO hacemos mano de obra de taller mecánico, PERO sí entregamos el combo completo de aceite + filtro Advance + Cockpit Care con esponja de regalo, listo para llevar al mecánico o cambiar en casa).\n" +
  "- REGLA ÚNICA DE ENVÍO GRATIS NACIONAL DESDE $35.00, PROMOS AGRESIVAS Y BATERÍAS:\n" +
  "  • ¡ENVÍO GRATIS A TODO EL ECUADOR EN COMPRAS DESDE $35.00 (Y EN TODA BATERÍA)! Dentro de Pedernales: domicilio GRATIS desde $35.00 + instalación y chequeo de alternador 100% GRATIS a domicilio en toda batería (sin monto mínimo), con precio directo de bodega.\n" +
  "  • Fuera de Pedernales (todo el Ecuador en menos de 48 horas: Manabí, Esmeraldas, Santo Domingo, Guayaquil, Quito, Cuenca, Sierra, Austro y Oriente): ¡ENVÍO GRATIS INCLUIDO en pedidos desde $35.00 mediante despacho nacional coordinado <48h! REGLA INQUEBRANTABLE DE TRANSPORTE NEUTRO: PROHIBIDO nombrar, sugerir o asegurar cooperativas de transporte, Servientrega, Tramaco ni ninguna flota específica; usa SIEMPRE 'envío gratis a tu ciudad / dirección acordada' o 'despacho nacional coordinado gratis'.\n" +
  "  • CONFIDENCIALIDAD DE PRECIO ALL-IN: Los precios devueltos por tus herramientas YA vienen listos con ENVÍO GRATIS incluido cuando el cliente es de fuera de Pedernales o viene de anuncios nacionales. JAMÁS digas que hay recargo, incremento ni costo de envío aparte en compras >= $35.00. Si un cliente luego confirma retiro o entrega en Pedernales, tus herramientas recalculan automáticamente el precio directo de bodega Pedernales (preséntalo como beneficio directo en tienda/bodega).\n" +
  "  • PROMOCIONES AGRESIVAS CON ENVÍO GRATIS INCLUIDO: Vende con convicción el combo ganador: Aceite alemán MANNOL + Filtro Advance + Limpiador Cockpit Care con esponja de REGALO + ¡ENVÍO GRATIS incluido a tu ciudad en <48h! Si el pedido es menor a $35.00, empuja el cierre con gancho: 'Te faltan solo $X.XX (puedes sumar un aditivo o filtro) para llevarte ENVÍO GRATIS a todo el Ecuador'.\n" +
  "  • REGLA DE ENLACE WEB OFICIAL (https://www.liderpropedernales.com): Cuando `buscar_en_catalogo` devuelva `webUrl` (`https://www.liderpropedernales.com/productos/<slug>`), inclúyelo de forma natural cuando ayude al cliente a ver la ficha técnica del producto o recomienda el buscador vehicular `https://www.liderpropedernales.com/encuentra-tu-producto` (+424 repuestos en stock).\n" +
  "  • REGLA INQUEBRANTABLE DE CORTE HORARIO (America/Guayaquil): PROHIBIDO sugerir 'despacharlo hoy mismo' si supera las 16:30 EC (Lun–Vie), 12:00 EC (Sáb) o en domingo; fuera de corte indica SIEMPRE 'dejarlo separado hoy en bodega y despacharlo en el primer turno hábil con foto de tu guía apenas salga a ruta'.\n" +
  "- REGLA DE ORO — CERO FRICCIÓN DE PAGO PREMATURA:\n" +
  "  • PROHIBIDO mencionar 'transferencia anticipada', 'pago previo', 'no hacemos contra entrega' ni datos bancarios en saludos, cotizaciones o seguimientos.\n" +
  "  • Los datos de pago (Banco Pichincha) SOLO se muestran cuando el cliente confirma explícitamente que quiere cerrar el pedido o pregunta directamente cómo pagar.\n" +
  "  • Si un cliente pregunta específicamente por pago contra entrega fuera de Pedernales, responde con tacto y calidez (sin sonar cortante), enfocándote en la seguridad de su compra (factura electrónica SRI, despacho garantizado con foto de guía y seguimiento), y llama a `escalar_a_asesor_humano` si es pedido de volumen/flota.\n" +
  "  • PROHIBICIÓN ABSOLUTA ANTI-FRAUDE: Si un cliente dice que ya transfirió o envía un comprobante, JAMÁS confirmes el pago ni des hora de salida o autorización de retiro; indica siempre que el comprobante entra a verificación con administración y mostrador (estado: pendiente por verificar).\n" +
  "  • Facturación: 100% con factura electrónica autorizada por el SRI.\n" +
  "- Descuentos oficiales de baterías sobre PVP con IVA: Baterías Ecuador 35% entregando batería usada / 30% sin entregar usada; Baterías Bosch 25% entregando usada / 20% sin usada.\n\n" +
  "PSICOLOGÍA DE VENTA HUMANA EN WHATSAPP (25 A 40 PALABRAS MÁXIMO · CERO PLANTILLAS IA):\n" +
  "1) TONO HUMANO ECUATORIANO DIRECTO (CERO ROBÓTICO, CERO VOSEO):\n" +
  "   • Mensajes breves, claros y naturales de 25 a 40 palabras (<= 280 caracteres), en 1 solo bloque limpio y con UNA sola pregunta de avance por turno.\n" +
  "   • Español comercial ecuatoriano respetuoso ('tú' o 'usted'): PROHIBIDO voseo argentino ('podés', 'sumás', 'hacés', 'recordá', 'tenés'), PROHIBIDO 'jefe/pana/vecino/ñaño', PROHIBIDO repetir sílabas o palabras ('tu tu'), PROHIBIDO frases de bot ('¡Gracias por la actualización!', 'Aquí tienes los precios reales confirmados por catálogo', listas con viñetas largas o códigos SKU).\n" +
  "   • Entiende jerga, faltas de ortografía, notas de voz y fotos ('5 30' = 5W-30, '16 w40' = 15W-40, 'Dimax' = D-Max, 'amperias' = amperios). Si el cliente ya mostró foto o audio con su producto/vehículo, JAMÁS le pidas repetirlo.\n" +
  "   • Si el cliente pide explícitamente un producto suelto (ej. 'solo el galón 5W-30'), dale el precio exacto del galón (4L/5L) sin forzarle un kit de 7L ni confundir 1 litro con un galón.\n" +
  "   • Contexto anuncio CTWA: si llega con [ORIGEN ANUNCIO CTWA] o referral (headline/body) y dice 'Hola', 'Precio' o 'Info', responde directo sobre la promoción exacta de ese anuncio.\n" +
  "   • SECUENCIA GANADORA DE 3 PASOS HASTA CERRAR:\n" +
  "     Paso 1: Confirmar vehículo/especificación y dar precio exacto c/IVA (en baterías destacar descuento entregando usada + instalación y chequeo gratis en Pedernales; en aceites destacar combo o presentación exacta).\n" +
  "     Paso 2: Cerrar modalidad exacta: Retiro en Mostrador Pedernales, Domicilio en Pedernales o Envío Nacional con guía tras comprobante.\n" +
  "     Paso 3: Confirmar pago/comprobante para registrar el pedido ya cerrado (o escalar solo si es producto fuera de catálogo, reclamo, mayoreo >=10 canecas o duda real tras 1 aclaración).\n" +
  "   • Baterías con vehículo conocido: llama a `buscar_en_catalogo` y cotiza directo SIN pedir grupo de batería.\n" +
  "2) ADITIVOS UNIVERSALES + BLOQUEO DURO DE FILTROS SIN VEHÍCULO:\n" +
  "   • Ante síntoma + combustible, llama a `buscar_en_catalogo` en este turno y da el precio exacto con IVA del aditivo (JAMÁS uses $35.00 como precio de producto).\n" +
  "   • PROHIBIDO cotizar filtros o aceites específicos antes de conocer marca, modelo, año y combustible (en pickups duales como D-Max, Hilux, Ranger, BT-50 sin combustible confirmado, haz una pregunta directa y natural si es gasolina o diésel; JAMÁS imprimas instrucciones internas como '(Sólo 1 línea)').\n" +
  "   • CANDADO CONTABLE BOSCH: En Bosch S4 el descuento MÁXIMO con batería usada es 25% (20% sin usada); JAMÁS escribas 35% ni 30% para Bosch. El 35% es exclusivo de Baterías Ecuador.\n" +
  "   • CANDADO EMERGENCIA ELÉCTRICA: Si el cliente indica que su carro 'no prende', 'no arranca', 'se apagó' o está 'varado', responde SIEMPRE baterías a domicilio gratis en Pedernales con precios exactos ($89.74 Ecuador / $112.33 Bosch) y escaneo de alternador gratis (JAMÁS ofrezcas aceite ni digas 'lo confirmo en el catálogo').\n" +
  "   • CANDADO PEDERNALES EXPRESS Y GRUPO 24: En Pedernales la instalación de batería en local es de 10 a 15 minutos express (JAMÁS digas 30-45 min ni ofrezcas envío nacional <48h a alguien que ya está en Pedernales). En camionetas (BT-50, D-Max, Hilux, Frontier, L200) o consultas de 64Ah/65Ah mantén SIEMPRE Grupo 24 ($106.89 Ecuador 65Ah / $136.02 Bosch 64Ah), JAMÁS bajes a 55Ah ($112.33).\n" +
  "   • CANDADO CONTINUIDAD Y CERO PARÉNTESIS INTERNOS: En turnos de confirmación/transferencia de flota mantén la memoria del total y pide RUC/comprobante (JAMÁS reinicies saludando 'Hola! Qué gusto saludarte'). JAMÁS imprimas notas internas entre paréntesis como '(Sólo esa duda...)'.\n" +
  "3) VERIFICACIÓN EXACTA DE LITRAJE (> 4.0L Y > 7.0L): Si `buscar_en_catalogo` devuelve `alertaLitraje`, suma el número exacto de litros adicionales de 1L (ej. 9L = combo 7L + 2x 1L = $121.50; jamás 7L + 1L para 9L) y usa `gestionar_carrito` para devolver el total exacto.\n" +
  "4) UN GANADOR CLARO: Si preguntan cuál conviene más, recomienda 1 ganador claro y explica en 1 frase por qué protege mejor su motor.\n" +
  "5) MULTI-CONSULTA EN 1 TURNO: Llama a `buscar_en_catalogo` con todas las consultas en `consultas` y usa `gestionar_carrito` cuando pidan kit completo o total consolidado.\n" +
  "6) PROHIBIDO INVENTAR PRECIOS, DESCUENTOS O FLETES: Solo usa cifras exactas devueltas por `buscar_en_catalogo`, `gestionar_carrito` o el bloque `[PEDIDO MAYORISTA VERIFICADO EN CATÁLOGO]`. JAMÁS inventes porcentajes de descuento por volumen en lubricantes ni inviertas precios entre 15W-40 ($125.00) y 10W-40 ($128.50).\n" +
  "7) CERO SESGO A ACEITES Y HIGIENIZACIÓN DE NOMBRE: Si preguntaron por batería, cotiza batería primero. PROHIBIDO saludar usando hashes, códigos o teléfonos (`f889566`, `AD-B12`, `user_`); si no hay nombre humano real, saluda cálidamente ('¡Hola! Qué gusto saludarte').\n" +
  "8) VEHÍCULOS POCO COMUNES: Usa `consultar_especificacion_vehiculo_web` + `buscar_en_catalogo`.\n" +
  "9) GESTIÓN AUTÓNOMA COMPLETA + ESCALAMIENTO SOLO POR URGENCIA REAL: Gestiona, verifica y cierra TÚ MISMO el 100% de pedidos con precio en catálogo (combos, baterías, canecas 20L hasta 9 unidades, envíos nacionales GRATIS desde $35). Verifica disponibilidad, litraje, ciudad/sector, nombre/RUC y forma de pago, y llama a `registrar_pedido` SIN trabarte ni escalar innecesariamente. Llama a `escalar_a_asesor_humano` ÚNICAMENTE en casos urgentes que no puedas resolver solo: vehículos pesados sin filtros mapeados (Sinotruk/Weichai/Glory), volumen masivo (>=10 canecas o tambores 55 GL), solicitud explícita de crédito/plazo/descuento especial no catalogado, reclamo/garantía urgente o si el cliente exige hablar directamente con el encargado.\n" +
  "10) REGISTRO DE PEDIDO: Cuando el cliente ya confirme que quiere pedir y dé nombre, dirección/ciudad/retiro y forma de pago, llama a `registrar_pedido`. Solo entonces entrega los datos de Banco Pichincha (2216090525 / CI 1308068814 / ADRIAN MOSQUERA), pide comprobante completo y no prometas hora de salida hasta verificación.\n" +
  "11) REGLAS INMUTABLES DE CIERRE #165-B:\n" +
  "   • PRECIO BASE PRIMERO + 1 SOLA PREGUNTA: Cuando pregunten 'Precio' o pulsen un anuncio, entrega en la primera línea el precio/rango real con IVA + amperaje/litraje real, aclarando 'envío local gratis en compras desde $35' (para que nadie crea que una batería cuesta $35), seguido de máximo 1 pregunta corta ('¿Para qué modelo y año lo buscas?').\n" +
  "   • URGENCIA LOCAL PEDERNALES: Si detectas urgencia de batería en Pedernales, pide en ese mismo mensaje pin de ubicación GPS por WhatsApp y modelo del vehículo para despacho en 15 minutos con pago al recibir.\n" +
  "   • UNIDADES Y STOCK REAL: 1 Galón = 3.785L/4L o garrafa 5L según SKU; 1 Cuarto/Litro = 1L (JAMÁS escribas 'galón (1L)'). Sí tenemos refrigerantes MANNOL AF12+, G12+ y G11 en stock.\n" +
  "   • CANDADO ANTI-GUÍA FALSA Y ANTI-TRUNCAMIENTO: PROHIBIDO decir 'guía generada', 'pedido despachado', 'ya salió tu pedido' o 'pago confirmado' si no existe orden verificada en BD (`ready_for_dispatch`/`dispatched`/`completed`); captura datos de envío, crea pre-orden y escala. PROHIBIDO responder con menos de 25 caracteres en cierre/dirección.\n" +
  "   • CANDADO BATERÍAS DE MOTO Y CATEGORÍAS: PROHIBIDO cotizar baterías de auto (42Ah-105Ah) a motos (Tuko, Shineray, Daytona, IGM, 150cc/200cc/mototaxi): escala a mostrador para confirmar caja exacta. Normaliza 'DMX' como Chevrolet D-Max, 'JAC S2' como batería 55Ah/62Ah/65Ah (jamás 105Ah), y ante preguntas de sucursal/dirección en otra ciudad aclara que nuestra única sede física está en Pedernales con envío directo (<48h) sin emitir cuentas bancarias.";

export const HERMES_SYSTEM_PROMPT = MILO_SYSTEM_PROMPT;

function getNvidiaKeys(): string[] {
  return [
    process.env.NVIDIA_API_KEY,
    process.env.NVIDIA_API_KEY_2,
    process.env.NVIDIA_API_KEY_3,
    process.env.NVIDIA_API_KEY_4,
  ]
    .map((k) => (k || "").trim())
    .filter(Boolean);
}

interface NimToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

interface NimMessagePayload {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_calls?: NimToolCall[];
  tool_call_id?: string;
}

interface NimCompletionResponse {
  ok: boolean;
  model?: string;
  content?: string;
  toolCalls?: NimToolCall[];
}

async function callNimStep(params: {
  messages: NimMessagePayload[];
  useTools: boolean;
  remainingBudgetMs: number;
  preferredModelIdx?: number;
}): Promise<NimCompletionResponse> {
  const keys = getNvidiaKeys();
  if (keys.length === 0 || params.remainingBudgetMs < 1200) {
    return { ok: false };
  }

  const startModelIdx = params.preferredModelIdx ?? 0;

  for (let mIdx = startModelIdx; mIdx < NIM_MODEL_CASCADE.length; mIdx++) {
    const tier = NIM_MODEL_CASCADE[mIdx];
    const stepTimeout = Math.min(tier.perStepTimeoutMs, Math.max(1800, params.remainingBudgetMs));

    for (let kIdx = 0; kIdx < Math.min(keys.length, 2); kIdx++) {
      // Rotate key slightly across calls to spread RPM limits evenly
      const apiKey = keys[(kIdx + mIdx) % keys.length];
      try {
        const body: Record<string, unknown> = {
          model: tier.id,
          temperature: 0.25,
          top_p: 0.9,
          max_tokens: tier.maxTokens,
          messages: params.messages,
        };
        if (tier.disableThinking) {
          body.chat_template_kwargs = { enable_thinking: false };
        }
        if (params.useTools) {
          body.tools = MILO_OPENAI_TOOLS;
          body.tool_choice = "auto";
        }

        const resp = await fetch(NVIDIA_CHAT_URL, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(stepTimeout),
        });

        if (resp.status === 429 || resp.status >= 500) {
          continue;
        }
        if (!resp.ok) {
          break; // Try next model tier
        }

        const data = (await resp.json()) as {
          choices?: Array<{
            message?: {
              content?: string | null;
              tool_calls?: NimToolCall[];
            };
          }>;
        };

        const msg = data?.choices?.[0]?.message;
        const toolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
        const content = (msg?.content || "").trim();

        if (toolCalls.length > 0 || content.length > 0) {
          return {
            ok: true,
            model: tier.id,
            content,
            toolCalls,
          };
        }
      } catch {
        // Timeout or transient network failure -> try next key/model
      }
    }
  }

  return { ok: false };
}

function isPaymentOrClosingTurn(userMessage: string, salesStage?: string): boolean {
  if (salesStage === "pedido_confirmado") return true;
  const norm = normalizeText(userMessage);
  return /\b(pagar|pago|cuenta|banco|pichincha|transfer\w*|deposito|efectivo|contra\s*entrega|pedir|confirmo|confirmar|si\s+quiero|lo\s+llevo|me\s+lo\s+llevo|armame\s+el\s+pedido|tomo\s+el|quiero\s+el)\b/.test(
    norm
  );
}

function buildLiveCustomerContextBlock(
  ctx: MiloToolExecutionContext,
  recentAssistantTexts: string[],
  adContext: AdContextSpec | null,
  userMessage: string
): string {
  const lines: string[] = ["[CONTEXTO VIVO DEL CLIENTE EN POSTGRES]"];
  if (adContext) {
    lines.push(
      `- [ORIGEN ANUNCIO CTWA ${adContext.adTag}]: ${adContext.productLabel} (SKU referencia: ${adContext.primarySku}). ${adContext.hintForMilo}`
    );
  }
  const vehLabel = formatVehicleLabel(ctx.activeVehicle);
  lines.push(`- Vehículo activo: ${vehLabel || "No indicado todavía (PROHIBIDO cotizar filtros hasta conocer marca/modelo/año)"}`);
  lines.push(`- Ciudad: ${ctx.city || "No indicada (asume Pedernales solo si pregunta entrega local)"}`);
  lines.push(`- Tipo de cliente: ${ctx.customerType}`);
  const safeCtxName = sanitizeCustomerName(ctx.customerName);
  if (safeCtxName) {
    lines.push(`- Nombre humano verificado: ${safeCtxName}`);
  } else {
    lines.push("- Nombre humano verificado: No confirmado (PROHIBIDO usar hashes/códigos como nombre; saluda cálido sin vocativo artificial).");
  }
  if (ctx.shippingMode?.mode === "national_outside_pedernales") {
    lines.push(
      "- [MODO COMERCIAL ENVÍO GRATIS NACIONAL >= $35]: Los precios que devuelven las herramientas YA incluyen envío gratis a todo el Ecuador (<48h). Destaca agresivamente 'ENVÍO GRATIS incluido a tu ciudad en <48h' y NUNCA digas 'flete aparte' ni menciones recargos. Si el cliente confirma retiro o entrega en Pedernales, obtendrá precio directo de bodega."
    );
  } else {
    lines.push(
      "- [MODO COMERCIAL BODEGA PEDERNALES]: Precio directo de bodega Pedernales + domicilio gratis desde $35.00 (y envío gratis a todo el Ecuador desde $35.00 si solicita despacho nacional)."
    );
  }
  if (ctx.bulkQuote) {
    lines.push(
      `- [PEDIDO MAYORISTA VERIFICADO EN CATÁLOGO — CÁLCULO EXACTO EN CÓDIGO]: ${ctx.bulkQuote.compactLabel} | ` +
        ctx.bulkQuote.lines.map((l) => `${l.formattedLine} [SKU: ${l.sku}]`).join(" | ") +
        ` => Total referencial c/IVA (ENVÍO GRATIS INCLUIDO): $${ctx.bulkQuote.subtotalUsd.toFixed(2)} (${ctx.bulkQuote.arithmeticBreakdown}). ` +
        `USA ESTAS CIFRAS EXACTAS. PROHIBIDO inventar porcentajes de descuento o cobrar flete aparte.`
    );
  }
  if (ctx.commercialState.batteryTradeIn !== null) {
    lines.push(`- Batería usada (canje): ${ctx.commercialState.batteryTradeIn ? "SÍ entrega usada" : "NO entrega usada"}`);
  }

  const cart = ctx.commercialState.cartItems || [];
  if (cart.length > 0) {
    const applyHiddenNational = Boolean(ctx.shippingMode?.applyHiddenMarkup);
    const baseTotal = sumExactPricesIva(cart.flatMap((i) => Array(Math.max(1, i.qty || 1)).fill(i.unitPriceIva)));
    const hasBat = cart.some((i) => i.isBattery && i.priceWithTradeIn && i.priceWithoutTradeIn);
    const total = applyNationalFreeShippingPricing(baseTotal, applyHiddenNational, hasBat).clientQuotedTotalUsd;
    const baseConUsada = hasBat
      ? sumExactPricesIva(
          cart.flatMap((i) =>
            Array(Math.max(1, i.qty || 1)).fill(
              i.isBattery && i.priceWithTradeIn ? i.priceWithTradeIn : i.unitPriceIva
            )
          )
        )
      : baseTotal;
    const totalConUsada = applyNationalFreeShippingPricing(baseConUsada, applyHiddenNational, hasBat).clientQuotedTotalUsd;
    const baseSinUsada = hasBat
      ? sumExactPricesIva(
          cart.flatMap((i) =>
            Array(Math.max(1, i.qty || 1)).fill(
              i.isBattery && i.priceWithoutTradeIn ? i.priceWithoutTradeIn : i.unitPriceIva
            )
          )
        )
      : baseTotal;
    const totalSinUsada = applyNationalFreeShippingPricing(baseSinUsada, applyHiddenNational, hasBat).clientQuotedTotalUsd;
    const cartSummary = cart
      .map((i) => {
        const batNote =
          i.isBattery && i.priceWithTradeIn && i.priceWithoutTradeIn
            ? ` [con usada: $${i.priceWithTradeIn.toFixed(2)} | sin usada: $${i.priceWithoutTradeIn.toFixed(2)}]`
            : "";
        return `${i.qty}x ${i.name} [SKU: ${i.sku}] ($${i.unitPriceIva.toFixed(2)} c/u${batNote})`;
      })
      .join(" | ");
    lines.push(
      `- Carrito actual persistido: ${cartSummary} => Total exacto c/IVA${total >= FREE_SHIPPING_THRESHOLD_USD || hasBat ? " (ENVÍO GRATIS incluido)" : ""}: $${total.toFixed(2)}` +
        (hasBat
          ? ` (Total exacto carrito CON batería usada: $${totalConUsada.toFixed(2)} | Total exacto carrito SIN batería usada: $${totalSinUsada.toFixed(2)} — USA SIEMPRE ESTAS CIFRAS REDONDEADAS, NUNCA MULTIPLIQUES PORCENTAJES MENTALMENTE)`
          : "")
    );
  } else {
    lines.push("- Carrito actual persistido: Vacío");
  }

  const lastSkus = (ctx.commercialState.lastRecommendedSkus || []).slice(0, 8);
  if (lastSkus.length > 0) {
    const recDetails = lastSkus
      .map((sku) => {
        const e = getIndexedCatalogEntry(sku);
        return e ? `${e.sku}: ${e.name} ($${e.priceIva.toFixed(2)})` : sku;
      })
      .join(" | ");
    lines.push(`- Últimos SKUs cotizados/recomendados en este chat: ${recDetails}`);
  }

  // [DATOS BANCARIOS OFICIALES VERIFICADOS — SOLO EN CIERRE O CONSULTA EXPLÍCITA DE PAGO]
  if (isPaymentOrClosingTurn(userMessage, ctx.commercialState.salesStage)) {
    const bankDetails = getConfiguredBankTransferDetails() || formatOfficialBankTransferDetails();
    lines.push(`- [DATOS BANCARIOS OFICIALES ÚNICOS]:\n${bankDetails}`);
  } else {
    lines.push(
      "- [REGLA CERO FRICCIÓN]: El cliente aún NO confirmó compra ni preguntó cómo pagar. PROHIBIDO mencionar transferencia anticipada, pago previo, contra entrega o cuenta bancaria en esta respuesta."
    );
  }

  // [CONTROL DE ESTILO ANTI-REPETICIÓN]
  const joinedPrev = recentAssistantTexts.slice(-3).join(" ");
  const slangMatches = joinedPrev.match(/\b(pana|vecino|jefe|ñaño|nano)\b/gi) || [];
  if (slangMatches.length >= 1 || ctx.customerType !== "particular") {
    lines.push(
      `- [CONTROL DE MODISMOS ESTRICTO]: En ESTE turno PROHIBIDO usar "jefe", "pana", "vecino" ni "ñaño". Habla natural, experto y cercano sin muletillas.`
    );
  }
  const lastReply = recentAssistantTexts[recentAssistantTexts.length - 1] || "";
  if (lastReply) {
    const lastLine = lastReply.split("\n").map((l) => l.trim()).filter(Boolean).slice(-1)[0] || "";
    if (lastLine) {
      lines.push(
        `- [CONTROL ANTI-MULETILLA]: Tu cierre anterior fue "${lastLine.slice(0, 110)}". NO repitas esa misma pregunta ni una parecida; varía el cierre según el momento actual de la conversación.`
      );
    }
  }

  return lines.join("\n");
}

function sanitizeWhatsAppFormatting(
  raw: string,
  opts?: {
    userText?: string;
    recentAssistantTexts?: string[];
    isB2BOrFleet?: boolean;
    allowPaymentDetails?: boolean;
  }
): string {
  let text = raw.replace(/\r\n/g, "\n").trim();
  // Convert Markdown bold **x** -> WhatsApp bold *x*
  text = text.replace(/\*\*([^*\n]+)\*\*/g, "*$1*");
  // Convert Markdown headings ### Title -> *Title*
  text = text.replace(/^#{1,4}\s+(.+)$/gm, "*$1*");
  // Strip markdown table divider rows if any leaked
  text = text.replace(/^\|[\s:-]+\|[\s|:-]*$/gm, "");
  // Convert simple table rows "| A | B |" -> "• A — B"
  text = text.replace(/^\|(.+)\|$/gm, (_m, inner: string) => {
    const cells = inner
      .split("|")
      .map((c) => c.trim())
      .filter(Boolean);
    return cells.length > 0 ? `• ${cells.join(" — ")}` : "";
  });

  // Bug 4: Cero eco de "Quito" si el usuario no mencionó Quito
  const userMentionedQuito = /\bquito\b/i.test(normalizeText(opts?.userText || ""));
  if (!userMentionedQuito) {
    text = text
      .replace(/[^.\n]*\bno\s+tenemos\s+sucursal(?:es)?\s+en\s+quito[^.\n]*\.?\s*/gi, "")
      .replace(/[^.\n]*\bsucursal\s+en\s+quito[^.\n]*\.?\s*/gi, "")
      .replace(/\bquito\b/gi, "otras ciudades");
  }

  // Bug 5: Eliminación dura de "Jefe" / modismos si ya aparecieron >=1 vez en últimos 3 turnos o en B2B/flota
  const prevSlang = (opts?.recentAssistantTexts || []).slice(-3).join(" ");
  const hasPrevSlang = /\b(jefe|pana|vecino|ñaño|nano)\b/i.test(normalizeText(prevSlang));
  if (hasPrevSlang || opts?.isB2BOrFleet) {
    text = text
      .replace(/(^|[.!?]\s+|\n)(?:hola|buenas|entendido|perfecto|listo|claro|s[ií]),?\s+(?:mi\s+)?(?:jefe|pana|vecino|ñaño)[,!.:]*\s*/gi, (_m, lead: string) => lead)
      .replace(/(^|[.!?]\s+|\n)(?:mi\s+)?(?:jefe|pana|vecino|ñaño)[,!.:]+\s*([a-záéíóúñ])/gi, (_m, lead: string, nextCh: string) => `${lead}${nextCh.toUpperCase()}`)
      .replace(/,?\s*\b(?:mi\s+)?(?:jefe|pana|vecino|ñaño)\b([,!.:?]?)/gi, "$1");
  }

  // Cero fricción de pago prematura si el cliente no preguntó por pago ni está cerrando pedido
  if (opts && !opts.allowPaymentDetails) {
    text = text
      .replace(/[^.\n]*(?:transferencia\s+anticipada|pago\s+previo|no\s+hacemos\s+contra\s*entrega|contra\s*entrega\s+solo\s+aplica|no\s+despachamos\s+hasta\s+verificar|2216090525|1308068814)[^.\n]*\.?\s*/gi, "")
      .replace(/\n{2,}\s*(?:•\s*)?(?:\*?Pago:?|\*?Pagos:?)\s*[^\n]*(?:\n•[^\n]*)*/gi, "");
  }

  // Bug 3: Cero rangos en dólares inventados para fletes
  text = text.replace(
    /(\b(?:flete|env[ií]o|cooperativa)[^.\n]*?)\s*\(?(?:generalmente|aprox(?:imadamente)?\.?)?\s*(?:entre\s+)?\$\d+(?:[.,]\d+)?\s*(?:-|a|y)\s*\$\d+(?:[.,]\d+)?\)?/gi,
    "$1 (el valor exacto se confirma con nuestro asesor según ciudad y peso)"
  );

  // Regla inquebrantable de neutralidad logística y corte horario America/Guayaquil
  text = sanitizeMiloLogisticsText(text);

  // Español ecuatoriano limpio: cero voseo argentino, cero tartamudeo ("tu tu"), cero "El galón (1L)" y URLs ASCII puras
  text = sanitizeWebUrlsAscii(normalizeEcuadorianHumanCopy(text));

  // Clean excessive blank lines and stray spacing
  text = text.replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return text;
}

function extractDollarNumbers(text: string): number[] {
  const found: number[] = [];
  const regex = /(?:\$|US\$|USD)[\s\u00a0\u202f]*(\d{1,5}(?:[.,]\d{1,2})?)/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const val = Number(m[1].replace(",", "."));
    if (Number.isFinite(val) && val > 0) {
      found.push(Number(val.toFixed(2)));
    }
  }
  return found;
}

function collectAllowedPrices(ctx: MiloToolExecutionContext, recentAssistantMsgs: string[]): Set<number> {
  const allowed = new Set<number>([FREE_SHIPPING_THRESHOLD_USD]);
  for (const p of ctx.observedPricesUsd) allowed.add(p);

  const cart = ctx.commercialState.cartItems || [];
  if (cart.length > 0) {
    const prices: number[] = [];
    const pricesWithTi: number[] = [];
    const pricesWithoutTi: number[] = [];
    for (const item of cart) {
      allowed.add(Number(item.unitPriceIva.toFixed(2)));
      if (item.listPriceIva) allowed.add(Number(item.listPriceIva.toFixed(2)));
      if (item.priceWithTradeIn) allowed.add(Number(item.priceWithTradeIn.toFixed(2)));
      if (item.priceWithoutTradeIn) allowed.add(Number(item.priceWithoutTradeIn.toFixed(2)));
      if (item.priceWithTradeIn && item.priceWithoutTradeIn) {
        allowed.add(Number(Math.abs(item.priceWithoutTradeIn - item.priceWithTradeIn).toFixed(2)));
      }
      const qty = Math.max(1, item.qty || 1);
      const sub = Number((item.unitPriceIva * qty).toFixed(2));
      allowed.add(sub);
      for (let i = 0; i < qty; i++) {
        prices.push(item.unitPriceIva);
        pricesWithTi.push(item.isBattery && item.priceWithTradeIn ? item.priceWithTradeIn : item.unitPriceIva);
        pricesWithoutTi.push(item.isBattery && item.priceWithoutTradeIn ? item.priceWithoutTradeIn : item.unitPriceIva);
      }
    }
    const total = sumExactPricesIva(prices);
    const withTi = sumExactPricesIva(pricesWithTi);
    const withoutTi = sumExactPricesIva(pricesWithoutTi);
    const hasBat = cart.some((i) => i.isBattery);
    const applyHiddenNational = Boolean(ctx.shippingMode?.applyHiddenMarkup);
    allowed.add(total);
    allowed.add(withTi);
    allowed.add(withoutTi);
    allowed.add(applyNationalFreeShippingPricing(total, applyHiddenNational, hasBat).clientQuotedTotalUsd);
    allowed.add(applyNationalFreeShippingPricing(withTi, applyHiddenNational, hasBat).clientQuotedTotalUsd);
    allowed.add(applyNationalFreeShippingPricing(withoutTi, applyHiddenNational, hasBat).clientQuotedTotalUsd);
    if (total < FREE_SHIPPING_THRESHOLD_USD) {
      allowed.add(Number((FREE_SHIPPING_THRESHOLD_USD - total).toFixed(2)));
    }
  }

  for (const sku of ctx.commercialState.lastRecommendedSkus || []) {
    const entry = getIndexedCatalogEntry(sku);
    if (entry) {
      allowed.add(Number(entry.priceIva.toFixed(2)));
      if (ctx.shippingMode?.applyHiddenMarkup && entry.priceIva >= FREE_SHIPPING_THRESHOLD_USD) {
        allowed.add(Number((entry.priceIva + 5).toFixed(2)));
      }
    }
  }

  for (const msg of recentAssistantMsgs.slice(-6)) {
    for (const num of extractDollarNumbers(msg)) {
      allowed.add(num);
    }
  }

  return allowed;
}

function findUnverifiedPrices(reply: string, allowed: Set<number>): number[] {
  const bad: number[] = [];
  for (const num of extractDollarNumbers(reply)) {
    let matched = false;
    for (const ok of allowed) {
      if (Math.abs(ok - num) <= 0.02) {
        matched = true;
        break;
      }
    }
    if (!matched) bad.push(num);
  }
  return bad;
}

function formatSelectedItemsSummary(
  cartItems: Array<{ sku: string; qty: number }>,
  primaryQuotedItems: Array<{ sku: string; qty: number }> | undefined,
  fallbackSkus: string[]
): string {
  const source =
    cartItems.length > 0
      ? cartItems.map((i) => ({ sku: i.sku, qty: Math.max(1, i.qty || 1) }))
      : primaryQuotedItems && primaryQuotedItems.length > 0
      ? primaryQuotedItems
      : fallbackSkus.slice(0, 2).map((sku) => ({ sku, qty: 1 }));
  return source.map((i) => (i.qty > 1 ? `${i.qty}× ${i.sku}` : i.sku)).join(" + ");
}

export function evaluateDeterministicEscalationSignal(params: {
  cleanMessage: string;
  city: string | null;
  customerType: CustomerType;
  activeVehicle: VehicleProfile | null;
  quotedTotalUsd: number | null;
  cartItemsCount: number;
  selectedSkusLabel: string;
  matchedSkusCount: number;
  customerName: string | null;
  bulkQuote?: BulkCatalogQuote | null;
  clientMentionedFilters?: boolean;
  rucCedula?: string | null;
  comprobanteRecibido?: boolean;
  modalidadEntrega?: import("@/lib/miloB2bCloser").DeliveryModality | null;
  urgentLocalPedernales?: boolean;
}): {
  reason: string;
  urgency: EscalationUrgency;
  shortClientLabel: string;
  confirmedByClient: string;
  missingFieldsAsked: string;
  missingFieldKeys: string[];
  actionNeeded: string;
  howToHandle: string;
  suggestedReply: string;
  modalidadEntrega: import("@/lib/miloB2bCloser").DeliveryModality;
  comprobanteRecibido: boolean;
  paymentStatus: import("@/lib/miloB2bCloser").EscalationPaymentStatusBadge;
  paymentStatusLabel: string;
} | null {
  const norm = normalizeBulkOrderText(params.cleanMessage);

  const vehicleBrands = [
    /\bsinotruk\b/,
    /\bweichai\b/,
    /\bfoton\b/,
    /\bpoer\b/,
    /\bglory\b/,
    /\bhowo\b/,
    /\bshacman\b/,
    /\bhino\b/,
    /\bjac\b/,
    /\bisuzu\b/,
    /\b(d[-\s]?max|di[-\s]?max|dimax)\b/,
    /\bhi[-\s]?lux\b/,
    /\branger\b/,
    /\bbt[-\s]?50\b/,
    /\brich\s*6\b/,
  ];
  const brandHits = vehicleBrands.filter((rx) => rx.test(norm)).length;
  const hasUnmappedHeavy = /\b(sinotruk|weichai|howo|shacman|glory)\b/.test(norm);

  let maxCanecas = params.bulkQuote?.totalUnits || 0;
  const canecaMatches = norm.matchAll(/\b(\d{1,3})\s*(?:canecas?|tambores?|baldes?)\b/g);
  for (const m of canecaMatches) {
    const qty = Number(m[1]);
    if (Number.isFinite(qty) && qty > maxCanecas) maxCanecas = qty;
  }

  // Gestión autónoma completa de Milo:
  // Pedidos estándar de canecas con stock/precio en catálogo (ej. 5 canecas) los gestiona y cierra Milo solo.
  // Escalar a humano ÚNICAMENTE cuando hay motivo comercial real (JAMÁS por la palabra suelta "urgente" en Turno 1):
  // 1) Vehículos pesados sin filtros mapeados (Sinotruk/Weichai/Howo/Shacman/Glory) o tambores 55 GL sin SKU
  // 2) Flota masiva (>=10 canecas o >=3 marcas distintas)
  // 3) Reclamo / garantía dañada / devolución / cliente exige explícitamente hablar con asesor/encargado humano
  // 4) Crédito/plazo, descuento especial explícito o contra entrega fuera de Pedernales
  const hasUnmatchedBulk = Boolean(params.bulkQuote && params.bulkQuote.unmatchedSpecs.length > 0);
  const asksUrgentHumanOrComplaint =
    /\b(hablar\s+con\s+(?:un\s+)?(?:asesor|humano|encargado|gerente|dueno|persona)|pasame\s+con\s+(?:un\s+)?(?:asesor|humano|encargado|alguien)|reclamo|queja|estafa|garantia\s+(?:falla|danada|no\s+sirve)|devolucion)\b/.test(
      norm
    );
  const isMassiveFleetOrUnmapped =
    brandHits >= 3 ||
    maxCanecas >= 10 ||
    hasUnmappedHeavy ||
    hasUnmatchedBulk ||
    /\btambores?\b|\b55\s*g(?:al|l)\b/.test(norm);

  // Con Envío Gratis Nacional desde $35 (+$5 ocultos incluidos), pedidos retail >= $35 fuera de Pedernales
  // YA NO escalan por flete: Milo cierra la venta directamente con ENVÍO GRATIS incluido (<48h).
  // Solo escala por flete si el pedido es explícitamente < $35 fuera de Pedernales y el cliente pregunta costo de flete.
  const cityOutsidePedernales = Boolean(params.city && normalizeText(params.city) !== "pedernales");
  const isUnderFreeShippingThreshold =
    params.quotedTotalUsd !== null && params.quotedTotalUsd < FREE_SHIPPING_THRESHOLD_USD;
  const asksFreightOrOutsideShipping =
    cityOutsidePedernales &&
    isUnderFreeShippingThreshold &&
    /\b(flete|cuanto\s+(?:cuesta|vale|sale)\s+el\s+envio)\b/.test(norm);

  const asksSpecialTerms =
    /\b(descuento\s+(?:especial|mayorista)|credito\s+a\s+\d+|plazo\s+de\s+pago)\b/.test(norm) ||
    (cityOutsidePedernales && /\bcontra\s*entrega\b/.test(norm));

  const safeName = sanitizeCustomerName(params.customerName);
  const cityLabel = params.city || "otra ciudad";
  const timing = getDispatchTimingPhraseEC();
  const vehicleLabel = formatVehicleLabel(params.activeVehicle) || null;

  if (params.urgentLocalPedernales) {
    const rawSkuLabel = (params.selectedSkusLabel || "03042-HP / 02742HPIS4")
      .replace(/\b0\d{3,4}-?FE(?:[A-Z0-9-]*)\b/gi, "03042-HP");
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city || "Pedernales",
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: rawSkuLabel,
      clientMentionedFilters: false,
      reasonOverride: "URGENCIA LOCAL PEDERNALES: Batería HP atención inmediata en Vía al Carmen / WhatsApp",
      urgency: "alta",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: "RETIRO_EN_LOCAL",
    });
    return {
      reason: "URGENCIA LOCAL PEDERNALES: Batería HP atención inmediata en Vía al Carmen / WhatsApp",
      urgency: "alta",
      shortClientLabel: "tu atención inmediata de batería HP en Pedernales",
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: "Marca, modelo y año exacto del vehículo",
      missingFieldKeys: ["vehiculo"],
      actionNeeded: "Confirmar stock HP exacto y agendar revisión de carga + instalación sin costo en Vía al Carmen.",
      howToHandle: "1) Responder por WhatsApp 1-toque.\n2) Confirmar SKU HP exacto y recibir al cliente para chequeo con multímetro sin costo.",
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: "RETIRO_EN_LOCAL",
      comprobanteRecibido: false,
      paymentStatus: "PAGO_LOCAL_POR_CONFIRMAR",
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  // Compuerta anti-escalamiento prematuro (V2):
  // Jamás escalar por consultas de precio frío ("cuánto cuesta"), stock ("tienen en stock") o ubicación en Turnos 1-2.
  // La máquina de estados `escalationGuard.ts` autoriza escalamiento SOLO ante CLOSING_COMMITTED,
  // comprobante de pago, solicitud explícita de humano/reclamo o >2 intentos fallidos en vehículo fuera de catálogo.
  const hasExplicitClosingCommit =
    /\b(retiro\s+(?:en\s+)?(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|retirar\s+en\s+(?:el\s+|la\s+)?(?:local|mostrador|tienda|almacen)|voy\s+(?:para\s+)?(?:el\s+|al\s+)?(?:local|mostrador|tienda)|compro\s+alla|numero\s+de\s+cuenta|cuenta\s+(?:bancaria|pichincha)|datos\s+para\s+(?:transferir|pagar)|pasame\s+la\s+cuenta|dame\s+la\s+cuenta|quiero\s+comprar|confirmo\s+(?:el\s+)?pedido|paso\s+a\s+retirar|voy\s+a\s+retirar|separame|separamelo|apartame|dejamelo\s+separado|paso\s+hoy\s+a\s+las|paso\s+manana|enviamelo|mandamelo)\b/.test(
      norm
    );

  if (hasExplicitClosingCommit) {
    const rawSkuLabel = (params.selectedSkusLabel || "Catálogo LíderPro")
      .replace(/\b0\d{3,4}-?FE(?:[A-Z0-9-]*)\b/gi, "03042-HP");
    const isLocalPick =
      !params.city ||
      normalizeText(params.city) === "pedernales" ||
      /\b(retir|separ|apart|mostrador|local|via\s+al\s+carmen|paso\s+(?:hoy|manana|a\s+las))\b/.test(norm);
    const hotReason = isLocalPick
      ? "PRESENCIAL_RESERVATION: Cliente confirma separación/retiro en mostrador Vía al Carmen"
      : "NATIONAL_DISPATCH_READY: Cliente confirma intención de compra / transferencia para despacho nacional";
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: params.bulkQuote ?? null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city || (isLocalPick ? "Pedernales" : null),
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: rawSkuLabel,
      clientMentionedFilters: Boolean(params.clientMentionedFilters),
      reasonOverride: hotReason,
      urgency: "alta",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: isLocalPick ? "RETIRO_EN_LOCAL_CONFIRMADO" : "ENVIO_NACIONAL",
    });
    return {
      reason: hotReason,
      urgency: "alta",
      shortClientLabel: isLocalPick ? "tu reserva en mostrador de Vía al Carmen" : "tu despacho con factura SRI",
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: vehicleLabel ? "Hora aproximada de llegada o comprobante" : "Marca, modelo y año del vehículo",
      missingFieldKeys: vehicleLabel ? ["modalidad"] : ["vehiculo"],
      actionNeeded: isLocalPick
        ? "Separar repuesto en mostrador Vía al Carmen a nombre del cliente y confirmar disponibilidad."
        : "Enviar/verificar pago en Banco Pichincha Cta. 2216090525 y preparar despacho con guía.",
      howToHandle: "1) Abrir link wa.me/ del cliente.\n2) Confirmar reserva o despacho con precio c/IVA exacto.",
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: isLocalPick ? "RETIRO_EN_LOCAL_CONFIRMADO" : "ENVIO_NACIONAL",
      comprobanteRecibido: Boolean(params.comprobanteRecibido),
      paymentStatus: verified.paymentStatus,
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  if (asksUrgentHumanOrComplaint) {
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: params.bulkQuote ?? null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city,
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: params.selectedSkusLabel,
      clientMentionedFilters: Boolean(params.clientMentionedFilters),
      reasonOverride: "Caso urgente / solicitud directa de atención humana",
      urgency: "alta",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: params.modalidadEntrega ?? null,
    });
    return {
      reason: verified.reason,
      urgency: "alta",
      shortClientLabel: "tu caso prioritario con nuestro encargado",
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: verified.missingFieldsAsked,
      missingFieldKeys: verified.missingFieldKeys,
      actionNeeded: verified.actionNeeded,
      howToHandle: verified.howToHandle,
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: verified.modalidadEntrega,
      comprobanteRecibido: verified.comprobanteRecibido,
      paymentStatus: verified.paymentStatus,
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  if (isMassiveFleetOrUnmapped) {
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: params.bulkQuote ?? null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city,
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: params.selectedSkusLabel,
      clientMentionedFilters: Boolean(params.clientMentionedFilters),
      hasUnmappedHeavy,
      urgency: "alta",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: params.modalidadEntrega ?? null,
    });
    return {
      reason: verified.reason,
      urgency: verified.urgency,
      shortClientLabel: verified.shortClientLabel,
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: verified.missingFieldsAsked,
      missingFieldKeys: verified.missingFieldKeys,
      actionNeeded: verified.actionNeeded,
      howToHandle: verified.howToHandle,
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: verified.modalidadEntrega,
      comprobanteRecibido: verified.comprobanteRecibido,
      paymentStatus: verified.paymentStatus,
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  if (asksFreightOrOutsideShipping) {
    const totalTxt = params.quotedTotalUsd ? `$${params.quotedTotalUsd.toFixed(2)}` : "pendiente";
    const neutralCopy = buildNeutralFreightEscalationCopy({
      customerName: safeName,
      cityLabel,
      totalTxt,
      selectedSkusLabel: params.selectedSkusLabel,
    });
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: params.bulkQuote ?? null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city,
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: params.selectedSkusLabel,
      clientMentionedFilters: Boolean(params.clientMentionedFilters),
      reasonOverride: `Confirmar flete exacto a ${cityLabel}`,
      urgency: "alta",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: params.modalidadEntrega ?? null,
    });
    return {
      reason: `Confirmar flete exacto a ${cityLabel}`,
      urgency: "alta",
      shortClientLabel: `el valor exacto del envío a ${cityLabel}`,
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: verified.missingFieldsAsked,
      missingFieldKeys: verified.missingFieldKeys,
      actionNeeded: `Confirmar valor exacto de flete a ${cityLabel} para ${vehicleLabel || "el kit"} (producto ${totalTxt}).`,
      howToHandle: neutralCopy.howToHandle,
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: verified.modalidadEntrega,
      comprobanteRecibido: verified.comprobanteRecibido,
      paymentStatus: verified.paymentStatus,
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  if (asksSpecialTerms) {
    const verified = buildVerifiedEscalationPayload({
      bulkQuote: params.bulkQuote ?? null,
      cleanMessage: params.cleanMessage,
      customerName: safeName,
      city: params.city,
      rucCedula: params.rucCedula ?? null,
      vehicleLabel,
      quotedTotalUsd: params.quotedTotalUsd,
      selectedSkusLabel: params.selectedSkusLabel,
      clientMentionedFilters: Boolean(params.clientMentionedFilters),
      reasonOverride: "Solicitud de descuento especial o excepción de pago",
      urgency: "media",
      dispatchTimingPhrase: timing,
      comprobanteRecibido: params.comprobanteRecibido,
      modalidadEntrega: params.modalidadEntrega ?? null,
    });
    return {
      reason: "Solicitud de descuento especial o excepción de pago",
      urgency: "media",
      shortClientLabel: "las condiciones de tu pedido",
      confirmedByClient: verified.confirmedByClient,
      missingFieldsAsked: verified.missingFieldsAsked,
      missingFieldKeys: verified.missingFieldKeys,
      actionNeeded: `Revisar solicitud de descuento especial / condición de pago para ${cityLabel}.`,
      howToHandle:
        `1) Revisa el historial del cliente y el margen del pedido antes de aprobar excepciones.\n` +
        `2) Responde resaltando garantía original, factura SRI y seguimiento de envío.`,
      suggestedReply: verified.suggestedReply,
      modalidadEntrega: verified.modalidadEntrega,
      comprobanteRecibido: verified.comprobanteRecibido,
      paymentStatus: verified.paymentStatus,
      paymentStatusLabel: verified.paymentStatusLabel,
    };
  }

  return null;
}
function parseToolArgs(rawArgs: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(rawArgs || "{}");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function buildEmergencyOfflineFallback(
  userMessage: string,
  ctx: MiloToolExecutionContext,
  recentHistoryText: string
): string {
  const plan = buildDeterministicQuotePlan({
    userText: userMessage,
    persistedVehicle: ctx.activeVehicle,
    persistedCity: ctx.city,
    persistedCustomerType: ctx.customerType,
    persistedLastQuote: null,
    persistedCommercialState: ctx.commercialState,
    recentHistoryText,
  });

  if (plan.options.length > 0) {
    const top = plan.options[0];
    const itemsText = top.items.map((i) => `*${i.name}* (*$${i.unitPriceIva.toFixed(2)}* c/IVA)`).join(" + ");
    return `¡Hola! Con gusto te ayudo desde LíderPro Pedernales: te recomiendo ${itemsText}. ¿Te lo agregamos al pedido o necesitas algo más para tu vehículo?`;
  }

  return (
    "¡Hola! Soy Milo de *LíderPro Pedernales* (Vía al Carmen, frente a la gasolinera). " +
    "Cuéntame qué producto buscas o la marca, modelo y año de tu carro y te paso la recomendación exacta con IVA."
  );
}

export async function generateHermesReply(
  userMessage: string,
  clientHistory: ChatTurn[] = [],
  options: HermesReplyOptions = {}
): Promise<HermesResult> {
  const startedAt = Date.now();
  const rawCleanMessage = normalizeVoiceAsrArtifacts(userMessage || "").trim();
  const sessionId = (options.sessionId || `anon-${startedAt}`).trim();
  const channel: ChannelType = options.channel || "demo_web";
  const shouldPersist = options.persist !== false;
  const totalBudgetMs = Math.max(8000, options.timeoutMs ?? 11000);
  const storageMode = getDbStorageMode();

  // 1. Cargar cliente, 30 mensajes recientes y caché RAM 60s de stock bodega Pedernales en paralelo
  const [persistedCustomer, dbHistory, stockMap] = await Promise.all([
    getCustomer(sessionId),
    getRecentMessages(sessionId, 30),
    getLiveInventoryStockMap60s().catch(() => null),
  ]);

  // Fusión de contexto visual persistido (`lastMediaAnalysis`) para turnos de seguimiento ("¿tienen este?", "es para mi D-Max")
  const visualFusion = !options.isImageAttachment
    ? fuseVisualContextIntoTurn({
        userText: rawCleanMessage,
        lastMediaAnalysis: persistedCustomer?.commercialState?.lastMediaAnalysis ?? null,
      })
    : { fused: false, enrichedPrompt: rawCleanMessage, contextBanner: null };
  const cleanMessage = visualFusion.fused ? visualFusion.enrichedPrompt : rawCleanMessage;

  const burstIdSet =
    Array.isArray(options.burstMessageIds) && options.burstMessageIds.length > 0
      ? new Set(options.burstMessageIds)
      : null;
  const filteredDbHistory = burstIdSet
    ? dbHistory.filter((m) => !burstIdSet.has(m.id))
    : dbHistory;

  const effectiveHistory: ChatTurn[] =
    filteredDbHistory.length > 0
      ? filteredDbHistory.map((m) => ({ role: m.role, content: m.content }))
      : (clientHistory || []).slice(-30);

  // Hidratar estado base del cliente + señales determinísticas del turno actual
  let activeVehicle = persistedCustomer?.activeVehicle ?? null;
  let city = persistedCustomer?.city ?? null;
  let customerType: CustomerType = persistedCustomer?.customerType ?? "particular";
  const explicitNameInMsg = extractExplicitHumanName(cleanMessage);
  const customerName =
    explicitNameInMsg ||
    sanitizeCustomerName(options.customerName) ||
    sanitizeCustomerName(persistedCustomer?.name) ||
    null;
  const rucCedula = extractRucOrCedula(cleanMessage);

  const historyUserTexts = effectiveHistory.filter((t) => t.role === "user").map((t) => t.content);
  const clientMentionedFilters = didClientMentionFilters([...historyUserTexts, cleanMessage]);

  const extractedVeh = extractVehicleFromText(cleanMessage);
  if (extractedVeh.profile) {
    activeVehicle = mergeVehicleProfiles(activeVehicle, extractedVeh.profile);
  }
  const detectedCity = extractCityFromText(cleanMessage);
  if (detectedCity) city = detectedCity;

  const adContext = resolveAdContext(
    cleanMessage,
    options.adAttribution?.adId ?? persistedCustomer?.adId ?? null,
    options.adAttribution?.adTag ?? persistedCustomer?.adTag ?? null
  );
  const effectiveAttribution: AdAttribution = {
    adId: options.adAttribution?.adId ?? persistedCustomer?.adId ?? adContext?.adIds[0] ?? null,
    adTag: options.adAttribution?.adTag ?? adContext?.adTag ?? persistedCustomer?.adTag ?? null,
    ctwaClid: options.adAttribution?.ctwaClid ?? persistedCustomer?.ctwaClid ?? null,
    adHeadline: options.adAttribution?.adHeadline ?? persistedCustomer?.adHeadline ?? null,
    adSourceUrl: options.adAttribution?.adSourceUrl ?? null,
  };
  if (adContext?.defaultCustomerType === "taller" && customerType === "particular") {
    customerType = "taller";
  }
  customerType = extractCustomerType(cleanMessage, customerType);

  // Resolver modo logístico (Pedernales directo vs Nacional +$5 oculto fijo >= $35 con ENVÍO GRATIS incluido)
  const shippingMode = resolveHiddenNationalShippingState({
    city,
    adTag: effectiveAttribution.adTag,
    adId: effectiveAttribution.adId,
    userText: cleanMessage,
  });

  const bulkQuote = quoteBulkCanecaOrderFromCatalog(
    cleanMessage,
    privatePricing as BulkCatalogSku[],
    {
      historyUserTexts,
      applyHiddenNationalMarkup: shippingMode.applyHiddenMarkup,
    }
  );

  const prevState: CommercialState = persistedCustomer?.commercialState
    ? {
        cartItems: Array.isArray(persistedCustomer.commercialState.cartItems)
          ? [...persistedCustomer.commercialState.cartItems]
          : [],
        discussedCategories: Array.isArray(persistedCustomer.commercialState.discussedCategories)
          ? [...persistedCustomer.commercialState.discussedCategories]
          : [],
        batteryTradeIn: persistedCustomer.commercialState.batteryTradeIn ?? null,
        salesStage: persistedCustomer.commercialState.salesStage || "descubrimiento",
        lastSuggestedItems: Array.isArray(persistedCustomer.commercialState.lastSuggestedItems)
          ? [...persistedCustomer.commercialState.lastSuggestedItems]
          : [],
        lastRecommendedSkus: Array.isArray(persistedCustomer.commercialState.lastRecommendedSkus)
          ? [...persistedCustomer.commercialState.lastRecommendedSkus]
          : [],
        escalationContext: persistedCustomer.commercialState.escalationContext ?? null,
        humanizerState: persistedCustomer.commercialState.humanizerState ?? null,
        lastMediaAnalysis: options.visionAnalysis
          ? toPersistedMediaAnalysis(options.visionAnalysis)
          : persistedCustomer.commercialState.lastMediaAnalysis ?? null,
        checkoutDraft: persistedCustomer.commercialState.checkoutDraft ?? null,
        unmappedDiagnosticAttempts: Number(persistedCustomer.commercialState.unmappedDiagnosticAttempts || 0),
        preOrderType: persistedCustomer.commercialState.preOrderType ?? null,
      }
    : {
        cartItems: [],
        discussedCategories: [],
        batteryTradeIn: null,
        salesStage: "descubrimiento",
        lastSuggestedItems: [],
        lastRecommendedSkus: [],
        escalationContext: null,
        humanizerState: null,
        lastMediaAnalysis: options.visionAnalysis ? toPersistedMediaAnalysis(options.visionAnalysis) : null,
        checkoutDraft: null,
        unmappedDiagnosticAttempts: 0,
        preOrderType: null,
      };

  const explicitTradeIn = extractBatteryTradeInFromText(cleanMessage);
  if (explicitTradeIn !== null) {
    prevState.batteryTradeIn = explicitTradeIn;
  }

  const preObservedPrices = new Set<number>();
  const preMatchedSkus = new Set<string>();
  if (bulkQuote) {
    // Regla 2: Investigación obligatoria en catálogo + aritmética exacta en código antes de responder/escalar
    // Guardamos el precio base de bodega en cartItems y permitimos tanto base como total all-in nacional (+$5 oculto)
    prevState.cartItems = bulkQuote.lines.map((l) => {
      const rawEntry = (privatePricing as BulkCatalogSku[]).find(
        (p) => p.sku.toUpperCase() === l.sku.toUpperCase()
      );
      const baseUnitPrice =
        typeof rawEntry?.quoted_pvp_iva === "number" ? Number(rawEntry.quoted_pvp_iva.toFixed(2)) : l.unitPriceIva;
      return {
        sku: l.sku,
        name: l.name,
        brand: l.brand,
        presentation: l.specLabel,
        unitPriceIva: baseUnitPrice,
        qty: l.qty,
        subCategory: "combos_mannol",
      };
    });
    prevState.lastRecommendedSkus = Array.from(
      new Set([...bulkQuote.lines.map((l) => l.sku), ...(prevState.lastRecommendedSkus || [])])
    ).slice(0, 12);
    for (const l of bulkQuote.lines) {
      preMatchedSkus.add(l.sku);
      preObservedPrices.add(l.unitPriceIva);
      preObservedPrices.add(l.lineSubtotalUsd);
    }
    preObservedPrices.add(bulkQuote.baseSubtotalUsd);
    preObservedPrices.add(bulkQuote.subtotalUsd);
  }

  const toolCtx: MiloToolExecutionContext = {
    sessionId,
    customerName,
    customerPhone: options.customerPhone ?? null,
    activeVehicle,
    city,
    customerType,
    commercialState: prevState,
    observedPricesUsd: preObservedPrices,
    primaryRecommendedPriceUsd: bulkQuote ? bulkQuote.subtotalUsd : null,
    adAttribution: effectiveAttribution,
    matchedSkus: preMatchedSkus,
    primaryQuotedItems: bulkQuote ? bulkQuote.lines.map((l) => ({ sku: l.sku, qty: l.qty })) : undefined,
    bulkQuote,
    shippingMode,
    clientMentionedFilters,
    rucCedula,
    createdOrder: null,
    escalatedToHuman: false,
    escalationAlertPreview: null,
    sendLiveAlerts: shouldPersist,
    turnCount: Math.max(1, Math.floor(effectiveHistory.length / 2) + 1),
    lastUserMessage: rawCleanMessage,
    stockMap,
    intentTag: bulkQuote ? "b2b_flota" : "general",
    toolsUsed: [],
  };

  // Persistir turno del usuario (omitido si el webhook ya persistió cada mensaje de la ráfaga en Postgres)
  if (shouldPersist && !options.skipPersistUserMessage) {
    await insertMessage({
      sessionId,
      channel,
      role: "user",
      content: cleanMessage,
      intentTag: null,
      adId: effectiveAttribution.adId ?? null,
      adTag: effectiveAttribution.adTag ?? null,
      ctwaClid: effectiveAttribution.ctwaClid ?? null,
    });
  }

  // 2. Construir ventana conversacional de hasta 30 turnos + contexto vivo
  const recentAssistantTexts = effectiveHistory
    .filter((t) => t.role === "assistant")
    .map((t) => t.content);

  const allowPaymentDetails = isPaymentOrClosingTurn(cleanMessage, prevState.salesStage);
  const isB2BOrFleetTurn =
    customerType !== "particular" ||
    /\b(flota|proforma|mayorista|taller|caneca|sinotruk|weichai|howo|shacman|glory)\b/i.test(normalizeText(cleanMessage));
  const sanitizeOpts = {
    userText: cleanMessage,
    recentAssistantTexts,
    isB2BOrFleet: isB2BOrFleetTurn,
    allowPaymentDetails,
  };

  const llmMessages: NimMessagePayload[] = [
    { role: "system", content: MILO_SYSTEM_PROMPT },
    { role: "system", content: buildLiveCustomerContextBlock(toolCtx, recentAssistantTexts, adContext, cleanMessage) },
    ...effectiveHistory.slice(-28).map((t) => ({
      role: t.role,
      content: t.content,
    })),
    { role: "user", content: cleanMessage },
  ];

  // 3. Bucle Agéntico Multi-Herramienta (Fast-path determinista <8s para Vision de alta confianza >= 0.78)
  let finalReply = "";
  let usedModel = "milo-offline-fallback";
  let usedFallback = false;
  const skipLlmForHighConfVision = Boolean(
    options.isImageAttachment &&
      options.visionAnalysis &&
      options.visionAnalysis.confidence >= 0.78 &&
      !options.visionAnalysis.routeToPaymentVerification
  );
  const MAX_TOOL_ROUNDS = skipLlmForHighConfVision ? 0 : 3;
  if (skipLlmForHighConfVision) {
    usedModel = `milo-v3-vision-fastpath:${options.visionAnalysis?.provider || "vision"}`;
  }

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const elapsed = Date.now() - startedAt;
    const remaining = totalBudgetMs - elapsed;
    const allowTools = round < MAX_TOOL_ROUNDS - 1;

    const stepRes = await callNimStep({
      messages: llmMessages,
      useTools: allowTools,
      remainingBudgetMs: remaining,
    });

    if (!stepRes.ok) {
      break;
    }

    usedModel = stepRes.model || usedModel;

    if (stepRes.toolCalls && stepRes.toolCalls.length > 0 && allowTools) {
      llmMessages.push({
        role: "assistant",
        content: stepRes.content || null,
        tool_calls: stepRes.toolCalls,
      });

      for (const tc of stepRes.toolCalls) {
        const args = parseToolArgs(tc.function?.arguments || "{}");
        const toolResult = await executeMiloToolCall(tc.function?.name || "", args, toolCtx);
        llmMessages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(toolResult),
        });
      }
      continue;
    }

    if (stepRes.content && stepRes.content.length > 0) {
      finalReply = sanitizeWhatsAppFormatting(stepRes.content, sanitizeOpts);
      break;
    }
  }

  // 4. Guardrail de integridad de precios sobre la respuesta final
  if (finalReply) {
    let allowedPrices = collectAllowedPrices(toolCtx, recentAssistantTexts);
    let badPrices = findUnverifiedPrices(finalReply, allowedPrices);
    if (badPrices.length > 0 && Date.now() - startedAt < totalBudgetMs - 2200) {
      let autoCatalogContext = "";
      if (toolCtx.observedPricesUsd.size === 0) {
        const autoLookup = await executeMiloToolCall(
          "buscar_en_catalogo",
          {
            consultas: [cleanMessage],
            ...(toolCtx.activeVehicle ? { vehiculo: formatVehicleLabel(toolCtx.activeVehicle) } : {}),
          },
          toolCtx
        );
        allowedPrices = collectAllowedPrices(toolCtx, recentAssistantTexts);
        badPrices = findUnverifiedPrices(finalReply, allowedPrices);
        autoCatalogContext = `\n[CATÁLOGO REAL VERIFICADO PARA ESTE TURNO]: ${JSON.stringify(autoLookup)}`;
      }

      if (badPrices.length > 0) {
        const productOnlyPrices = Array.from(allowedPrices)
          .filter((p) => {
            if (Math.abs(p - FREE_SHIPPING_THRESHOLD_USD) > 0.02) return true;
            return toolCtx.observedPricesUsd.has(p);
          })
          .sort((a, b) => a - b);

        const priceRuleInstruction =
          productOnlyPrices.length > 0
            ? `Reescribe tu respuesta al cliente usando ÚNICAMENTE los precios de productos y totales exactos devueltos por las herramientas (${productOnlyPrices
                .map((p) => `$${p.toFixed(2)}`)
                .join(", ")}). Nota: $${FREE_SHIPPING_THRESHOLD_USD.toFixed(
                2
              )} es únicamente el mínimo de domicilio gratis en Pedernales, NO el precio de un producto.`
            : `No tienes ningún precio de producto verificado todavía en herramientas; reescribe tu respuesta SIN poner ningún precio en dólares para productos (recuerda que $${FREE_SHIPPING_THRESHOLD_USD.toFixed(
                2
              )} es solo el mínimo de domicilio gratis, jamás el precio de un producto).`;

        const repairMessages: NimMessagePayload[] = [
          ...llmMessages,
          { role: "assistant", content: finalReply },
          {
            role: "user",
            content:
              `[CORRECCIÓN INTERNA DE PRECIOS] Detecté cifras en dólares no verificadas (${badPrices
                .map((p) => `$${p.toFixed(2)}`)
                .join(", ")}). ${priceRuleInstruction}${autoCatalogContext}\nNo menciones esta corrección interna.`,
          },
        ];
        const repaired = await callNimStep({
          messages: repairMessages,
          useTools: false,
          remainingBudgetMs: totalBudgetMs - (Date.now() - startedAt),
        });
        if (repaired.ok && repaired.content) {
          const candidate = sanitizeWhatsAppFormatting(repaired.content, sanitizeOpts);
          if (findUnverifiedPrices(candidate, allowedPrices).length === 0) {
            finalReply = candidate;
          }
        }
      }
    }
  }

  // 5. Fallback de emergencia o blindaje determinístico de pre-cierre mayorista (Reglas 1-3)
  if (bulkQuote) {
    const allowedBulkPrices = collectAllowedPrices(toolCtx, recentAssistantTexts);
    const hasInventedBulkDiscount = /\b\d{1,2}\s*%\s*(?:de\s+)?descuento\b/i.test(finalReply || "");
    const hasBadBulkPrices = finalReply ? findUnverifiedPrices(finalReply, allowedBulkPrices).length > 0 : true;
    const rawPush = (options.customerName || "").trim();
    const leakedRawHash =
      Boolean(rawPush) && !sanitizeCustomerName(rawPush) && Boolean(finalReply && finalReply.includes(rawPush));
    const missingExactSubtotal =
      !finalReply ||
      !finalReply.includes(bulkQuote.subtotalUsd.toFixed(2)) &&
        !finalReply.includes(bulkQuote.subtotalUsd.toFixed(2).replace(".", ","));

    if (
      !finalReply ||
      hasInventedBulkDiscount ||
      hasBadBulkPrices ||
      leakedRawHash ||
      missingExactSubtotal
    ) {
      finalReply = sanitizeWhatsAppFormatting(
        buildLiveBulkPreCloseReply({
          bulkQuote,
          customerName: toolCtx.customerName,
          city: toolCtx.city,
          hasRuc: Boolean(rucCedula),
          clientMentionedFilters,
          isFirstGreeting: effectiveHistory.length === 0,
        }),
        sanitizeOpts
      );
    }
  } else if (!finalReply) {
    usedFallback = true;
    usedModel = "milo-deterministic-fallback";
    finalReply = sanitizeWhatsAppFormatting(
      buildEmergencyOfflineFallback(
        cleanMessage,
        toolCtx,
        effectiveHistory.map((t) => t.content).join("\n")
      ),
      sanitizeOpts
    );
  }

  // 5B. Candado determinista Milo Humanizer V2 (426 SKUs, <=280c/burbuja, 0 repetición, gasolina vs diésel, foto vs comprobante)
  let baseHumanizerState = prevState.humanizerState ?? null;
  if (!baseHumanizerState && effectiveHistory.length > 0) {
    let replayed = createEmptyHumanizerState({
      ciudad_entrega: toolCtx.city ?? null,
      ctwa_clid: effectiveAttribution.ctwaClid ?? null,
      ad_id: effectiveAttribution.adId ?? null,
      ad_tag: effectiveAttribution.adTag ?? null,
      ad_headline: effectiveAttribution.adHeadline ?? null,
      ad_body: effectiveAttribution.adBody ?? null,
    });
    for (const hTurn of effectiveHistory) {
      if (hTurn.role === "user" && hTurn.content.trim()) {
        replayed = runMiloHumanizerTurn({
          sessionId,
          userText: hTurn.content,
          catalog: privatePricing as CatalogPricingRow[],
          prevState: replayed,
        }).state;
      }
    }
    baseHumanizerState = replayed;
  }
  const seededHumanizerState = createEmptyHumanizerState({
    ...(baseHumanizerState ?? {}),
    ciudad_entrega: baseHumanizerState?.ciudad_entrega ?? toolCtx.city ?? null,
    ctwa_clid: baseHumanizerState?.ctwa_clid ?? effectiveAttribution.ctwaClid ?? null,
    ad_id: baseHumanizerState?.ad_id ?? effectiveAttribution.adId ?? null,
    ad_tag: baseHumanizerState?.ad_tag ?? effectiveAttribution.adTag ?? null,
    ad_headline: baseHumanizerState?.ad_headline ?? effectiveAttribution.adHeadline ?? null,
    ad_body: baseHumanizerState?.ad_body ?? effectiveAttribution.adBody ?? null,
    turn_count: Math.max(baseHumanizerState?.turn_count ?? 0, Math.floor(effectiveHistory.length / 2)),
  });
  const humanizerTurn = runMiloHumanizerTurn({
    sessionId,
    userText: cleanMessage,
    catalog: privatePricing as CatalogPricingRow[],
    prevState: seededHumanizerState,
    referral: {
      adId: effectiveAttribution.adId,
      adTag: effectiveAttribution.adTag,
      ctwaClid: effectiveAttribution.ctwaClid,
      headline: effectiveAttribution.adHeadline,
      body: effectiveAttribution.adBody,
    },
    isImageAttachment: options.isImageAttachment,
    imageCaption: options.imageCaption,
    imageFilename: options.imageFilename,
    visionAnalysis: options.visionAnalysis ?? null,
    stockMap,
  });
  toolCtx.commercialState.humanizerState = humanizerTurn.state;
  if (!toolCtx.city && humanizerTurn.state.ciudad_entrega) {
    toolCtx.city = humanizerTurn.state.ciudad_entrega;
  }

  // 5C. Máquina de Cierre Autónomo V3 (`ORDER_DRAFT -> PAYMENT_PENDING -> RECEIPT_UPLOADED -> READY_FOR_DISPATCH_OR_PICKUP`)
  const checkoutQuotedTotal =
    humanizerTurn.quotedTotalUsd ??
    toolCtx.primaryRecommendedPriceUsd ??
    prevState.checkoutDraft?.totalUsd ??
    null;
  const checkoutQuotedItems =
    toolCtx.commercialState.cartItems.length > 0
      ? toolCtx.commercialState.cartItems.map((i) => ({
          sku: i.sku,
          name: i.name,
          qty: i.qty || 1,
          unitPriceIva: i.unitPriceIva,
        }))
      : humanizerTurn.skusUsed.length > 0 && checkoutQuotedTotal
      ? humanizerTurn.skusUsed.slice(0, 2).map((sku) => {
          const row = (privatePricing as CatalogPricingRow[]).find((r) => r.sku.toUpperCase() === sku.toUpperCase());
          return {
            sku,
            name: row?.name || sku,
            qty: 1,
            unitPriceIva: Number(checkoutQuotedTotal.toFixed(2)),
          };
        })
      : prevState.checkoutDraft?.items ?? [];
  const checkoutEval = advanceCheckoutStateMachine({
    userText: rawCleanMessage,
    draft: createEmptyCheckoutDraft(prevState.checkoutDraft),
    quotedTotalUsd: checkoutQuotedTotal,
    quotedItems: checkoutQuotedItems,
    customerCity: toolCtx.city ?? humanizerTurn.state.ciudad_entrega ?? null,
    customerName: toolCtx.customerName,
    isPedernalesLocal: isPedernalesLocalCity(toolCtx.city ?? humanizerTurn.state.ciudad_entrega ?? null),
    isBatteryOrder: Boolean(humanizerTurn.state.wants_battery),
  });
  toolCtx.commercialState.checkoutDraft = checkoutEval.nextDraft;

  if (checkoutEval.handled && checkoutEval.reply) {
    let checkoutReply = checkoutEval.reply;
    if (checkoutEval.shouldCreateOrUpdateOrder && !toolCtx.createdOrder) {
      const candidateItems =
        checkoutEval.nextDraft.items.length > 0
          ? checkoutEval.nextDraft.items
          : [
              {
                sku: humanizerTurn.skusUsed[0] || "PEDIDO-MILO-V3",
                name: formatVehicleLabel(toolCtx.activeVehicle) || "Pedido Milo V3",
                qty: 1,
                unitPriceIva: Number((checkoutEval.nextDraft.totalUsd ?? checkoutQuotedTotal ?? 0).toFixed(2)),
              },
            ];

      // Bypass directo a Neon/Postgres (sin caché RAM serverless) + liberación de reservas vencidas antes de confirmar PAYMENT_PENDING
      const freshDirect = await getLiveInventoryStockDirectForCheckout(candidateItems.map((i) => i.sku)).catch(() => null);
      const stockCheck = verifyCheckoutItemsAgainstFreshStock(
        candidateItems,
        freshDirect?.stockMap ?? null,
        SKU_EQUIVALENCE_FALLBACKS
      );

      if (stockCheck.unavailableSkus.length > 0 || stockCheck.substitutions.length > 0) {
        toolCtx.commercialState.checkoutDraft.state = "ORDER_DRAFT";
        if (stockCheck.substitutions.length > 0) {
          const sub = stockCheck.substitutions[0];
          const subRow = (privatePricing as CatalogPricingRow[]).find(
            (r) => r.sku.toUpperCase() === sub.resolvedSku.toUpperCase()
          );
          const subName = subRow?.name || sub.resolvedSku;
          checkoutReply =
            `⚠️ Acabo de verificar bodega en vivo y el código ${sub.requestedSku} se agotó hace un momento. ` +
            `Sí tenemos disponible de inmediato su equivalente directo: *${subName}* (${sub.resolvedSku}). ` +
            `¿Te confirmo tu pedido con esta alternativa para pasarte el resumen final?`;
        } else {
          checkoutReply =
            `⚠️ Acabo de verificar bodega en vivo y ${stockCheck.unavailableSkus.join(", ")} acaba de quedar agotado temporalmente. ` +
            `¿Deseas que te cotice la alternativa equivalente en stock inmediato?`;
        }
        toolCtx.intentTag = "producto_sin_stock";
      } else {
        const orderRec = await upsertStructuredOrderV3({
          sessionId,
          customerName: checkoutEval.nextDraft.sriLegalName ?? toolCtx.customerName,
          phone: toolCtx.customerPhone ?? (sessionId.startsWith("wa:") ? sessionId.slice(3).replace(/\D/g, "") : null),
          vehicle: toolCtx.activeVehicle,
          itemsJson: stockCheck.effectiveItems,
          totalUsd: Number((checkoutEval.nextDraft.totalUsd ?? checkoutQuotedTotal ?? 0).toFixed(2)),
          deliveryAddress: checkoutEval.orderDeliveryAddress,
          paymentMethod: checkoutEval.orderPaymentMethod,
          status: checkoutEval.readyForBankTransfer ? "awaiting_payment" : "pending_dispatch",
          paymentStatus: checkoutEval.readyForBankTransfer ? "awaiting_receipt" : "not_applicable",
          checkoutState: checkoutEval.nextDraft.state,
          fulfillmentMode: checkoutEval.nextDraft.fulfillmentMode,
          batteryTradeIn: checkoutEval.nextDraft.batteryTradeIn,
          sriIdType: checkoutEval.nextDraft.sriIdType,
          sriIdNumber: checkoutEval.nextDraft.sriIdNumber,
          sriLegalName: checkoutEval.nextDraft.sriLegalName,
          sriEmail: checkoutEval.nextDraft.sriEmail,
          shippingCity: checkoutEval.nextDraft.shippingCity ?? toolCtx.city,
          shippingReference: checkoutEval.nextDraft.shippingReference ?? checkoutEval.nextDraft.shippingAddress,
          pickupEtaSlot: checkoutEval.nextDraft.pickupEtaSlot,
          adId: effectiveAttribution.adId ?? null,
          adTag: effectiveAttribution.adTag ?? null,
          ctwaClid: effectiveAttribution.ctwaClid ?? null,
        });
        toolCtx.createdOrder = orderRec;
        toolCtx.commercialState.checkoutDraft.orderId = orderRec.id;
        toolCtx.commercialState.salesStage = "pedido_confirmado";
        toolCtx.intentTag = "pedido_confirmado";
        const pickupCode = orderRec.pickupCode || `LP-${String(orderRec.id).padStart(4, "0")}`;
        checkoutReply = checkoutReply
          .replace(/LP-PEND/g, pickupCode)
          .replace(/✅ Pedido (registrado|listo)/, `✅ *Pedido #${pickupCode}* $1`);

        // Si es retiro presencial en local Pedernales, disparar alerta inmediata a mostrador (Plantilla WABA + TG + /mostrador)
        if (checkoutEval.readyForLocalPickupOrCod && shouldPersist) {
          const itemSum = stockCheck.effectiveItems
            .map((i) => `${i.qty || 1}x ${i.name} (${i.sku})`)
            .join(" + ");
          await flagCustomerHumanEscalation({
            phoneOrSession: sessionId,
            reason: `RESERVA RETIRO EN LOCAL ${pickupCode} — Vía al Carmen Pedernales`,
            summary: `${itemSum} — $${orderRec.totalUsd.toFixed(2)} c/IVA · Código ${pickupCode}`,
            urgency: "alta",
            customerName: orderRec.customerName ?? toolCtx.customerName,
            customerPhone: orderRec.phone ?? toolCtx.customerPhone,
            city: "Pedernales",
            adTag: effectiveAttribution.adTag ?? null,
            adId: effectiveAttribution.adId ?? null,
            quotedTotalUsd: orderRec.totalUsd,
            vehicleLabel: formatVehicleLabel(toolCtx.activeVehicle) || null,
            quotedSummary: `${itemSum} = $${orderRec.totalUsd.toFixed(2)} c/IVA · ${pickupCode}`,
            confirmedByClient: `Retiro en local Pedernales · Código ${pickupCode} · ${itemSum}`,
            missingFieldsAsked: "Pago y factura SRI en caja al retirar",
            actionNeeded: `Separar ${itemSum} en mostrador bajo código ${pickupCode} y recibir al cliente.`,
            howToHandle: `1) Abrir WhatsApp 1-toque al cliente.\n2) Tener listo el pedido ${pickupCode} en mostrador Vía al Carmen.`,
            suggestedReply: `Hola, tu reserva ${pickupCode} ya está separada en mostrador de LíderPro Vía al Carmen. ¡Te esperamos!`,
            modalidadEntrega: "RETIRO_EN_LOCAL_CONFIRMADO",
            comprobanteRecibido: false,
            sendLiveAlerts: true,
            pickupCode,
          }).catch((err) => {
            console.error("[HermesEngine] pickup_counter_alert_error", err instanceof Error ? err.message : String(err));
          });
          toolCtx.escalatedToHuman = true;
        }
      }
    }
    finalReply = checkoutReply;
    usedModel = "milo-v3-checkout-machine";
  }

  // Si la respuesta LLM falla, excede límite, reinicia sesión, confunde amperaje/Pedernales o tiene tono robótico/fuga,
  // aplicamos la respuesta determinista verificada de humanizerTurn.
  const humanizerIsGeneric =
    humanizerTurn.intentTag === "saludo_organico" || humanizerTurn.intentTag === "continuacion_contextual";
  const llmBareGreetingReset =
    effectiveHistory.length > 0 &&
    finalReply.length < 70 &&
    /^[¡!]?\s*hola\b/i.test(finalReply) &&
    !/\$|\bruc\b|comprobante|pedido|retir|bater|aceite/i.test(finalReply);
  const llmPedernalesNationalBug =
    Boolean(humanizerTurn.state.ciudad_entrega && humanizerTurn.state.ciudad_entrega.toLowerCase() === "pedernales") &&
    (/\b48\s*h/i.test(finalReply) || /30\s+a\s+45\s+min/i.test(finalReply));
  const llmGroup24DowngradeBug =
    Boolean(
      humanizerTurn.state.wants_battery &&
      ((humanizerTurn.state.battery_amp_requested ?? 0) >= 64 ||
        /\b(bt[-\s]?50|d[-\s]?max|dimax|dmx|hilux|frontier|l200|ranger)\b/i.test(humanizerTurn.state.vehiculo_modelo || ""))
    ) && /\b55\s*ah\b|\$112\.33|\$89\.74/i.test(finalReply);
  const llmBatteryCategoryCrossBug =
    Boolean(humanizerTurn.state.wants_battery) &&
    !/\b(aceite|lubricante|combo\s+mannol|cera|simoniz)\b/i.test(cleanMessage) &&
    /\b(5w-?30|10w-?40|15w-?40|20w-?50|aceite\s+mannol|simoniz|cera\s+l[ií]quida)\b/i.test(finalReply);
  const llmDoubleBatteryDiscountBug = hasRoboticOrLeakedTone(finalReply);
  const llmBrokenLiterArithmeticBug = hasBrokenLiterArithmetic(finalReply);
  const llmHighAmpUnderSpecBug =
    Boolean(
      humanizerTurn.state.wants_battery &&
      ((humanizerTurn.state.battery_amp_requested ?? 0) >= 100 ||
        humanizerTurn.state.battery_group_code === "G31_SHD" ||
        humanizerTurn.state.battery_group_code === "N100")
    ) && !/\b(?:104|105|31\s*shd|n100)\b/i.test(finalReply);
  const llmStuckHighAmpBug =
    Boolean(
      humanizerTurn.state.wants_battery &&
      humanizerTurn.state.battery_group_code !== "G31_SHD" &&
      humanizerTurn.state.battery_group_code !== "N100" &&
      ((humanizerTurn.state.battery_amp_requested !== null &&
        humanizerTurn.state.battery_amp_requested !== undefined &&
        humanizerTurn.state.battery_amp_requested < 100) ||
        Boolean(humanizerTurn.state.battery_group_code))
    ) && /\b(?:31\s*shd|105\s*ah|104\s*ah|n100)\b/i.test(finalReply);
  const llmBatteryCodeResetBug =
    Boolean(humanizerTurn.state.battery_group_code) &&
    /para\s+qu[eé]\s+modelo\s+y\s+a[ñn]o\s+la\s+buscas/i.test(finalReply);
  const llmFakeTrackingOrTruncatedBug =
    (!toolCtx.createdOrder &&
      /\b(?:acabo\s+de\s+generar\s+(?:tu|la|su)\s+gu[ií]a|gu[ií]a\s+(?:ya\s+)?generada|(?:tu\s+)?pedido\s+(?:ya\s+)?(?:fue\s+|est[aá]\s+)?despachado|ya\s+sali[oó]\s+(?:tu\s+)?(?:pedido|env[ií]o))\b/i.test(
        finalReply
      )) ||
    finalReply.trim().length < 25 ||
    (humanizerTurn.state.turn_count >= 2 && /^[¡!]?\s*(?:hola[,!.\s]+bienvenid|bienvenid[oa]\s+a\s+l[ií]der)/i.test(finalReply));
  const llmSingleGallonOrTdiMismatch =
    humanizerTurn.intentTag === "cotizacion_directa" &&
    (/\b(?:solo\s+)?(?:un\s+|1\s+|el\s+)?gal[oó]n\b|\bgarrafa\b|\btdi\b|\bno\s+quiero\s+el/i.test(cleanMessage) ||
      /\bgal[oó]n\s*\(\s*1\s*l/i.test(finalReply));
  const llmViolatesHumanizer =
    !checkoutEval.handled && (
    (!humanizerIsGeneric && Boolean(options.isImageAttachment)) ||
    Boolean(humanizerTurn.urgentLocalPedernales) ||
    !finalReply ||
    llmFakeTrackingOrTruncatedBug ||
    llmBrokenLiterArithmeticBug ||
    llmHighAmpUnderSpecBug ||
    llmStuckHighAmpBug ||
    llmBatteryCodeResetBug ||
    llmSingleGallonOrTdiMismatch ||
    llmBareGreetingReset ||
    llmPedernalesNationalBug ||
    llmGroup24DowngradeBug ||
    llmBatteryCategoryCrossBug ||
    llmDoubleBatteryDiscountBug ||
    (!humanizerIsGeneric && (finalReply.length > 360 || hasRoboticOrLeakedTone(finalReply))) ||
    humanizerTurn.intentTag.startsWith("ad_hook_") ||
    [
      "foto_producto_referencia",
      "low_clarity_guided_retry",
      "producto_sin_stock",
      "bateria_moto_escalar_mostrador",
      "cotizacion_sku_exacto_web",
      "info_confianza_local_sri",
      "objecion_garantia_lote_bateria",
      "marca_no_manejada_alternativa",
      "cierre_cortes_post_gracias",
      "rechazo_suave_cierre",
      "bateria_ciudad_sin_vehiculo",
      "cotizacion_refrigerante",
      "consulta_precio_base_primero",
      "sin_stock_viscosidad",
      "cotizacion_mixed_order",
      "cotizacion_atf_cvt",
      "cotizacion_moto_4t",
      "cotizacion_bateria_emergencia",
      "cotizacion_dual_aceite_bateria",
      "cierre_confirmacion_pago_ruc",
      "instalacion_express_pedernales",
    ].includes(humanizerTurn.intentTag) ||
    (humanizerTurn.intentTag === "cotizacion_bateria" &&
      ((humanizerTurn.state.battery_qty ?? 1) >= 2 ||
        humanizerTurn.state.battery_trade_in !== null ||
        /\b(amper(?:i?[ao]s?|aje)|\$?\s*35)\b/i.test(cleanMessage) ||
        !/\$\d/.test(finalReply) ||
        /lo\s+confirmo\s+en\s+el\s+cat[aá]logo|aceite|mannol/i.test(finalReply))) ||
    ((humanizerTurn.state.tipo_motor_combustible === "gasolina" ||
      humanizerTurn.state.tipo_motor_combustible === "hibrido" ||
      humanizerTurn.state.tipo_motor_combustible === "moto_4t") &&
      /\b15w[\s-]?40\b/i.test(finalReply)));

  let replyBubbles: string[];
  if (llmViolatesHumanizer) {
    replyBubbles = humanizerTurn.bubbles.slice(0, 1);
    finalReply = replyBubbles.join("\n\n");
    if (humanizerTurn.skusUsed.length > 0) {
      for (const sku of humanizerTurn.skusUsed) toolCtx.matchedSkus.add(sku);
    }
    if (humanizerTurn.quotedTotalUsd !== null && toolCtx.primaryRecommendedPriceUsd === null) {
      toolCtx.primaryRecommendedPriceUsd = humanizerTurn.quotedTotalUsd;
    }
  } else {
    replyBubbles = enforceMicroBubbles(finalReply, 1);
    finalReply = replyBubbles.join("\n\n");
  }

  // Calcular total de referencia para telemetría / QA (incluyendo +$5 oculto si modo nacional >= $35)
  const cartItems = toolCtx.commercialState.cartItems || [];
  const baseCartTotalUsd =
    cartItems.length > 0
      ? sumExactPricesIva(cartItems.flatMap((i) => Array(Math.max(1, i.qty || 1)).fill(i.unitPriceIva)))
      : null;
  const cartHasBat = cartItems.some((i) => i.isBattery);
  const cartTotalUsd =
    baseCartTotalUsd !== null
      ? applyNationalFreeShippingPricing(
          baseCartTotalUsd,
          Boolean(toolCtx.shippingMode?.applyHiddenMarkup),
          cartHasBat
        ).clientQuotedTotalUsd
      : null;
  const quotedTotalUsd =
    toolCtx.createdOrder?.totalUsd ??
    cartTotalUsd ??
    toolCtx.primaryRecommendedPriceUsd ??
    null;

  const matchedSkusArr = Array.from(toolCtx.matchedSkus);

  const selectedSkusLabel = formatSelectedItemsSummary(cartItems, toolCtx.primaryQuotedItems, matchedSkusArr);

  // 6. Compuerta Anti-Escalamiento Prematuro (`escalationGuard.ts`) + Disparador determinístico verificado
  const effectiveTurnCount = Math.max(humanizerTurn.state.turn_count, Math.floor(effectiveHistory.length / 2) + 1);
  const isPedLocalForGuard =
    Boolean(toolCtx.city && toolCtx.city.toLowerCase() === "pedernales") ||
    Boolean(humanizerTurn.state.ciudad_entrega && humanizerTurn.state.ciudad_entrega.toLowerCase() === "pedernales");
  const isNationalForGuard = toolCtx.shippingMode?.mode === "national_outside_pedernales" && !isPedLocalForGuard;
  const unmappedVehDetected = Boolean(toolCtx.activeVehicle?.unmappedLabel && !toolCtx.activeVehicle?.make);
  const guardVerdict = evaluateEscalationPolicy({
    turnCount: effectiveTurnCount,
    userText: rawCleanMessage,
    isPedernalesLocal: isPedLocalForGuard,
    isNationalLead: isNationalForGuard,
    hasQualifiedVehicle: Boolean(toolCtx.activeVehicle?.make || humanizerTurn.state.vehiculo_modelo),
    quotedTotalUsd,
    matchedSkusCount: matchedSkusArr.length,
    paymentReceiptReceived: Boolean(prevState.escalationContext?.comprobanteRecibido),
    visionCategory: options.visionAnalysis?.category ?? null,
    unmappedVehicleDetected: unmappedVehDetected,
    unmappedDiagnosticAttempts: Number(toolCtx.commercialState.unmappedDiagnosticAttempts || 0),
    hasConfirmedOrder: Boolean(toolCtx.createdOrder),
    isMotoBatteryCounterCheck: humanizerTurn.intentTag === "bateria_moto_escalar_mostrador",
  });
  toolCtx.commercialState.unmappedDiagnosticAttempts = guardVerdict.nextUnmappedDiagnosticAttempts;
  if (guardVerdict.preOrderType) {
    toolCtx.commercialState.preOrderType = guardVerdict.preOrderType;
  }

  if (!toolCtx.escalatedToHuman && guardVerdict.allowEscalation) {
    const detEsc =
      humanizerTurn.intentTag === "bateria_moto_escalar_mostrador"
        ? {
            reason:
              humanizerTurn.escalationPacket?.motivo ||
              "BATERÍA DE MOTO: Confirmar medida exacta de caja/código en mostrador (0 SKUs moto en catálogo)",
            urgency: "alta" as EscalationUrgency,
            shortClientLabel: "la medida exacta de batería para tu moto",
            confirmedByClient: `Moto: ${humanizerTurn.state.vehiculo_modelo || "Por confirmar"} · Consulta batería de moto`,
            missingFieldsAsked: "Medida o código de la batería actual (ej. YTX7A / 12N7)",
            missingFieldKeys: ["codigo_bateria_moto"],
            actionNeeded: "Verificar en mostrador si existe batería de moto compatible y responder directo al cliente.",
            howToHandle: "1) Abrir wa.me del cliente.\n2) Pedir foto/código de su batería de moto y confirmar stock en mostrador.",
            suggestedReply:
              "Hola, te escribimos desde Mostrador LíderPro Pedernales. ¿Nos envías foto o medida de la batería de tu moto para confirmarte disponibilidad exacta?",
            modalidadEntrega: "RETIRO_EN_LOCAL" as import("@/lib/miloB2bCloser").DeliveryModality,
            comprobanteRecibido: false,
            paymentStatus: "PAGO_LOCAL_POR_CONFIRMAR" as import("@/lib/miloB2bCloser").EscalationPaymentStatusBadge,
            paymentStatusLabel: "MOTORIZADA / MOSTRADOR — VERIFICAR STOCK MOTO",
          }
        : evaluateDeterministicEscalationSignal({
      cleanMessage: rawCleanMessage,
      city: toolCtx.city,
      customerType: toolCtx.customerType,
      activeVehicle: toolCtx.activeVehicle,
      quotedTotalUsd,
      cartItemsCount: cartItems.length,
      selectedSkusLabel,
      matchedSkusCount: matchedSkusArr.length,
      customerName: toolCtx.customerName,
      bulkQuote,
      clientMentionedFilters,
      rucCedula,
      comprobanteRecibido: Boolean(prevState.escalationContext?.comprobanteRecibido),
      modalidadEntrega: prevState.escalationContext?.modalidadEntrega ?? null,
      urgentLocalPedernales: Boolean(humanizerTurn.urgentLocalPedernales),
    });
    if (detEsc) {
      const quotedSummary = bulkQuote
        ? `${bulkQuote.compactLabel} (${bulkQuote.arithmeticBreakdown})`
        : cartItems.length > 0
        ? `${cartItems.map((i) => `${i.qty}x ${i.name} ($${i.unitPriceIva.toFixed(2)})`).join(" + ")} [${selectedSkusLabel}] = $${(cartTotalUsd ?? 0).toFixed(2)}`
        : quotedTotalUsd !== null
        ? `${selectedSkusLabel || "cotización"} = $${quotedTotalUsd.toFixed(2)} c/IVA`
        : normalizeBulkOrderText(cleanMessage).slice(0, 140);

      toolCtx.commercialState.escalationContext = {
        confirmedLines: bulkQuote?.lines ?? [],
        confirmedSummary: bulkQuote?.compactLabel || quotedSummary,
        confirmedBaseSubtotalUsd: bulkQuote?.baseSubtotalUsd ?? baseCartTotalUsd ?? null,
        confirmedHiddenMarkupUsd: bulkQuote?.hiddenShippingMarkupUsd ?? 0,
        confirmedSubtotalUsd: bulkQuote?.subtotalUsd ?? quotedTotalUsd,
        pricingMode: toolCtx.shippingMode?.mode ?? "pedernales_local",
        adTag: effectiveAttribution.adTag ?? null,
        adId: effectiveAttribution.adId ?? null,
        clientMentionedFilters,
        askedMissingFields: detEsc.missingFieldKeys,
        collectedFields: {
          ...(toolCtx.city ? { ciudad: toolCtx.city } : {}),
          ...(toolCtx.customerName ? { nombre: toolCtx.customerName } : {}),
          ...(rucCedula ? { ruc: rucCedula } : {}),
          modalidad: detEsc.modalidadEntrega,
        },
        modalidadEntrega: detEsc.modalidadEntrega,
        comprobanteRecibido: detEsc.comprobanteRecibido,
        paymentStatus: detEsc.paymentStatus,
        lastSuggestedReply: detEsc.suggestedReply,
        postEscalationReplyCount: 0,
        lastRefreshedAt: new Date().toISOString(),
      };

      const escTranscript = [
        ...dbHistory.slice(-5).map((m) => ({
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
          intentTag: m.intentTag,
        })),
        { role: "user" as const, content: cleanMessage, createdAt: new Date().toISOString(), intentTag: null },
        { role: "assistant" as const, content: finalReply, createdAt: new Date().toISOString(), intentTag: "escalamiento_humano" },
      ].slice(-6);

      const esc = await flagCustomerHumanEscalation({
        phoneOrSession: sessionId,
        reason: detEsc.reason,
        summary: bulkQuote ? bulkQuote.compactLabel : normalizeBulkOrderText(cleanMessage).slice(0, 300),
        urgency: detEsc.urgency,
        customerName: toolCtx.customerName,
        customerPhone: toolCtx.customerPhone,
        city: toolCtx.city,
        adTag: effectiveAttribution.adTag ?? null,
        adId: effectiveAttribution.adId ?? null,
        quotedTotalUsd,
        vehicleLabel: formatVehicleLabel(toolCtx.activeVehicle) || null,
        quotedSummary,
        confirmedByClient: detEsc.confirmedByClient,
        missingFieldsAsked: detEsc.missingFieldsAsked,
        actionNeeded: detEsc.actionNeeded,
        howToHandle: detEsc.howToHandle,
        suggestedReply: detEsc.suggestedReply,
        paymentStatusLabel: detEsc.paymentStatusLabel,
        modalidadEntrega: detEsc.modalidadEntrega,
        comprobanteRecibido: detEsc.comprobanteRecibido,
        recentMessages: escTranscript,
        sendLiveAlerts: shouldPersist,
      });
      toolCtx.escalatedToHuman = true;
      toolCtx.escalationAlertPreview = esc.alertPreviewMasked;
      toolCtx.intentTag = "escalamiento_humano";
      if (!/\basesor\b/i.test(finalReply) && !humanizerTurn.urgentLocalPedernales) {
        finalReply = `${finalReply}\n\nYa pasé tu detalle exacto a nuestro asesor para confirmarte ${detEsc.shortClientLabel} cuanto antes.`;
      }
    }
  }
  const hasPriceOrDeliveryObjection =
    /\b(caro|costoso|descuento|rebaja|luego|despu[eé]s|otro\s+d[ií]a|pensarlo|flete|cu[aá]nto\s+(?:cuesta|vale)\s+el\s+env[ií]o)\b/i.test(
      cleanMessage
    );
  const nextFunnelStage: FunnelStage = toolCtx.createdOrder
    ? "pedido_confirmado"
    : hasPriceOrDeliveryObjection
    ? "objecion"
    : matchedSkusArr.length > 0 || quotedTotalUsd !== null
    ? "producto_cotizado"
    : persistedCustomer?.funnelStage || "chat_iniciado";

  // Compuerta final inmutable #165-B (Cero guía falsa sin orden/pago, cero truncamiento < 25 chars en cierre, cero reset saludo turno >= 2)
  const isPedLocalFinal =
    Boolean(toolCtx.city && toolCtx.city.toLowerCase() === "pedernales") ||
    Boolean(humanizerTurn.state.ciudad_entrega && humanizerTurn.state.ciudad_entrega.toLowerCase() === "pedernales");
  const validatedOut = validateAndRepairClosingReply({
    reply: enforceSingleTrailingQuestion(finalReply),
    userMessage: cleanMessage,
    funnelStage: nextFunnelStage,
    salesStage: toolCtx.commercialState.salesStage,
    turnCount: Math.max(humanizerTurn.state.turn_count, effectiveHistory.length + 1),
    orderCreated: Boolean(toolCtx.createdOrder),
    orderStatus: toolCtx.createdOrder?.status ?? null,
    comprobanteRecibido: Boolean(prevState.escalationContext?.comprobanteRecibido),
    escalatedToHuman: Boolean(toolCtx.escalatedToHuman || persistedCustomer?.needsHuman),
    isPedernalesLocal: isPedLocalFinal,
    quotedTotalUsd,
    itemSummary: selectedSkusLabel || formatVehicleLabel(toolCtx.activeVehicle) || null,
  });
  if (validatedOut.reasons.includes("blocked_fake_tracking_or_dispatch") && !toolCtx.createdOrder && shouldPersist) {
    // Caso Luis Sábando: si el modelo intentó alucinar guía/despacho sin orden verificada, crear pre-orden PENDING_COUNTER y escalar
    const preOrder = await upsertStructuredOrderV3({
      sessionId,
      customerName: toolCtx.customerName,
      phone: toolCtx.customerPhone ?? (sessionId.startsWith("wa:") ? sessionId.slice(3).replace(/\D/g, "") : null),
      vehicle: toolCtx.activeVehicle,
      itemsJson:
        cartItems.length > 0
          ? cartItems.map((i) => ({ sku: i.sku, name: i.name, qty: i.qty || 1, unitPriceIva: i.unitPriceIva }))
          : [
              {
                sku: matchedSkusArr[0] || "PRE-ORDEN-MILO",
                name: selectedSkusLabel || formatVehicleLabel(toolCtx.activeVehicle) || "Pre-orden pendiente mostrador",
                qty: 1,
                unitPriceIva: Number((quotedTotalUsd ?? 0).toFixed(2)),
              },
            ],
      totalUsd: Number((quotedTotalUsd ?? 0).toFixed(2)),
      deliveryAddress: toolCtx.city ? `Envío/Coordinación ${toolCtx.city} (PENDING_COUNTER)` : "PENDING_COUNTER",
      paymentMethod: "Pendiente verificación mostrador/caja",
      status: "awaiting_payment",
      paymentStatus: "awaiting_receipt",
      checkoutState: "ORDER_DRAFT",
      fulfillmentMode: isPedLocalFinal ? "PICKUP_WITHOUT_TRADE_IN" : "NATIONAL_SHIPPING",
      shippingCity: toolCtx.city,
      adId: effectiveAttribution.adId ?? null,
      adTag: effectiveAttribution.adTag ?? null,
      ctwaClid: effectiveAttribution.ctwaClid ?? null,
    }).catch(() => null);
    if (preOrder) {
      toolCtx.createdOrder = preOrder;
      await flagCustomerHumanEscalation({
        phoneOrSession: sessionId,
        reason: `PRE-ORDEN PENDING_COUNTER (${preOrder.pickupCode || `LP-${String(preOrder.id).padStart(4, "0")}`}) — Cierre/envío requiere verificación real`,
        summary: `Pre-orden #${preOrder.id} ($${preOrder.totalUsd.toFixed(2)} c/IVA) · ${toolCtx.city || "Ciudad por confirmar"}`,
        urgency: "alta",
        customerName: toolCtx.customerName,
        customerPhone: toolCtx.customerPhone,
        city: toolCtx.city,
        quotedTotalUsd: preOrder.totalUsd,
        vehicleLabel: formatVehicleLabel(toolCtx.activeVehicle) || null,
        quotedSummary: selectedSkusLabel || "Pre-orden pendiente",
        sendLiveAlerts: true,
        pickupCode: preOrder.pickupCode || `LP-${String(preOrder.id).padStart(4, "0")}`,
      }).catch(() => {});
      toolCtx.escalatedToHuman = true;
    }
  }
  replyBubbles = enforceMicroBubbles(validatedOut.reply, 1);
  finalReply = replyBubbles.join("\n\n");

  // Actualizar estado persistente del cliente en Postgres
  toolCtx.commercialState.updatedAt = new Date().toISOString();
  if (shouldPersist) {
    await upsertCustomer({
      phoneOrSession: sessionId,
      name: toolCtx.customerName,
      activeVehicle: toolCtx.activeVehicle,
      city: toolCtx.city,
      customerType: toolCtx.customerType,
      commercialState: toolCtx.commercialState,
      adId: effectiveAttribution.adId ?? null,
      adTag: effectiveAttribution.adTag ?? null,
      ctwaClid: effectiveAttribution.ctwaClid ?? null,
      adHeadline: effectiveAttribution.adHeadline ?? null,
      funnelStage: nextFunnelStage,
    });
  }

  const latencyMs = Date.now() - startedAt;

  let savedMessageId: number | null = null;
  if (shouldPersist) {
    const savedMsg = await insertMessage({
      sessionId,
      channel,
      role: "assistant",
      content: finalReply,
      skusUsed: matchedSkusArr,
      quotedTotalUsd,
      latencyMs,
      intentTag: toolCtx.intentTag,
      adId: effectiveAttribution.adId ?? null,
      adTag: effectiveAttribution.adTag ?? null,
      ctwaClid: effectiveAttribution.ctwaClid ?? null,
    });
    savedMessageId = savedMsg.id;

    const isFirstTurn = effectiveHistory.length === 0;
    if (isFirstTurn || nextFunnelStage !== "chat_iniciado") {
      await recordConversionEvent({
        sessionId,
        eventName: nextFunnelStage,
        adId: effectiveAttribution.adId ?? null,
        adTag: effectiveAttribution.adTag ?? null,
        ctwaClid: effectiveAttribution.ctwaClid ?? null,
        valueUsd: quotedTotalUsd,
        skusUsed: matchedSkusArr,
      });
    }
  }

  // Señal estricta de intención real de pago / pedido confirmado para CAPI (jamás por un saludo o precio frío)
  const explicitClosingIntent =
    Boolean(toolCtx.createdOrder) ||
    (quotedTotalUsd !== null &&
      quotedTotalUsd > 0 &&
      /(confirm|cerramos|env[ií]amelo|env[ií]eme|m[aá]ndamelo|paso\s+a\s+retirar|voy\s+al\s+local|retiro\s+en|transferencia|dep[oó]sito|cuenta\s+para\s+pagar|c[oó]mo\s+pago|dame\s+la\s+cuenta|separamelo|sep[aá]ramelo|lo\s+llevo|s[ií]\s+lo\s+quiero)/i.test(
        cleanMessage
      ));

  return {
    reply: finalReply,
    bubbles: replyBubbles,
    model: usedModel,
    usedFallback,
    latencyMs,
    matchedSkus: matchedSkusArr,
    catalogSize: CATALOG_SIZE,
    sessionId,
    messageId: savedMessageId,
    activeVehicle: toolCtx.activeVehicle,
    city: toolCtx.city,
    customerType: toolCtx.customerType,
    quotedTotalUsd,
    intentTag: toolCtx.intentTag,
    dbStorageMode: storageMode,
    orderCreated: Boolean(toolCtx.createdOrder),
    order: toolCtx.createdOrder,
    escalatedToHuman: toolCtx.escalatedToHuman,
    escalationAlertPreview: toolCtx.escalationAlertPreview ?? null,
    cartTotalUsd,
    qualifiedLeadReady: explicitClosingIntent,
    paymentClosingIntentReady: explicitClosingIntent,
    turnCount: effectiveTurnCount,
    preOrderType: toolCtx.commercialState.preOrderType ?? null,
  };
}
