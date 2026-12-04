import fs from "node:fs";
import path from "node:path";
/**
 * Воркер очереди. Отдельный процесс рядом с веб-приложением, общая SQLite-база.
 * Ходит только во внешние API (RouterAI). Тяжёлого рендера здесь нет: превью и сборка видео — в браузере пользователя.
 *
 * Политика ошибок: ЛЮБАЯ ошибка останавливает весь ролик. Остальные задачи ролика снимаются из очереди,
 * выполняющиеся запросы к модели прерываются. Продолжение — только вручную («Перезапустить этап»).
 */
import { env } from "@/lib/env";
import {
  claimJob,
  finishJob,
  getVideo,
  haltVideoJobs,
  logEvent,
  purgeTrash,
  releaseStuckQa,
  requeueOrphanedOnStartup,
  requeueStale,
  setVideoState,
  videoStatus,
} from "@/lib/repo";
import { handleJob } from "./handlers";
import { syncAll, syncFromDwh, takeMetricsRequest } from "@/lib/metrics";
import { logApp } from "@/lib/applog";
import { handleCharacterJob } from "./character-handlers";
import { analyzeStyle, generateStyleDemo } from "./style-handlers";
import { addStyleCost, claimStyleJob, finishStyleJob, updateStyle } from "@/lib/styles";
import { claimCharacterJob, finishCharacterJob, getCharacter, logCharacterEvent, updateCharacter } from "@/lib/characters";

const JOB_LABEL: Record<string, string> = {
  "script.generate": "Сценарий",
  "scene.code": "Код сцены",
  "scene.vqa": "Проверка кадров",
  "cover.generate": "Обложка",
  "voice.samples": "Пробы голоса",
  "voice.segment": "Озвучка",
  "voice.revise": "Правка голоса",
  "refs.analyze": "Анализ референсов",
  "publish.captions": "Подписи к публикации",
  "video.lighten": "Облегчение MP4",
};

let running = 0;
let stopping = false;
/** Выполняющиеся задачи по роликам — чтобы прервать их при остановке ролика. */
const inflight = new Map<number, Set<AbortController>>();

const STOPPED = new Set(["error", "cancelled"]);

function abortVideo(videoId: number) {
  for (const ac of inflight.get(videoId) ?? []) ac.abort();
}

