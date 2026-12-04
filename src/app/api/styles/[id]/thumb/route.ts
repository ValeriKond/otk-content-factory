import { currentUser } from "@/lib/auth";
import { demoHash } from "@/lib/demo-hash";
import { getStyle, updateStyle } from "@/lib/styles";
import { saveFile } from "@/lib/storage";

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Картинка-превью стиля для библиотеки: кадр демо-сцены, снятый в браузере первого зашедшего.
 * Дальше библиотека показывает обычный JPEG — без тяжёлой песочницы на каждую карточку.
 * Идемпотентно: для того же кода повторная загрузка ничего не меняет.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const { id } = await ctx.params;
  const style = getStyle(Number(id));
  if (!style || !style.demo_code) return Response.json({ error: "Нет демо-сцены" }, { status: 404 });
  const hash = demoHash(style.demo_code, style.kit);
  if (req.headers.get("x-demo-hash") !== hash) return Response.json({ error: "Демо уже обновилось" }, { status: 409 });
  if (style.demo_thumb_hash === hash && style.demo_thumb_key) return Response.json({ key: style.demo_thumb_key });
  const data = Buffer.from(await req.arrayBuffer());
  if (!data.length || data.length > MAX_BYTES || data[0] !== 0xff || data[1] !== 0xd8) return Response.json({ error: "Нужен JPEG до 2 МБ" }, { status: 400 });
  const key = `styles/${style.id}/thumb-${hash}.jpg`;
  saveFile(key, data);
  updateStyle(style.id, { demo_thumb_key: key, demo_thumb_hash: hash });
  return Response.json({ key });
}
