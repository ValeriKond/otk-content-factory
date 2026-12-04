import Link from "next/link";
import { LocalTime } from "@/components/LocalTime";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { env } from "@/lib/env";
import { CHARACTER_STATUS_LABEL, characterJobPending, getCharacter, getCharacterEvents } from "@/lib/characters";
import { MASCOT_DEMO_SCENE } from "@/lib/prompts/mascot";
import { voiceOptions } from "@/lib/voices";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Money } from "@/components/ui";
import { IconArrowLeft, IconSpinner, IconWarn } from "@/components/icons";
import { CharacterWorkspace } from "@/components/library/CharacterWorkspace";
import { restartCharacterAction } from "../../actions";

export default async function CharacterPage({ params }: PageProps<"/library/characters/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const c = getCharacter(Number(id));
  if (!c) notFound();
  const events = getCharacterEvents(c.id);
  const editable = user.role === "admin" || user.id === c.created_by;
  const busy = c.status === "concepts" || c.status === "coding" || characterJobPending(c.id);
  const restart = restartCharacterAction.bind(null, c.id);

  return (
    <div className="max-w-[1300px]">
      <AutoRefresh active={busy} />
      <Link href="/library" className="inline-flex items-center gap-2 text-[13px] text-ink-2 hover:text-ink">
        <IconArrowLeft /> Библиотека / Персонажи
      </Link>
      <div className="mt-3 flex items-start justify-between gap-6">
        <div>
          <h1 className="text-[26px] font-normal">{c.name}</h1>
          <p className="mt-1 max-w-[760px] text-[13px] text-ink-2">{c.description}</p>
        </div>
        <div className="shrink-0 text-right text-[13px]">
          <div className={c.status === "error" ? "font-medium text-accent" : c.status === "ready" ? "text-ink-2" : "flex items-center justify-end gap-2 font-medium"}>
            {busy && <IconSpinner />} {CHARACTER_STATUS_LABEL[c.status]}
          </div>
          <div className="mt-1 text-ink-2">Затраты: <Money value={c.total_cost} currency={env.costCurrency} /></div>
        </div>
      </div>

      {c.status === "error" && (
        <div className="card mt-4 flex items-center gap-4 border-l-[3px] border-l-accent p-4 text-[13px]">
          <IconWarn className="text-accent" />
          <div className="flex-1">
            <div className="font-medium text-accent">Создание остановлено из-за ошибки</div>
            <div className="mt-1 text-ink-2">{c.status_note}</div>
          </div>
          {editable && (
            <form action={restart}>
              <button className="btn-primary">Перезапустить шаг</button>
            </form>
          )}
        </div>
      )}

      <div className="mt-4">
        <CharacterWorkspace
          id={c.id}
          status={c.status}
          concepts={JSON.parse(c.concepts_json) as string[]}
          chosen={c.chosen_concept}
          code={c.code}
          codeVersion={c.code_version}
          demoScene={MASCOT_DEMO_SCENE}
          voiceId={c.voice_id}
          voices={voiceOptions()}
          editable={editable}
        />
      </div>

      <section className="card mt-4 p-5">
        <h2 className="text-[17px] font-normal">Хронология</h2>
        <ul className="mt-3 divide-y divide-line text-[13px]">
          {events.map((e) => (
            <li key={e.id} className="flex gap-4 py-2">
              <span className="num w-20 text-ink-2"><LocalTime iso={e.ts} /></span>
              <span className="w-28 shrink-0 font-medium">{e.actor}</span>
              <span className="flex-1">{e.message}</span>
              <span className="w-24 text-right text-ink-2">{e.cost ? <Money value={e.cost} currency={env.costCurrency} /> : ""}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
