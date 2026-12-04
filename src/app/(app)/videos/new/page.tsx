import Link from "next/link";
import { createVideoAction } from "../actions";
import { IconArrowLeft } from "@/components/icons";
import { BUILTIN_LOGO, getMainLogo, listLogos } from "@/lib/logos";
import { readyStyles } from "@/lib/styles";
import { readyCharacters } from "@/lib/characters";
import { ReferencePicker } from "@/components/ReferencePicker";
import { IdeaField } from "@/components/IdeaField";

const NEXT_STEPS = [
  ["Хуки и сценарий", "ИИ напишет сценарий по вашей идее", true],
  ["Голос", "Подберём голос (скоро)", false],
  ["Озвучка", "Сгенерируем аудио (скоро)", true],
  ["Визуал", "Opus напишет код каждой сцены", true],
  ["Финал", "Сборка видео в вашем браузере", true],
  ["Выкладка — аппрув админа", "Опубликуем на площадках (скоро)", false],
] as const;

export default function NewVideoPage() {
  const styles = readyStyles();
  const characters = readyCharacters();
  const logos = [{ id: "otk", name: BUILTIN_LOGO.name, url: null as string | null }, ...listLogos().map((l) => ({ id: String(l.id), name: l.name, url: `/api/files/${l.key}` }))];
  // По умолчанию — «основной» логотип из библиотеки (тот, что в шапке), иначе встроенный щит
  const mainLogo = getMainLogo();
  const defaultLogo = mainLogo ? String(mainLogo.id) : "otk";
  return (
    <div className="max-w-[1200px]">
      <Link href="/videos" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Назад
      </Link>
      <h1 className="mt-3 text-[28px] font-normal">Новый ролик</h1>

      <form action={createVideoAction} className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-[1fr_340px]">
        <div className="card p-6">
          <fieldset>
            <legend className="label">Тип</legend>
            <div className="inline-flex rounded-[8px] border border-line p-1">
              {[
                ["marketing", "Маркетинговый"],
                ["training", "Обучающий"],
              ].map(([v, l], i) => (
                <label key={v} className="cursor-pointer">
                  <input type="radio" name="type" value={v} defaultChecked={i === 0} className="peer sr-only" />
                  <span className="block rounded-[6px] px-5 py-2 text-[14px] peer-checked:bg-accent peer-checked:text-white">{l}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="rubric">Рубрика</label>
              <input id="rubric" name="rubric" className="input" placeholder="Например, «Факт дня»" />
            </div>
            <div>
              <span className="label">Формат</span>
              <div className="flex gap-4 pt-2 text-[14px]">
                <label className="flex items-center gap-2"><input type="radio" name="format" value="9:16" defaultChecked className="accent-[#951817]" /> 9:16 вертикальный</label>
                <label className="flex items-center gap-2"><input type="radio" name="format" value="16:9" className="accent-[#951817]" /> 16:9</label>
              </div>
            </div>
          </div>

          <fieldset className="mt-5">
            <legend className="label">Длительность — примерно</legend>
            <div className="inline-flex flex-wrap rounded-[8px] border border-line p-1">
              {[["", "Авто"], ["15", "15 с"], ["30", "30 с"], ["45", "45 с"], ["60", "1 мин"], ["90", "1,5 мин"], ["120", "2 мин"], ["180", "3 мин"]].map(([v, l]) => (
                <label key={v} className="cursor-pointer">
                  <input type="radio" name="targetSec" value={v} defaultChecked={v === ""} className="peer sr-only" />
                  <span className="block rounded-[6px] px-3 py-1.5 text-[13px] peer-checked:bg-accent peer-checked:text-white">{l}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-ink-2">Авто: маркетинг 30–60 с, обучение 1–3 мин. Итог задаёт озвучка, текст пишется под цель ±15%.</p>
          </fieldset>

          <div className="mt-5">
            <label className="label" htmlFor="characterId">Персонаж (маскот)</label>
            <select id="characterId" name="characterId" className="input w-full max-w-[320px]" defaultValue="">
              <option value="">Без персонажа</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <p className="mt-1 text-[12px] text-ink-2">
              Появится в хуке и финале и там, где уместно; рот двигается под озвучку. Новых персонажей — в Библиотеке → Персонажи.
            </p>
          </div>

          <fieldset className="mt-5">
            <legend className="label">Фон сцен</legend>
            <div className="inline-flex rounded-[8px] border border-line p-1">
              {[["light", "Светлый"], ["dark", "Тёмный"], ["any", "Как в стиле"]].map(([v, l]) => (
                <label key={v} className="cursor-pointer">
                  <input type="radio" name="bgTone" value={v} defaultChecked={v === "light"} className="peer sr-only" />
                  <span className="block rounded-[6px] px-3 py-1.5 text-[13px] peer-checked:bg-accent peer-checked:text-white">{l}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-ink-2">Жёсткое правило для всех сцен, важнее стиля. По умолчанию светлый — как ЛК ОТК.</p>
          </fieldset>

          <fieldset className="mt-5">
            <legend className="label">Логотипы в видео</legend>
            <div className="flex flex-wrap gap-2">
              {logos.map((l) => (
                <label key={l.id} className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-line px-3 py-2 text-[13px] has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                  <input type="checkbox" name="logos" value={l.id} defaultChecked={l.id === defaultLogo} className="accent-[#951817]" />
                  {l.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.url} alt="" className="h-5 max-w-[40px] object-contain" />
                  ) : null}
                  {l.name}
                </label>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-ink-2">Цвет логотипа</span>
              {([["auto", "Контрастный"], ["original", "Оригинал"], ["white", "Белый"], ["black", "Чёрный"]] as const).map(([v, l]) => (
                <label key={v} className="flex cursor-pointer items-center gap-1.5 rounded-[8px] border border-line px-2.5 py-1.5 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                  <input type="radio" name="logoTint" value={v} defaultChecked={v === "auto"} className="accent-[#951817]" />
                  {l}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[12px] text-ink-2">
              Контрастный — цвет подбирается сам под фон в каждый момент ролика: на светлом оригинал, на тёмном и бордовом белый.
              Встанут по углам. Двигать, менять размер и выбирать сцены — на этапе «Визуал». Свои логотипы — в Библиотеке.
            </p>
          </fieldset>

          <div className="mt-5">
            <IdeaField />
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-[260px_1fr]">
            <div>
              <label className="label" htmlFor="styleId">Стиль из библиотеки</label>
              <select id="styleId" name="styleId" className="input" defaultValue="">
                <option value="">Без стиля</option>
                {styles.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <p className="mt-1 text-[12px] text-ink-2">Рубрика в одном стиле. Стили — в Библиотеке.</p>
            </div>
            <div>
              <span className="label">Референсы — фото и видео</span>
              <ReferencePicker />
              <p className="mt-1 text-[12px] text-ink-2">Агент изучит их и сделает ролик в этой подаче. Палитра останется фирменной ОТК.</p>
            </div>
          </div>

          <label className="label mt-5" htmlFor="materials">Материалы — статья, тезисы, факты</label>
          <textarea
            id="materials"
            name="materials"
            rows={6}
            className="input resize-y"
            placeholder="Вставьте текст статьи или тезисы. Агент опирается на них при проверке фактов и не выдумывает цифры."
          />

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-line pt-5">
            <span className="mr-auto text-[13px] text-ink-2">Сценарий займёт около минуты</span>
            <button className="btn-primary h-10 px-6">Запустить</button>
          </div>
        </div>

        <aside className="card h-fit p-6">
          <h2 className="text-[17px] font-normal">Что будет дальше</h2>
          <ol className="mt-4 space-y-4">
            {NEXT_STEPS.map(([title, desc, approve], i) => (
              <li key={title} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line text-[12px] text-ink-2">{i + 1}</span>
                <div>
                  <div className="text-[14px]">
                    {title}
                    {approve && <span className="ml-2 text-[11px] text-ink-2">ваш аппрув</span>}
                  </div>
                  <div className="text-[12px] text-ink-2">{desc}</div>
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </form>
    </div>
  );
}
