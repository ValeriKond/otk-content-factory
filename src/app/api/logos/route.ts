import { currentUser } from "@/lib/auth";
import { createLogo } from "@/lib/logos";
import { saveFile } from "@/lib/storage";

const ALLOWED: Record<string, string> = {
  "image/png": "png",
  "image/svg+xml": "svg",
  "image/webp": "webp",
  "image/jpeg": "jpg",
};
const MAX_BYTES = 3 * 1024 * 1024;

/** Загрузка логотипа в библиотеку. Размеры картинки присылает браузер (нужны для пропорций на превью). */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const form = await req.formData();
  const file = form.get("file");
  const name = String(form.get("name") ?? "").trim().slice(0, 80);
  if (!(file instanceof File)) return Response.json({ error: "Нет файла" }, { status: 400 });
  const ext = ALLOWED[file.type];
  if (!ext) return Response.json({ error: "Поддерживаются PNG, SVG, WebP, JPEG" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "Файл больше 3 МБ" }, { status: 400 });
  const width = Math.max(1, Math.min(10000, Math.round(Number(form.get("width")) || 100)));
  const height = Math.max(1, Math.min(10000, Math.round(Number(form.get("height")) || 100)));
  const key = `logos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  try {
    saveFile(key, Buffer.from(await file.arrayBuffer()));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "Не удалось сохранить" }, { status: 400 });
  }
  const id = createLogo({ name: name || file.name, key, mime: file.type, width, height, created_by: user.id });
  return Response.json({ id });
}
