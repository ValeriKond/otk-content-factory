import { enqueue, logEvent, updateScene } from "@/lib/repo";
import { logApp } from "@/lib/applog";
import type { SceneRow } from "@/lib/types";

/** Сколько раз автопроверка может отправить сцену Opus на исправление, прежде чем отдать человеку. */
export const MAX_QA_ROUNDS = 2;

export interface QaProblem {
  /** Коротко для журнала и подсказки человеку */
  notes: string;
  /** Что сказать Opus при исправлении */
  feedback: string;
  /** «обрезанный текст» / «проблемы в кадрах» — для журнала */
  label: string;
  data?: object;
}

/**
 * Итог автопроверки сцены: прошла → passed; есть проблема → на исправление (до MAX_QA_ROUNDS кругов),
 * потом failed с пометкой для человека. refreshVisualStatus вызывает вызывающий.
 */
export function settleQa(scene: SceneRow, problem: QaProblem | null, extra: Partial<SceneRow> = {}) {
  if (!problem) {
    updateScene(scene.id, { qa_status: "passed", qa_notes: "", ...extra });
    if (scene.qa_rounds > 0) {
      logEvent({ videoId: scene.video_id, stage: "visual", actor: "Система", message: `Сцена ${scene.idx + 1}: автопроверка пройдена после исправления` });
    }
    return;
  }
  if (scene.qa_rounds < MAX_QA_ROUNDS) {
    updateScene(scene.id, { qa_status: "pending", qa_rounds: scene.qa_rounds + 1, qa_notes: problem.notes, code_status: "generating", ...extra });
    logEvent({
      videoId: scene.video_id,
      stage: "visual",
      actor: "Система",
      message: `Сцена ${scene.idx + 1}: автопроверка — ${problem.label} → исправление ${scene.qa_rounds + 1}/${MAX_QA_ROUNDS}`,
      data: problem.data,
    });
    enqueue(scene.video_id, "scene.code", { sceneId: scene.id, feedback: problem.feedback });
  } else {
    updateScene(scene.id, { qa_status: "failed", qa_notes: problem.notes, ...extra });
    logEvent({
      videoId: scene.video_id,
      stage: "visual",
      actor: "Система",
      message: `Сцена ${scene.idx + 1}: после ${MAX_QA_ROUNDS} исправлений осталось — ${problem.label}; нужен взгляд человека`,
      data: problem.data,
    });
    logApp({ level: "warn", source: "video", message: `Сцена ${scene.idx + 1}: автопроверка не справилась за ${MAX_QA_ROUNDS} круга (${problem.label}) — ${problem.notes.slice(0, 300)}`, ref: `video:${scene.video_id}` });
  }
}
