import crypto from "node:crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { LlmEmptyError, withConnectRetry } from "@/lib/llm";
import { saveFile } from "@/lib/storage";
import { applyPronunciation } from "@/lib/pronunciation";

/**
 * Синтез речи через RouterAI (/audio/speech, модели ElevenLabs). Кеш по (модель, голос, текст):
 * одинаковый сегмент повторно не оплачивается. Стоимость берётся из /generation?id=.
 */
export interface TtsResult {
  key: string;
  duration: number;
  cost: number;
  cached: boolean;
  chars: number;
}

export async function synthesize(text: string, voiceId: string, signal?: AbortSignal): Promise<TtsResult> {
  // Словарь произношения применяется до кеша: смена правила даёт новую озвучку, а не старую из кеша.
  const clean = applyPronunciation(text.trim());
  if (!clean) throw new Error("Пустой текст для озвучки");
  const hash = crypto.createHash("sha1").update(`${env.ttsModel}|${voiceId}|${clean}`).digest("hex");

  const hit = db().prepare("SELECT key, duration, chars FROM tts_cache WHERE hash = ?").get(hash) as
    | { key: string; duration: number; chars: number }
    | undefined;
  if (hit) return { ...hit, cost: 0, cached: true };

  const res = await withConnectRetry(() =>
    fetch(`${env.routerAiBaseUrl}/audio/speech`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.routerAiKey()}` },
      body: JSON.stringify({ model: env.ttsModel, input: clean, voice: voiceId, response_format: "mp3" }),
    }),
  );
  const contentType = res.headers.get("content-type") ?? "";
  if (!res.ok || !contentType.startsWith("audio/")) {
    const body = (await res.text()).slice(0, 400);
    throw new Error(`Озвучка не удалась (HTTP ${res.status}): ${body}`);
  }
  const data = Buffer.from(await res.arrayBuffer());
  const cost = await generationCost(res.headers.get("x-generation-id"));

  const duration = mp3Duration(data);
  if (!duration) throw new LlmEmptyError("Не удалось определить длительность аудио", cost);

  const key = `tts/${hash}.mp3`;
  saveFile(key, data);
  db()
    .prepare("INSERT OR REPLACE INTO tts_cache (hash, key, duration, chars) VALUES (?, ?, ?, ?)")
    .run(hash, key, duration, clean.length);
  return { key, duration, cost, cached: false, chars: clean.length };
}

async function generationCost(id: string | null): Promise<number> {
  if (!id) return 0;
  // Стоимость появляется с небольшой задержкой — две попытки.
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(`${env.routerAiBaseUrl}/generation?id=${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${env.routerAiKey()}` },
      });
      if (r.ok) {
        const j = (await r.json()) as { data?: { total_cost?: number } };
        if (typeof j.data?.total_cost === "number") return j.data.total_cost;
      }
    } catch {
      /* стоимость не критична для работы */
    }
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  return 0;
}

/* ---------- Длительность MP3 без ffprobe: разбор заголовков кадров ---------- */

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const SAMPLE_RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

export function mp3Duration(buf: Buffer): number {
  let i = 0;
  if (buf.length > 10 && buf.toString("latin1", 0, 3) === "ID3") {
    const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
    i = 10 + size;
  }
  let seconds = 0;
  let frames = 0;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) {
      i++;
      continue;
    }
    const version = (buf[i + 1] >> 3) & 0x03; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
    const layer = (buf[i + 1] >> 1) & 0x03; // 1 = Layer III
    const brIdx = (buf[i + 2] >> 4) & 0x0f;
    const srIdx = (buf[i + 2] >> 2) & 0x03;
    const padding = (buf[i + 2] >> 1) & 0x01;
    if (version === 1 || layer !== 1 || brIdx === 0 || brIdx === 15 || srIdx === 3) {
      i++;
      continue;
    }
    const bitrate = (version === 3 ? BITRATES_V1_L3 : BITRATES_V2_L3)[brIdx] * 1000;
    const sampleRate = SAMPLE_RATES[version][srIdx];
    const samples = version === 3 ? 1152 : 576;
    const frameLen = Math.floor(((version === 3 ? 144 : 72) * bitrate) / sampleRate) + padding;
    if (frameLen < 4) {
      i++;
      continue;
    }
    seconds += samples / sampleRate;
    frames++;
    i += frameLen;
  }
  return frames > 0 ? Math.round(seconds * 100) / 100 : 0;
}
