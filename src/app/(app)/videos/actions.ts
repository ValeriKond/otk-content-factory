"use server";

import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canEditVideo, requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import {
  TRASH_DAYS,
  restoreVideo,
  trashVideo,
  createVideo,
  enqueue,
  getScene,
  getScenes,
  getVideo,
  haltVideoJobs,
  listVideos,
  logEvent,
  setVideoState,
  updateScene,
  updateVideo,
} from "@/lib/repo";
import type { Hook, VideoRow } from "@/lib/types";
import { defaultOverlays, sanitizeOverlays } from "@/lib/logos";
import { attachPendingRefs } from "@/lib/refs";
import { parseSubtitles, sanitizeSubtitles } from "@/lib/subtitles";
import { createStyle, enqueueStyleJob, getStyle } from "@/lib/styles";
import { complete } from "@/lib/llm";
import { refreshVisualStatus } from "@/worker/handlers";
import { settleQa } from "@/lib/qa";
import { logApp } from "@/lib/applog";
import { ensurePosts } from "@/lib/publish";
import { saveFile } from "@/lib/storage";
import type { Checks } from "@/lib/types";
import { getCharacter, readyCharacters } from "@/lib/characters";
import { IDEA_SYSTEM, ideaUserPrompt } from "@/lib/prompts/idea";
import { parsePassport } from "@/lib/prompts/style";

/**
 * Права + этап. Пройденные этапы менять нельзя: действие разрешено, только если ролик сейчас на нужном этапе.
 */
async function editable(videoId: number, stages?: VideoRow["stage"][]) {
  const user = await requireUser();
  const video = getVideo(videoId);
  if (!video) throw new Error("Ролик не найден");
  if (!canEditVideo(user, video.author_id)) throw new Error("Недостаточно прав");
  if (stages && !stages.includes(video.stage)) throw new Error("Этап уже пройден — изменения недоступны");
  if (stages && video.status === "cancelled") throw new Error("Ролик отменён");
  if (stages && video.deleted_at) throw new Error("Ролик в корзине — сначала восстановите");
  return { user, video };
}

const done = (id: number) => revalidatePath(`/videos/${id}`);

/** Утверждать можно только то, что ждёт аппрува: не во время генерации и не после ошибки (правки могли не примениться). */
function assertAwaiting(videoId: number) {
  const v = getVideo(videoId);
  if (v?.status !== "awaiting_approval") {
    throw new Error(v?.status === "error" ? "Этап остановлен с ошибкой — сначала перезапустите его" : "Этап ещё не готов к утверждению");
  }
}

/* ---------- Создание ---------- */

export async function createVideoAction(formData: FormData) {
  const user = await requireUser();
  const idea = String(formData.get("idea") ?? "").trim();
  if (idea.length < 10) throw new Error("Опишите идею подробнее");
  const id = createVideo({
    type: formData.get("type") === "training" ? "training" : "marketing",
    rubric: String(formData.get("rubric") ?? "").trim(),
    format: formData.get("format") === "16:9" ? "16:9" : "9:16",
    idea,
    materials: String(formData.get("materials") ?? "").trim().slice(0, 20000),
    authorId: user.id,
    logoMode: "none",
    targetSec: (() => {
      const t = Number(formData.get("targetSec"));
      return Number.isFinite(t) && t >= 10 && t <= 600 ? Math.round(t) : null;
    })(),
  });
  // Выбранные при создании логотипы — по углам; дальше их двигают на превью.
  const picked = formData.getAll("logos").map(String).map((v) => (v === "otk" ? ("otk" as const) : Number(v))).filter((v) => v === "otk" || Number.isFinite(v));
  const tintRaw = String(formData.get("logoTint") ?? "auto");
  const tint = tintRaw === "original" || tintRaw === "white" || tintRaw === "black" ? tintRaw : "auto";
  updateVideo(id, { overlays_json: JSON.stringify(sanitizeOverlays(defaultOverlays(picked, tint), [])) });
  logEvent({ videoId: id, stage: "input", actor: user.name, message: "Ролик создан" });
  logApp({ level: "info", source: "video", message: `Ролик создан — ${user.name}`, ref: `video:${id}` });

  const tone = String(formData.get("bgTone") ?? "light");
  const characterId = Number(formData.get("characterId"));
  updateVideo(id, {
    bg_tone: tone === "dark" || tone === "any" ? tone : "light",
    character_id: characterId && getCharacter(characterId)?.status === "ready" ? characterId : null,
  });

  // Стиль из библиотеки (рубрика)
  const styleId = Number(formData.get("styleId"));
  if (styleId && getStyle(styleId)?.status === "ready") {
    updateVideo(id, { style_id: styleId });
    logEvent({ videoId: id, stage: "input", actor: user.name, message: `Стиль: ${getStyle(styleId)!.name}` });
  }
  // Референсы: сначала агент изучает их (стилевой паспорт), затем пишет сценарий
  let refIds: number[] = [];
  try {
    refIds = (JSON.parse(String(formData.get("refIds") ?? "[]")) as unknown[]).map(Number).filter(Number.isFinite);
  } catch {
    /* пусто */
  }
  const attached = attachPendingRefs(refIds, user.id, "video", id);
  if (attached > 0) {
    updateVideo(id, { refs_status: "analyzing" });
    logEvent({ videoId: id, stage: "input", actor: user.name, message: `Приложено референсов: ${attached}` });
    enqueue(id, "refs.analyze");
  } else {
    enqueue(id, "script.generate");
  }
  redirect(`/videos/${id}`);
}

