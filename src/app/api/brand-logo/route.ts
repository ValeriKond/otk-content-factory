import path from "node:path";
import { getMainLogo } from "@/lib/logos";
import { MIME, readFile } from "@/lib/storage";

/** Основной логотип компании — публично (нужен и на странице входа). Нет основного → 404, интерфейс рисует щит. */
export async function GET() {
  const logo = getMainLogo();
  const data = logo ? readFile(logo.key) : null;
  if (!logo || !data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": MIME[path.extname(logo.key).toLowerCase()] ?? logo.mime,
      "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=300",
    },
  });
}
