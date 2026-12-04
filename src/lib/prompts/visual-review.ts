import { z } from "zod";

/**
 * Визуальная проверка сцены моделью со зрением (Gemini Flash).
 * Модель ставит оценки каждому ключевому кадру и перечисляет проблемы; решение «чинить или нет»
 * принимает система: только реальная серьёзная проблема И низкая оценка по соответствующему критерию.
 */

export const CRITERIA = ["style", "brief", "readability", "composition"] as const;
export type Criterion = (typeof CRITERIA)[number];

const score = z.coerce.number().min(0).max(10);

export const VisualReviewSchema = z.object({
  frames: z
    .array(
      z.object({
        n: z.coerce.number().int().min(1).max(4),
        style: score,
        brief: score,
        readability: score,
        composition: score,
        comment: z.string().default(""),
      }),
    )
    .min(1)
    .max(4),
  issues: z
    .array(
      z.object({
        frames: z.array(z.coerce.number().int().min(1).max(4)).default([]),
        kind: z.enum(["text_clipped", "overlap", "illegible", "empty", "render_glitch", "off_brief", "off_style", "off_palette", "other"]).catch("other"),
        severity: z.enum(["critical", "minor"]).catch("minor"),
        what: z.string().min(1),
        fix: z.string().default(""),
      }),
    )
    .max(12)
    .default([]),
  summary: z.string().default(""),
});
export type VisualReview = z.infer<typeof VisualReviewSchema>;

/** Серьёзная проблема с оценкой ниже этого балла (т.е. 6 и меньше) отправляет сцену на исправление. */
export const FIX_BELOW = 7;

const KIND_CRITERION: Record<VisualReview["issues"][number]["kind"], Criterion> = {
  text_clipped: "readability",
  overlap: "readability",
  illegible: "readability",
  empty: "composition",
  render_glitch: "composition",
  other: "composition",
  off_brief: "brief",
  off_style: "style",
  off_palette: "style",
};

const KIND_LABEL: Record<VisualReview["issues"][number]["kind"], string> = {
  text_clipped: "текст обрезан",
  overlap: "наложение",
  illegible: "нечитаемо",
  empty: "пустой кадр",
  render_glitch: "сбой отрисовки",
  off_brief: "не по описанию",
  off_style: "не в стиле",
  off_palette: "чужие цвета",
  other: "проблема",
};

export function minScores(r: VisualReview): Record<Criterion, number> {
  const out = {} as Record<Criterion, number>;
  for (const c of CRITERIA) out[c] = Math.min(...r.frames.map((f) => f[c]));
  return out;
}

/**
 * Проблемы, которые действительно надо чинить: severity=critical, оценка по связанному критерию
 * на затронутых кадрах ниже FIX_BELOW.
 */
export function blockingIssues(r: VisualReview) {
  return r.issues.filter((i) => {
    // Объективные поломки текста идут в правку при любой пометке модели: Gemini склонна считать
    // «задуманным» то, что задумано в брифе (перечёркивающая линия), даже когда оно легло на текст.
    if (OBJECTIVE.has(i.kind)) return true;
    // Остальное («не по стилю», «не по брифу», «пусто») — только явная критичная проблема с низкой оценкой
    if (i.severity !== "critical" || i.kind === "other") return false;
    const c = KIND_CRITERION[i.kind];
    const frames = i.frames.length ? i.frames : r.frames.map((f) => f.n);
    const scores = r.frames.filter((f) => frames.includes(f.n)).map((f) => f[c]);
    return scores.length > 0 && Math.min(...scores) < FIX_BELOW;
  });
}

/** Срезанный текст, наложение на текст, нечитаемый текст, сбой отрисовки — это не вкусовщина */
const OBJECTIVE = new Set<VisualReview["issues"][number]["kind"]>(["text_clipped", "overlap", "illegible", "render_glitch"]);

export function issueLabel(i: VisualReview["issues"][number]) {
  return KIND_LABEL[i.kind];
}

