import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { logApp } from "@/lib/applog";
import { env } from "@/lib/env";
import { complete, completeJson, generateImage } from "@/lib/llm";
import { linkedPagesBlock } from "@/lib/links";
import { AUDIT_SYSTEM, AuditSchema, SCRIPT_SYSTEM, ScriptSchema, auditUserPrompt, scriptUserPrompt, type Audit, type Script } from "@/lib/prompts/script";
import {
  FPS,
  formatSize,
  sanitizeSceneCode,
  sceneCodeSystem,
  sceneCodeUser,
  applySceneEdits,
} from "@/lib/prompts/scene-code";
import {
  getScene,
  getScenes,
  scriptFeedback,
  getVideo,
  logEvent,
  replaceScenes,
  setVideoState,
  updateScene,
  updateVideo,
  type JobRow,
} from "@/lib/repo";
import { saveFile } from "@/lib/storage";
import { synthesize } from "@/lib/tts";
import { listRefs, refsForGeneration } from "@/lib/refs";
import { getStyle } from "@/lib/styles";
import { getCharacter } from "@/lib/characters";
import { visualCapabilities } from "@/lib/prompts/capabilities";
import { PASSPORT_SYSTEM, PassportSchema, parsePassport, passportToText } from "@/lib/prompts/style";
import { styleContext } from "@/lib/prompts/scene-code";
import { readFile } from "@/lib/storage";
import { enqueue } from "@/lib/repo";
import { voiceOptions } from "@/lib/voices";
import * as Babel from "@babel/standalone";
import type { Checks, Hook, VoiceSample } from "@/lib/types";
import { settleQa } from "@/lib/qa";
import { sameWords, ttsInput } from "@/lib/voice-tags";
import { CAPTIONS_SYSTEM, CaptionsSchema, captionsUser } from "@/lib/prompts/captions";
import { getPosts, updatePost } from "@/lib/publish";
import { VOICE_REVISE_SYSTEM, VoiceReviseSchema, voiceReviseUser } from "@/lib/prompts/voice-revise";
import { VISUAL_REVIEW_SYSTEM, VisualReviewSchema, blockingIssues, issueLabel, minScores, visualReviewUser } from "@/lib/prompts/visual-review";

type Payload = Record<string, unknown>;

export async function handleJob(job: JobRow, signal: AbortSignal) {
  const payload = JSON.parse(job.payload) as Payload;
  switch (job.kind) {
    case "script.generate":
      return generateScript(job.video_id, job.id, signal);
    case "scene.code":
      return generateSceneCode(job.video_id, payload, signal);
    case "cover.generate":
      return generateCover(job.video_id, payload, signal);
    case "voice.samples":
      return generateVoiceSamples(job.video_id, signal);
    case "voice.segment":
      return generateVoiceSegment(job.video_id, payload, signal);
    case "refs.analyze":
      return analyzeVideoRefs(job.video_id, signal);
    case "scene.vqa":
      return reviewSceneVisual(job.video_id, payload, signal);
    case "voice.revise":
      return reviseVoice(job.video_id, payload, signal);
    case "publish.captions":
      return generateCaptions(job.video_id, payload, signal);
    case "video.lighten":
      return lightenVideo(job.video_id, payload, signal);
    default:
      throw new Error(`Неизвестный тип задачи: ${job.kind}`);
  }
}

/* ---------- Сценарий ---------- */

