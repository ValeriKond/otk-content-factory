"use client";

import { useEffect, useRef, type MutableRefObject } from "react";
import type { FromSandbox, OverlayItem, QaSceneResult, SandboxScene, ToSandbox } from "@/remotion/sandbox-protocol";

/**
 * Превью ролика. Код сцен выполняется в iframe с sandbox="allow-scripts" (без allow-same-origin):
 * у него нет доступа к cookie и API кабинета. Ошибки компиляции и выполнения приходят сюда сообщениями.
 */
export function PreviewFrame(props: {
  scenes: SandboxScene[];
  width: number;
  height: number;
  fps: number;
  focusSceneId: number | null;
  overlays: OverlayItem[];
  logoSources: ToSandbox["logoSources"];
  mascotCode?: string | null;
  kit?: "comic" | null;
  /** Скорость ролика (финал) */
  speed?: number;
  player?: ToSandbox["player"];
  subtitles?: ToSandbox["subtitles"];
  /** Сюда кладётся функция рендера MP4 в песочнице (ресурсы браузера пользователя). */
  renderRef?: MutableRefObject<((opts: { scale?: number; onProgress?: (p: number) => void }) => Promise<Blob>) | null>;
  /** Автопроверка сцен (текст за кадром) — выполняется в песочнице */
  qaRef?: MutableRefObject<((sceneIds: number[]) => Promise<QaSceneResult[]>) | null>;
  /** Один кадр в JPEG (превью стиля) */
  stillRef?: MutableRefObject<((frame: number, scale?: number) => Promise<Blob>) | null>;
  /** Песочница загрузила композицию и готова рендерить */
  onReady?: () => void;
  onSceneError?: (sceneId: number, message: string, kind: "compile" | "runtime") => void;
  className?: string;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const latest = useRef(props);
  latest.current = props;

  const post = () => {
    const win = ref.current?.contentWindow;
    if (!win || !ready.current) return;
    const p = latest.current;
    const msg: ToSandbox = {
      type: "load",
      // Песочница с непрозрачным origin — относительные ссылки ей не подходят
      scenes: p.scenes.map((s) => ({ ...s, audioUrl: s.audioUrl ? new URL(s.audioUrl, window.location.origin).toString() : null })),
      width: p.width,
      height: p.height,
      fps: p.fps,
      focusSceneId: p.focusSceneId,
      overlays: p.overlays,
      logoSources: Object.fromEntries(
        Object.entries(p.logoSources).map(([k, v]) => [k, { ...v, url: v.url ? new URL(v.url, window.location.origin).toString() : null }]),
      ),
      mascotCode: p.mascotCode ?? null,
      kit: p.kit ?? null,
      player: p.player,
      subtitles: p.subtitles,
      speed: p.speed ?? 1,
    };
    win.postMessage(msg, "*");
  };

  const pendingRenders = useRef(new Map<string, { ok: (b: Blob) => void; fail: (e: Error) => void; onProgress?: (p: number) => void }>());
  const pendingQa = useRef(new Map<string, (r: QaSceneResult[]) => void>());
  if (props.qaRef) {
    props.qaRef.current = (sceneIds) =>
      new Promise((ok, fail) => {
        const win = ref.current?.contentWindow;
        if (!win || !ready.current) return fail(new Error("Превью ещё не готово"));
        const requestId = Math.random().toString(36).slice(2);
        pendingQa.current.set(requestId, ok);
        win.postMessage({ type: "qa", requestId, sceneIds }, "*");
      });
  }
  const pendingStills = useRef(new Map<string, { ok: (b: Blob) => void; fail: (e: Error) => void }>());
  if (props.stillRef) {
    props.stillRef.current = (frame, scale) =>
      new Promise<Blob>((ok, fail) => {
        const win = ref.current?.contentWindow;
        if (!win || !ready.current) return fail(new Error("Превью ещё не готово"));
        const requestId = Math.random().toString(36).slice(2);
        pendingStills.current.set(requestId, { ok, fail });
        win.postMessage({ type: "still", requestId, frame, scale }, "*");
      });
  }
  if (props.renderRef) {
    props.renderRef.current = ({ scale, onProgress } = {}) =>
      new Promise<Blob>((ok, fail) => {
        const win = ref.current?.contentWindow;
        if (!win || !ready.current) return fail(new Error("Превью ещё не готово"));
        const requestId = Math.random().toString(36).slice(2);
        pendingRenders.current.set(requestId, { ok, fail, onProgress });
        win.postMessage({ type: "render", requestId, scale }, "*");
      });
  }

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const msg = e.data as FromSandbox;
      if (msg.type === "ready") {
        ready.current = true;
        post();
        setTimeout(() => latest.current.onReady?.(), 300);
      } else if (msg.type === "scene-error") {
        latest.current.onSceneError?.(msg.sceneId, msg.message, msg.kind);
      } else if (msg.type === "qa-result") {
        pendingQa.current.get(msg.requestId)?.(msg.results);
        pendingQa.current.delete(msg.requestId);
      } else if (msg.type === "still-result") {
        const p = pendingStills.current.get(msg.requestId);
        pendingStills.current.delete(msg.requestId);
        if (msg.buffer) p?.ok(new Blob([msg.buffer], { type: "image/jpeg" }));
        else p?.fail(new Error(msg.error ?? "кадр не получен"));
      } else if (msg.type === "render-progress") {
        pendingRenders.current.get(msg.requestId)?.onProgress?.(msg.progress);
      } else if (msg.type === "rendered") {
        pendingRenders.current.get(msg.requestId)?.ok(new Blob([msg.buffer], { type: msg.mime }));
        pendingRenders.current.delete(msg.requestId);
      } else if (msg.type === "render-error") {
        pendingRenders.current.get(msg.requestId)?.fail(new Error(msg.message));
        pendingRenders.current.delete(msg.requestId);
      }
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const key = JSON.stringify(props.scenes.map((s) => [s.id, s.code?.length ?? 0, s.durationInFrames, s.audioUrl?.split("?")[0] ?? ""])) + props.focusSceneId + JSON.stringify(props.overlays) + Object.keys(props.logoSources).join() + (props.mascotCode?.length ?? 0) + (props.kit ?? "") + JSON.stringify(props.subtitles ?? null) + JSON.stringify(props.scenes.map((s) => s.cues?.length ?? 0)) + `x${props.speed ?? 1}`;
  useEffect(post, [key]);

  return (
    <iframe
      ref={ref}
      src="/sandbox/index.html"
      sandbox="allow-scripts"
      title="Превью ролика"
      className={props.className}
      style={{ aspectRatio: `${props.width} / ${props.height}`, border: 0, background: "#1A1A1A", borderRadius: 8 }}
    />
  );
}
