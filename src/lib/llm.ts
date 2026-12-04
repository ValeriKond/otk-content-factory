import OpenAI from "openai";
import { env } from "@/lib/env";

/**
 * Клиент RouterAI (OpenAI-совместимый API, оплата в рублях).
 * Все вызовы возвращают стоимость, чтобы она попадала в журнал ролика.
 */
let client: OpenAI | null = null;
function ai(): OpenAI {
  client ??= new OpenAI({ baseURL: env.routerAiBaseUrl, apiKey: env.routerAiKey(), timeout: 600_000 });
  return client;
}

/**
 * Единственный допустимый повтор: соединение не установилось (запрос до модели не дошёл, деньги не списаны).
 * Любая другая ошибка пробрасывается и останавливает ролик.
 */
const CONNECT_CODES = new Set(["UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH", "EHOSTUNREACH"]);
function isConnectFailure(e: unknown): boolean {
  let cur: unknown = e;
  for (let depth = 0; cur && depth < 5; depth++) {
    const code = (cur as { code?: string }).code;
    if (code && CONNECT_CODES.has(code)) return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
export async function withConnectRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= attempts || !isConnectFailure(e)) throw e;
      await new Promise((ok) => setTimeout(ok, 1500 * i));
    }
  }
}

/* ---- Цены моделей: берём из /models, если провайдер не вернул usage.cost ---- */
type Pricing = { prompt?: number; completion?: number; image_output?: number };
let pricing: Map<string, Pricing> | null = null;
async function priceOf(model: string): Promise<Pricing> {
  if (!pricing) {
    pricing = new Map();
    try {
      const res = await fetch(`${env.routerAiBaseUrl}/models`);
      const json = (await res.json()) as { data: { id: string; pricing: Pricing }[] };
      for (const m of json.data) pricing.set(m.id, m.pricing);
    } catch {
      /* без цен — стоимость будет 0, но генерация не ломается */
    }
  }
  return pricing.get(model) ?? {};
}

type Usage = {
  prompt_tokens?: number;
  completion_tokens?: number;
  cost?: number;
  completion_tokens_details?: { image_tokens?: number };
};

async function costOf(model: string, usage: Usage | undefined): Promise<number> {
  if (!usage) return 0;
  if (typeof usage.cost === "number") return usage.cost;
  const p = await priceOf(model);
  const imageTokens = usage.completion_tokens_details?.image_tokens ?? 0;
  return (
    (usage.prompt_tokens ?? 0) * (p.prompt ?? 0) +
    ((usage.completion_tokens ?? 0) - imageTokens) * (p.completion ?? 0) +
    imageTokens * (p.image_output ?? p.completion ?? 0)
  );
}

export interface LlmResult<T> {
  value: T;
  cost: number;
  durationMs: number;
  model: string;
  usage?: Usage;
}

/** Текстовый ответ (код сцены). */
export async function complete(opts: {
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
  /** Бюджет рассуждений: без него Opus может потратить весь лимит на размышления и вернуть пустой ответ. */
  reasoningEffort?: "low" | "medium" | "high";
  /** Прерывание запроса при остановке ролика. */
  signal?: AbortSignal;
  /** Картинки на вход (например, выбранный концепт персонажа или кадры референса). */
  images?: { mime: string; data: Buffer }[];
  /**
   * Общий для серии запросов контекст (стиль, примеры). Идёт перед картинками и вместе с ними кешируется:
   * у всех сцен ролика он одинаковый, поэтому повторно оплачивается по цене кеша.
   */
  prefixText?: string;
}): Promise<LlmResult<string>> {
  const t0 = Date.now();
  // Потоковый ответ: долгие генерации Opus (минуты) иначе обрываются на промежуточных прокси («terminated»).
  const stream = await withConnectRetry(() => ai().chat.completions.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 16000,
    stream: true,
    stream_options: { include_usage: true },
    messages: [
      // cache_control: системный промпт одинаков для всех сцен — у Anthropic-моделей он кешируется
      // и повторные запросы оплачиваются по цене input_cache_read (в разы дешевле).
      {
        role: "system",
        content: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      } as unknown as OpenAI.ChatCompletionSystemMessageParam,
      { role: "user", content: userContent(opts) } as OpenAI.ChatCompletionUserMessageParam,
    ],
    // RouterAI/OpenRouter-совместимо: вернуть фактическую стоимость в usage
    ...({
      usage: { include: true },
      reasoning: { effort: opts.reasoningEffort ?? "low", exclude: true },
    } as object),
  }, { signal: opts.signal, maxRetries: 0 }));
  let value = "";
  let finishReason: string | null = null;
  let usage: Usage | undefined;
  for await (const chunk of stream) {
    const choice = chunk.choices?.[0];
    if (choice?.delta?.content) value += choice.delta.content;
    if (choice?.finish_reason) finishReason = choice.finish_reason;
    if (chunk.usage) usage = chunk.usage as Usage;
  }
  const cost = await costOf(opts.model, usage);
  if (finishReason === "length") {
    throw new LlmEmptyError(
      `Ответ модели обрезан по лимиту токенов (${usage?.completion_tokens ?? "?"}): код неполный`,
      cost,
    );
  }
  if (!value.trim()) {
    throw new LlmEmptyError(
      `Модель вернула пустой ответ (finish_reason: ${finishReason ?? "?"}, токенов: ${usage?.completion_tokens ?? "?"})`,
      cost,
    );
  }
  return {
    value,
    cost,
    durationMs: Date.now() - t0,
    model: opts.model,
    usage,
  };
}