async function generateScript(videoId: number, jobId: number, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video) return;
  const edits = scriptFeedback(videoId, jobId);
  const feedback = edits.at(-1);
  const brief = edits.length
    ? [video.idea, "Правки автора по порядку. При конфликте действует более поздняя правка. Количество и содержание обязательны даже при превышении длительности.", ...edits.map((edit, i) => String(i + 1) + ". " + edit)].join("\n")
    : video.idea;

  let revision: { previous: Script; feedback: string } | undefined;
  if (feedback) {
    const scenes = getScenes(videoId);
    revision = {
      feedback,
      previous: {
        title: video.title,
        hooks: JSON.parse(video.hooks_json) as Hook[],
        scenes: scenes.map((s) => ({ text: s.text, visual: s.visual, durationSec: s.duration_sec })),
        checks: JSON.parse(video.checks_json) as Script["checks"],
      },
    };
  }

  setVideoState(videoId, "script", "generating", feedback ? "Агент вносит правки" : "Агент пишет сценарий");
  // Ссылки из идеи/материалов — скачиваем сами: модель сценария в интернет не ходит
  const links = await linkedPagesBlock(`${video.idea}\n${video.materials ?? ""}`, signal);
  if (links.pages.length) {
    logEvent({
      videoId,
      stage: "script",
      actor: "Система",
      message: `Ссылки из материалов: ${links.pages.map((p) => (p.ok ? `✓ ${p.url}` : `✗ ${p.url} (${p.error})`)).join("; ")}`.slice(0, 600),
    });
  }
  const withLinks = links.block ? { ...video, materials: `${video.materials ?? ""}\n\n${links.block}` } : video;
  const r = await completeJson({
    model: env.modelScript,
    system: SCRIPT_SYSTEM,
    user: scriptUserPrompt({ ...withLinks, idea: brief }, revision, styleTextFor(video), capabilitiesFor(video)),
    parse: (v) => ScriptSchema.parse(v),
    maxTokens: 12000,
    signal,
  });
  let s = r.value;
  logEvent({
    videoId,
    stage: "script",
    actor: "Агент",
    message: feedback ? `Сценарий v${video.script_version + 1}: внесены правки` : `Сгенерировано ${s.hooks.length} хука и сценарий из ${s.scenes.length} сцен`,
    cost: r.cost,
    durationMs: r.durationMs,
    data: { model: r.model, usage: r.usage },
  });

  // Независимая сверка с идеей: требования автора не должны теряться молча
  setVideoState(videoId, "script", "generating", "Проверяю, что в сценарии есть всё из идеи");
  let audit = await auditScript(videoId, brief, s, signal);
  const gaps = (a: Audit) => a.requirements.filter((x) => x.status !== "ok");
  if (gaps(audit).length) {
    const list = gaps(audit).map((x) => `«${x.requirement}» — ${x.status === "missing" ? "нет" : "частично"}: ${x.note}`).join("; ");
    setVideoState(videoId, "script", "generating", "В сценарии не хватает требуемого — агент дописывает");
    logEvent({ videoId, stage: "script", actor: "Система", message: `Сверка с идеей: не выполнено — ${list.slice(0, 400)}. Агент дописывает` });
    const r2 = await completeJson({
      model: env.modelScript,
      system: SCRIPT_SYSTEM,
      user: scriptUserPrompt({ ...withLinks, idea: brief }, {
        previous: s,
        feedback: `ПРОВЕРКА НАШЛА ПРОПУСКИ — добавь недостающее ПОЛНОСТЬЮ, не сокращай и не заменяй анонсом, даже если ролик станет длиннее цели: ${list}`,
      }, styleTextFor(video), capabilitiesFor(video)),
      parse: (v) => ScriptSchema.parse(v),
      maxTokens: 12000,
      signal,
    });
    s = r2.value;
    logEvent({ videoId, stage: "script", actor: "Агент", message: `Сценарий дописан: ${s.scenes.length} сцен`, cost: r2.cost, durationMs: r2.durationMs, data: { model: r2.model } });
    audit = await auditScript(videoId, brief, s, signal);
  }

  if (edits.length && gaps(audit).length) {
    throw new Error("Сценарий требует доработки: " + gaps(audit).map(x => x.requirement + " — " + x.note).join("; "));
  }

  // Длительность считает система, а не агент
  const totalSec = Math.round(s.scenes.reduce((n, x) => n + x.durationSec, 0));
  const fit = video.target_sec
    ? { targetSec: video.target_sec, totalSec, ok: Math.abs(totalSec - video.target_sec) <= video.target_sec * 0.15 }
    : undefined;
  const checks: Checks = {
    ...s.checks,
    requirements: audit.requirements.map((x) => ({
      status: x.status === "ok" ? "ok" : "warn",
      note: `${x.requirement} — ${x.status === "ok" ? "есть" : x.status === "partial" ? "ЧАСТИЧНО" : "НЕТ"}${x.note ? `: ${x.note}` : ""}`,
    })),
    fit,
    timing: fit
      ? { status: fit.ok ? "ok" : "warn", note: `${fmtSec(totalSec)} при цели ${fmtSec(fit.targetSec)}${fit.ok ? "" : " — не помещается в выбранное время"}` }
      : s.checks.timing,
  };

  const hooks = [...s.hooks].sort((a, b) => b.score - a.score);
  replaceScenes(videoId, s.scenes);
  updateVideo(videoId, {
    title: s.title,
    hooks_json: JSON.stringify(hooks),
    selected_hook: 0,
    checks_json: JSON.stringify(checks),
    script_version: video.script_version + 1,
  });
  setVideoState(videoId, "script", "awaiting_approval");
  if (fit && !fit.ok) {
    logEvent({ videoId, stage: "script", actor: "Система", message: `Не помещается в ${fmtSec(fit.targetSec)}: со всем требуемым выходит ${fmtSec(totalSec)} — нужно решение человека` });
  }
}

