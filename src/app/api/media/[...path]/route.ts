import path from "node:path";
import { verifyMedia } from "@/lib/media";
import { MIME, readFile } from "@/lib/storage";
import { fileResponse } from "@/lib/http-file";

/** Файлы по подписанной ссылке (без cookie) — для песочницы превью. */
export async function GET(req: Request, ctx: RouteContext<"/api/media/[...path]">) {
  const { path: parts } = await ctx.params;
  const key = parts.join("/");
  const url = new URL(req.url);
  if (!verifyMedia(key, url.searchParams.get("exp"), url.searchParams.get("sig"))) {
    return new Response("Forbidden", { status: 403 });
  }
  let data: Buffer | null;
  try {
    data = readFile(key);
  } catch {
    return new Response("Bad path", { status: 400 });
  }
  if (!data) return new Response("Not found", { status: 404 });
  return fileResponse(req, data, {
      "Content-Type": MIME[path.extname(key).toLowerCase()] ?? "application/octet-stream",
      // SVG может содержать скрипты — запрещаем их выполнение, если файл открыть напрямую
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
      // Песочница грузит файл из непрозрачного origin
      "Access-Control-Allow-Origin": "*",
  });
}
