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
  "LíderPro Pedernales Ecuador: Mannol, Baterías Ecuador, Bosch S4, Mobil, Valvoline, Advance, 15W-40, 10W-40, 5W-30, 5W-40, 10W-30, 20W-50, 75W-90, 80W-90, ATF, 65 HP, 31 SHD, 42 HP, 24 HP, 27 HP, amperios, galón, litro, caneca 20L, filtro Advance, D-Max, Chevrolet D-Max, Hilux, Toyota Hilux, Sail, Aveo, Great Wall Poer, Wingle 7, Haval, Pedernales, Servientrega, Banco Pichincha, Deuna, Manta, Quito, Guayaquil, Ambato, Cuenca, Santo Domingo.";

export interface AudioTranscriptionResult {
  ok: boolean;
  text?: string;
  provider?: "openai" | "gemini" | "groq" | "nvidia";
  model?: string;
  reason?: string;
  rejectedRaw?: string;
}

function isUsableAudioApiKey(val: string | undefined, requiredPrefix?: string): boolean {
  const clean = (val || "").trim();
  if (!clean || clean.length < 16) return false;
  if (/your_|placeholder|changeme|example/i.test(clean)) return false;
  if (requiredPrefix && !clean.startsWith(requiredPrefix)) return false;
  return true;
}

export function getAudioTranscriberRuntimeConfig(): {
  primaryProvider: "openai" | "gemini" | "groq" | "nvidia" | "none";
  primaryModel: string | null;
  fallbackChain: string[];
  vocabularyDomain: string;
} {
  const chain: string[] = [];
  if (isUsableAudioApiKey(process.env.OPENAI_API_KEY, "sk-")) {
    chain.push(`openai:${(process.env.MILO_AUDIO_OPENAI_MODEL || "gpt-4o-transcribe").trim()}`);
  }
  if (isUsableAudioApiKey(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)) {
    chain.push(`gemini:${(process.env.MILO_AUDIO_GEMINI_MODEL || "gemini-3.5-transcribe").trim()}`);
    chain.push("gemini:gemini-2.5-flash");
  }
  if (isUsableAudioApiKey(process.env.GROQ_API_KEY)) {
    chain.push("groq:whisper-large-v3-turbo");
  }
  if (isUsableAudioApiKey(process.env.NVIDIA_WHISPER_API_KEY)) {
    chain.push(`nvidia:${(process.env.NVIDIA_WHISPER_MODEL || "openai/whisper-large-v3").trim()}`);
  }
  const first = chain[0] || "";
  const [prov, mod] = first ? first.split(":", 2) : ["none", ""];
  return {
    primaryProvider: (prov as "openai" | "gemini" | "groq" | "nvidia" | "none") || "none",
    primaryModel: mod || null,
    fallbackChain: chain,
    vocabularyDomain: "EC_AUTOMOTIVE_V3_1",
  };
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
    isUsableAudioApiKey(process.env.OPENAI_API_KEY, "sk-") ||
      isUsableAudioApiKey(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) ||
      isUsableAudioApiKey(process.env.GROQ_API_KEY) ||
      isUsableAudioApiKey(process.env.NVIDIA_WHISPER_API_KEY)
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
        "User-Agent": "LiderProMilo/3.1",
      },
      body: form,
      signal: AbortSignal.timeout(8500),
    });

    if (!resp.ok) {
      return { ok: false, provider: params.provider, model: params.model, reason: `http_${resp.status}` };
    }

    const json = (await resp.json()) as { text?: string };
    const raw = (json.text || "").trim();
    const quality = validateSpanishAsrTranscript(raw);
    if (!quality.valid) {
      return {
        ok: false,
        provider: params.provider,
        model: params.model,
        reason: `asr_rejected:${quality.reason}`,
        rejectedRaw: raw.slice(0, 140),
      };
    }

    const text = normalizeVoiceAsrArtifacts(raw);
    if (!text) {
      return { ok: false, provider: params.provider, model: params.model, reason: "empty_transcript" };
    }
    return { ok: true, text, provider: params.provider, model: params.model };
  } catch (err) {
    return {
      ok: false,
      provider: params.provider,
      model: params.model,
      reason: err instanceof Error ? err.message : "transcription_error",
    };
  }
}

