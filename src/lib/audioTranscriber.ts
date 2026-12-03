import { META_CONFIG } from "@/data/metaConfig";
import { normalizeVoiceAsrArtifacts } from "@/lib/miloHumanizerV2";

export const AUDIO_FALLBACK_REPLY_ES =
  "No logré escuchar bien tu nota de voz. ¿Me escribes en una línea qué producto o vehículo necesitas y te cotizo enseguida?";

export const WHISPER_AUTOMOTIVE_PROMPT_EC =
  "LíderPro Pedernales Ecuador: aceites MANNOL, Mobil, Valvoline, 5W-30, 5W-40, 10W-30, 10W-40, 15W-40, 20W-50, 80W-90, ATF, galón, litro, caneca 20L, filtro Advance, Batería Ecuador, Bosch S4, amperios, Chevrolet D-Max, Sail, Aveo, Toyota Hilux, Great Wall Poer, Wingle 7, Haval, Pedernales, Manta, Quito, Guayaquil, Ambato, Cuenca.";

export interface AudioTranscriptionResult {
  ok: boolean;
  text?: string;
  provider?: "groq" | "openai" | "nvidia";
  reason?: string;
}

export interface ProductPhotoAnalysisResult {
  ok: boolean;
  summary?: string;
  looksLikeReceipt?: boolean;
  provider?: "openai" | "nvidia";
  reason?: string;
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
    form.append("prompt", WHISPER_AUTOMOTIVE_PROMPT_EC);
    form.append("response_format", "json");

    const resp = await fetch(params.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: form,
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      return { ok: false, provider: params.provider, reason: `http_${resp.status}` };
    }

    const json = (await resp.json()) as { text?: string };
    const text = normalizeVoiceAsrArtifacts((json.text || "").trim());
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
      url: "https://api.openai.com/v1/audio/transcriptions",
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
 * Extrae datos reales de fotos de producto (batería usada, envase de aceite, placa o comprobante)
 * para que Milo entienda la imagen sin pedirle al cliente repetir lo que ya mostró.
 */
export async function analyzeInboundProductPhotoBuffer(params: {
  buffer: Buffer;
  mimeType?: string;
  caption?: string;
}): Promise<ProductPhotoAnalysisResult> {
  if (!params.buffer || params.buffer.byteLength === 0 || params.buffer.byteLength > 8 * 1024 * 1024) {
    return { ok: false, reason: "invalid_image_size" };
  }
  const mime = (params.mimeType || "image/jpeg").startsWith("image/") ? (params.mimeType || "image/jpeg") : "image/jpeg";
  const dataUrl = `data:${mime};base64,${params.buffer.toString("base64")}`;
  const instruction =
    "Analiza esta imagen enviada por un cliente de una tienda automotriz en Ecuador (baterías, aceites, filtros). " +
    "Responde SOLO en 1 línea corta en español (máximo 28 palabras): indica si es COMPROBANTE DE PAGO o FOTO DE PRODUCTO/VEHÍCULO, " +
    "y extrae exactamente marca, viscosidad o amperaje/grupo de batería, polaridad o modelo/placa visible. Si algo no es legible, no inventes." +
    (params.caption ? ` Texto del cliente: "${params.caption.slice(0, 120)}".` : "");

  const openaiKey = (process.env.OPENAI_API_KEY || "").trim();
  const nvidiaKey = (process.env.NVIDIA_API_KEY || process.env.NVIDIA_API_KEY_2 || "").trim();

  const providers: Array<{ provider: "openai" | "nvidia"; url: string; apiKey: string; model: string }> = [];
  if (openaiKey) {
    providers.push({
      provider: "openai",
      url: "https://api.openai.com/v1/chat/completions",
      apiKey: openaiKey,
      model: "gpt-4o-mini",
    });
  }
  if (nvidiaKey) {
    providers.push({
      provider: "nvidia",
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      apiKey: nvidiaKey,
      model: "nvidia/nemotron-3.5-super-vl-120b-a12b",
    });
  }

  for (const p of providers) {
    try {
      const resp = await fetch(p.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${p.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: p.model,
          max_tokens: 90,
          temperature: 0.1,
          messages: [
            {
              role: "user",
              content: [
                { type: "text", text: instruction },
                { type: "image_url", image_url: { url: dataUrl } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(5500),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const summary = (json.choices?.[0]?.message?.content || "").replace(/\s+/g, " ").trim().slice(0, 220);
      if (!summary) continue;
      const looksLikeReceipt = /\b(comprobante|transferencia|dep[oó]sito|pichincha|baucher|voucher|recibo\s+de\s+pago)\b/i.test(summary);
      return { ok: true, summary, looksLikeReceipt, provider: p.provider };
    } catch {
      continue;
    }
  }

  return { ok: false, reason: "vision_unavailable" };
}
