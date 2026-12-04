import { withConnectRetry } from "@/lib/llm";

/**
 * Ссылки из идеи и материалов автора: сервер сам скачивает страницы и отдаёт их текст сценаристу.
 * Модель сценария в интернет не ходит — без этого она видела только адрес и писала «ссылка не открылась».
 */
const MAX_LINKS = 3;
const MAX_CHARS = 8000;

export function extractUrls(text: string): string[] {
  const urls = (text.match(/https?:\/\/[^\s<>"'«»)\]]+/g) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(urls)].slice(0, MAX_LINKS);
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", laquo: "«", raquo: "»", mdash: "—", ndash: "–", hellip: "…" };
function htmlToText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").trim();
  const body = html
    .replace(/<(script|style|noscript|svg|head|nav|footer|form)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e: string) =>
      e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e.toLowerCase()] ?? m),
    )
    .replace(/[ \t ]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  const dec = (s: string) => s.replace(/&(\w+);/g, (m, e: string) => ENT[e.toLowerCase()] ?? m);
  return { title: dec(title), text: body };
}

export async function fetchPage(url: string, signal?: AbortSignal): Promise<{ url: string; ok: true; title: string; text: string } | { url: string; ok: false; error: string }> {
  try {
    const r = await withConnectRetry(() =>
      fetch(url, {
        redirect: "follow",
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; ContentFactory/1.0)", Accept: "text/html,text/plain;q=0.9,*/*;q=0.5" },
      }),
    );
    if (!r.ok) return { url, ok: false, error: `HTTP ${r.status}` };
    const type = r.headers.get("content-type") ?? "";
    if (!/text\/|html|json|xml/.test(type)) return { url, ok: false, error: `не текстовая страница (${type || "тип неизвестен"})` };
    const raw = await r.text();
    const { title, text } = /html/.test(type) ? htmlToText(raw) : { title: "", text: raw };
    if (text.length < 80) return { url, ok: false, error: "страница почти пустая (возможно, текст подгружается скриптом)" };
    return { url, ok: true, title, text: text.slice(0, MAX_CHARS) };
  } catch (e) {
    const c = (e as { cause?: { code?: string } })?.cause?.code;
    return { url, ok: false, error: c ?? (e instanceof Error ? e.message : String(e)) };
  }
}

/** Блок для промпта сценария: текст каждой ссылки или честная причина, почему не открылась */
export async function linkedPagesBlock(text: string, signal?: AbortSignal): Promise<{ block: string; pages: { url: string; ok: boolean; error?: string }[] }> {
  const urls = extractUrls(text);
  if (!urls.length) return { block: "", pages: [] };
  const pages = await Promise.all(urls.map((u) => fetchPage(u, signal)));
  const block =
    "СОДЕРЖИМОЕ ССЫЛОК АВТОРА (сервер скачал страницы; опирайся на них как на материалы, факты бери только отсюда):\n" +
    pages
      .map((p) => (p.ok ? `--- ${p.url}${p.title ? ` — «${p.title}»` : ""} ---\n${p.text}` : `--- ${p.url} --- НЕ ОТКРЫЛАСЬ: ${p.error}`))
      .join("\n\n");
  return { block, pages: pages.map((p) => ({ url: p.url, ok: p.ok, ...(p.ok ? {} : { error: p.error }) })) };
}
