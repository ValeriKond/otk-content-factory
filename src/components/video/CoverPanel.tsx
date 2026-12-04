"use client";

import { useState, useTransition } from "react";
import { generateCoverAction } from "@/app/(app)/videos/actions";
import { IconImage, IconSpinner } from "@/components/icons";

export function CoverPanel(props: {
  videoId: number;
  coverKey: string | null;
  defaultHeadline: string;
  vertical: boolean;
  editable: boolean;
  waiting: boolean;
}) {
  const [headline, setHeadline] = useState(props.defaultHeadline);
  const [prompt, setPrompt] = useState("");
  const [pending, start] = useTransition();
  const busy = pending || props.waiting;

  return (
    <section className="card p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] font-normal">Обложка</h2>
        <span className="text-[12px] text-ink-2">RouterAI</span>
      </div>
      <div className={`mt-3 overflow-hidden rounded-[8px] border border-line bg-page ${props.vertical ? "mx-auto aspect-[9/16] max-w-[220px]" : "aspect-video"}`}>
        {props.coverKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/files/${props.coverKey}`} alt="Обложка" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-ink-3">
            {busy ? <IconSpinner size={20} /> : <IconImage size={28} />}
          </div>
        )}
      </div>
      {props.editable && (
        <div className="mt-3 space-y-2">
          <input value={headline} onChange={(e) => setHeadline(e.target.value)} className="input" placeholder="Текст на обложке" />
          <input value={prompt} onChange={(e) => setPrompt(e.target.value)} className="input" placeholder="Пожелания: «грузовик на трассе», «документы»…" />
          <button
            className="btn-secondary w-full"
            disabled={busy || !headline.trim()}
            onClick={() => start(() => generateCoverAction(props.videoId, headline, prompt))}
          >
            {busy ? <IconSpinner /> : null}
            {props.coverKey ? "Сгенерировать заново" : "Сгенерировать обложку"}
          </button>
        </div>
      )}
    </section>
  );
}
