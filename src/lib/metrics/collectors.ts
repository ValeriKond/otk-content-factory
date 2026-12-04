import { ProxyAgent, fetch as undiciFetch } from "undici";
import { withConnectRetry } from "@/lib/llm";

/**
 * Сборщики публичных метрик каналов. Только публичные данные — без входа в аккаунты.
 * Каждый возвращает свежие публикации канала за последние ~90 дней с текущими цифрами.
 */

export type Platform = "youtube" | "rutube" | "vk" | "telegram" | "max";

export interface PubItem {
  externalId: string;
  url: string;
  title: string;
  kind: "clip" | "video" | "post";
  publishedAt: string | null;
  durationSec: number | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  /** Исходные данные площадки как есть — для слоя raw в DWH */
  raw?: unknown;
}

/** Не настроено (нет ключа/прокси) — не ошибка, а понятная подсказка на экране метрик. */
export class NotConfigured extends Error {}

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36";
// Глубина истории: обычный сбор — 90 дней; глубокий (раз в сутки, DWH) — вся история канала
let DAYS = 90;
export function setHorizonDays(days: number) {
  DAYS = Math.max(1, days);
}
const deep = () => DAYS > 120;
const since = () => Date.now() - DAYS * 86400_000;

/** Прокси-агент: логин и пароль из адреса передаём явно заголовком Proxy-Authorization */
function proxyAgent(proxy: string) {
  const u = new URL(proxy);
  const token = u.username ? "Basic " + Buffer.from(`${decodeURIComponent(u.username)}:${decodeURIComponent(u.password)}`).toString("base64") : undefined;
  return new ProxyAgent({ uri: `${u.protocol}//${u.host}`, token });
}

async function get(url: string, opts: { proxy?: string; accept?: string } = {}): Promise<Response> {
  const headers = { "User-Agent": UA, Accept: opts.accept ?? "*/*", "Accept-Language": "ru-RU,ru;q=0.9" };
  const res = await withConnectRetry(() =>
    opts.proxy
      ? // fetch из того же пакета undici, что и агент: встроенный fetch Node с чужим агентом несовместим
        (undiciFetch(url, { headers, signal: AbortSignal.timeout(30_000), dispatcher: proxyAgent(opts.proxy) }) as unknown as Promise<Response>)
      : fetch(url, { headers, signal: AbortSignal.timeout(30_000) }),
  );
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.replace(/access_token=[^&]+/, "access_token=***")}`);
  return res;
}

/* ---------- Rutube: публичный API канала ---------- */
export async function rutube(channelId: string): Promise<PubItem[]> {
  const out: PubItem[] = [];
  for (let page = 1; page <= (deep() ? 60 : 10); page++) {
    const j = (await (await get(`https://rutube.ru/api/video/person/${channelId}/?page=${page}`, { accept: "application/json" })).json()) as {
      results?: { id: string; title: string; hits: number; duration: number; publication_ts?: string; created_ts?: string; video_url: string }[];
      has_next?: boolean;
    };
    const rows = j.results ?? [];
    for (const v of rows) {
      const at = v.publication_ts ?? v.created_ts ?? null;
      out.push({
        externalId: v.id,
        url: v.video_url || `https://rutube.ru/video/${v.id}/`,
        title: v.title,
        // У Rutube нет признака «шортс» в списке: короткие (до 3 мин) считаем клипами
        kind: v.duration <= 180 ? "clip" : "video",
        publishedAt: at ? new Date(at.endsWith("Z") ? at : at + "+03:00").toISOString() : null,
        durationSec: v.duration,
        views: v.hits ?? null,
        likes: null,
        comments: null,
        shares: null,
        raw: v,
      });
    }
    const oldest = rows.at(-1)?.publication_ts ?? rows.at(-1)?.created_ts;
    if (!j.has_next || !rows.length || (oldest && new Date(oldest).getTime() < since())) break;
  }
  const fresh = out.filter((x) => !x.publishedAt || new Date(x.publishedAt).getTime() >= since());
  // Лайки и комментарии в списке не отдаются — по одному запросу на ролик (по 4 параллельно; ошибка — оставляем пусто)
  for (let i = 0; i < fresh.length; i += 4) {
    await Promise.all(
      fresh.slice(i, i + 4).map(async (p) => {
        try {
          const vote = (await (await get(`https://rutube.ru/api/numerator/video/${p.externalId}/vote`, { accept: "application/json" })).json()) as { positive?: number; negative?: number };
          const com = (await (await get(`https://rutube.ru/api/v2/comments/video/${p.externalId}/?client=wdp&limit=1`, { accept: "application/json" })).json()) as { comments_count?: number };
          p.likes = vote.positive ?? null;
          p.comments = com.comments_count ?? null;
          p.raw = { ...(p.raw as object), votes: vote, comments_count: com.comments_count ?? null };
        } catch {
          /* лайки/комментарии не получены — просмотры всё равно есть */
        }
      }),
    );
  }
  return fresh;
}

