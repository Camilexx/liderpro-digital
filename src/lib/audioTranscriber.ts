import { VEHICLE_DATABASE } from "@/data/vehicles";
import { META_CONFIG } from "@/data/metaConfig";
import privatePricing from "@/data/privatePricing.server.json";
import { normalizeVoiceAsrArtifacts } from "@/lib/miloHumanizerV2";
import {
  analyzeAutomotiveImageWithVision,
  type AutomotiveVisionAnalysis,
  type VisionCatalogRow,
} from "@/lib/miloVisionEngine";

export const AUDIO_FALLBACK_REPLY_ES =
  "No logré escuchar bien tu nota de voz. ¿Me escribes en una línea qué producto o vehículo necesitas y te cotizo enseguida?";

export const WHISPER_AUTOMOTIVE_PROMPT_EC =
  "LíderPro Pedernales Ecuador: aceites MANNOL, Mobil, Valvoline, 5W-30, 5W-40, 10W-30, 10W-40, 15W-40, 20W-50, 80W-90, ATF, galón, litro, caneca 20L, filtro Advance, Batería Ecuador, Bosch S4, amperios, Chevrolet D-Max, Sail, Aveo, Toyota Hilux, Great Wall Poer, Wingle 7, Haval, Pedernales, Manta, Quito, Guayaquil, Ambato, Cuenca.";

export interface AudioTranscriptionResult {
  ok: boolean;
  text?: string;
  provider?: "groq" | "openai" | "nvidia";
  reason?: string;
  rejectedRaw?: string;
}

export interface ProductPhotoAnalysisResult {
  ok: boolean;
  summary?: string;
  looksLikeReceipt?: boolean;
  provider?: string;
  reason?: string;
  visionAnalysis?: AutomotiveVisionAnalysis;
}

const WHISPER_HALLUCINATION_RX =
  /\b(subt[ií]tulos\s+realizados|amara\.org|gracias\s+por\s+ver|suscr[ií]b(?:ete|anse)|dale\s+like|music|aplausos|thanks\s+for\s+watching|please\s+subscribe|mbc\s+news)\b/i;

const FOREIGN_ASR_STOPWORDS = new Set([
  "eru", "hun", "og", "seg", "fild", "fiad", "það", "þeir", "ekki", "var", "með", "til", "fyrir",
  "the", "and", "with", "that", "this", "from", "have", "they", "would", "there", "their", "about",
  "ich", "und", "nicht", "das", "ist", "eine", "haben", "wird",
  "vous", "avec", "pour", "dans", "mais", "sont", "cette", "nous",
]);

const SPANISH_OR_AUTO_SIGNAL_RX =
  /\b(hola|buenas?|buenos?|amigo|estimado|precio|cuanto|cuesta|vale|tienen|tienes|necesito|quiero|busco|bateria|baterias|aceite|lubricante|filtro|filtros|mannol|mobil|valvoline|bosch|ecuador|galon|litro|litros|caneca|combo|kit|carro|vehiculo|camioneta|moto|motor|diesel|gasolina|pedernales|quito|guayaquil|cuenca|ambato|manta|santo|domingo|portoviejo|esmeraldas|dmax|d-max|hilux|sail|aveo|spark|bt50|bt-50|amarok|montero|poer|hino|amperios?|placas?|para|por|favor|gracias|envio|local|direccion|factura|ruc|cedula|transferencia|comprobante|si|no|que|del|las|los|una|uno|con|sin|5w-?30|5w-?40|10w-?30|10w-?40|15w-?40|20w-?50|75w-?90|80w-?90|1540|1040|530|540|2050)\b/i;

/**
 * Guardia anti-alucinación ASR en español (`es`) para notas de voz WhatsApp:
 * - Rechaza alucinaciones típicas de Whisper en silencios/ruido (ej. `wa:****1840`: "Eru hun fiad og fild seg.",
 *   subtítulos de YouTube, scripts no latinos o ruido de baja entropía).
 */
