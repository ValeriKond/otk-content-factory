import { env } from "@/lib/env";

export interface VoiceOption {
  id: string;
  name: string;
}

/**
 * Голоса из стандартной библиотеки ElevenLabs, ПРОВЕРЕННЫЕ через RouterAI (23.11.2026):
 * Sarah, Matilda, Bill RouterAI не знает («Unknown voice»). Переопределяются TTS_VOICES ("id:Название, ...").
 */
const DEFAULT_VOICES: VoiceOption[] = [
  { id: "nPczCjzI2devNBz1zQrb", name: "Брайан — мужской, глубокий" },
  { id: "onwK4e9ZLuTAKqWW03F9", name: "Дэниел — мужской, дикторский" },
  { id: "JBFqnCBsd6RMkjVDRZzb", name: "Джордж — мужской, тёплый" },
  { id: "Xb7hH8MSUJpSbSDYk0k2", name: "Алиса — женский, уверенный" },
  { id: "pFZP5JQG7iQjIQuC4Bku", name: "Лили — женский, тёплый" },
  { id: "cgSgspJ2msm6clMCkdW9", name: "Джессика — женский, живой" },
];

export function voiceOptions(): VoiceOption[] {
  const raw = env.ttsVoices.trim();
  if (!raw) return DEFAULT_VOICES;
  return raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const i = p.indexOf(":");
      return i > 0 ? { id: p.slice(0, i).trim(), name: p.slice(i + 1).trim() } : { id: p, name: p };
    });
}

export function voiceName(id: string | null | undefined) {
  return voiceOptions().find((v) => v.id === id)?.name ?? id ?? "—";
}