/* ---------- YouTube: RSS канала (последние 15) + ключ Data API, если задан ---------- */
export async function youtube(channelId: string, apiKey?: string): Promise<PubItem[]> {
  const xml = await (await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`)).text();
  const out: PubItem[] = [];
  for (const entry of xml.split("<entry>").slice(1)) {
    const id = entry.match(/<yt:videoId>([^<]+)/)?.[1];
    if (!id) continue;
    out.push({
      externalId: id,
      url: `https://www.youtube.com/watch?v=${id}`,
      title: decodeXml(entry.match(/<title>([^<]*)/)?.[1] ?? ""),
      kind: "video",
      publishedAt: entry.match(/<published>([^<]+)/)?.[1] ?? null,
      durationSec: null,
      views: num(entry.match(/<media:statistics views="(\d+)"/)?.[1]),
      likes: num(entry.match(/<media:starRating count="(\d+)"/)?.[1]),
      comments: null,
      shares: null,
      raw: { rss_entry: entry.trim() },
    });
  }
  // Shorts или обычное видео: адрес /shorts/<id> у обычного видео перенаправляет на /watch
  await Promise.all(
    out.map(async (p) => {
      try {
        const r = await fetch(`https://www.youtube.com/shorts/${p.externalId}`, { method: "HEAD", redirect: "manual", headers: { "User-Agent": UA }, signal: AbortSignal.timeout(15_000) });
        if (r.status === 200) {
          p.kind = "clip";
          p.url = `https://www.youtube.com/shorts/${p.externalId}`;
        }
      } catch {
        /* тип не определился — остаётся «видео» */
      }
    }),
  );
  // С ключом Data API — точные цифры и комментарии (ключ бесплатный, квота 1 единица на запрос)
  if (apiKey && out.length) {
    const j = (await (
      await get(`https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails&id=${out.map((p) => p.externalId).join(",")}&key=${apiKey}`)
    ).json()) as { items?: { id: string; statistics: Record<string, string>; contentDetails: { duration: string } }[] };
    for (const it of j.items ?? []) {
      const p = out.find((x) => x.externalId === it.id);
      if (!p) continue;
      p.views = num(it.statistics.viewCount) ?? p.views;
      p.likes = num(it.statistics.likeCount) ?? p.likes;
      p.comments = num(it.statistics.commentCount);
      p.durationSec = isoDuration(it.contentDetails.duration);
      p.raw = { ...(p.raw as object), data_api: it };
    }
  }
  return out;
}

