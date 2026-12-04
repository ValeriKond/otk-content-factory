"use client";

import { useRef, useState } from "react";
import { ideaAssistAction } from "@/app/(app)/videos/actions";
import { IconSpinner } from "@/components/icons";

/** Поле «Идея или текст» с кнопкой: пусто → придумать с нуля, есть набросок → додумать. */
export function IdeaField() {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState("");
  const [prev, setPrev] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const empty = !value.trim();

  const run = async () => {
    const form = ref.current?.form;
    if (!form) return;
    const fd = new FormData(form);
    setBusy(true);
    setNote(null);
    try {
      const r = await ideaAssistAction({
        draft: value,
        type: String(fd.get("type") ?? "marketing"),
        rubric: String(fd.get("rubric") ?? ""),
        materials: String(fd.get("materials") ?? ""),
        styleId: String(fd.get("styleId") ?? ""),
        targetSec: String(fd.get("targetSec") ?? ""),
      });
      setPrev(value);
      setValue(r.text);
      setNote(`${empty ? "Придумано" : "Додумано"} · ${r.cost.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} ₽`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Не получилось");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label className="label mb-0" htmlFor="idea">Идея или текст</label>
        <div className="flex items-center gap-2 text-[12px] text-ink-2">
          {note && <span>{note}</span>}
          {prev !== null && !busy && (
            <button type="button" className="btn-text h-7 text-[12px]" onClick={() => { setValue(prev); setPrev(null); setNote(null); }}>
              Вернуть как было
            </button>
          )}
          <button type="button" className="btn-secondary h-8 px-3 text-[12px]" disabled={busy} onClick={run}
            title={empty ? "Агент предложит идею с учётом типа, рубрики, стиля и материалов" : "Агент разовьёт ваш набросок, сохранив смысл"}>
            {busy ? <IconSpinner size={14} /> : null}
            {empty ? "Придумать" : "Додумать"}
          </button>
        </div>
      </div>
      <textarea
        ref={ref}
        id="idea"
        name="idea"
        required
        minLength={10}
        rows={5}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={busy}
        className="input resize-y"
        placeholder="Перевозчик взял предоплату и пропал. Показать 3 признака, по которым это видно заранее в отчёте ОТК. Или оставьте пустым и нажмите «Придумать»."
      />
    </div>
  );
}