/* ---------- Помощь с идеей (до создания ролика) ---------- */

export async function ideaAssistAction(input: {
  draft: string;
  type: string;
  rubric: string;
  materials: string;
  styleId: string;
  targetSec?: string;
}): Promise<{ text: string; cost: number }> {
  await requireUser();
  const draft = input.draft.trim();
  const style = Number(input.styleId) ? getStyle(Number(input.styleId)) : undefined;
  const passport = style ? parsePassport(style.passport_json) : null;
  const r = await complete({
    model: env.modelScript,
    system: IDEA_SYSTEM,
    user: ideaUserPrompt({
      mode: draft ? "expand" : "create",
      draft,
      type: input.type,
      rubric: input.rubric,
      materials: input.materials,
      style: passport ? `${style!.name}: ${passport.summary}. ${passport.scriptStructure}` : undefined,
      recentTitles: listVideos().slice(0, 20).map((v) => v.title).filter(Boolean),
      targetSec: Number(input.targetSec) || undefined,
    }),
    maxTokens: 1200,
  });
  return { text: r.value.trim(), cost: r.cost };
}

/* ---------- Сценарий ---------- */

export async function selectHookAction(videoId: number, index: number) {
  const { video } = await editable(videoId, ["script"]);
  const hooks = JSON.parse(video.hooks_json) as Hook[];
  if (!hooks[index]) return;
  updateVideo(videoId, { selected_hook: index });
  const first = getScenes(videoId)[0];
  if (first) updateScene(first.id, { text: hooks[index].text });
  done(videoId);
}

export async function saveSceneTextAction(sceneId: number, fields: { text?: string; visual?: string; duration_sec?: number }) {
  const scene = getScene(sceneId);
  if (!scene) return;
  await editable(scene.video_id, ["script"]);
  const patch: Record<string, unknown> = {};
  if (typeof fields.text === "string") patch.text = fields.text.trim();
  if (typeof fields.visual === "string") patch.visual = fields.visual.trim();
  if (typeof fields.duration_sec === "number" && fields.duration_sec >= 1 && fields.duration_sec <= 60)
    patch.duration_sec = Math.round(fields.duration_sec * 10) / 10;
  updateScene(sceneId, patch);
  done(scene.video_id);
}

export async function requestScriptChangesAction(videoId: number, feedback: string) {
  const { user, video } = await editable(videoId, ["script"]);
  if (!feedback.trim()) return;
  // Идемпотентность: агент уже вносит правки — повторный запрос ничего не делает
  if (video.status === "generating") return;
  logEvent({ videoId, stage: "script", actor: user.name, message: `Правки: «${feedback.trim().slice(0, 200)}»` });
  setVideoState(videoId, "script", "generating", "Агент вносит правки");
  enqueue(videoId, "script.generate", { feedback: feedback.trim() });
  done(videoId);
}

export async function approveScriptAction(videoId: number, acknowledged = false) {
  // Идемпотентность: этап уже утверждён (повторный клик, повтор запроса) — ничего не делаем
  if (getVideo(videoId)?.stage !== "script") return;
  const { user } = await editable(videoId, ["script"]);
  assertAwaiting(videoId);
  const video = getVideo(videoId)!;
  const checks = JSON.parse(video.checks_json || "{}") as Checks;
  const overTime = checks.fit && !checks.fit.ok;
  const missing = (checks.requirements ?? []).filter((r) => r.status === "warn");
  if ((overTime || missing.length) && !acknowledged) {
    throw new Error("Сценарий не укладывается в задание — подтвердите длительность или внесите правки");
  }
  if (overTime) {
    updateVideo(videoId, { target_sec: checks.fit!.totalSec });
    logEvent({ videoId, stage: "script", actor: user.name, message: `Согласована длительность ${checks.fit!.totalSec} с вместо ${checks.fit!.targetSec} с` });
  }
  if (missing.length) {
    logEvent({ videoId, stage: "script", actor: user.name, message: `Утверждено без: ${missing.map((m) => m.note).join("; ").slice(0, 300)}` });
  }
  logEvent({ videoId, stage: "script", actor: user.name, message: "Сценарий утверждён" });
  logApp({ level: "info", source: "video", message: `Сценарий утверждён — ${user.name}`, ref: `video:${videoId}` });
  setVideoState(videoId, "voice", "generating", "Агент озвучивает хук разными голосами");
  enqueue(videoId, "voice.samples");
  done(videoId);
}

