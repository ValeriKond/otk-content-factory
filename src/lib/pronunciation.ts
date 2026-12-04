/**
 * Словарь произношения для озвучки. Меняет ТОЛЬКО текст, уходящий в TTS (экран и сценарий не трогает).
 * Аббревиатуры пишем по буквам через пробел: через дефис или слитно модель читает их как слово
 * (проверено распознаванием: «О-Тэ-Ка» → «ОТЕКО», «О Тэ Ка» → «ОТК»).
 *
 * Дополняется переменной TTS_PRONUNCIATION: "ИНН=И эН эН; ФНС=эФ эН эС".
 */
const DEFAULT_RULES: Record<string, string> = {
  ОТК: "О Тэ Ка",
};

function rules(): Record<string, string> {
  const extra: Record<string, string> = {};
  for (const pair of (process.env.TTS_PRONUNCIATION ?? "").split(";")) {
    const i = pair.indexOf("=");
    if (i > 0) extra[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  return { ...DEFAULT_RULES, ...extra };
}

const LETTER = "A-Za-zА-Яа-яЁё0-9";

/** Заменяет только целые слова: «ОТК» да, «ОТКрытый» нет. */
export function applyPronunciation(text: string): string {
  let out = text;
  for (const [word, spoken] of Object.entries(rules())) {
    if (!word) continue;
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(?<![${LETTER}])${escaped}(?![${LETTER}])`, "g"), spoken);
  }
  return out;
}
