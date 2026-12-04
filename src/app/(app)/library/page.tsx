import Link from "next/link";
import { StyleThumb } from "@/components/library/StyleThumb";
import { demoHash } from "@/lib/demo-hash";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { CHARACTER_STATUS_LABEL, listCharacters } from "@/lib/characters";
import { listVideos } from "@/lib/repo";
import { videoCode } from "@/lib/types";
import { Money, relTime } from "@/components/ui";
import { AutoRefresh } from "@/components/AutoRefresh";
import { IconImage, IconPlusCircle } from "@/components/icons";
import { BUILTIN_LOGO, listLogos } from "@/lib/logos";
import { listStyles } from "@/lib/styles";
import { listRefs } from "@/lib/refs";
import { parsePassport } from "@/lib/prompts/style";
import { OtkLogo } from "@/remotion/OtkLogo";
import { LogoUploader, DeleteLogoButton } from "@/components/library/LogoUploader";
import { generateMissingDemosAction, setMainLogoAction } from "./actions";
import { IconSpinner } from "@/components/icons";

const TABS = [
  { key: "styles", label: "Стили" },
  { key: "characters", label: "Персонажи" },
  { key: "logos", label: "Логотипы" },
  { key: "covers", label: "Обложки" },
];

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  await requireUser();
  const { tab = "styles" } = (await searchParams) as { tab?: string };
  const active = TABS.find((t) => t.key === tab)?.key ?? "styles";

  return (
    <div className="max-w-[1400px]">
      <h1 className="text-[28px] font-normal">Библиотека</h1>
      <div className="mt-5 flex gap-2">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/library?tab=${t.key}`}
            className={`btn h-9 ${t.key === active ? "bg-accent text-white" : "border border-line bg-surface text-ink hover:bg-page"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {active === "styles" ? <Styles /> : active === "characters" ? <Characters /> : active === "logos" ? <Logos /> : <Covers />}
    </div>
  );
}