/* ---------- Голос и озвучка ---------- */

export async function chooseVoiceAction(videoId: number, voiceId: string) {
  const { user } = await editable(videoId, ["voice"]);
  assertAwaiting(videoId);
  const samples = JSON.parse(getVideo(videoId)!.voice_samples_json) as { voiceId: string; name: string }[];
  const sample = samples.find((x) => x.voiceId === voiceId);
  if (!sample) throw new Error("Голос не найден");
  updateVideo(videoId, { voice_id: voiceId });
  logEvent({ videoId, stage: "voice", actor: user.name, message: `Выбран голос: ${sample.name}` });
  setVideoState(videoId, "voiceover", "generating", "Агент озвучивает сцены");
  for (const s of getScenes(videoId)) {
    updateScene(s.id, { audio_status: "generating", audio_error: null });
    enqueue(videoId, "voice.segment", { sceneId: s.id });
  }
  done(videoId);
}

export async function changeVoiceAction(videoId: number) {
  const { user } = await editable(videoId, ["voiceover"]);
  logEvent({ videoId, stage: "voiceover", actor: user.name, message: "Возврат к выбору голоса" });
  setVideoState(videoId, "voice", "awaiting_approval");
  done(videoId);
}

/** Переозвучить один сегмент; можно сразу поправить текст сцены. */
export async function revoiceSegmentAction(sceneId: number, text: string) {
  const scene = getScene(sceneId);
  if (!scene) return;
  const { user } = await editable(scene.video_id, ["voiceover"]);
  // Идемпотентность: сегмент уже озвучивается — повтор ничего не делает (и не оплачивает озвучку дважды)
  if (scene.audio_status === "generating") return;
  const clean = text.trim();
  // Текст изменён — разметка подачи к нему не подходит (озвучка пойдёт ровно, пока не описать подачу заново)
  if (clean && clean !== scene.text) updateScene(sceneId, { text: clean, voice_text: "" });
  logEvent({
    videoId: scene.video_id,
    stage: "voiceover",
    actor: user.name,
    message: clean && clean !== scene.text ? `Сцена ${scene.idx + 1}: текст изменён, переозвучка` : `Сцена ${scene.idx + 1}: переозвучка`,
  });
  updateScene(sceneId, { audio_status: "generating", audio_error: null });
  setVideoState(scene.video_id, "voiceover", "generating", `Агент переозвучивает сцену ${scene.idx + 1}`);
  enqueue(scene.video_id, "voice.segment", { sceneId });
  done(scene.video_id);
}

/** Правка голоса словами («грустнее», «пауза перед „ничего“», «ударение в „звонят“») → новая подача и переозвучка. */
export async function reviseVoiceAction(sceneId: number, note: string) {
  const scene = getScene(sceneId);
  const clean = note.trim().slice(0, 500);
  if (!scene || !clean) return;
  const { user } = await editable(scene.video_id, ["voiceover"]);
  if (scene.audio_status === "generating") return;
  logEvent({ videoId: scene.video_id, stage: "voiceover", actor: user.name, message: `Сцена ${scene.idx + 1}, правка голоса: «${clean.slice(0, 200)}»` });
  updateScene(sceneId, { audio_status: "generating", audio_error: null });
  setVideoState(scene.video_id, "voiceover", "generating", `Агент правит подачу сцены ${scene.idx + 1}`);
  enqueue(scene.video_id, "voice.revise", { sceneId, note: clean });
  done(scene.video_id);
}

export async function approveVoiceoverAction(videoId: number) {
  // Идемпотентность: этап уже утверждён (повторный клик, повтор запроса) — ничего не делаем
  if (getVideo(videoId)?.stage !== "voiceover") return;
  const { user } = await editable(videoId, ["voiceover"]);
  assertAwaiting(videoId);
  const scenes = getScenes(videoId);
  if (scenes.some((s) => s.audio_status !== "ready")) throw new Error("Не все сцены озвучены");
  logEvent({ videoId, stage: "voiceover", actor: user.name, message: "Озвучка утверждена" });
  logApp({ level: "info", source: "video", message: `Озвучка утверждена — ${user.name}`, ref: `video:${videoId}` });
  setVideoState(videoId, "visual", "generating", "Агент пишет код сцен под длительность озвучки");
  for (const s of scenes) {
    updateScene(s.id, { code_status: "generating", autofix_attempts: 0, code_error: null });
    enqueue(videoId, "scene.code", { sceneId: s.id });
  }
  done(videoId);
}

