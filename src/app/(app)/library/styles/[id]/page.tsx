import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { getStyle } from "@/lib/styles";
import { listRefs } from "@/lib/refs";
import { PASSPORT_FIELDS, parsePassport } from "@/lib/prompts/style";
import { videoCode } from "@/lib/types";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Money } from "@/components/ui";
import { IconArrowLeft, IconSpinner, IconWarn } from "@/components/icons";
import { deleteStyleAction, generateStyleDemoAction, restartStyleAction } from "../../actions";
import { StyleDemo } from "@/components/library/StyleDemo";

export default async function StylePage({ params }: PageProps<"/library/styles/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const s = getStyle(Number(id));
  if (!s) notFound();
  const refs = listRefs("style", s.id);
  const passport = parsePassport(s.passport_json);
  const examples = JSON.parse(s.examples_json) as string[];
  const editable = user.role === "admin" || user.id === s.created_by;

  return (
    <div className="max-w-[1200px]">
      <AutoRefresh active={s.status === "analyzing" || s.demo_status === "generating"} />
      <Link href="/library?tab=styles" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Библиотека / Стили
      </Link>
      <div className="mt-3 flex items-start justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-normal">{s.name}</h1>
          <p className="mt-1 text-[13px] text-ink-2">
            {s.source === "preset" ? (
              <>Стартовый стиль · паспорт составлен вручную, генерация не нужна</>
            ) : s.source === "video" && s.source_video_id ? (
              <>Из ролика <Link className="underline" href={`/videos/${s.source_video_id}`}>{videoCode(s.source_video_id)}</Link> · образцов сцен: {examples.length}</>
            ) : (
              <>Из референсов · кадров: {refs.length}</>
            )}
            {s.description && ` · ${s.description}`}
          </p>
        </div>
        <div className="shrink-0 text-right text-[13px] text-ink-2">
          Затраты: <Money value={s.total_cost} currency={env.costCurrency} />
          {editable && (
            <form action={deleteStyleAction.bind(null, s.id)} className="mt-2">
              <button className="btn-text h-7 text-[12px] hover:text-accent">Удалить стиль</button>
            </form>
          )}
        </div>
      </div>

      {s.status === "analyzing" && (
        <div className="card mt-4 flex items-center gap-3 p-5 text-ink-2"><IconSpinner /> Агент составляет стилевой паспорт…</div>
      )}
      {s.status === "error" && (
        <div className="card mt-4 flex items-center gap-4 border-l-[3px] border-l-accent p-4 text-[13px]">
          <IconWarn className="text-accent" />
          <div className="flex-1"><div className="font-medium text-accent">Анализ остановлен из-за ошибки</div><div className="text-ink-2">{s.status_note}</div></div>
          {editable && <form action={restartStyleAction.bind(null, s.id)}><button className="btn-primary">Перезапустить</button></form>}
        </div>
      )}

      {s.status === "ready" && (
        <section className="card mt-4 grid grid-cols-1 gap-6 p-5 md:grid-cols-[300px_1fr] text-[13px]">
          <div className="overflow-hidden rounded-[8px] bg-[#1A1A1A]">
            {s.demo_video_key ? (
              <video src={`/api/files/${s.demo_video_key}`} controls muted loop autoPlay playsInline className="w-full" />
            ) : s.demo_code ? (
              <StyleDemo code={s.demo_code} kit={s.kit} />
            ) : (
              <div className="flex aspect-[9/16] items-center justify-center text-white/70">
                {s.demo_status === "generating" ? <span className="flex items-center gap-2"><IconSpinner /> Opus рисует пример…</span> : "Примера пока нет"}
              </div>
            )}
          </div>
          <div>
            <h2 className="text-[17px] font-normal">Пример: как Opus собирает этот стиль</h2>
            <p className="mt-2 text-ink-2">
              Одна и та же сцена для всех стилей — «перевозчик просит предоплату, компании 9 дней, вердикт РИСК» — чтобы стили можно было сравнить.
              Код сцены сохраняется как образец стиля: следующие ролики в нём получаются стабильнее.
            </p>
            {s.demo_status === "error" && <p className="mt-2 text-accent">Пример не получился: {s.demo_note}</p>}
            {s.demo_status !== "generating" && (
              <form action={generateStyleDemoAction.bind(null, s.id)} className="mt-4">
                <button className="btn-secondary">{s.demo_code ? "Сделать другой пример" : "Сделать пример"} · ≈8–10 ₽</button>
              </form>
            )}
          </div>
        </section>
      )}

      {refs.length > 0 && (
        <section className="card mt-4 p-5">
          <h2 className="text-[17px] font-normal">Референсы</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {refs.map((r) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={r.id} src={`/api/files/${r.key}`} alt="" title={r.source_name} className="h-28 rounded border border-line object-cover" />
            ))}
          </div>
        </section>
      )}

      {passport && (
        <section className="card mt-4 p-5 text-[14px]">
          <h2 className="text-[17px] font-normal">Стилевой паспорт</h2>
          <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-3">
            {PASSPORT_FIELDS.map(([k, label]) => (
              <div key={k}>
                <dt className="text-[12px] text-ink-2">{label}</dt>
                <dd>
                  {Array.isArray(passport[k]) ? (
                    <ul className="list-disc pl-4">{(passport[k] as string[]).map((x, i) => <li key={i}>{x}</li>)}</ul>
                  ) : (
                    (passport[k] as string)
                  )}
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-[12px] text-ink-3">Палитра референса не переносится — ролики всегда в фирменной палитре ОТК.</p>
        </section>
      )}
    </div>
  );
}