async function auditScript(videoId: number, idea: string, s: Script, signal: AbortSignal): Promise<Audit> {
  const a = await completeJson({
    model: env.modelScript,
    system: AUDIT_SYSTEM,
    user: auditUserPrompt(idea, s),
    parse: (v) => AuditSchema.parse(v),
    maxTokens: 3000,
    signal,
  });
  const miss = a.value.requirements.filter((x) => x.status !== "ok").length;
  logEvent({
    videoId,
    stage: "script",
    actor: "Система",
    message: `Сверка с идеей: требований ${a.value.requirements.length}, ${miss ? `не выполнено ${miss}` : "всё на месте"}`,
    cost: a.cost,
    durationMs: a.durationMs,
  });
  return a.value;
}

function fmtSec(sec: number) {
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, "0")}`;
}

/* ---------- Код сцены (Opus) ---------- */

async function generateSceneCode(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  const scene = getScene(Number(payload.sceneId));
  if (!video || !scene) return;
  const feedback = typeof payload.feedback === "string" ? payload.feedback : undefined;
  const compileError = typeof payload.compileError === "string" ? payload.compileError : undefined;
  const { width, height } = formatSize(video.format);

  updateScene(scene.id, { code_status: "generating", code_error: null });
  const style = video.style_id ? getStyle(video.style_id) : undefined;
  const refImages = loadRefImages(refsForGeneration(videoId, video.style_id), 6);
  const prefixText = styleContext({
    passportText: textOf(video.passport_json),
    stylePassportText: style ? textOf(style.passport_json) : undefined,
    examples: style ? (JSON.parse(style.examples_json) as string[]).slice(0, 2) : undefined,
    hasImages: refImages.length > 0,
  });
  try {
    const ask = (fullRewrite: boolean) =>
      complete({
        model: env.modelCode,
        system: sceneCodeSystem(),
        prefixText,
        images: refImages,
        user: sceneCodeUser({ ...video, mascotName: video.character_id ? getCharacter(video.character_id)?.name ?? null : null, kit: style?.kit ?? null, bgSet: style?.bg_set ?? null }, getScenes(videoId), scene, {
          fps: FPS,
          width,
          height,
          previousCode: scene.code,
          feedback,
          compileError,
          fullRewrite,
        }),
        // Платим только за реально сгенерированные токены: высокий потолок не дороже, а обрезанный код — выброшенные деньги
        maxTokens: 24000,
        reasoningEffort: "low",
        signal,
      });
    // Правка существующей сцены — точечными блоками SEARCH/REPLACE (в разы меньше выходных токенов).
    // Не применились — один запрос полного кода.
    const isFix = !!scene.code && !!(feedback || compileError);
    let r = await ask(!isFix);
    if (signal.aborted) throw new Error("Прервано: ролик остановлен");
    let raw = r.value;
    if (isFix) {
      const patched = applySceneEdits(scene.code!, r.value);
      if (patched) raw = patched;
      else if (!/export\s+const\s+Scene\s*/.test(r.value)) {
        logEvent({ videoId, stage: "visual", actor: "Агент", message: `Сцена ${scene.idx + 1}: точечная правка не применилась — переписываю сцену целиком`, cost: r.cost, durationMs: r.durationMs, data: { raw: r.value.slice(0, 3000), usage: r.usage } });
        r = await ask(true);
        if (signal.aborted) throw new Error("Прервано: ролик остановлен");
        raw = r.value;
      }
    }
    // Запрос оборвали остановкой ролика — недописанный код не проверяем и не сохраняем
    const code = sanitizeSceneCode(raw);
    if (!/export\s+const\s+Scene\s*/.test(code)) {
      logEvent({
        videoId,
        stage: "visual",
        actor: "Агент",
        message: `Сцена ${scene.idx + 1}: ответ без компонента Scene`,
        cost: r.cost,
        durationMs: r.durationMs,
        data: { raw: r.value.slice(0, 4000), usage: r.usage },
      });
      throw new Error("Модель не вернула компонент Scene");
    }
    // Тот же Babel, что в браузере: синтаксически битый код не сохраняем и не отправляем пользователю.
    const syntaxError = checkSceneSyntax(code);
    if (syntaxError) {
      logEvent({
        videoId,
        stage: "visual",
        actor: "Агент",
        message: `Сцена ${scene.idx + 1}: код с синтаксической ошибкой`,
        cost: r.cost,
        durationMs: r.durationMs,
        data: { error: syntaxError, raw: r.value.slice(0, 4000) },
      });
      throw new Error(`Сцена ${scene.idx + 1}: синтаксическая ошибка в коде — ${syntaxError.slice(0, 200)}`);
    }
    updateScene(scene.id, {
      code,
      code_version: scene.code_version + 1,
      code_status: "ready",
      code_error: null,
      autofix_attempts: compileError ? scene.autofix_attempts : 0,
      // Новая версия кода — снова на автопроверку в браузере, прежде чем показать человеку
      qa_status: "pending",
    });
    logEvent({
      videoId,
      stage: "visual",
      actor: "Агент",
      message: compileError
        ? `Сцена ${scene.idx + 1}: исправлена ошибка компиляции`
        : feedback
          ? `Сцена ${scene.idx + 1}: правки применены (v${scene.code_version + 1})`
          : `Сцена ${scene.idx + 1}: код сгенерирован`,
      cost: r.cost,
      durationMs: r.durationMs,
      data: { model: r.model, usage: r.usage },
    });
  } catch (e) {
    updateScene(
      scene.id,
      signal.aborted
        ? { code_status: "none" }
        : { code_status: "error", code_error: e instanceof Error ? e.message : String(e) },
    );
    throw e;
  }
  refreshVisualStatus(videoId);
}

/** Этап «Визуал» ждёт аппрува, когда у всех сцен готов код. */
export function refreshVisualStatus(videoId: number) {
  const video = getVideo(videoId);
  if (!video || video.stage !== "visual") return;
  // Остановленный ролик (ошибка или отмена) статус не меняет — только ручной перезапуск.
  if (video.status === "error" || video.status === "cancelled") return;
  const scenes = getScenes(videoId);
  if (scenes.some((s) => s.code_status === "generating" || s.code_status === "none")) {
    setVideoState(videoId, "visual", "generating", "Агент пишет код сцен");
  } else if (scenes.some((s) => s.code_status === "error")) {
    setVideoState(videoId, "visual", "error", "Не удалось собрать одну из сцен");
  } else if (scenes.some((s) => s.qa_status === "pending" || s.qa_status === "reviewing")) {
    setVideoState(videoId, "visual", "generating", "Автопроверка сцен в браузере — держите страницу открытой");
  } else {
    setVideoState(videoId, "visual", "awaiting_approval");
  }
}

/* ---------- Визуальная проверка кадров (модель со зрением) ---------- */

/**
 * Полотно 2×2 ключевых кадров сцены → Gemini ставит оценки и перечисляет проблемы.
 * Чинить отправляем только серьёзные проблемы с низкой оценкой (blockingIssues), остальное — заметка.
 */
async function reviewSceneVisual(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  const scene = getScene(Number(payload.sceneId));
  if (!video || !scene) return;
  // Пока кадры ждали в очереди, сцену могли переписать — тогда проверяет уже новая версия
  if (scene.code_version !== Number(payload.version) || scene.qa_status !== "reviewing" || scene.code_status !== "ready") return;
  const sheet = readFile(String(payload.key));
  if (!sheet) throw new Error(`Сцена ${scene.idx + 1}: полотно кадров не найдено`);
  const at = Array.isArray(payload.at) && payload.at.length ? (payload.at as number[]) : [0.2, 0.45, 0.7, 0.95];
  const style = video.style_id ? getStyle(video.style_id) : undefined;
  const scenes = getScenes(videoId);
  const r = await completeJson({
    model: env.modelVision,
    system: VISUAL_REVIEW_SYSTEM,
    user: visualReviewUser({
      videoTitle: video.title,
      sceneNo: scene.idx + 1,
      scenesTotal: scenes.length,
      durationSec: scene.duration_sec,
      narration: scene.text,
      visual: scene.visual,
      at,
      styleName: style?.name,
      styleText: [style ? textOf(style.passport_json) : undefined, textOf(video.passport_json)].filter(Boolean).join("\n\n") || undefined,
      bgTone: video.bg_tone ?? "light",
      kit: style?.kit ?? null,
      mascotName: video.character_id ? getCharacter(video.character_id)?.name ?? null : null,
      hints: Array.isArray(payload.hints) ? (payload.hints as unknown[]).map(String).slice(0, 4) : undefined,
    }),
    images: [{ mime: "image/jpeg", data: sheet }],
    parse: (v) => VisualReviewSchema.parse(v),
    maxTokens: 6000,
    signal,
  });
  const review = r.value;
  const min = minScores(review);
  const blocking = blockingIssues(review);
  const sec = (n: number) => `${((at[n - 1] ?? 0) * scene.duration_sec).toFixed(1)} с`;
  const where = (frames: number[]) => (frames.length ? ` (кадры ${frames.join(", ")}: ${frames.map(sec).join(", ")})` : "");
  logEvent({
    videoId,
    stage: "visual",
    actor: "Агент",
    message:
      `Сцена ${scene.idx + 1}: проверка кадров — стиль ${min.style}, соответствие ${min.brief}, читаемость ${min.readability}, композиция ${min.composition} из 10` +
      (blocking.length ? `; серьёзных проблем: ${blocking.length}` : review.issues.length ? `; мелочей: ${review.issues.length} (не правим)` : ""),
    cost: r.cost,
    durationMs: r.durationMs,
    data: { model: r.model, review, sheet: payload.key },
  });
  const qa_visual = JSON.stringify({ min, summary: review.summary, issues: review.issues, blocking: blocking.length, sheet: payload.key });
  settleQa(
    getScene(scene.id)!,
    blocking.length
      ? {
          label: "проблемы в кадрах",
          notes: blocking.map((i) => `${issueLabel(i)}: ${i.what}${where(i.frames)}`).join("; "),
          data: { issues: blocking },
          feedback:
            "ВИЗУАЛЬНАЯ ПРОВЕРКА КАДРОВ нашла дефекты, которые увидит зритель:\n" +
            blocking.map((i, k) => `${k + 1}. ${issueLabel(i)}${where(i.frames)}: ${i.what}. Как исправить: ${i.fix || "на твоё усмотрение"}`).join("\n") +
            "\nИсправь именно это. Всё остальное в сцене (текст, порядок, тайминг, стиль) сохрани.",
        }
      : null,
    { qa_visual },
  );
  refreshVisualStatus(videoId);
}

/* ---------- Подписи к публикации (дешёвая модель) ---------- */

/** Подписи под каждую площадку. Заполняет только пустые поля (правки человека не затирает), overwrite — переписать все. */
async function generateCaptions(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video) return;
  const scenes = getScenes(videoId);
  const hooks = JSON.parse(video.hooks_json || "[]") as Hook[];
  const r = await completeJson({
    model: env.modelVision,
    system: CAPTIONS_SYSTEM,
    user: captionsUser({
      title: video.title,
      type: video.type,
      rubric: video.rubric,
      hook: hooks[0]?.text ?? "",
      scenes: scenes.map((s) => s.text),
      durationSec: scenes.reduce((n, s) => n + s.duration_sec, 0) / (video.speed || 1),
    }),
    parse: (v) => CaptionsSchema.parse(v),
    maxTokens: 4000,
    signal,
  });
  const overwrite = payload.overwrite === true;
  for (const post of getPosts(videoId)) {
    const c = r.value[post.platform] as { caption?: string; title?: string; description?: string };
    const caption = (c.caption ?? c.description ?? "").trim();
    const title = (c.title ?? "").trim();
    updatePost(post.id, {
      ...(overwrite || !post.caption.trim() ? { caption } : {}),
      ...(overwrite || !post.title.trim() ? { title: title || video.title.slice(0, 90) } : {}),
    });
  }
  logEvent({ videoId, stage: "publish", actor: "Агент", message: "Подписи к публикации готовы для 5 площадок", cost: r.cost, durationMs: r.durationMs, data: { model: r.model } });
}

/* ---------- Облегчение MP4 (ffmpeg на сервере) ---------- */

/**
 * Пережать готовый MP4 под целевой вес. Битрейт считается из размера и длительности; при низком битрейте —
 * 720p (на телефоне почти не видно). Если вышло больше цели — одна попытка с меньшим битрейтом.
 * Ошибка не останавливает готовый ролик: записывается в light_meta и в журнал.
 */
async function lightenVideo(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video?.final_key) return;
  const targetMB = Math.min(500, Math.max(5, Number(payload.targetMB) || 45));
  const meta = JSON.parse(video.final_meta || "{}") as { durationSec?: number };
  const durationSec = meta.durationSec || getScenes(videoId).reduce((n, s) => n + s.duration_sec, 0) / (video.speed || 1);
  const src = path.join(env.dataDir, "files", video.final_key);
  const key = `${videoId}/final-light-${Date.now()}.mp4`;
  const out = path.join(env.dataDir, "files", key);
  const t0 = Date.now();
  updateVideo(videoId, { light_meta: JSON.stringify({ status: "working", targetMB, at: new Date().toISOString() }) });
  try {
    let factor = 0.92;
    let bytes = 0;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const totalKbps = ((targetMB * 1024 * 1024 * 8) / durationSec / 1000) * factor;
      const audioKbps = 96;
      const videoKbps = Math.max(250, Math.floor(totalKbps - audioKbps));
      const scale = videoKbps < 1500 ? (video.format === "9:16" ? "scale=720:-2" : "scale=-2:720") : "scale=trunc(iw/2)*2:trunc(ih/2)*2";
      await runFfmpeg(
        ["-y", "-i", src, "-vf", scale, "-c:v", "libx264", "-preset", "veryfast", "-b:v", `${videoKbps}k`, "-maxrate", `${Math.round(videoKbps * 1.3)}k`, "-bufsize", `${videoKbps * 2}k`, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", `${audioKbps}k`, "-movflags", "+faststart", "-threads", "1", out],
        signal,
      );
      bytes = fs.statSync(out).size;
      if (bytes <= targetMB * 1024 * 1024) break;
      factor *= 0.85;
    }
    if (bytes > targetMB * 1024 * 1024) throw new Error(`Не удалось уложиться в ${targetMB} МБ (вышло ${(bytes / 1024 / 1024).toFixed(1)} МБ)`);
    updateVideo(videoId, { light_key: key, light_meta: JSON.stringify({ status: "ready", targetMB, bytes, at: new Date().toISOString() }) });
    logEvent({ videoId, stage: "final", actor: "Система", message: `Облегчённая версия: ${(bytes / 1024 / 1024).toFixed(1)} МБ (цель ${targetMB} МБ)`, durationMs: Date.now() - t0 });
  } catch (e) {
    fs.rmSync(out, { force: true });
    const msg = e instanceof Error ? e.message : String(e);
    updateVideo(videoId, { light_meta: JSON.stringify({ status: "error", targetMB, error: msg.slice(0, 300), at: new Date().toISOString() }) });
    logApp({ level: "error", source: "video", message: `Облегчение MP4 не удалось: ${msg.slice(0, 300)}`, ref: `video:${videoId}` });
  }
}

function runFfmpeg(args: string[], signal: AbortSignal): Promise<void> {
  return new Promise((ok, fail) => {
    const p = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args], { signal });
    let err = "";
    p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
    p.on("error", fail);
    p.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg: код ${code}. ${err.trim().slice(-300)}`))));
  });
}