/* ---------- Визуал ---------- */

export async function requestSceneChangesAction(sceneId: number, feedback: string) {
  const scene = getScene(sceneId);
  if (!scene || !feedback.trim()) return;
  const { user } = await editable(scene.video_id, ["visual"]);
  // Идемпотентность: сцена уже переписывается — повторный клик не ставит вторую оплату Opus
  if (scene.code_status === "generating") return;
  logEvent({
    videoId: scene.video_id,
    stage: "visual",
    actor: user.name,
    message: `Сцена ${scene.idx + 1}, правки: «${feedback.trim().slice(0, 200)}»`,
  });
  updateScene(sceneId, { code_status: "generating", autofix_attempts: 0, qa_rounds: 0, qa_notes: "" });
  setVideoState(scene.video_id, "visual", "generating", `Агент правит сцену ${scene.idx + 1}`);
  enqueue(scene.video_id, "scene.code", { sceneId, feedback: feedback.trim() });
  done(scene.video_id);
}

/** Сцены, написанные до появления автопроверки, отправить на проверку вручную. */
export async function queueQaAction(videoId: number, all = false) {
  await editable(videoId, ["visual"]);
  for (const s of getScenes(videoId)) {
    if (s.code_status === "ready" && (all ? s.qa_status !== "pending" && s.qa_status !== "reviewing" : s.qa_status === "none")) {
      updateScene(s.id, { qa_status: "pending", qa_rounds: 0 });
    }
  }
  refreshVisualStatus(videoId);
  done(videoId);
}

/**
 * Результат автопроверки сцены в браузере. Сначала текст (обрезан / за кадром) — это Opus чинит сразу.
 * Если текст в порядке, браузер присылает полотно 2×2 из ключевых кадров — его смотрит модель со зрением (задача scene.vqa).
 * Человеку сцена показывается только после проверки.
 */
