import path from "node:path";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Не задана переменная окружения ${name}`);
  return v;
}

export const env = {
  dataDir: path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR ?? "./data"),
  sessionSecret: () => req("SESSION_SECRET"),
  storageQuotaBytes: Number(process.env.STORAGE_QUOTA_GB ?? "5") * 1024 ** 3,

  routerAiBaseUrl: process.env.ROUTERAI_BASE_URL ?? "https://routerai.ru/api/v1",
  routerAiKey: () => req("ROUTERAI_API_KEY"),
  /** Сценарий, хуки, проверки. */
  modelScript: process.env.MODEL_SCRIPT ?? "anthropic/claude-opus-5.5",
  /** Код сцен Remotion. */
  modelCode: process.env.MODEL_CODE ?? "anthropic/claude-opus-5.5",
  /** Быстрые вспомогательные вызовы (разбор правок, промпт обложки). */
  /** Визуальная проверка кадров сцен (модель со зрением) */
  modelVision: process.env.MODEL_VISION ?? "google/gemini-3.8-flash",
  modelFast: process.env.MODEL_FAST ?? "google/gemini-3.1-flash-lite",
  /** Обложки. */
  modelCover: process.env.MODEL_COVER ?? "google/gemini-3.1-flash-image",
  costCurrency: process.env.COST_CURRENCY ?? "₽",
  /** Озвучка: модели ElevenLabs через RouterAI (напрямую ElevenLabs блокирует РФ). */
  ttsModel: process.env.TTS_MODEL ?? "elevenlabs/eleven-v4-turbo",
  /** Голоса для выбора: "voiceId:Название, voiceId:Название". ID — из библиотеки ElevenLabs. */
  ttsVoices: process.env.TTS_VOICES ?? "",

  workerConcurrency: Number(process.env.WORKER_CONCURRENCY ?? "2"),
  /** 0 — любая ошибка сборки сцены в браузере останавливает ролик (по умолчанию). */
  maxAutoFixAttempts: Number(process.env.MAX_AUTOFIX_ATTEMPTS ?? "0"),

  admin: {
    login: process.env.ADMIN_LOGIN ?? "",
    password: process.env.ADMIN_PASSWORD ?? "",
    name: process.env.ADMIN_NAME ?? "Администратор",
  },
};
