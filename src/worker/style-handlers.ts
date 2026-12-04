import { env } from "@/lib/env";
import { completeJson } from "@/lib/llm";
import { PASSPORT_SYSTEM, PassportSchema } from "@/lib/prompts/style";
import { listRefs } from "@/lib/refs";
import { addStyleCost, enqueueStyleJob, getStyle, updateStyle } from "@/lib/styles";
import { checkSceneSyntax, loadRefImages } from "./handlers";
import { complete } from "@/lib/llm";
import { FPS, formatSize, sanitizeSceneCode, sceneCodeSystem, sceneCodeUser, styleContext } from "@/lib/prompts/scene-code";
import { parsePassport, passportToText } from "@/lib/prompts/style";

/** Стиль: паспорт по загруженным референсам или по коду сцен готового ролика (+ образцы кода). */
export async function analyzeStyle(styleId: number, signal: AbortSignal) {
  const style = getStyle(styleId);
  if (!style) return;
  updateStyle(styleId, { status: "analyzing", status_note: "" });
  const examples = JSON.parse(style.examples_json) as string[];
  const images = loadRefImages(listRefs("style", styleId), 12);
  if (!images.length && !examples.length) throw new Error("Нет ни референсов, ни сцен для анализа");

  const user = examples.length
    ? `Стиль «${style.name}». ${style.description}\nНиже код сцен готового ролика ОТК, который понравился. Опиши его стиль.\n\n` +
      examples.map((c, i) => `--- сцена ${i + 1} ---\n${c}`).join("\n")
    : `Стиль «${style.name}». ${style.description}\nКадры понравившегося ролика/картинки — в хронологическом порядке.`;

  const r = await completeJson({
    model: env.modelScript,
    system: PASSPORT_SYSTEM,
    user,
    images: images.length ? images : undefined,
    parse: (v) => PassportSchema.parse(v),
    maxTokens: 4000,
    signal,
  });
  addStyleCost(styleId, r.cost);
  updateStyle(styleId, { passport_json: JSON.stringify(r.value), status: "ready" });
  // Сразу делаем демо-сцену — живой пример стиля на карточке
  enqueueStyleJob(styleId, "demo");
}

/** Одна и та же демо-сцена для всех стилей — чтобы сравнивать стили на одном материале. */
export const DEMO_SCENE = {
  idx: 0,
  text: "Перевозчик просит предоплату. Открываем отчёт ОТК: компания зарегистрирована 9 дней назад. Это риск.",
  visual:
    "Карточка перевозчика ООО «Быстрый груз», ИНН 7700000000; строка «Дата регистрации: 9 дней назад» выделяется как улика; итог — крупный вердикт «РИСК». Покажи всю выразительность стиля.",
  duration_sec: 6,
};

export async function generateStyleDemo(styleId: number, signal: AbortSignal) {
  const style = getStyle(styleId);
  if (!style) return;
  const passport = parsePassport(style.passport_json);
  if (!passport) throw new Error("У стиля нет паспорта");
  updateStyle(styleId, { demo_status: "generating", demo_note: "" });
  const { width, height } = formatSize("9:16");
  const examples = JSON.parse(style.examples_json) as string[];
  const r = await complete({
    model: env.modelCode,
    system: sceneCodeSystem(),
    prefixText: styleContext({ stylePassportText: passportToText(passport), examples: examples.slice(0, 2), hasImages: false }),
    user: sceneCodeUser({ title: `Демо стиля «${style.name}»`, type: "marketing", format: "9:16", kit: style.kit, bgSet: style.bg_set }, [DEMO_SCENE], DEMO_SCENE, { fps: FPS, width, height }),
    maxTokens: 10000,
    reasoningEffort: "low",
    signal,
  });
  addStyleCost(styleId, r.cost);
  const code = sanitizeSceneCode(r.value);
  const err = /export\s+const\s+Scene/.test(code) ? checkSceneSyntax(code) : "нет компонента Scene";
  if (err) throw new Error(`Демо-сцена не собирается: ${err.slice(0, 200)}`);
  // Демо становится образцом кода стиля, если своих образцов ещё нет
  // Новый код — старое видео-превью больше не соответствует, браузер отрендерит заново
  const patch: Record<string, unknown> = { demo_code: code, demo_status: "ready", demo_video_key: null };
  if (!examples.length) patch.examples_json = JSON.stringify([code]);
  updateStyle(styleId, patch);
}