export async function reportSceneQaAction(
  sceneId: number,
  codeVersion: number,
  issues: { text: string; frame: number; overflowPx: number; where: string }[],
  visual?: { sheet?: string; sheetAt?: number[]; sheetError?: string; noStable?: boolean; layout?: { kind: string; text: string; detail: string; frame: number }[] },
) {
  const scene = getScene(sceneId);
  if (!scene || scene.code_version !== codeVersion || scene.code_status !== "ready") return;
  if (scene.qa_status !== "pending") return;
  await editable(scene.video_id, ["visual"]);
  const clean = issues.slice(0, 6).map((i) => ({
    text: String(i.text).slice(0, 60),
    frame: Math.round(Number(i.frame) || 0),
    overflowPx: Math.round(Number(i.overflowPx) || 0),
    where: i.where === "контейнер" ? "контейнер" : "кадр",
  }));
  if (clean.length) {
    const notes = clean.map((i) => `«${i.text}» вылезает за ${i.where} на ${i.overflowPx} px (кадр ${i.frame})`).join("; ");
    settleQa(scene, {
      notes,
      label: "обрезанный текст",
      data: { issues: clean },
      feedback:
        `АВТОПРОВЕРКА: текст обрезан или выходит за пределы — ${notes}. ` +
        "Исправь: уменьши размер шрифта (считай от ширины доступной области, а не всего кадра), разреши перенос строк, " +
        "не ставь overflow:hidden на блоки с текстом, длинные слова дели на строки или уменьшай. Остальное в сцене сохрани.",
    });
  } else if (visual?.layout?.some((i) => i.kind === "overlap" || i.kind === "contrast")) {
    // Найдено кодом, без модели: точные дефекты раскладки — чиним до того, как платить за проверку кадров
    const layout = visual.layout.filter((i) => i.kind === "overlap" || i.kind === "contrast").slice(0, 6).map((i) => ({
      kind: i.kind === "contrast" ? "contrast" : "overlap",
      text: String(i.text).slice(0, 60),
      detail: String(i.detail).slice(0, 120),
      frame: Math.round(Number(i.frame) || 0),
    }));
    const notes = layout
      .map((i) => (i.kind === "overlap" ? `надпись «${i.text}» наезжает на «${i.detail}» (кадр ${i.frame})` : `«${i.text}» не читается: ${i.detail} (кадр ${i.frame})`))
      .join("; ");
    settleQa(scene, {
      notes,
      label: layout.every((i) => i.kind === "contrast") ? "низкий контраст" : "наложение надписей",
      data: { layout },
      feedback:
        `АВТОПРОВЕРКА РАСКЛАДКИ (замер в браузере): ${notes}.\n` +
        "Как исправить: каждой надписи — своя зона без пересечений (раскладка столбцом с отступами, считай высоты блоков, а не ставь всё absolute в одну точку); " +
        "выноски, штампы, кружки и линии не кладём поверх текста — сдвинь их в свободное место; " +
        "текст на светлом/жёлтом фоне — тёмный (BRAND.black), на тёмном — белый; приглушённые слова не бледнее контраста 4.5:1. Остальное в сцене сохрани.",
    });
  } else if (visual?.sheet) {
    const data = Buffer.from(visual.sheet, "base64");
    if (data.length > 4 * 1024 * 1024 || data[0] !== 0xff || data[1] !== 0xd8) throw new Error("Некорректное полотно кадров");
    const at = (visual.sheetAt ?? []).slice(0, 4).map((x) => Math.min(1, Math.max(0, Number(x) || 0)));
    const key = saveFile(`${scene.video_id}/qa/scene-${scene.id}-v${scene.code_version}-r${scene.qa_rounds}.jpg`, data);
    // Одной транзакцией: воркер не должен увидеть «проверяется» без задачи проверки
    db().transaction(() => {
      updateScene(sceneId, { qa_status: "reviewing" });
      // Фигуры поверх надписей (бывает задумано) — подсказка модели со зрением: проверить именно эти места
      const hints = (visual.layout ?? [])
        .filter((i) => i.kind === "covered")
        .slice(0, 4)
        .map((i) => `«${String(i.text).slice(0, 48)}» — ${String(i.detail).slice(0, 60)}`);
      enqueue(scene.video_id, "scene.vqa", { sceneId, version: scene.code_version, key, at, ...(hints.length ? { hints } : {}) });
    })();
  } else if (visual?.sheetError) {
    // Кадры не снялись — визуальную проверку не пропускаем молча: сцена помечается для человека
    updateScene(sceneId, { qa_status: "failed", qa_notes: `не удалось снять кадры для визуальной проверки: ${visual.sheetError.slice(0, 200)}` });
    logEvent({ videoId: scene.video_id, stage: "visual", actor: "Система", message: `Сцена ${scene.idx + 1}: кадры для визуальной проверки не сняты — ${visual.sheetError.slice(0, 200)}` });
    logApp({ level: "warn", source: "video", message: `Сцена ${scene.idx + 1}: кадры для визуальной проверки не сняты — ${visual.sheetError.slice(0, 200)}`, ref: `video:${scene.video_id}` });
  } else {
    settleQa(scene, null);
    if (visual?.noStable) {
      logEvent({ videoId: scene.video_id, stage: "visual", actor: "Система", message: `Сцена ${scene.idx + 1}: надписи всё время в движении — автопроверка кадров пропущена, смотрит человек` });
    }
  }
  refreshVisualStatus(scene.video_id);
  done(scene.video_id);
}

/** Вызывается из браузера, когда код сцены не скомпилировался или упал при проигрывании. */
export async function reportSceneErrorAction(sceneId: number, codeVersion: number, message: string) {
  const scene = getScene(sceneId);
  if (!scene || scene.code_version !== codeVersion || scene.code_status !== "ready") return { retry: false };
  await editable(scene.video_id, ["visual"]);
  if (scene.autofix_attempts >= env.maxAutoFixAttempts) {
    // Политика «любая ошибка стопает процесс»: ролик останавливается, остальные задачи снимаются.
    updateScene(sceneId, { code_status: "error", code_error: message.slice(0, 2000) });
    setVideoState(scene.video_id, "visual", "error", `Сцена ${scene.idx + 1} не собирается в браузере: ${message.slice(0, 200)}`);
    haltVideoJobs(scene.video_id, `Остановлено: ошибка сборки сцены ${scene.idx + 1}`);
    logEvent({
      videoId: scene.video_id,
      stage: "visual",
      actor: "Система",
      message: `Ошибка, ролик остановлен: сцена ${scene.idx + 1} не собирается в браузере`,
      data: { error: message.slice(0, 2000) },
    });
    logApp({ level: "error", source: "video", message: `Сцена ${scene.idx + 1} не собирается в браузере после ${env.maxAutoFixAttempts} автоисправлений — ролик остановлен: ${message.slice(0, 300)}`, ref: `video:${scene.video_id}` });
    done(scene.video_id);
    return { retry: false };
  }
  updateScene(sceneId, { code_status: "generating", autofix_attempts: scene.autofix_attempts + 1 });
  setVideoState(scene.video_id, "visual", "generating", `Агент чинит сцену ${scene.idx + 1}`);
  logEvent({
    videoId: scene.video_id,
    stage: "visual",
    actor: "Система",
    message: `Сцена ${scene.idx + 1}: ошибка в браузере → автоисправление ${scene.autofix_attempts + 1}/${env.maxAutoFixAttempts}`,
    data: { error: message.slice(0, 2000) },
  });
  enqueue(scene.video_id, "scene.code", { sceneId, compileError: message.slice(0, 2000) });
  logApp({ level: "warn", source: "video", message: `Сцена ${scene.idx + 1} упала в браузере, Opus чинит (${scene.autofix_attempts + 1}/${env.maxAutoFixAttempts}): ${message.slice(0, 300)}`, ref: `video:${scene.video_id}` });
  done(scene.video_id);
  return { retry: true };
}

