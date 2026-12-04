"use client";

import { useState, useTransition } from "react";
import { createStyleFromVideoAction } from "@/app/(app)/videos/actions";

/** «Понравился ролик — сохранить его стиль»: паспорт + сцены как образцы для следующих роликов рубрики. */
export function SaveStyleButton({ videoId, defaultName }: { videoId: number; defaultName: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button className="btn-secondary" onClick={() => setOpen(true)}>
        Сохранить как стиль
      </button>
    );
  }
  return (
    <div className="card flex items-center gap-2 p-2">
      <input value={name} onChange={(e) => setName(e.target.value)} className="input h-9 w-[260px]" placeholder="Название стиля / рубрики" />
      <button className="btn-primary" disabled={pending || !name.trim()} onClick={() => start(() => createStyleFromVideoAction(videoId, name))}>
        Сохранить
      </button>
      <button className="btn-text" onClick={() => setOpen(false)}>Отмена</button>
    </div>
  );
}