function Characters() {
  const list = listCharacters();
  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-ink-2">
          Персонаж создаётся один раз: концепт → анимированный компонент. Дальше он переиспользуется в роликах без затрат на генерацию.
        </p>
        <Link href="/library/characters/new" className="btn-primary">
          <IconPlusCircle /> Создать персонажа
        </Link>
      </div>
      {list.length === 0 ? (
        <div className="card mt-4 p-10 text-center text-ink-2">Пока нет персонажей. Создайте первого маскота ОТК.</div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {list.map((c) => {
            const concepts = JSON.parse(c.concepts_json) as string[];
            const thumb = c.chosen_concept ?? concepts[0];
            return (
              <Link key={c.id} href={`/library/characters/${c.id}`} className="card overflow-hidden hover:border-ink-3">
                <div className="aspect-square bg-page">
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/files/${thumb}`} alt={c.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-ink-3"><IconImage size={28} /></div>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-[15px]">{c.name}</div>
                  <div className={`mt-0.5 text-[12px] ${c.status === "error" ? "text-accent" : c.status === "ready" ? "text-ink-2" : "font-medium text-ink"}`}>
                    {CHARACTER_STATUS_LABEL[c.status]}
                  </div>
                  <div className="mt-1 text-[12px] text-ink-3">
                    <Money value={c.total_cost} currency={env.costCurrency} /> · {relTime(c.updated_at)}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Styles() {
  const styles = listStyles();
  return (
    <section className="mt-5">
      <AutoRefresh active={styles.some((s) => s.demo_status === "generating" || s.status === "analyzing")} intervalMs={5000} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-ink-2">
          Стиль — паспорт подачи (композиция, движение, темп, текст) и образцы сцен. Выбираете стиль при создании ролика — и рубрика идёт в одном стиле.
          Создать можно из референсов или кнопкой «Сохранить как стиль» на понравившемся ролике.
        </p>
        <div className="flex shrink-0 gap-2">
          {styles.some((s) => s.status === "ready" && (s.demo_status === "none" || s.demo_status === "error")) && (
            <form action={generateMissingDemosAction}>
              <button className="btn-secondary" title="Opus напишет демо-сцену в каждом стиле (≈8–10 ₽ за стиль)">Сделать примеры</button>
            </form>
          )}
          <Link href="/library/styles/new" className="btn-primary">
            <IconPlusCircle /> Стиль из референсов
          </Link>
        </div>
      </div>
      {styles.length === 0 ? (
        <div className="card mt-4 p-10 text-center text-ink-2">Стилей пока нет.</div>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
          {styles.map((s) => {
            const thumb = listRefs("style", s.id)[0]?.key;
            const p = parsePassport(s.passport_json);
            return (
              <Link key={s.id} href={`/library/styles/${s.id}`} className="card overflow-hidden hover:border-ink-3">
                <div className="flex aspect-video items-center justify-center overflow-hidden bg-[#1A1A1A]">
                  {s.demo_video_key ? (
                    <video src={`/api/files/${s.demo_video_key}`} muted loop autoPlay playsInline preload="metadata" className="h-full" />
                  ) : s.demo_code ? (
                    // Картинка-превью: снимается один раз в браузере (по одной песочнице за раз), дальше — обычный JPEG
                    <StyleThumb
                      styleId={s.id}
                      code={s.demo_code}
                      kit={s.kit}
                      hash={demoHash(s.demo_code, s.kit)}
                      thumbUrl={s.demo_thumb_key && s.demo_thumb_hash === demoHash(s.demo_code, s.kit) ? `/api/files/${s.demo_thumb_key}` : null}
                    />
                  ) : s.demo_status === "generating" ? (
                    <span className="flex items-center gap-2 text-[12px] text-white/70"><IconSpinner /> Opus рисует пример…</span>
                  ) : thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/files/${thumb}`} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
                      <span className="text-[11px] uppercase tracking-wide text-ink-3">
                        {s.source === "preset" ? "стартовый стиль" : s.source === "video" ? "из ролика завода" : "—"}
                      </span>
                      {s.source === "preset" && <span className="text-[13px] text-ink-2">{s.description}</span>}
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <div className="text-[15px]">{s.name}</div>
                  <div className={`mt-0.5 text-[12px] ${s.status === "error" ? "text-accent" : "text-ink-2"}`}>
                    {s.status === "analyzing" ? "Анализируется…" : s.status === "error" ? "Ошибка" : p?.summary.slice(0, 90)}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}

function Logos() {
  const logos = listLogos();
  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] text-ink-2">
          Логотипы накладываются поверх роликов: в ролике можно выбрать один или несколько, двигать по кадру, менять размер, прозрачность и сцены.
        </p>
        <LogoUploader />
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 md:grid-cols-4 md:gap-4 xl:grid-cols-6">
        <div className="card overflow-hidden">
          <div className="flex aspect-square items-center justify-center bg-page p-6">
            <OtkLogo size={90} />
          </div>
          <div className="p-3 text-[13px]">
            <div>{BUILTIN_LOGO.name}</div>
            <div className="text-[12px] text-ink-3">всегда доступен</div>
          </div>
        </div>
        {logos.map((l) => (
          <div key={l.id} className="card overflow-hidden">
            <div className="flex aspect-square items-center justify-center bg-[repeating-conic-gradient(#eee_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/files/${l.key}`} alt={l.name} className="max-h-full max-w-full object-contain" />
            </div>
            <div className="flex items-start gap-2 p-3 text-[13px]">
              <div className="min-w-0 flex-1">
                <div className="truncate">{l.name}</div>
                <div className="num text-[11px] text-ink-3">{l.width}×{l.height}</div>
                {l.is_main ? (
                  <div className="mt-1 text-[11px] font-medium text-accent">Основной — в шапке кабинета</div>
                ) : (
                  <form action={setMainLogoAction.bind(null, l.id)}>
                    <button className="mt-1 text-[11px] text-ink-2 underline-offset-2 hover:text-ink hover:underline">Сделать основным</button>
                  </form>
                )}
              </div>
              <DeleteLogoButton id={l.id} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Covers() {
  const videos = listVideos().filter((v) => v.cover_path);
  return (
    <section className="mt-5">
      {videos.length === 0 ? (
        <div className="card p-10 text-center text-ink-2">Обложек пока нет — их можно сгенерировать на странице ролика.</div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-5">
          {videos.map((v) => (
            <div key={v.id} className="card overflow-hidden">
              <a href={`/api/files/${v.cover_path}`} target="_blank" rel="noreferrer" className={`block bg-page ${v.format === "9:16" ? "aspect-[9/16]" : "aspect-video"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/files/${v.cover_path}`} alt={v.title} className="h-full w-full object-cover" />
              </a>
              <div className="p-3 text-[13px]">
                <Link href={`/videos/${v.id}`} className="line-clamp-2 hover:underline">
                  <span className="num text-ink-2">{videoCode(v.id)}</span> · {v.title}
                </Link>
                <a href={`/api/files/${v.cover_path}`} download className="mt-2 inline-block text-[12px] text-ink-2 hover:text-ink">Скачать</a>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
