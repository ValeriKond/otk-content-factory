"use client";

import { useTransition } from "react";
import { linkPublicationAction } from "@/app/(app)/metrics/actions";

/** Связь публикации с роликом завода: подтвердить предложенный или выбрать вручную. */
export function PublicationLink(props: {
  pubId: number;
  videoId: number | null;
  status: "none" | "suggested" | "confirmed" | "rejected";
  suggestedTitle: string | null;
  videos: { id: number; label: string }[];
}) {
  const [pending, start] = useTransition();
  if (props.status === "suggested" && props.videoId) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
        <span className="text-ink-2">Это «{props.suggestedTitle}»?</span>
        <button className="btn h-6 border border-line px-2 text-[11px]" disabled={pending} onClick={() => start(() => linkPublicationAction(props.pubId, props.videoId))}>
          Да
        </button>
        <button className="btn h-6 border border-line px-2 text-[11px]" disabled={pending} onClick={() => start(() => linkPublicationAction(props.pubId, null))}>
          Нет
        </button>
      </div>
    );
  }
  return (
    <select
      className="input h-7 max-w-[180px] py-0 text-[12px]"
      disabled={pending}
      value={props.status === "confirmed" && props.videoId ? String(props.videoId) : ""}
      onChange={(e) => start(() => linkPublicationAction(props.pubId, e.target.value ? Number(e.target.value) : null))}
    >
      <option value="">— не из завода</option>
      {props.videos.map((v) => (
        <option key={v.id} value={v.id}>
          {v.label}
        </option>
      ))}
    </select>
  );
}

export function SyncButton({ action }: { action: () => Promise<void> }) {
  const [pending, start] = useTransition();
  return (
    <button className="btn-secondary h-9 px-3 text-[13px]" disabled={pending} onClick={() => start(action)} title="Сбор идёт в фоне, обычно до минуты">
      {pending ? "Запрошено…" : "Обновить сейчас"}
    </button>
  );
}