/* ---------- Обложка ---------- */

async function generateCover(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video) return;
  const hooks = JSON.parse(video.hooks_json) as Hook[];
  const headline = (typeof payload.headline === "string" && payload.headline) || video.title;
  const extra = typeof payload.prompt === "string" ? payload.prompt : "";

  const prompt = `
Обложка для короткого видео компании ОТК (B2B-сервис проверки контрагентов в грузоперевозках).
Формат ${video.format}. Крупный заголовок на русском, ровно этот текст без ошибок: «${headline}».
Стиль: чистый корпоративный графический дизайн, чёрно-белая палитра и один акцентный цвет — бордовый #951817
(плашка под заголовком или акцентный элемент). Плоская графика или фотореалистичный грузовик/документы на нейтральном фоне.
Без других цветов, без неона, без градиентов, без мелкого текста, без водяных знаков, без логотипов других компаний.
Тема ролика: ${hooks[video.selected_hook ?? 0]?.text ?? video.idea}.
${extra}`.trim();

  const r = await generateImage({ model: env.modelCover, prompt, aspectRatio: video.format, signal });
  const ext = r.value.mime.includes("jpeg") ? "jpg" : r.value.mime.split("/")[1] || "png";
  const key = `${videoId}/cover-${Date.now()}.${ext}`;
  saveFile(key, r.value.data);
  updateVideo(videoId, { cover_path: key });
  logEvent({
    videoId,
    stage: "cover",
    actor: "Агент",
    message: "Сгенерирована обложка",
    cost: r.cost,
    durationMs: r.durationMs,
    data: { model: r.model, usage: r.usage, key },
  });
}