/* ---------- Telegram: публичная веб-версия канала t.me/s/<канал> (через прокси — с сервера t.me закрыт) ---------- */
export async function telegram(channel: string, proxy?: string): Promise<PubItem[]> {
  if (!proxy) throw new NotConfigured("Нужен прокси METRICS_PROXY: с сервера t.me не открывается");
  const out: PubItem[] = [];
  let before = "";
  for (let page = 0; page < (deep() ? 120 : 8); page++) {
    const html = await (await get(`https://t.me/s/${channel}${before ? `?before=${before}` : ""}`, { proxy })).text();
    const blocks = html.split('class="tgme_widget_message_wrap').slice(1);
    if (!blocks.length) break;
    let minId = Infinity;
    for (const b of blocks) {
      const post = b.match(/data-post="[^"/]+\/(\d+)"/)?.[1];
      if (!post) continue;
      minId = Math.min(minId, Number(post));
      const text = stripTags(b.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "");
      const hasVideo = /tgme_widget_message_video_player|tgme_widget_message_roundvideo/.test(b);
      out.push({
        externalId: `${channel}/${post}`,
        url: `https://t.me/${channel}/${post}`,
        title: text.slice(0, 140) || (hasVideo ? "Видео" : "Пост"),
        kind: hasVideo ? "video" : "post",
        publishedAt: b.match(/datetime="([^"]+)"/)?.[1] ?? null,
        durationSec: null,
        views: tgCount(b.match(/tgme_widget_message_views">([^<]+)/)?.[1]),
        likes: sumReactions(b),
        comments: null,
        shares: null,
        raw: {
          text: stripTags(b.match(/class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ""),
          views_text: b.match(/tgme_widget_message_views">([^<]+)/)?.[1] ?? null,
          reactions: reactionList(b),
          forwarded_from: stripTags(b.match(/tgme_widget_message_forwarded_from_name[^>]*>([\s\S]*?)<\/(?:a|span)>/)?.[1] ?? "") || null,
          edited: /tgme_widget_message_meta[^>]*>[\s\S]*?edited/.test(b),
          media: [...new Set([...b.matchAll(/tgme_widget_message_(photo|video_player|roundvideo|document|voice|poll|sticker)/g)].map((m) => m[1]))],
        },
      });
    }
    const oldest = out.at(-blocks.length)?.publishedAt;
    if (!Number.isFinite(minId) || (oldest && new Date(oldest).getTime() < since())) break;
    before = String(minId);
  }
  return out.filter((x) => !x.publishedAt || new Date(x.publishedAt).getTime() >= since());
}

/* ---------- VK: стена сообщества через официальный API (сервисный ключ приложения) ---------- */
export async function vk(ownerId: string, serviceToken?: string): Promise<PubItem[]> {
  if (!serviceToken) throw new NotConfigured("Нужен сервисный ключ VK (VK_SERVICE_TOKEN)");
  const out: PubItem[] = [];
  for (let offset = 0; offset < (deep() ? 5000 : 500); offset += 100) {
    const j = (await (
      await get(`https://api.vk.ru/method/wall.get?owner_id=${ownerId}&count=100&offset=${offset}&v=5.199&access_token=${serviceToken}`)
    ).json()) as {
      error?: { error_msg: string };
      response?: { items: { id: number; date: number; text: string; views?: { count: number }; likes?: { count: number }; reposts?: { count: number }; comments?: { count: number }; attachments?: { type: string; video?: { duration?: number; type?: string; title?: string; description?: string; views?: number }; clip?: { duration?: number; title?: string; description?: string; views?: number } }[] }[] };
    };
    if (j.error) throw new Error(`VK: ${j.error.error_msg}`);
    const items = j.response?.items ?? [];
    for (const p of items) {
      const att = p.attachments?.find((a) => a.type === "video" || a.type === "clip");
      const media = att?.video ?? att?.clip;
      const isClip = att?.type === "clip" || att?.video?.type === "short_video";
      // Названия клипов VK часто шаблонные («Клип сообщества …», «Видео от …») — тогда берём текст поста
      const generic = (t?: string) => !t || /^(Клип сообщества|Видео от|Видео сообщества)/i.test(t);
      const title = [p.text, generic(media?.title) ? "" : media?.title, media?.description].find((x) => x && x.trim()) ?? "";
      // У видео и клипа — просмотры самого ролика, а не поста в ленте (если VK их отдаёт)
      const views = Math.max(p.views?.count ?? 0, media?.views ?? 0) || (p.views?.count ?? null);
      out.push({
        externalId: `${ownerId}_${p.id}`,
        url: `https://vk.ru/wall${ownerId}_${p.id}`,
        title: title.replace(/\s+/g, " ").slice(0, 140) || (isClip ? "Клип" : att ? "Видео" : "Пост"),
        kind: isClip ? "clip" : att ? "video" : "post",
        publishedAt: new Date(p.date * 1000).toISOString(),
        durationSec: media?.duration ?? null,
        views,
        likes: p.likes?.count ?? null,
        comments: p.comments?.count ?? null,
        shares: p.reposts?.count ?? null,
        raw: p,
      });
    }
    if (items.length < 100 || (items.at(-1) && items.at(-1)!.date * 1000 < since())) break;
  }
  return out.filter((x) => !x.publishedAt || new Date(x.publishedAt).getTime() >= since());
}

/* ---------- MAX: Bot API, бот — администратор канала; у постов канала есть stat.views ---------- */
export async function max(chatId: string | null, token?: string): Promise<PubItem[]> {
  if (!token) throw new NotConfigured("Нужен токен бота MAX (MAX_BOT_TOKEN)");
  if (!chatId) throw new NotConfigured("Нужно добавить бота администратором канала MAX");
  const out: PubItem[] = [];
  let from = "";
  for (let page = 0; page < (deep() ? 100 : 10); page++) {
    const res = await withConnectRetry(() =>
      fetch(`https://platform-api.max.ru/messages?chat_id=${chatId}&count=100${from ? `&from=${from}` : ""}`, {
        headers: { Authorization: token },
        signal: AbortSignal.timeout(30_000),
      }),
    );
    const j = (await res.json()) as {
      code?: string;
      message?: string;
      messages?: { timestamp: number; url?: string; stat?: { views?: number }; body?: { mid?: string; text?: string; attachments?: { type: string }[] } }[];
    };
    if (!res.ok || !j.messages) throw new Error(`MAX: ${j.code ?? res.status} ${j.message ?? ""}`.trim());
    for (const m of j.messages) {
      const types = (m.body?.attachments ?? []).map((a) => a.type);
      const isVideo = types.includes("video");
      out.push({
        externalId: m.body?.mid ?? String(m.timestamp),
        url: m.url ?? "https://max.ru/",
        title: (m.body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 140) || (isVideo ? "Видео" : "Пост"),
        kind: isVideo ? "video" : "post",
        publishedAt: new Date(m.timestamp).toISOString(),
        durationSec: null,
        views: m.stat?.views ?? null,
        likes: null,
        comments: null,
        shares: null,
        raw: m,
      });
    }
    const oldest = j.messages.at(-1)?.timestamp;
    if (j.messages.length < 100 || !oldest || oldest < since()) break;
    from = String(oldest - 1);
  }
  return out.filter((x) => !x.publishedAt || new Date(x.publishedAt).getTime() >= since());
}

/* ---------- утилиты ---------- */
function num(s: string | undefined): number | null {
  const n = Number(s);
  return s !== undefined && Number.isFinite(n) ? n : null;
}
/** «1.2K», «3,4M», «473» → число */
function tgCount(s: string | undefined): number | null {
  if (!s) return null;
  const m = s.trim().replace(",", ".").match(/^([\d.]+)\s*([KkMm])?$/);
  if (!m) return null;
  return Math.round(Number(m[1]) * (m[2] ? (m[2].toLowerCase() === "k" ? 1e3 : 1e6) : 1));
}
function reactionList(block: string): { emoji: string; count: number | null }[] {
  return [...block.matchAll(/tgme_reaction[^>]*>([\s\S]*?)<\/i>\s*([\d.,KkMm]+)/g)].map((m) => ({
    emoji: stripTags(m[1]) || (m[1].match(/emoji="([^"]+)"/)?.[1] ?? ""),
    count: tgCount(m[2]),
  }));
}
function sumReactions(block: string): number | null {
  const counts = [...block.matchAll(/tgme_reaction[^>]*>[\s\S]*?<\/i>\s*([\d.,KkMm]+)/g)].map((m) => tgCount(m[1]) ?? 0);
  return counts.length ? counts.reduce((a, b) => a + b, 0) : null;
}
function stripTags(s: string) {
  return decodeXml(s.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}
function decodeXml(s: string) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#039;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}
function isoDuration(s: string): number | null {
  const m = s.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : null;
}

/* ---------- Статистика каналов (подписчики) ---------- */
export interface ChannelStat {
  subscribers: number | null;
  title: string | null;
  raw: unknown;
}

/** «12,3 тыс.», «1.2K», «1 234» → число */
function humanCount(s: string | undefined): number | null {
  if (!s) return null;
  const t = s.replace(/\u00a0|\s/g, "").replace(",", ".").toLowerCase();
  const m = t.match(/^([\d.]+)(тыс\.?|млн|k|m)?/);
  if (!m) return null;
  const mul = !m[2] ? 1 : m[2].startsWith("тыс") || m[2] === "k" ? 1e3 : 1e6;
  return Math.round(Number(m[1]) * mul);
}

export async function rutubeChannel(channelId: string): Promise<ChannelStat> {
  const j = (await (await get(`https://rutube.ru/api/profile/user/${channelId}/`, { accept: "application/json" })).json()) as { name?: string; subscribers_count?: number };
  return { subscribers: j.subscribers_count ?? null, title: j.name ?? null, raw: j };
}

export async function youtubeChannel(channelId: string, apiKey?: string): Promise<ChannelStat> {
  if (apiKey) {
    const j = (await (await get(`https://www.googleapis.com/youtube/v3/channels?part=statistics,snippet&id=${channelId}&key=${apiKey}`)).json()) as {
      items?: { snippet: { title: string }; statistics: Record<string, string> }[];
    };
    const it = j.items?.[0];
    return { subscribers: num(it?.statistics.subscriberCount), title: it?.snippet.title ?? null, raw: it ?? j };
  }
  const html = await (await get(`https://www.youtube.com/channel/${channelId}`)).text();
  const subsText = html.match(/"([^"]{1,40}?)\s*(?:подписчик[а-я]*|subscribers)"/)?.[1];
  const title = decodeXml(html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] ?? "") || null;
  return { subscribers: humanCount(subsText), title, raw: { subscribers_text: subsText ?? null } };
}

export async function vkChannel(ownerId: string, serviceToken?: string): Promise<ChannelStat> {
  if (!serviceToken) throw new NotConfigured("Нужен сервисный ключ VK (VK_SERVICE_TOKEN)");
  const j = (await (
    await get(`https://api.vk.ru/method/groups.getById?group_id=${ownerId.replace("-", "")}&fields=members_count,description&v=5.199&access_token=${serviceToken}`)
  ).json()) as { error?: { error_msg: string }; response?: { groups?: { name: string; members_count?: number }[] } };
  if (j.error) throw new Error(`VK: ${j.error.error_msg}`);
  const g = j.response?.groups?.[0];
  return { subscribers: g?.members_count ?? null, title: g?.name ?? null, raw: g ?? j };
}

export async function telegramChannel(channel: string, proxy?: string): Promise<ChannelStat> {
  if (!proxy) throw new NotConfigured("Нужен прокси METRICS_PROXY: с сервера t.me не открывается");
  const html = await (await get(`https://t.me/s/${channel}`, { proxy })).text();
  const counters = Object.fromEntries(
    [...html.matchAll(/counter_value">([^<]+)<\/span>\s*<span class="counter_type">([^<]+)/g)].map((m) => [m[2].trim(), m[1].trim()]),
  );
  const subs = counters["subscribers"] ?? counters["subscriber"];
  const title = stripTags(html.match(/tgme_channel_info_header_title[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? "") || null;
  return { subscribers: tgCount(subs), title, raw: { counters } };
}

export async function maxChannel(chatId: string | null, token?: string): Promise<ChannelStat> {
  if (!token) throw new NotConfigured("Нужен токен бота MAX (MAX_BOT_TOKEN)");
  if (!chatId) throw new NotConfigured("Нужно добавить бота администратором канала MAX");
  const res = await withConnectRetry(() => fetch(`https://platform-api.max.ru/chats/${chatId}`, { headers: { Authorization: token }, signal: AbortSignal.timeout(30_000) }));
  const j = (await res.json()) as { title?: string; participants_count?: number; code?: string; message?: string };
  if (!res.ok) throw new Error(`MAX: ${j.code ?? res.status} ${j.message ?? ""}`.trim());
  const { icon: _i, ...rest } = j as Record<string, unknown>;
  return { subscribers: j.participants_count ?? null, title: j.title ?? null, raw: rest };
}
