import path from "node:path";
import { currentUser } from "@/lib/auth";
import { MIME, readFile } from "@/lib/storage";
import { fileResponse } from "@/lib/http-file";

export async function GET(req: Request, ctx: RouteContext<"/api/files/[...path]">) {
  if (!(await currentUser())) return new Response("Unauthorized", { status: 401 });
  const { path: parts } = await ctx.params;
  const key = parts.join("/");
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
      "Cache-Control": "private, max-age=31536000, immutable",
  });
}
