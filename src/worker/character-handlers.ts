import * as Babel from "@babel/standalone";
import { env } from "@/lib/env";
import { complete, generateImage } from "@/lib/llm";
import { MASCOT_SYSTEM, conceptPrompt, mascotUserPrompt } from "@/lib/prompts/mascot";
import { getCharacter, logCharacterEvent, updateCharacter, type CharacterJobRow } from "@/lib/characters";
import { readFile, saveFile } from "@/lib/storage";

type Payload = Record<string, unknown>;
const CONCEPTS = 4;

export async function handleCharacterJob(job: CharacterJobRow, signal: AbortSignal) {
  const payload = JSON.parse(job.payload) as Payload;
  if (job.kind === "character.concepts") return generateConcepts(job.character_id, signal);
  if (job.kind === "character.code") return generateMascotCode(job.character_id, payload, signal);
  throw new Error(`Неизвестный тип задачи: ${job.kind}`);
}

/* ---------- 4 концепта через RouterAI ---------- */

async function generateConcepts(id: number, signal: AbortSignal) {
  const c = getCharacter(id);
  if (!c) return;
  updateCharacter(id, { status: "concepts", status_note: "", concepts_json: "[]", chosen_concept: null });
  const keys: string[] = [];
  let cost = 0;
  for (let i = 0; i < CONCEPTS; i++) {
    const r = await generateImage({ model: env.modelCover, prompt: conceptPrompt(c.description, i), aspectRatio: "1:1", signal });
    cost += r.cost;
    const ext = r.value.mime.includes("jpeg") ? "jpg" : r.value.mime.split("/")[1] || "png";
    const key = `characters/${id}/concept-${Date.now()}-${i}.${ext}`;
    saveFile(key, r.value.data);
    keys.push(key);
    // Показываем концепты по мере готовности
    updateCharacter(id, { concepts_json: JSON.stringify(keys) });
  }
  updateCharacter(id, { status: "choose" });
  logCharacterEvent(id, "Агент", `Нарисовано ${keys.length} концепта`, cost);
}

/* ---------- Компонент персонажа (Opus по выбранному концепту) ---------- */

async function generateMascotCode(id: number, payload: Payload, signal: AbortSignal) {
  const c = getCharacter(id);
  if (!c || !c.chosen_concept) return;
  const image = readFile(c.chosen_concept);
  if (!image) throw new Error("Файл выбранного концепта не найден");
  const feedback = typeof payload.feedback === "string" ? payload.feedback : undefined;
  updateCharacter(id, { status: "coding", status_note: "" });

  const r = await complete({
    model: env.modelCode,
    system: MASCOT_SYSTEM,
    user: mascotUserPrompt(c.name, c.description, c.code, feedback),
    images: [{ mime: c.chosen_concept.endsWith(".png") ? "image/png" : "image/jpeg", data: image }],
    maxTokens: 12000,
    reasoningEffort: "low",
    signal,
  });
  const code = sanitizeMascot(r.value);
  const err = checkMascot(code);
  if (err) {
    logCharacterEvent(id, "Агент", `Код персонажа с ошибкой: ${err.slice(0, 200)}`, r.cost);
    throw new Error(`Код персонажа не собирается: ${err.slice(0, 200)}`);
  }
  updateCharacter(id, { code, code_version: c.code_version + 1, status: "review" });
  logCharacterEvent(
    id,
    "Агент",
    feedback ? `Персонаж v${c.code_version + 1}: правки применены` : `Персонаж нарисован кодом (v${c.code_version + 1})`,
    r.cost,
  );
}

function sanitizeMascot(raw: string): string {
  let code = raw.trim().replace(/^```(?:tsx?|jsx?)?\s*\n?/, "").replace(/\n?```\s*$/, "");
  code = code.replace(/^\s*import\s[\s\S]*?from\s*["'][^"']+["'];?\s*$/gm, "");
  return code.trim();
}

function checkMascot(code: string): string | null {
  if (!/export\s+const\s+Mascot\s*/.test(code)) return "нет компонента Mascot";
  try {
    Babel.transform(code.replace(/export\s+const\s+Mascot/, "const Mascot"), {
      presets: ["react", "typescript"],
      filename: "mascot.tsx",
    });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