export const VISUAL_REVIEW_SYSTEM = `
Ты — выпускающий редактор моушн-видео. Тебе показывают ПОЛОТНО из ключевых кадров ОДНОЙ сцены анимированного ролика.
Твоя задача — поймать ОЧЕВИДНЫЕ ФАКАПЫ до того, как сцену увидит человек, чтобы не тратить его время. Ты не арт-директор:
к дизайнерским решениям (пустое место, баланс, размер, выбор шрифта, «можно красивее») НЕ придирайся — это решает человек.
Также оцени каждый кадр по 4 критериям от 0 до 10:
- style — соответствие стилю ролика и палитре (описаны ниже);
- brief — соответствие описанию визуала сцены (что должно быть показано);
- readability — читаемость: текст целиком в кадре, не обрезан, не перекрыт другими элементами, контрастен фону, достаточного размера для телефона;
- composition — композиция: кадр не пустой и не перегруженный, элементы не налезают друг на друга, нет сбоев отрисовки (чёрные/пустые прямоугольники, разъехавшаяся вёрстка, элементы за краем кадра).

Шкала (держи её, не завышай и не занижай):
10 — безупречно; 8–9 — хорошо, есть только вкусовые мелочи; 6–7 — приемлемо, улучшить можно, но дефекта зритель не заметит; 4–5 — заметный дефект; 0–3 — сломано.

Как отличать дефект от нормы:
- Кадры сняты только в СПОКОЙНЫЕ моменты: надписи в них не двигаются и не проявляются. Поэтому срезанные, полупрозрачные или перекрытые надписи — это НЕ анимация, а дефект. Движение и переходы между кадрами оценивает человек — их не оценивай.
- Крупная декоративная типографика или бегущая строка, намеренно уходящая за край как фон, — не дефект, если основной смысловой текст читается.
- Логотипы и субтитры настраивает человек и накладывает поверх позже — их отсутствие НЕ дефект, место под них не оценивай.
- Обрезанный по краю кадра или наполовину закрытый СМЫСЛОВОЙ текст, буквы под плашкой/иконкой/линией, текст поверх текста, светлый текст на светлом фоне, пустой однотонный кадр в середине сцены, явно не то, что описано, — это дефекты.
- Не придирайся ко вкусу и композиции. Не выдумывай: если не уверен — не пиши проблему или ставь severity "minor".

severity:
- "critical" — ТОЛЬКО очевидная поломка, которую заметит любой с первого взгляда:
  срезанные буквы смыслового текста; текст поверх текста или под другим элементом; посторонние плашки/квадраты/полосы на тексте;
  текст, который невозможно прочитать (светлое на светлом, тёмное на тёмном); пустой или однотонный кадр;
  содержание явно не то, что в описании (не те слова/цифры, нет главного объекта); тёмный фон всего кадра при требовании светлого;
  кислотные чужие цвета вместо палитры.
- "minor" — всё остальное, включая любые вкусовые и композиционные замечания. Если сомневаешься — "minor".

ОБЯЗАТЕЛЬНАЯ ПОБУКВЕННАЯ ПРОВЕРКА (делай её для каждого кадра до оценок): пройди по каждому слову в кадре и проверь,
что видна каждая буква целиком — особенно первая и последняя буква крупных заголовков у левого и правого края,
верх и низ строк. Срезанная хотя бы одна буква СМЫСЛОВОГО слова («ПЕРЕАДРЕСАЦИ|Я» с отрезанной половиной «Я», «с двойно|й» без низа строки)
— это ВСЕГДА severity "critical", kind "text_clipped", а readability этого кадра не выше 4.
Посторонние серые/цветные прямоугольники и квадраты рядом с текстом или поверх букв, не описанные в брифе, — тоже "critical" (kind "render_glitch").

Типы проблем — выбирай точно, от типа зависит, что будет дальше:
- text_clipped — у смыслового текста срезаны буквы;
- overlap — линия, фигура, плашка, персонаж или другой текст лежит ПОВЕРХ смыслового текста (даже если сам элемент задуман в брифе — задумано не поверх текста);
- illegible — текст не прочитать (контраст, слишком мелко);
- render_glitch — артефакты: посторонние прямоугольники/квадраты, разъехавшаяся вёрстка;
- для вкусовых замечаний используй off_style / off_brief / empty / other.

Для каждой проблемы укажи, на каких кадрах она видна (номера 1–4), что именно не так (конкретно: какой элемент, где) и как исправить (конкретная инструкция для разработчика сцены: уменьшить шрифт, сдвинуть, поменять цвет, убрать плашку и т.п.).
Пиши по-русски.

Ответ — ТОЛЬКО JSON без пояснений:
{
  "frames": [{"n": 1, "style": 0-10, "brief": 0-10, "readability": 0-10, "composition": 0-10, "comment": "коротко, что видно"}, … по одному на каждый кадр полотна],
  "issues": [{"frames": [2,3], "kind": "text_clipped|overlap|illegible|empty|render_glitch|off_brief|off_style|off_palette|other", "severity": "critical|minor", "what": "…", "fix": "…"}],
  "summary": "одно предложение — общий вывод"
}
Если проблем нет — "issues": [].
`.trim();

