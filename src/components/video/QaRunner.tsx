"use client";

import { useEffect, useRef, useState } from "react";
import { PreviewFrame } from "./PreviewFrame";
import { KeepTabOpen } from "@/components/Attention";
import type { QaSceneResult, SandboxScene } from "@/remotion/sandbox-protocol";

/**
 * Автопроверка сцен в браузере перед показом человеку: отдельная маленькая песочница (видимая —
 * Chrome не рисует скрытые iframe) перематывает сцены и меряет текст. Результат уходит на сервер.
 */
export function QaRunner(props: {
  scenes: SandboxScene[];
  pending: { id: number; version: number }[];
  width: number;
  height: number;
  fps: number;
  mascotCode?: string | null;
  kit?: "comic" | null;
  onResult: (sceneId: number, version: number, result: QaSceneResult) => void;
}) {
  const qaRef = useRef<((ids: number[]) => Promise<QaSceneResult[]>) | null>(null);
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const checked = useRef(new Set<string>());
  const latest = useRef(props);
  latest.current = props;

  const key = props.pending.map((p) => `${p.id}:${p.version}`).join(",");

  useEffect(() => {
    if (!ready || checking) return;
    const todo = latest.current.pending.filter((p) => !checked.current.has(`${p.id}:${p.version}`));
    if (!todo.length) return;
    if (document.visibilityState !== "visible") return;
    // Небольшая пауза: песочница должна получить свежий код сцен.
    // checking ставим внутри таймера: смена состояния перезапускает эффект, и его cleanup отменил бы таймер.
    const t = setTimeout(async () => {
      setChecking(true);
      try {
        const results = await qaRef.current!(todo.map((p) => p.id));
        for (const p of todo) {
          checked.current.add(`${p.id}:${p.version}`);
          const r = results.find((x) => x.sceneId === p.id);
          if (r) latest.current.onResult(p.id, p.version, r);
        }
      } catch {
        /* следующая попытка при следующем обновлении */
      } finally {
        setChecking(false);
      }
    }, 800);
    return () => clearTimeout(t);
  }, [ready, key, checking]);

  if (!props.pending.length) return null;
  return (
    <>
    <KeepTabOpen active what="автопроверка сцен" />
    <div className="mt-3 flex items-center gap-3 rounded-[8px] border border-line bg-surface px-3 py-2 text-[12px] text-ink-2">
      {/* Миниатюра закреплена в углу экрана: Chrome замораживает отрисовку iframe вне видимой области */}
      <div
        className="pointer-events-none fixed bottom-3 right-3 z-50 overflow-hidden rounded border border-line bg-[#1A1A1A] shadow"
        style={{ width: 54, height: Math.round((54 * props.height) / props.width) }}
        aria-hidden
      >
        <PreviewFrame
          scenes={props.scenes}
          width={props.width}
          height={props.height}
          fps={props.fps}
          focusSceneId={null}
          overlays={[]}
          logoSources={{}}
          player={{ controls: false, autoPlay: false }}
          mascotCode={props.mascotCode}
          kit={props.kit}
          qaRef={qaRef}
          onReady={() => setReady(true)}
          className="h-full"
        />
      </div>
      <span>
        Автопроверка сцен перед показом: меряю текст и снимаю ключевые кадры для проверки моделью ({props.pending.length}). Не уходите со страницы.
      </span>
    </div>
    </>
  );
}
