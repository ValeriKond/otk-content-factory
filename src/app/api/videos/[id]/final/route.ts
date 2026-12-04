import fs from "node:fs";
import path from "node:path";
import { canEditVideo, currentUser } from "@/lib/auth";
import { getVideo, logEvent, updateVideo } from "@/lib/repo";
import { moveIntoStorage, uploadsDir } from "@/lib/storage";
import { logApp } from "@/lib/applog";

const MAX_BYTES = 450 * 1024 * 1024;
const MAX_CHUNK = 8 * 1024 * 1024;

/**
 * Финальный MP4, собранный в браузере пользователя (сервер видео не рендерит).
 * Загрузка кусками: длинный одиночный запрос на десятки мегабайт рвётся на медленном канале.
 *   POST ?u=<id>&offset=<байт>        — тело: очередной кусок (дописывается, offset = текущий размер)
 *   POST ?u=<id>&finish=1             — заголовки x-speed, x-duration, x-bytes: проверить и сохранить
 */
export async function POST(req: Request, ctx: RouteContext<"/api/videos/[id]/final">) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const { id } = await ctx.params;
  const video = getVideo(Number(id));
  if (!video) return Response.json({ error: "Ролик не найден" }, { status: 404 });
  if (!canEditVideo(user, video.author_id)) return Response.json({ error: "Недостаточно прав" }, { status: 403 });
  if (video.stage !== "final") return Response.json({ error: "Ролик не на этапе «Финал»" }, { status: 409 });

  const url = new URL(req.url);
  const u = url.searchParams.get("u") ?? "";
  if (!/^[a-z0-9]{8,32}$/.test(u)) return Response.json({ error: "Неверный идентификатор загрузки" }, { status: 400 });
  const part = path.join(uploadsDir(), `final-${video.id}-${u}.part`);

  if (url.searchParams.get("finish") !== "1") {
    const offset = Number(url.searchParams.get("offset"));
    const have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    const data = Buffer.from(await req.arrayBuffer());
    if (!data.length || data.length > MAX_CHUNK) return Response.json({ error: "Неверный размер куска" }, { status: 400 });
    // Повтор уже принятого куска (ответ потерялся в сети) — просто подтверждаем
    if (offset + data.length <= have) return Response.json({ size: have });
    if (offset !== have) return Response.json({ error: "Сбилась очередность кусков", size: have }, { status: 409 });
    if (have + data.length > MAX_BYTES) {
      fs.rmSync(part, { force: true });
      return Response.json({ error: "Видео слишком большое" }, { status: 400 });
    }
    fs.appendFileSync(part, data);
    return Response.json({ size: have + data.length });
  }

  // Завершение загрузки. Идемпотентно: повторный запрос (ответ потерялся в сети) возвращает уже сохранённый файл
  if (!fs.existsSync(part)) {
    const meta = JSON.parse(video.final_meta || "{}") as { upload?: string };
    if (meta.upload === u && video.final_key) return Response.json({ key: video.final_key });
    return Response.json({ error: "Загрузка не найдена" }, { status: 404 });
  }
  const speed = Number(req.headers.get("x-speed"));
  if (!Number.isFinite(speed) || Math.abs(speed - video.speed) > 0.001) {
    fs.rmSync(part, { force: true });
    return Response.json({ error: "Скорость изменилась — соберите MP4 заново" }, { status: 409 });
  }
  const bytes = fs.statSync(part).size;
  const expected = Number(req.headers.get("x-bytes"));
  const head = Buffer.alloc(8);
  const fd = fs.openSync(part, "r");
  fs.readSync(fd, head, 0, 8, 0);
  fs.closeSync(fd);
  // MP4: «ftyp» на 4-м байте
  if (bytes !== expected || head.toString("latin1", 4, 8) !== "ftyp") {
    fs.rmSync(part, { force: true });
    logApp({ level: "error", source: "video", message: `Загрузка MP4: файл пришёл не целиком (${bytes} из ${expected} байт) или это не MP4`, ref: `video:${video.id}` });
    return Response.json({ error: "Файл пришёл не целиком или это не MP4 — соберите заново" }, { status: 400 });
  }
  const durationSec = Number(req.headers.get("x-duration")) || 0;
  const key = `${video.id}/final-${Date.now()}.mp4`;
  moveIntoStorage(key, part);
  updateVideo(video.id, { final_key: key, final_meta: JSON.stringify({ speed, bytes, durationSec, upload: u, at: new Date().toISOString() }) });
  logEvent({
    videoId: video.id,
    stage: "final",
    actor: user.name,
    message: `MP4 собран: ${(bytes / 1024 / 1024).toFixed(1)} МБ, ${Math.round(durationSec)} с, скорость ${String(speed).replace(".", ",")}×`,
  });
  logApp({ level: "info", source: "video", message: `MP4 собран и загружен: ${(bytes / 1024 / 1024).toFixed(1)} МБ — ${user.name}`, ref: `video:${video.id}` });
  return Response.json({ key });
}