export function validateSpanishAsrTranscript(rawText: string): {
  valid: boolean;
  reason: string | null;
} {
  const clean = String(rawText || "").trim();
  if (clean.length < 2) {
    return { valid: false, reason: "empty_or_too_short" };
  }
  if (WHISPER_HALLUCINATION_RX.test(clean)) {
    return { valid: false, reason: "whisper_boilerplate_hallucination" };
  }
  // Rechazar scripts no latinos (cirílico, árabe, CJK, griego, etc.)
  if (/[\u0400-\u04FF\u0600-\u06FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF\u0370-\u03FF]/.test(clean)) {
    return { valid: false, reason: "non_latin_script_detected" };
  }
  // Caracteres nórdicos/islandeses exclusivos fuera del español
  if (/[þðæøåßłżźčšž]/i.test(clean)) {
    return { valid: false, reason: "non_spanish_diacritics_detected" };
  }

  const ascii = clean
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  const tokens = ascii.split(/[^a-z0-9-]+/).filter(Boolean);
  if (tokens.length === 0) {
    return { valid: false, reason: "no_alphanumeric_tokens" };
  }

  // Repetición extrema (Whisper looping "a a a a a a" o "gracias gracias gracias gracias")
  if (tokens.length >= 6) {
    const uniqueRatio = new Set(tokens).size / tokens.length;
    if (uniqueRatio < 0.28) {
      return { valid: false, reason: "low_entropy_repetition" };
    }
  }

  const foreignHits = tokens.filter((t) => FOREIGN_ASR_STOPWORDS.has(t)).length;
  const hasSpanishOrAutoSignal = SPANISH_OR_AUTO_SIGNAL_RX.test(ascii);

  // Caso real `wa:****1840`: "Eru hun fiad og fild seg." -> múltiples stopwords nórdicas/extranjeras + 0 señal ES/auto
  if (foreignHits >= 2 && !hasSpanishOrAutoSignal) {
    return { valid: false, reason: "non_spanish_language_detected" };
  }
  if (tokens.length >= 4 && !hasSpanishOrAutoSignal && foreignHits >= 1) {
    return { valid: false, reason: "likely_foreign_hallucination" };
  }

  return { valid: true, reason: null };
}

export function isAudioTranscriptionConfigured(): boolean {
  return Boolean(
    (process.env.GROQ_API_KEY || "").trim() ||
      (process.env.OPENAI_API_KEY || "").trim() ||
      (process.env.NVIDIA_WHISPER_API_KEY || "").trim()
  );
}

export async function downloadMetaWhatsAppMedia(
  mediaId: string,
  waToken: string
): Promise<{ ok: boolean; buffer?: Buffer; mimeType?: string; reason?: string }> {
  const cleanId = (mediaId || "").trim();
  const cleanToken = (waToken || "").trim();
  if (!cleanId || !cleanToken) {
    return { ok: false, reason: "missing_media_id_or_token" };
  }

  try {
    const metaResp = await fetch(`https://graph.facebook.com/${META_CONFIG.graphVersion}/${cleanId}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: AbortSignal.timeout(4500),
    });
    if (!metaResp.ok) {
      return { ok: false, reason: `meta_media_lookup_http_${metaResp.status}` };
    }
    const metaJson = (await metaResp.json()) as { url?: string; mime_type?: string };
    if (!metaJson.url) {
      return { ok: false, reason: "meta_media_missing_url" };
    }

    const binResp = await fetch(metaJson.url, {
      method: "GET",
      headers: { Authorization: `Bearer ${cleanToken}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!binResp.ok) {
      return { ok: false, reason: `meta_media_download_http_${binResp.status}` };
    }

    const arrBuf = await binResp.arrayBuffer();
    if (arrBuf.byteLength === 0 || arrBuf.byteLength > 15 * 1024 * 1024) {
      return { ok: false, reason: "invalid_audio_size" };
    }

    return {
      ok: true,
      buffer: Buffer.from(arrBuf),
      mimeType: metaJson.mime_type || "audio/ogg",
    };
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : "media_download_error" };
  }
}

async function transcribeWithOpenAiCompatible(params: {
  url: string;
  apiKey: string;
  model: string;
  provider: "groq" | "openai" | "nvidia";
  buffer: Buffer;
  mimeType: string;
  filename: string;
}): Promise<AudioTranscriptionResult> {
  try {
    const form = new FormData();
    const uint8 = new Uint8Array(params.buffer);
    const blob = new Blob([uint8], { type: params.mimeType || "audio/ogg" });
    form.append("file", blob, params.filename);
    form.append("model", params.model);
    form.append("language", "es");
    form.append("temperature", "0");
    form.append("prompt", WHISPER_AUTOMOTIVE_PROMPT_EC);
    form.append("response_format", "json");

    const resp = await fetch(params.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(5500),
    });

    if (!resp.ok) {
      return { ok: false, provider: params.provider, reason: `http_${resp.status}` };
    }

    const json = (await resp.json()) as { text?: string };
    const raw = (json.text || "").trim();
    const quality = validateSpanishAsrTranscript(raw);
    if (!quality.valid) {
      return {
        ok: false,
        provider: params.provider,
        reason: `asr_rejected:${quality.reason}`,
        rejectedRaw: raw.slice(0, 140),
      };
    }

    const text = normalizeVoiceAsrArtifacts(raw);
    if (!text) {
      return { ok: false, provider: params.provider, reason: "empty_transcript" };
    }
    return { ok: true, text, provider: params.provider };
  } catch (err) {
    return {
      ok: false,
      provider: params.provider,
      reason: err instanceof Error ? err.message : "transcription_error",
    };
  }
}

