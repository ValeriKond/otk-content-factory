import { currentUser } from "@/lib/auth";
import { createRef, MAX_REFS } from "@/lib/refs";
import { saveFile } from "@/lib/storage";

const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Загрузка референса (картинка или кадр из видео — кадры режет браузер).
 * Сохраняется как «ожидающий» за пользователем; к ролику или стилю привязывается при их создании.
 */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Нужно войти" }, { status: 401 });
  const form = await req.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File).slice(0, MAX_REFS);
  const meta = JSON.parse(String(form.get("meta") ?? "[]")) as { source?: string; kind?: string; t?: number }[];
  const out: { id: number; key: string }[] = [];
  for (const [i, file] of files.entries()) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) continue;
    if (file.size > MAX_BYTES) continue;
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const key = `refs/${user.id}/${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
    saveFile(key, Buffer.from(await file.arrayBuffer()));
    const m = meta[i] ?? {};
    const id = createRef({
      owner_type: "pending",
      owner_id: user.id,
      key,
      source_name: String(m.source ?? file.name).slice(0, 120),
      kind: m.kind === "frame" ? "frame" : "image",
      t_sec: typeof m.t === "number" ? m.t : null,
    });
    out.push({ id, key });
  }
  return Response.json({ refs: out });
}