type Part = Record<string, unknown>;
function userContent(opts: { user: string; images?: { mime: string; data: Buffer }[]; prefixText?: string }): string | Part[] {
  if (!opts.images?.length && !opts.prefixText) return opts.user;
  const parts: Part[] = [];
  if (opts.prefixText) parts.push({ type: "text", text: opts.prefixText });
  for (const img of opts.images ?? []) {
    parts.push({ type: "image_url", image_url: { url: `data:${img.mime};base64,${img.data.toString("base64")}` } });
  }
  parts[parts.length - 1].cache_control = { type: "ephemeral" };
  parts.push({ type: "text", text: opts.user });
  return parts;
}

/** Ошибка, при которой деньги уже потрачены: стоимость нужно записать в журнал. */
export class LlmEmptyError extends Error {
  constructor(message: string, public cost: number) {
    super(message);
  }
}

/**
 * JSON-ответ с проверкой схемой. Без повторов: невалидный ответ — ошибка, ролик останавливается
 * (политика «любая ошибка стопает процесс»). Стоимость неудачного ответа уходит в журнал через LlmEmptyError.cost.
 */
export async function completeJson<T>(opts: {
  model: string;
  system: string;
  user: string;
  parse: (v: unknown) => T;
  maxTokens?: number;
  signal?: AbortSignal;
  images?: { mime: string; data: Buffer }[];
  prefixText?: string;
}): Promise<LlmResult<T>> {
  const r = await complete({
    model: opts.model,
    system: opts.system,
    user: opts.user,
    maxTokens: opts.maxTokens,
    signal: opts.signal,
    images: opts.images,
    prefixText: opts.prefixText,
  });
  try {
    return { ...r, value: opts.parse(JSON.parse(extractJson(r.value))) };
  } catch (e) {
    const why = e instanceof Error ? e.message.slice(0, 400) : String(e);
    throw new LlmEmptyError(`Модель вернула невалидный ответ: ${why}`, r.cost);
  }
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  return start >= 0 && end > start ? raw.slice(start, end + 1) : raw;
}

/** Генерация изображения (обложка). Возвращает PNG/JPEG как Buffer. */
export async function generateImage(opts: {
  model: string;
  prompt: string;
  aspectRatio: "9:16" | "16:9" | "1:1";
  signal?: AbortSignal;
}): Promise<LlmResult<{ data: Buffer; mime: string }>> {
  const t0 = Date.now();
  const res = await withConnectRetry(() => ai().chat.completions.create({
    model: opts.model,
    messages: [{ role: "user", content: opts.prompt }],
    ...({
      modalities: ["image", "text"],
      image_config: { aspect_ratio: opts.aspectRatio },
      usage: { include: true },
    } as object),
  }, { signal: opts.signal, maxRetries: 0 }));
  const msg = res.choices[0]?.message as unknown as {
    images?: { image_url?: { url?: string } }[];
    content?: string;
  };
  const url = msg?.images?.[0]?.image_url?.url;
  if (!url) throw new Error(`Модель не вернула изображение. Ответ: ${(msg?.content ?? "").slice(0, 300)}`);
  const m = url.match(/^data:(image\/[a-z]+);base64,(.+)$/);
  let data: Buffer;
  let mime = "image/png";
  if (m) {
    mime = m[1];
    data = Buffer.from(m[2], "base64");
  } else {
    const r = await fetch(url);
    mime = r.headers.get("content-type") ?? mime;
    data = Buffer.from(await r.arrayBuffer());
  }
  const usage = res.usage as Usage | undefined;
  return {
    value: { data, mime },
    cost: await costOf(opts.model, usage),
    durationMs: Date.now() - t0,
    model: opts.model,
    usage,
  };
}
