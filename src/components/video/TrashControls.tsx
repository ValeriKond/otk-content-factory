"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { restoreVideoAction, trashVideoAction } from "@/app/(app)/videos/actions";

/** Удалить в корзину — с подтверждением прямо в кнопке */
export function TrashButton({ videoId, compact = false, after }: { videoId: number; compact?: boolean; after?: string }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!confirm) {
    return (
      <button
        className={`btn-text h-8 px-0 text-[13px] text-ink-2 hover:text-accent ${compact ? "text-[12px]" : ""}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setConfirm(true);
        }}
        title="В корзину — можно вернуть 30 дней"
      >
        Удалить
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap text-[12px]" onClick={(e) => e.stopPropagation()}>
      <span className="text-ink-2">В корзину?</span>
      <button
        className="btn h-7 bg-accent px-2 text-white"
        disabled={pending}
        onClick={() =>
          start(async () => {
            await trashVideoAction(videoId);
            setConfirm(false);
            if (after) router.push(after);
          })
        }
      >
        Да
      </button>
      <button className="btn h-7 border border-line px-2" disabled={pending} onClick={() => setConfirm(false)}>
        Нет
      </button>
    </span>
  );
}

export function RestoreButton({ videoId }: { videoId: number }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn-secondary h-8 px-3 text-[12px]" disabled={pending} onClick={() => start(() => restoreVideoAction(videoId))}>
      Восстановить
    </button>
  );
}
