import { canEditVideo, currentUser } from "@/lib/auth";
import { getVideo, logEvent, updateVideo } from "@/lib/repo";
import { saveFile } from "@/lib/storage";

const MAX_BYTES = 8 * 1024 * 1024;

/** Обложка из кадра ролика: браузер снимает кадр с готового MP4 и присылает картинку (PNG/JPEG). */
export async function POST(req: Request, ctx: RouteContext<"/api/videos/[id]/cover">) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const { id } = await ctx.params;
  const video = getVideo(Number(id));
  if (!video) return Response.json({ error: "Ролик не найден" }, { status: 404 });
  if (!canEditVideo(user, video.author_id)) return Response.json({ error: "Недостаточно прав" }, { status: 403 });
  const data = Buffer.from(await req.arrayBuffer());
  const isPng = data.subarray(0, 4).toString("hex") === "89504e47";
  const isJpg = data[0] === 0xff && data[1] === 0xd8;
  if (!data.length || data.length > MAX_BYTES || (!isPng && !isJpg)) return Response.json({ error: "Нужна картинка PNG или JPEG до 8 МБ" }, { status: 400 });
  const key = `${video.id}/cover-frame-${Date.now()}.${isPng ? "png" : "jpg"}`;
  saveFile(key, data);
  updateVideo(video.id, { cover_path: key });
  const at = Number(req.headers.get("x-frame-sec"));
  logEvent({ videoId: video.id, stage: video.stage, actor: user.name, message: `Обложка: кадр из ролика${Number.isFinite(at) ? ` (${at.toFixed(1)} с)` : ""}` });
  return Response.json({ key });
}