export async function transcribeAudioBuffer(params: {
  buffer: Buffer;
  mimeType?: string;
  filename?: string;
}): Promise<AudioTranscriptionResult> {
  const mimeType = params.mimeType || "audio/ogg";
  const ext = mimeType.includes("mp4") || mimeType.includes("m4a")
    ? "m4a"
    : mimeType.includes("mpeg") || mimeType.includes("mp3")
    ? "mp3"
    : mimeType.includes("wav")
    ? "wav"
    : "ogg";
  const filename = params.filename || `whatsapp-voice.${ext}`;

  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (groqKey) {
    const res = await transcribeWithOpenAiCompatible({
      url: "https://api.groq.com/openai/v1/audio/transcriptions",
      apiKey: groqKey,
      model: "whisper-large-v3-turbo",
      provider: "groq",
      buffer: params.buffer,
      mimeType,
      filename,
    });
    if (res.ok) return res;
  }

  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (openaiKey) {
    const res = await transcribeWithOpenAiCompatible({
      url: "https://api.openai.com/openai/v1/audio/transcriptions",
      apiKey: openaiKey,
      model: "whisper-1",
      provider: "openai",
      buffer: params.buffer,
      mimeType,
      filename,
    });
    if (res.ok) return res;
  }

  const nvidiaWhisperKey = (process.env.NVIDIA_WHISPER_API_KEY || "").trim();
  const nvidiaWhisperUrl = (
    process.env.NVIDIA_WHISPER_URL || "https://integrate.api.nvidia.com/v1/audio/transcriptions"
  ).trim();
  if (nvidiaWhisperKey) {
    const res = await transcribeWithOpenAiCompatible({
      url: nvidiaWhisperUrl,
      apiKey: nvidiaWhisperKey,
      model: (process.env.NVIDIA_WHISPER_MODEL || "openai/whisper-large-v3").trim(),
      provider: "nvidia",
      buffer: params.buffer,
      mimeType,
      filename,
    });
    if (res.ok) return res;
  }

  return { ok: false, reason: "no_provider_configured" };
}

/**
 * Extrae datos reales de fotos o PDFs de producto/comprobante
 * delegando al motor estructurado Milo Vision V3 (Gemini 2.5 Flash PDF/IMG nativo -> OpenAI -> NVIDIA VL -> fallback seguro).
 */
export async function analyzeInboundProductPhotoBuffer(params: {
  buffer: Buffer;
  mimeType?: string;
  caption?: string;
  filename?: string;
  mediaId?: string | null;
  hasPendingPaymentOrder?: boolean;
  isNational?: boolean;
  isPedernales?: boolean;
}): Promise<ProductPhotoAnalysisResult> {
  if (!params.buffer || params.buffer.byteLength === 0 || params.buffer.byteLength > 12 * 1024 * 1024) {
    return { ok: false, reason: "invalid_image_size" };
  }
  try {
    const analysis = await analyzeAutomotiveImageWithVision({
      buffer: params.buffer,
      mimeType: params.mimeType || "image/jpeg",
      caption: params.caption,
      filename: params.filename,
      mediaId: params.mediaId ?? null,
      hasPendingPaymentOrder: params.hasPendingPaymentOrder,
      isNational: params.isNational,
      isPedernales: params.isPedernales,
      catalog: privatePricing as VisionCatalogRow[],
      vehicleDb: VEHICLE_DATABASE,
    });
    return {
      ok: true,
      summary: analysis.summary,
      looksLikeReceipt: analysis.routeToPaymentVerification,
      provider: analysis.provider,
      visionAnalysis: analysis,
    };
  } catch (err) {
    console.warn("[AudioTranscriber] vision_v3_error", err instanceof Error ? err.message : String(err));
    return { ok: false, reason: "vision_unavailable" };
  }
}
