"use client";

import { useEffect, useRef, useState } from "react";
import { PreviewFrame } from "@/components/video/PreviewFrame";
import { IconSpinner } from "@/components/icons";

const DEMO_FRAMES = 180; // 6 с × 30 кадров

// Одна песочница за раз: скрипт превью тяжёлый (Remotion + Babel), девять сразу «вешают» слабый ноутбук
let chain: Promise<void> = Promise.resolve();
function inQueue(job: () => Promise<void>) {
  const run = chain.then(job, job);
  chain = run.catch(() => {});
  return run;
}

/**
 * Превью стиля в библиотеке. Есть сохранённая картинка — обычный <img>. Нет — по очереди снимаем кадр
 * демо-сцены в песочнице, отправляем на сервер (один раз для этого кода) и дальше все видят JPEG.
 */
export function StyleThumb({ styleId, code, kit, hash, thumbUrl }: { styleId: number; code: string; kit: "comic" | null; hash: string; thumbUrl: string | null }) {
  const [url, setUrl] = useState<string | null>(thumbUrl);
  const [active, setActive] = useState(false);
  const [failed, setFailed] = useState(false);
  const stillRef = useRef<((frame: number, scale?: number) => Promise<Blob>) | null>(null);
  const readyRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (url) return;
    let cancelled = false;
    void inQueue(async () => {
      if (cancelled) return;
      const ready = new Promise<void>((ok) => (readyRef.current = ok));
      setActive(true);
      try {
        await Promise.race([ready, new Promise((_, fail) => setTimeout(() => fail(new Error("песочница не загрузилась")), 60_000))]);
        // Дать сцене смонтироваться и шрифтам примениться
        await new Promise((ok) => setTimeout(ok, 400));
        const blob = await stillRef.current!(Math.round(DEMO_FRAMES * 0.72), 0.4);
        if (cancelled) return;
        setUrl(URL.createObjectURL(blob));
        await fetch(`/api/styles/${styleId}/thumb`, { method: "POST", body: blob, headers: { "x-demo-hash": hash } }).catch(() => {});
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        setActive(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [url, styleId, hash]);

  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className="h-full" />;
  }
  if (active) {
    return (
      <PreviewFrame
        scenes={[{ id: 1, idx: 0, code, durationInFrames: DEMO_FRAMES }]}
        width={1080}
        height={1920}
        fps={30}
        focusSceneId={null}
        overlays={[]}
        logoSources={{}}
        kit={kit}
        player={{ controls: false, autoPlay: false, initialFrame: Math.round(DEMO_FRAMES * 0.72) }}
        stillRef={stillRef}
        onReady={() => readyRef.current?.()}
        className="pointer-events-none h-full"
      />
    );
  }
  return (
    <span className="flex items-center gap-2 text-[12px] text-white/60">
      {failed ? "превью не получилось — откройте стиль" : (<><IconSpinner /> готовлю превью…</>)}
    </span>
  );
}