async function transcribeWithGeminiNativeAudio(params: {
  apiKey: string;
  model: string;
  buffer: Buffer;
  mimeType: string;
}): Promise<AudioTranscriptionResult> {
  try {
    const cleanMime = (params.mimeType || "audio/ogg").split(";")[0].trim().toLowerCase();
    const base64 = params.buffer.toString("base64");
    const instruction =
      `Transcribe exactamente al español de Ecuador esta nota de voz de WhatsApp de un cliente automotriz. ` +
      `Devuelve SOLO la transcripción literal en texto plano (sin comillas, sin comentarios, sin traducción). ` +
      `Si el audio es solo silencio o ruido ininteligible, devuelve cadena vacía. ` +
      `Vocabulario técnico y marcas frecuentes: ${WHISPER_AUTOMOTIVE_PROMPT_EC}`;

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent?key=${encodeURIComponent(params.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: instruction },
                { inline_data: { mime_type: cleanMime, data: base64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 320,
          },
        }),
        signal: AbortSignal.timeout(9500),
      }
    );

    if (!resp.ok) {
      return { ok: false, provider: "gemini", model: params.model, reason: `http_${resp.status}` };
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
    };
    const parts = data.candidates?.[0]?.content?.parts || [];
    const raw = parts
      .filter((p) => !p.thought && typeof p.text === "string")
      .map((p) => p.text || "")
      .join(" ")
      .trim()
      .replace(/^["'«]+|["'»]+$/g, "")
      .trim();

    const quality = validateSpanishAsrTranscript(raw);
    if (!quality.valid) {
      return {
        ok: false,
        provider: "gemini",
        model: params.model,
        reason: `asr_rejected:${quality.reason}`,
        rejectedRaw: raw.slice(0, 140),
      };
    }

    const text = normalizeVoiceAsrArtifacts(raw);
    if (!text) {
      return { ok: false, provider: "gemini", model: params.model, reason: "empty_transcript" };
    }
    return { ok: true, text, provider: "gemini", model: params.model };
  } catch (err) {
    return {
      ok: false,
      provider: "gemini",
      model: params.model,
      reason: err instanceof Error ? err.message : "gemini_audio_error",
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

  // 1. OpenAI Frontier Audio (`gpt-4o-transcribe`) cuando existe llave válida activa
  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (isUsableAudioApiKey(openaiKey, "sk-")) {
    const res = await transcribeWithOpenAiCompatible({
      url: "https://api.openai.com/v1/audio/transcriptions",
      apiKey: openaiKey,
      model: (process.env.MILO_AUDIO_OPENAI_MODEL || "gpt-4o-transcribe").trim(),
      provider: "openai",
      buffer: params.buffer,
      mimeType,
      filename,
    });
    if (res.ok) return res;
  }

  // 2. Audio nativo Google Gemini (`gemini-3.5-transcribe` -> `gemini-2.5-flash`) con vocabulario automotriz EC
  const geminiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "").trim();
  if (isUsableAudioApiKey(geminiKey)) {
    const primaryGeminiAudio = (process.env.MILO_AUDIO_GEMINI_MODEL || "gemini-3.5-transcribe").trim();
    const geminiAudioModels = Array.from(new Set([primaryGeminiAudio, "gemini-2.5-flash"]));
    for (const model of geminiAudioModels) {
      const res = await transcribeWithGeminiNativeAudio({
        apiKey: geminiKey,
        model,
        buffer: params.buffer,
        mimeType,
      });
      if (res.ok) return res;
    }
  }

  // 3. Groq Whisper Large V3 Turbo (respaldo ultra-rápido con prompt automotriz EC)
  const groqKey = (process.env.GROQ_API_KEY || "").trim();
  if (isUsableAudioApiKey(groqKey)) {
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

  const nvidiaWhisperKey = (process.env.NVIDIA_WHISPER_API_KEY || "").trim();
  const nvidiaWhisperUrl = (
    process.env.NVIDIA_WHISPER_URL || "https://integrate.api.nvidia.com/v1/audio/transcriptions"
  ).trim();
  if (isUsableAudioApiKey(nvidiaWhisperKey)) {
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
 * delegando al motor estructurado Milo Vision V3.1 (Frontier Gemini 3 HIGH + thinking dinámico + Doble Juez en Pagos).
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