export function visualReviewUser(opts: {
  videoTitle: string;
  sceneNo: number;
  scenesTotal: number;
  durationSec: number;
  narration: string;
  visual: string;
  at: number[];
  styleName?: string | null;
  styleText?: string;
  bgTone: "light" | "dark" | "any";
  kit?: "comic" | null;
  mascotName?: string | null;
  /** Замер в браузере: места, где поверх надписи лежит фигура/плашка */
  hints?: string[];
}) {
  const palette =
    opts.kit === "comic"
      ? "Палитра — собственная палитра комикс-набора (пиксельный комикс, яркие цвета набора допустимы)."
      : "Палитра бренда ОТК: акцент бордовый #951817, остальное — чёрный, белый и оттенки серого. Другие яркие цвета (синий, зелёный, жёлтый, фиолетовый и т.п.) — нарушение палитры.";
  const bg =
    opts.kit === "comic"
      ? ""
      : opts.bgTone === "light"
        ? "Фон сцены должен быть СВЕТЛЫМ (белый или очень светло-серый); тёмный фон всего кадра — нарушение стиля."
        : opts.bgTone === "dark"
          ? "Фон сцены должен быть ТЁМНЫМ (чёрный/почти чёрный), текст светлый."
          : "";
  return `
РОЛИК: «${opts.videoTitle}». Сцена ${opts.sceneNo} из ${opts.scenesTotal}, длительность ${opts.durationSec.toFixed(1)} с.
Кадры полотна (спокойные моменты, без движения) сняты на: ${opts.at.map((a, i) => `кадр ${i + 1} — ${Math.round(a * 100)}% (${(a * opts.durationSec).toFixed(1)} с)`).join("; ")}.

СТИЛЬ${opts.styleName ? ` «${opts.styleName}»` : ""}:
${opts.styleText ? opts.styleText.slice(0, 2500) : "фирменный стиль ОТК, чистый минимализм"}
${palette}
${bg}
${opts.mascotName ? `В ролике есть маскот «${opts.mascotName}» — он может появляться в кадре, это нормально.` : ""}

ЧТО ДОЛЖНО БЫТЬ В СЦЕНЕ (описание визуала из сценария):
${opts.visual}

ДИКТОР ГОВОРИТ (ключевые слова обычно выводятся на экран, не обязательно вся фраза):
«${opts.narration}»
${opts.hints?.length ? `
ЗАМЕР В БРАУЗЕРЕ: поверх этих надписей лежит другой элемент. Посмотри именно на них. Если это мешает прочесть надпись — это проблема overlap (critical). Если перекрытие задумано и не мешает читать (зачёркивание, штамп поверх документа, подсветка) — не проблема:
${opts.hints.map((h) => `- ${h}`).join("\n")}
` : ""}
Оцени кадры и перечисли реальные проблемы. Только JSON.
`.trim();
}