export async function regenerateSceneAction(sceneId: number) {
  const scene = getScene(sceneId);
  if (!scene) return;
  await editable(scene.video_id, ["visual"]);
  if (scene.code_status === "generating") return;
  updateScene(sceneId, { code_status: "generating", autofix_attempts: 0, code: null });
  setVideoState(scene.video_id, "visual", "generating", `Агент заново пишет сцену ${scene.idx + 1}`);
  enqueue(scene.video_id, "scene.code", { sceneId });
  done(scene.video_id);
}

/** Сменить фон и перегенерировать все сцены (код сцен пишется заново — это платно). */
export async function setBgToneAndRegenerateAction(videoId: number, tone: "light" | "dark" | "any", characterId?: number | null, extraFeedback?: string) {
  const { user } = await editable(videoId, ["visual"]);
  const scenes = getScenes(videoId);
  // Идемпотентность: переделка уже идёт (хоть одна сцена пишется) — повтор не запускает вторую волну оплат
  if (scenes.some((s) => s.code_status === "generating")) throw new Error("Сцены уже переделываются — дождитесь окончания");
  const character = characterId ? getCharacter(characterId) : undefined;
  if (characterId && character?.status !== "ready") throw new Error("Персонаж не утверждён");
  updateVideo(videoId, { bg_tone: tone, character_id: character ? character.id : null });
  logEvent({
    videoId,
    stage: "visual",
    actor: user.name,
    message: `Переделка сцен: фон ${tone === "light" ? "светлый" : tone === "dark" ? "тёмный" : "как в стиле"}, персонаж ${character ? character.name : "нет"}${extraFeedback ? `, правки: «${extraFeedback.slice(0, 120)}»` : ""}`,
  });
  setVideoState(videoId, "visual", "generating", "Агент переписывает сцены под новый фон");
  for (const s of scenes) {
    updateScene(s.id, { code_status: "generating", autofix_attempts: 0, code_error: null, qa_status: "pending", qa_rounds: 0, qa_notes: "" });
    const toneText = tone === "light" ? "СВЕТЛЫЙ фон (белый/светло-серый), текст чёрный, акцент бордовый" : tone === "dark" ? "ТЁМНЫЙ фон" : "фон на усмотрение стиля";
    enqueue(videoId, "scene.code", {
      sceneId: s.id,
      feedback: `Перепиши сцену: ${toneText}.${character ? ` Используй персонажа ${character.name} по правилам MASCOT.` : ""}${extraFeedback ? ` ${extraFeedback}` : ""} Смысл и текст сцены сохрани, весь текст должен помещаться в кадр.`,
    });
  }
  done(videoId);
}

export async function approveVisualAction(videoId: number) {
  // Идемпотентность: этап уже утверждён (повторный клик, повтор запроса) — ничего не делаем
  if (getVideo(videoId)?.stage !== "visual") return;
  const { user } = await editable(videoId, ["visual"]);
  assertAwaiting(videoId);
  logEvent({ videoId, stage: "visual", actor: user.name, message: "Визуал утверждён" });
  logApp({ level: "info", source: "video", message: `Визуал утверждён — ${user.name}`, ref: `video:${videoId}` });
  setVideoState(videoId, "final", "awaiting_approval", "Финальный рендер в браузере");
  done(videoId);
}

/* ---------- Финал ---------- */

/** Скорость ролика: меняет и картинку, и голос (без изменения тона). MP4 другой скорости остаётся, но не утверждается. */
export async function setSpeedAction(videoId: number, speed: number) {
  const { user, video } = await editable(videoId, ["final"]);
  const v = Math.round(Math.min(2, Math.max(0.75, Number(speed) || 1)) * 100) / 100;
  if (v === video.speed) return;
  // Собранный MP4 не трогаем: он помечен своей скоростью; при возврате к ней снова актуален
  updateVideo(videoId, { speed: v });
  logEvent({ videoId, stage: "final", actor: user.name, message: `Скорость ролика: ${String(v).replace(".", ",")}×` });
  done(videoId);
}

