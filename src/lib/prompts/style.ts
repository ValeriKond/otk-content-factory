import { z } from "zod";

/** Стилевой паспорт: что именно воспроизводить по референсу. Палитра — только как наблюдение (бренд ОТК остаётся). */
export const PassportSchema = z.object({
  summary: z.string(),
  layout: z.string(),
  typography: z.string(),
  motion: z.string(),
  transitions: z.string(),
  pacing: z.string(),
  textTreatment: z.string(),
  recurringElements: z.array(z.string()),
  scriptStructure: z.string(),
  observedPalette: z.string(),
  doList: z.array(z.string()),
  dontList: z.array(z.string()),
});
export type StylePassport = z.infer<typeof PassportSchema>;

export const PASSPORT_FIELDS: [keyof StylePassport, string][] = [
  ["summary", "Суть"],
  ["layout", "Композиция"],
  ["typography", "Типографика"],
  ["motion", "Движение"],
  ["transitions", "Переходы"],
  ["pacing", "Темп"],
  ["textTreatment", "Текст на экране"],
  ["recurringElements", "Повторяющиеся элементы"],
  ["scriptStructure", "Структура сценария"],
  ["observedPalette", "Палитра референса"],
  ["doList", "Делать"],
  ["dontList", "Не делать"],
];

export const PASSPORT_SYSTEM = `
Ты — арт-директор моушн-дизайна. Тебе дают референсы (кадры из видео в хронологическом порядке и/или картинки)
либо код сцен готового ролика. Составь стилевой паспорт, по которому другой моушн-дизайнер (он пишет Remotion-код)
воспроизведёт ЭТОТ стиль в новых роликах компании ОТК.

Будь конкретным и измеримым: размеры относительно кадра, количество элементов, длительности в секундах/кадрах,
типы анимаций (масштаб с пружиной, сдвиг снизу, маска, печать текста…), как устроены переходы, как подаётся текст
(капс/строчные, насыщенность, плашки, подсветка слов), сетка и отступы, ритм смены кадров.
Палитру описывай отдельно в observedPalette — её НЕ переносим: ролики ОТК всегда в фирменной палитре (бордовый #951817 + ЧБ),
поэтому в остальных полях не опирайся на конкретные цвета референса, говори о контрасте и акцентах.

Ответ — только JSON без markdown:
{"summary": "...", "layout": "...", "typography": "...", "motion": "...", "transitions": "...", "pacing": "...",
 "textTreatment": "...", "recurringElements": ["..."], "scriptStructure": "...", "observedPalette": "...",
 "doList": ["..."], "dontList": ["..."]}
Пиши по-русски.
`.trim();

export function passportToText(p: StylePassport): string {
  return PASSPORT_FIELDS.filter(([k]) => k !== "observedPalette")
    .map(([k, label]) => {
      const v = p[k];
      return `- ${label}: ${Array.isArray(v) ? v.join("; ") : v}`;
    })
    .join("\n");
}

export function parsePassport(json: string): StylePassport | null {
  if (!json) return null;
  try {
    return PassportSchema.parse(JSON.parse(json));
  } catch {
    return null;
  }
}
