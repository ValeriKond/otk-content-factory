"use client";

import { PreviewFrame } from "@/components/video/PreviewFrame";

const DEMO_FRAMES = 180; // 6 с × 30 кадров

/** Живой пример стиля: демо-сцена Opus, отрендеренная в браузере. thumb — статичный кадр для карточки. */
export function StyleDemo({ code, thumb = false, kit = null }: { code: string; thumb?: boolean; kit?: "comic" | null }) {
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
      player={thumb ? { controls: false, autoPlay: false, initialFrame: Math.round(DEMO_FRAMES * 0.72) } : { controls: true, autoPlay: true }}
      className={thumb ? "pointer-events-none h-full" : "w-full"}
    />
  );
}