/** Утвердить собранный MP4 — ролик переходит к выкладке. */
export async function approveFinalAction(videoId: number) {
  // Идемпотентность: этап уже утверждён (повторный клик, повтор запроса) — ничего не делаем
  if (getVideo(videoId)?.stage !== "final") return;
  const { user, video } = await editable(videoId, ["final"]);
  assertAwaiting(videoId);
  if (!video.final_key) throw new Error("Сначала соберите MP4");
  const meta = JSON.parse(video.final_meta || "{}") as { speed?: number };
  if (Math.abs((meta.speed ?? 1) - video.speed) > 0.001) throw new Error("Собранный MP4 сделан с другой скоростью — соберите заново или верните скорость");
  logEvent({ videoId, stage: "final", actor: user.name, message: "Финал утверждён" });
  logApp({ level: "info", source: "video", message: `Финал утверждён — ${user.name}`, ref: `video:${videoId}` });
  // Выкладка не обязательна: ролик готов; запланировать выход можно в любой момент кнопкой «Спланировать выкладку»
  setVideoState(videoId, "done", "done", "Ролик готов");
  done(videoId);
}

/** Спланировать выкладку готового ролика: план на 5 площадок + подписи от агента (идемпотентно) */
export async function planPublishAction(videoId: number) {
  const { user, video } = await editable(videoId);
  if (video.stage !== "done" && video.stage !== "publish") throw new Error("Выкладку можно планировать после утверждения финала");
  const durationSec = getScenes(videoId).reduce((n, s) => n + s.duration_sec, 0) / (video.speed || 1);
  ensurePosts(videoId, { durationSec, vertical: video.format === "9:16" });
  if (enqueue(videoId, "publish.captions", {})) {
    logEvent({ videoId, stage: "publish", actor: user.name, message: "Выкладка: агент пишет подписи под площадки" });
  }
  done(videoId);
  revalidatePath("/queue");
}

/** Облегчить готовый MP4 под лимит веса (пережатие на сервере, исходник не трогается). Идемпотентно. */
export async function lightenAction(videoId: number, targetMB: number) {
  const { user, video } = await editable(videoId);
  if (!video.final_key) throw new Error("Сначала соберите MP4");
  const mb = Math.round(Math.min(500, Math.max(5, Number(targetMB) || 45)));
  const cur = JSON.parse(video.light_meta || "{}") as { status?: string };
  if (cur.status === "working") return;
  if (enqueue(videoId, "video.lighten", { targetMB: mb, source: video.final_key })) {
    updateVideo(videoId, { light_meta: JSON.stringify({ status: "working", targetMB: mb, at: new Date().toISOString() }) });
    logEvent({ videoId, stage: video.stage, actor: user.name, message: `Облегчение MP4 до ${mb} МБ` });
  }
  done(videoId);
}

/* ---------- Корзина ---------- */

/** Удалить ролик в корзину (автор или админ). Задачи снимаются — дальше ничего не оплачивается. 30 дней можно вернуть. */
export async function trashVideoAction(videoId: number) {
  const { user, video } = await editable(videoId);
  if (video.deleted_at) return;
  trashVideo(videoId, user.id);
  logEvent({ videoId, stage: video.stage, actor: user.name, message: `Ролик удалён в корзину (можно вернуть ${TRASH_DAYS} дней)` });
  logApp({ level: "info", source: "video", message: `${user.name} удалил ролик в корзину`, ref: `video:${videoId}` });
  revalidatePath("/videos");
  revalidatePath("/queue");
  done(videoId);
}

export async function restoreVideoAction(videoId: number) {
  const { user, video } = await editable(videoId);
  if (!video.deleted_at) return;
  restoreVideo(videoId);
  logEvent({ videoId, stage: video.stage, actor: user.name, message: "Ролик восстановлен из корзины" });
  revalidatePath("/videos");
  done(videoId);
}

/* ---------- Обложка и прочее ---------- */

export async function generateCoverAction(videoId: number, headline: string, prompt: string) {
  const { user } = await editable(videoId);
  // Идемпотентность: одинаковый запрос обложки, пока предыдущий в работе, второй раз не ставится
  if (!enqueue(videoId, "cover.generate", { headline: headline.trim(), prompt: prompt.trim() })) return;
  logEvent({ videoId, stage: "cover", actor: user.name, message: "Запрошена обложка" });
  done(videoId);
}