/** Задачи персонажей (библиотека): та же политика — ошибка останавливает создание персонажа. */
function runCharacterJob(): boolean {
  const job = claimCharacterJob();
  if (!job) return false;
  if (getCharacter(job.character_id)?.status === "error") {
    finishCharacterJob(job.id, "Персонаж остановлен");
    return true;
  }
  running++;
  const ac = new AbortController();
  void (async () => {
    try {
      await handleCharacterJob(job, ac.signal);
      finishCharacterJob(job.id);
      console.log(`[char-job ${job.id}] ${job.kind} ok`);
      logApp({ level: "info", source: "library", message: `Персонаж: ${job.kind} готово`, ref: `character:${job.character_id}` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cost = typeof (e as { cost?: unknown })?.cost === "number" ? (e as { cost: number }).cost : 0;
      finishCharacterJob(job.id, msg);
      console.error(`[char-job ${job.id}] ${job.kind} failed: ${msg}`);
      logApp({ level: "error", source: "library", message: `Персонаж: ${job.kind} — ${msg}`, ref: `character:${job.character_id}`, data: { job: job.id, cost } });
      updateCharacter(job.character_id, { status: "error", status_note: msg.slice(0, 300) });
      logCharacterEvent(job.character_id, "Система", `Ошибка, создание остановлено: ${msg.slice(0, 300)}`, cost);
    } finally {
      running--;
    }
  })();
  return true;
}

function runStyleJob(): boolean {
  const job = claimStyleJob();
  if (!job) return false;
  running++;
  const ac = new AbortController();
  void (async () => {
    try {
      if (job.kind === "demo") await generateStyleDemo(job.style_id, ac.signal);
      else await analyzeStyle(job.style_id, ac.signal);
      finishStyleJob(job.id);
      console.log(`[style-job ${job.id}] ok`);
      logApp({ level: "info", source: "library", message: `Стиль: ${job.kind === "demo" ? "пример сцены" : "анализ референсов"} готов`, ref: `style:${job.style_id}` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const cost = typeof (e as { cost?: unknown })?.cost === "number" ? (e as { cost: number }).cost : 0;
      finishStyleJob(job.id, msg);
      addStyleCost(job.style_id, cost);
      // Ошибка демо не ломает сам стиль — паспорт рабочий
      if (job.kind === "demo") updateStyle(job.style_id, { demo_status: "error", demo_note: msg.slice(0, 300) });
      else updateStyle(job.style_id, { status: "error", status_note: msg.slice(0, 300) });
      console.error(`[style-job ${job.id}] failed: ${msg}`);
      logApp({ level: "error", source: "library", message: `Стиль: ${job.kind === "demo" ? "пример сцены" : "анализ референсов"} — ${msg}`, ref: `style:${job.style_id}`, data: { job: job.id, cost } });
    } finally {
      running--;
    }
  })();
  return true;
}

async function tick() {
  while (!stopping && running < env.workerConcurrency) {
    const job = claimJob();
    if (!job) {
      if (runCharacterJob() || runStyleJob()) continue;
      return;
    }

    // Ролик уже остановлен — задачу не выполняем.
    if (STOPPED.has(videoStatus(job.video_id) ?? "")) {
      finishJob(job.id, "Ролик остановлен");
      continue;
    }

    running++;
    const ac = new AbortController();
    const set = inflight.get(job.video_id) ?? new Set();
    set.add(ac);
    inflight.set(job.video_id, set);

    void (async () => {
      const t0 = Date.now();
      try {
        await handleJob(job, ac.signal);
        finishJob(job.id);
        console.log(`[job ${job.id}] ${job.kind} ok ${Date.now() - t0}ms`);
        logApp({ level: "info", source: "video", message: `${JOB_LABEL[job.kind] ?? job.kind}: готово за ${Math.round((Date.now() - t0) / 1000)} с`, ref: `video:${job.video_id}`, data: { job: job.id } });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const cost = typeof (e as { cost?: unknown })?.cost === "number" ? (e as { cost: number }).cost : 0;

        if (ac.signal.aborted) {
          // Прервана из-за остановки ролика — это не самостоятельная ошибка.
          finishJob(job.id, "Прервано: ролик остановлен");
          console.log(`[job ${job.id}] ${job.kind} aborted`);
          if (cost) logEvent({ videoId: job.video_id, stage: "?", actor: "Система", message: "Запрос прерван", cost });
          return;
        }

        finishJob(job.id, msg);
        console.error(`[job ${job.id}] ${job.kind} failed: ${msg}`);
        logApp({ level: "error", source: "video", message: `${JOB_LABEL[job.kind] ?? job.kind}: ${msg} — ролик остановлен`, ref: `video:${job.video_id}`, data: { job: job.id, kind: job.kind, cost } });
        const v = getVideo(job.video_id);
        if (v) {
          setVideoState(v.id, v.stage, "error", msg.slice(0, 300));
          haltVideoJobs(v.id, `Остановлено из-за ошибки в задаче ${job.id}`);
        }
        logEvent({
          videoId: job.video_id,
          stage: v?.stage ?? "?",
          actor: "Система",
          message: `Ошибка, ролик остановлен: ${msg.slice(0, 300)}`,
          cost,
        });
        abortVideo(job.video_id);
      } finally {
        set.delete(ac);
        if (set.size === 0) inflight.delete(job.video_id);
        running--;
      }
    })();
  }
}

/** Ролик остановили из интерфейса (отмена) — прерываем его выполняющиеся запросы. */
function watchStopped() {
  for (const videoId of inflight.keys()) {
    if (STOPPED.has(videoStatus(videoId) ?? "")) abortVideo(videoId);
  }
}
// Проверки кадров, оставшиеся без задачи (ролик остановили/отменили), — снова «ждёт браузер»
setInterval(() => {
  try {
    const n = releaseStuckQa();
    if (n) logApp({ level: "warn", source: "video", message: `Проверка кадров зависла без задачи у сцен: ${n} — возвращены в очередь браузера` });
  } catch (e) {
    console.error("releaseStuckQa", e);
  }
}, 60_000);

console.log(`Воркер запущен, параллельность ${env.workerConcurrency}`);
logApp({ level: "info", source: "server", message: "Воркер запущен (перезапуск или обновление)" });
process.on("unhandledRejection", (e) => {
  console.error("unhandledRejection", e);
  logApp({ level: "error", source: "server", message: `Воркер: необработанная ошибка — ${e instanceof Error ? e.message : String(e)}`, data: { stack: e instanceof Error ? e.stack?.slice(0, 2000) : undefined } });
});
{
  const orphans = requeueOrphanedOnStartup();
  for (const id of orphans.videoIds)
    logEvent({ videoId: id, stage: "?", actor: "Система", message: "Задача прервана обновлением сервера и поставлена в очередь заново" });
  for (const id of orphans.characterIds)
    logCharacterEvent(id, "Система", "Задача прервана обновлением сервера и поставлена в очередь заново");
  if (orphans.videoIds.length || orphans.characterIds.length) console.log("Возвращены в очередь прерванные задачи", orphans);
}
setInterval(() => void tick(), 1500);
setInterval(watchStopped, 2000);
setInterval(requeueStale, 60_000);

/*
 * Метрики каналов. Есть DWH (DWH_URL) — цифры и расчёты берём из витрины marts.dim_social_publications каждые 15 минут;
 * сам сбор с площадок делает Dagu (etl_social, каждый час в :05). Нет DWH — старый путь: сбор самим воркером раз в 3 часа.
 */
const FROM_DWH = !!process.env.DWH_URL;
let metricsBusy = false;
let dwhFailing = false;
async function metricsTick() {
  if (metricsBusy || stopping) return;
  metricsBusy = true;
  try {
    if (FROM_DWH) {
      const r = await syncFromDwh();
      console.log("[metrics] из DWH:", r.publications);
      if (dwhFailing) logApp({ level: "info", source: "metrics", message: `Метрики снова подтягиваются из DWH: ${r.publications} публикаций` });
      dwhFailing = false;
      return;
    }
    const r = await syncAll();
    const line = Object.entries(r).map(([k, v]) => `${k}: ${v.error ? "× " + v.error.slice(0, 80) : v.count}`).join("; ");
    console.log("[metrics]", line);
    for (const [platform, v] of Object.entries(r)) {
      // «Не подключено» (нет ключа) — не поломка; остальное — ошибка сбора
      if (v.error && !v.error.startsWith("⚙")) logApp({ level: "error", source: "metrics", message: `Сбор метрик ${platform}: ${v.error}`, ref: `channel:${platform}` });
    }
    logApp({ level: "info", source: "metrics", message: `Сбор метрик: ${line}` });
  } catch (e) {
    console.error("[metrics] failed", e);
    // Повтор раз в 15 минут не должен засыпать журнал одинаковыми ошибками — пишем при первом сбое (logApp ещё и склеивает повторы)
    logApp({ level: "error", source: "metrics", message: `${FROM_DWH ? "Метрики из DWH не подтянулись" : "Сбор метрик упал целиком"}: ${e instanceof Error ? e.message : String(e)}` });
    dwhFailing = FROM_DWH;
  } finally {
    metricsBusy = false;
  }
}
setTimeout(() => void metricsTick(), 20_000);

/* Корзина: ролики старше 30 дней удаляются окончательно вместе с папкой файлов. Раз в сутки. */
function purgeTick() {
  try {
    const ids = purgeTrash();
    for (const id of ids) fs.rmSync(path.join(env.dataDir, "files", String(id)), { recursive: true, force: true });
    if (ids.length) logApp({ level: "info", source: "server", message: `Корзина: окончательно удалено роликов — ${ids.length} (${ids.map((i) => "R-" + String(i).padStart(4, "0")).join(", ")})` });
  } catch (e) {
    logApp({ level: "error", source: "server", message: `Очистка корзины не удалась: ${e instanceof Error ? e.message : String(e)}` });
  }
}
setTimeout(purgeTick, 5 * 60_000);
setInterval(purgeTick, 24 * 3600_000);
setInterval(() => void metricsTick(), FROM_DWH ? 15 * 60_000 : 3 * 3600_000);
// Кнопка «Обновить сейчас» на экране метрик ставит флажок в базе — воркер подхватывает его за минуту
setInterval(() => {
  if (takeMetricsRequest()) void metricsTick();
}, 30_000);

for (const sig of ["SIGTERM", "SIGINT"] as const) {
  process.on(sig, () => {
    stopping = true;
    console.log("Остановка воркера…");
    setInterval(() => {
      if (running === 0) process.exit(0);
    }, 500);
    // Даём доделать текущие запросы к модели (Opus пишет код до нескольких минут). Совпадает со stop_grace_period.
    setTimeout(() => process.exit(0), 290_000).unref();
  });
}
