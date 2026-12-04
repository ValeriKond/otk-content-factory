import type { SceneRow } from "@/lib/types";

/**
 * Подача голоса: текст озвучки с аудиотегами ElevenLabs v4 ([serious], [whispers], [pause]…)
 * и ударениями (знак U+0301 после ударной гласной). Слова должны совпадать с текстом сцены —
 * теги и ударения только добавляются. Субтитры и надписи в кадре берут чистый текст.
 */

const TAG = /\[[^\]\n]{1,40}\]/g;
const STRESS = /́/g;

export function stripVoiceTags(s: string): string {
  return s.replace(TAG, " ").replace(STRESS, "").replace(/\s+/g, " ").trim();
}

/** Слова без регистра и пунктуации: пунктуацию для темпа (… ! ,) модели менять можно */
function words(s: string): string {
  return s
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .trim();
}

export function sameWords(voice: string, text: string): boolean {
  return words(stripVoiceTags(voice)) === words(text);
}

/** Что отправить в ElevenLabs: версия с подачей, если её слова совпадают с текстом сцены, иначе чистый текст */
export function ttsInput(scene: Pick<SceneRow, "text" | "voice_text">): string {
  const v = scene.voice_text?.trim();
  return v && sameWords(v, scene.text) ? v : scene.text;
}

/** Справка по тегам для промптов (сценарий и правка голоса) */
export const AUDIO_TAGS_DOC = `
АУДИОТЕГИ ELEVENLABS (модель eleven-v4) — пишутся по-английски в квадратных скобках прямо в тексте, перед фразой, к которой относятся;
сами теги не произносятся, они меняют подачу:
- эмоция/тон: [serious] [calm] [confident] [warm] [excited] [curious] [concerned] [surprised] [sarcastic] [disappointed] [urgent]
- манера: [whispers] [emphatic] [slowly] [quickly] [matter-of-fact]
- звуки и паузы: [pause] [short pause] [long pause] [sighs] [exhales] [laughs softly] [chuckles]
Ударение: знак ударения ставится сразу после ударной гласной (символ U+0301, например «звоня́т», «догово́р») — только там, где модель может ошибиться.
`.trim();
