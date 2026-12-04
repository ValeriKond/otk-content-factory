import { z } from "zod";

/** Подписи к публикации ролика под каждую площадку. */

const text = z.string().default("");
export const CaptionsSchema = z.object({
  telegram: z.object({ caption: text }),
  vk: z.object({ caption: text }),
  max: z.object({ caption: text }),
  youtube: z.object({ title: text, description: text }),
  rutube: z.object({ title: text, description: text }),
});
export type Captions = z.infer<typeof CaptionsSchema>;

export const CAPTIONS_SYSTEM = `
Ты — SMM-редактор компании ОТК (B2B-сервис проверки контрагентов в грузоперевозках: перевозчики, водители, ТС, плательщики).
По сценарию ролика напиши подписи к публикации ОДНОГО И ТОГО ЖЕ ролика на пяти площадках. Тон — деловой, живой, без канцелярита и воды.

ПРАВИЛА ПЛОЩАДОК
- telegram.caption: до 900 символов. Первая строка — цепляющая мысль ролика. 2–4 коротких абзаца, можно 1–2 эмодзи по смыслу. В конце — призыв (проверить контрагента в ОТК / подписаться). Без хэштегов.
- vk.caption: до 1000 символов. Как Telegram, плюс в конце 3–5 хэштегов по теме (#логистика #грузоперевозки #ОТК …).
- max.caption: до 900 символов. Как Telegram, короче, без хэштегов.
- youtube.title: до 90 символов, интрига или польза, без кликбейта; description: 2–4 предложения + 3–5 хэштегов в конце (#shorts, если ролик короткий вертикальный).
- rutube.title: до 90 символов; description: 2–4 предложения, без хэштегов.

ОБЩЕЕ
- Не выдумывай факты, цифры и законы — только то, что есть в сценарии.
- Если ролик рекламный (маркетинговый), в конце КАЖДОЙ подписи добавь строку: «Реклама. ООО «ОТК». erid: УКАЖИТЕ» — человек подставит номер.
- Пиши по-русски.

Ответ — только JSON:
{"telegram":{"caption":"…"},"vk":{"caption":"…"},"max":{"caption":"…"},"youtube":{"title":"…","description":"…"},"rutube":{"title":"…","description":"…"}}
`.trim();

export function captionsUser(v: { title: string; type: "marketing" | "training"; rubric: string; hook: string; scenes: string[]; durationSec: number }) {
  return `
РОЛИК: «${v.title}» (${v.type === "marketing" ? "маркетинговый, рекламный" : "обучающий"}${v.rubric ? `, рубрика «${v.rubric}»` : ""}), длительность ${Math.round(v.durationSec)} с.
ХУК: ${v.hook || "—"}
ТЕКСТ ОЗВУЧКИ ПО СЦЕНАМ:
${v.scenes.map((s, i) => `${i + 1}. ${s}`).join("\n")}
`.trim();
}