/** Сохранить стиль готового ролика в библиотеку: паспорт по коду сцен + 2–3 сцены как образцы. */
export async function createStyleFromVideoAction(videoId: number, name: string) {
  const { user, video } = await editable(videoId);
  const scenes = getScenes(videoId).filter((s) => s.code_status === "ready" && s.code);
  if (scenes.length < 2) throw new Error("Нужно хотя бы 2 готовые сцены");
  // Образцы: первая сцена (хук), самая насыщенная середина и последняя (CTA)
  const middle = scenes.slice(1, -1).sort((a, b) => (b.code?.length ?? 0) - (a.code?.length ?? 0))[0];
  const picks = [scenes[0], middle, scenes[scenes.length - 1]].filter((s, i, a) => s && a.indexOf(s) === i);
  const id = createStyle({
    name: name.trim() || video.rubric || video.title,
    description: `По ролику ${video.title}`,
    source: "video",
    sourceVideoId: videoId,
    examples: picks.map((s) => s!.code!),
    createdBy: user.id,
  });
  enqueueStyleJob(id);
  logEvent({ videoId, stage: video.stage, actor: user.name, message: `Стиль сохранён в библиотеку: «${name.trim()}»` });
  redirect(`/library/styles/${id}`);
}

/** Субтитры — наложение поверх ролика, как логотипы: менять можно до выкладки. */
export async function saveSubtitlesAction(videoId: number, settings: unknown) {
  const { user, video } = await editable(videoId, ["script", "voice", "voiceover", "visual", "final"]);
  const clean = sanitizeSubtitles(settings, getScenes(videoId).map((s) => s.id));
  const before = parseSubtitles(video.subtitles_json);
  updateVideo(videoId, { subtitles_json: JSON.stringify(clean) });
  if (before.enabled !== clean.enabled) {
    logEvent({ videoId, stage: video.stage, actor: user.name, message: clean.enabled ? "Субтитры включены" : "Субтитры выключены" });
  }
  done(videoId);
}

/** Логотипы — наложение поверх ролика: их можно менять до выкладки, генерацию это не трогает. */
export async function saveOverlaysAction(videoId: number, overlays: unknown) {
  const { user, video } = await editable(videoId, ["script", "voice", "voiceover", "visual", "final"]);
  const clean = sanitizeOverlays(overlays, getScenes(videoId).map((s) => s.id));
  const before = (JSON.parse(video.overlays_json) as unknown[]).length;
  updateVideo(videoId, { overlays_json: JSON.stringify(clean) });
  if (before !== clean.length) {
    logEvent({ videoId, stage: video.stage, actor: user.name, message: `Логотипов на ролике: ${clean.length}` });
  }
  done(videoId);
}

export async function cancelVideoAction(videoId: number) {
  const { user, video } = await editable(videoId);
  setVideoState(videoId, video.stage as VideoRow["stage"], "cancelled", "Отменён автором");
  haltVideoJobs(videoId, "Ролик отменён"); // выполняющиеся запросы прервёт воркер
  logEvent({ videoId, stage: video.stage, actor: user.name, message: "Ролик отменён" });
  done(videoId);
}

/** Ручной перезапуск этапа после ошибки: повторяется только незавершённая работа текущего этапа. */
export async function restartStageAction(videoId: number) {
  const { user, video } = await editable(videoId);
  if (video.status !== "error") return;
  logEvent({ videoId, stage: video.stage, actor: user.name, message: "Этап перезапущен вручную" });
  if (video.stage === "script" && video.refs_status === "error") {
    setVideoState(videoId, "script", "generating", "Агент изучает референсы");
    enqueue(videoId, "refs.analyze");
  } else if (video.stage === "script") {
    setVideoState(videoId, "script", "generating", "Агент пишет сценарий");
    enqueue(videoId, "script.generate");
  } else if (video.stage === "voice") {
    setVideoState(videoId, "voice", "generating", "Агент озвучивает хук разными голосами");
    enqueue(videoId, "voice.samples");
  } else if (video.stage === "voiceover") {
    const pending = getScenes(videoId).filter((s) => s.audio_status !== "ready");
    setVideoState(videoId, "voiceover", "generating", "Агент озвучивает сцены");
    for (const s of pending) {
      updateScene(s.id, { audio_status: "generating", audio_error: null });
      enqueue(videoId, "voice.segment", { sceneId: s.id });
    }
    if (pending.length === 0) setVideoState(videoId, "voiceover", "awaiting_approval");
  } else if (video.stage === "visual") {
    const pending = getScenes(videoId).filter((s) => s.code_status !== "ready");
    setVideoState(videoId, "visual", "generating", "Агент пишет код сцен");
    for (const s of pending) {
      updateScene(s.id, { code_status: "generating", autofix_attempts: 0, code_error: null });
      enqueue(videoId, "scene.code", { sceneId: s.id });
    }
    if (pending.length === 0) setVideoState(videoId, "visual", "awaiting_approval");
  } else {
    setVideoState(videoId, video.stage, "awaiting_approval");
  }
  done(videoId);
}