export function checkSceneSyntax(code: string): string | null {
  try {
    const source = code.replace(/export\s+(const|function)\s+Scene/, "$1 Scene");
    Babel.transform(source, { presets: ["react", "typescript"], filename: "scene.tsx" });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/* ---------- Голос: сэмплы хука разными голосами ---------- */

async function generateVoiceSamples(videoId: number, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video) return;
  const scenes = getScenes(videoId);
  const phrase = (scenes[0]?.text ?? video.title).trim();
  const samples: VoiceSample[] = [];
  let cost = 0;
  const t0 = Date.now();
  for (const v of voiceOptions()) {
    const r = await synthesize(phrase, v.id, signal);
    cost += r.cost;
    samples.push({ voiceId: v.id, name: v.name, key: r.key, duration: r.duration });
  }
  updateVideo(videoId, { voice_samples_json: JSON.stringify(samples) });
  setVideoState(videoId, "voice", "awaiting_approval");
  logEvent({
    videoId,
    stage: "voice",
    actor: "Агент",
    message: `Озвучен хук ${samples.length} голосами для выбора`,
    cost,
    durationMs: Date.now() - t0,
  });
}

/* ---------- Озвучка: сегмент на сцену, длительность сцены = длительность аудио ---------- */

async function generateVoiceSegment(videoId: number, payload: Payload, signal: AbortSignal) {
  const video = getVideo(videoId);
  const scene = getScene(Number(payload.sceneId));
  if (!video || !scene || !video.voice_id) return;
  updateScene(scene.id, { audio_status: "generating", audio_error: null });
  try {
    const t0 = Date.now();
    // Текст с подачей (аудиотеги, ударения), если его слова совпадают с текстом сцены
    const input = ttsInput(scene);
    const r = await synthesize(input, video.voice_id, signal);
    updateScene(scene.id, {
      audio_key: r.key,
      audio_text: input,
      audio_duration: r.duration,
      audio_status: "ready",
      audio_cached: r.cached ? 1 : 0,
      // Пауза 0,4 с после фразы, чтобы сцены не наезжали друг на друга
      duration_sec: Math.round((r.duration + 0.4) * 10) / 10,
    });
    logEvent({
      videoId,
      stage: "voiceover",
      actor: "Агент",
      message: `Сцена ${scene.idx + 1}: озвучено ${r.duration.toFixed(1)} с${r.cached ? " (из кеша)" : ""}`,
      cost: r.cost,
      durationMs: Date.now() - t0,
      data: { chars: r.chars },
    });
  } catch (e) {
    updateScene(
      scene.id,
      signal.aborted ? { audio_status: "none" } : { audio_status: "error", audio_error: e instanceof Error ? e.message : String(e) },
    );
    throw e;
  }
  refreshVoiceoverStatus(videoId);
}

/** Правка подачи голоса по описанию человека: дешёвая модель переставляет теги/ударения → переозвучка сегмента. */
async function reviseVoice(videoId: number, payload: Payload, signal: AbortSignal) {
  const scene = getScene(Number(payload.sceneId));
  const note = String(payload.note ?? "").trim();
  if (!scene || !note) return;
  const scenes = getScenes(videoId);
  updateScene(scene.id, { audio_status: "generating", audio_error: null });
  try {
    const r = await completeJson({
      model: env.modelVision,
      system: VOICE_REVISE_SYSTEM,
      user: voiceReviseUser({
        text: scene.text,
        current: ttsInput(scene),
        note,
        prev: scenes.find((x) => x.idx === scene.idx - 1)?.text,
        next: scenes.find((x) => x.idx === scene.idx + 1)?.text,
      }),
      parse: (v) => VoiceReviseSchema.parse(v),
      maxTokens: 2000,
      signal,
    });
    if (!sameWords(r.value.voice, scene.text)) {
      logEvent({ videoId, stage: "voiceover", actor: "Агент", message: `Сцена ${scene.idx + 1}: модель изменила слова в разметке подачи`, cost: r.cost, data: { voice: r.value.voice } });
      throw new Error(`Сцена ${scene.idx + 1}: правка подачи изменила слова текста — не применена. Попробуйте описать иначе.`);
    }
    updateScene(scene.id, { voice_text: r.value.voice.trim() });
    logEvent({
      videoId,
      stage: "voiceover",
      actor: "Агент",
      message: `Сцена ${scene.idx + 1}: подача изменена — ${r.value.note || r.value.voice}`.slice(0, 300),
      cost: r.cost,
      durationMs: r.durationMs,
      data: { model: r.model, voice: r.value.voice },
    });
  } catch (e) {
    updateScene(scene.id, signal.aborted ? { audio_status: "ready" } : { audio_status: "error", audio_error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
  await generateVoiceSegment(videoId, { sceneId: scene.id }, signal);
}

export function refreshVoiceoverStatus(videoId: number) {
  const video = getVideo(videoId);
  if (!video || video.stage !== "voiceover") return;
  if (video.status === "error" || video.status === "cancelled") return;
  const scenes = getScenes(videoId);
  if (scenes.every((s) => s.audio_status === "ready")) setVideoState(videoId, "voiceover", "awaiting_approval");
  else setVideoState(videoId, "voiceover", "generating", "Агент озвучивает сцены");
}

/* ---------- Референсы и стиль ---------- */

function textOf(passportJson: string | undefined): string | undefined {
  const p = parsePassport(passportJson ?? "");
  return p ? passportToText(p) : undefined;
}

function capabilitiesFor(video: { style_id: number | null; character_id: number | null; format: "9:16" | "16:9" }): string {
  const style = video.style_id ? getStyle(video.style_id) : undefined;
  const ch = video.character_id ? getCharacter(video.character_id) : undefined;
  return visualCapabilities({
    kit: style?.kit ?? null,
    bgSet: style?.bg_set ?? null,
    mascot: ch && ch.status === "ready" ? { name: ch.name, description: ch.description } : null,
    format: video.format,
  });
}

function styleTextFor(video: { style_id: number | null; passport_json: string }): string | undefined {
  const style = video.style_id ? getStyle(video.style_id) : undefined;
  const parts = [style ? textOf(style.passport_json) : undefined, textOf(video.passport_json)].filter(Boolean);
  return parts.length ? parts.join("\n") : undefined;
}

export function loadRefImages(refs: { key: string }[], max: number) {
  return refs.slice(0, max).flatMap((r) => {
    const data = readFile(r.key);
    if (!data) return [];
    const mime = r.key.endsWith(".png") ? "image/png" : r.key.endsWith(".webp") ? "image/webp" : "image/jpeg";
    return [{ mime, data }];
  });
}

/** Первый шаг ролика с референсами: стилевой паспорт по кадрам, затем — сценарий. */
async function analyzeVideoRefs(videoId: number, signal: AbortSignal) {
  const video = getVideo(videoId);
  if (!video) return;
  const refs = listRefs("video", videoId);
  updateVideo(videoId, { refs_status: "analyzing" });
  setVideoState(videoId, "script", "generating", "Агент изучает референсы");
  const images = loadRefImages(refs, 12);
  if (!images.length) throw new Error("Файлы референсов не найдены");
  const r = await completeJson({
    model: env.modelScript,
    system: PASSPORT_SYSTEM,
    user: `Референсы к ролику: ${[...new Set(refs.map((x) => x.source_name))].join(", ")}. Кадры в хронологическом порядке.`,
    images,
    parse: (v) => PassportSchema.parse(v),
    maxTokens: 4000,
    signal,
  });
  updateVideo(videoId, { passport_json: JSON.stringify(r.value), refs_status: "ready" });
  logEvent({
    videoId,
    stage: "input",
    actor: "Агент",
    message: `Изучены референсы (${images.length} кадров): ${r.value.summary.slice(0, 160)}`,
    cost: r.cost,
    durationMs: r.durationMs,
  });
  enqueue(videoId, "script.generate");
}
