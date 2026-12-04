import { currentUser } from "@/lib/auth";
import { getStyle, updateStyle } from "@/lib/styles";
import { saveFile } from "@/lib/storage";

const MAX_BYTES = 30 * 1024 * 1024;

/** MP4 демо-сцены стиля, отрендеренный в браузере пользователя (сервер видео не рендерит). */
export async function POST(req: Request, ctx: RouteContext<"/api/styles/[id]/demo-video">) {
  if (!(await currentUser())) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const { id } = await ctx.params;
  const style = getStyle(Number(id));
  if (!style || !style.demo_code) return Response.json({ error: "Нет демо-сцены" }, { status: 404 });
  const codeLen = Number(req.headers.get("x-demo-code-length"));
  // Защита от гонки: видео должно соответствовать текущему коду демо
  if (codeLen !== style.demo_code.length) return Response.json({ error: "Демо уже обновилось" }, { status: 409 });
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length || data.length > MAX_BYTES) return Response.json({ error: "Пустое или слишком большое видео" }, { status: 400 });
  const key = `styles/${style.id}/demo-${Date.now()}.mp4`;
  saveFile(key, data);
  updateStyle(style.id, { demo_video_key: key });
  return Response.json({ key });
}
