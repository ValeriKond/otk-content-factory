

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { AbsoluteFill, Freeze, Img, Series, spring, useCurrentFrame, useVideoConfig } from "remotion";
// Audio из @remotion/media работает и в плеере, и в рендере MP4 в браузере (Html5Audio там не поддерживается)
import { Audio } from "@remotion/media";
import type { Cue, SubtitleSettings } from "@/lib/subtitles";
import { compileMascot, compileScene } from "@/remotion/compiler";
import { OtkLogo } from "@/remotion/OtkLogo";
import { SceneCues } from "./scene-context";
import { Kit } from "@/kits/comic";
import { kitFile } from "@/kits/comic/assets";
import type { FromSandbox, LayoutIssue, OverlayItem, QaIssue, QaSceneResult, ToSandbox, ToSandboxQa, ToSandboxRender, ToSandboxSeek, ToSandboxStill } from "@/remotion/sandbox-protocol";
import { renderMediaOnWeb, renderStillOnWeb } from "@remotion/web-renderer";

/**
 * Песочница превью. Открывается ТОЛЬКО в <iframe sandbox="allow-scripts"> без allow-same-origin:
 * у сгенерированного кода нет доступа к cookie, хранилищу и API кабинета от имени пользователя.
 */
function send(msg: FromSandbox, transfer?: Transferable[]) {
  window.parent.postMessage(msg, "*", transfer ?? []);
}

class SceneBoundary extends React.Component<
  { sceneId: number; children: React.ReactNode },
  { error: string | null }
> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
  componentDidCatch(e: unknown) {
    send({
      type: "scene-error",
      sceneId: this.props.sceneId,
      kind: "runtime",
      message: e instanceof Error ? e.message : String(e),
    });
  }
  render() {
    if (this.state.error) {
      return (
        <AbsoluteFill
          style={{ background: "#1A1A1A", color: "#fff", justifyContent: "center", alignItems: "center", padding: 60, fontSize: 36, textAlign: "center" }}
        >
          Ошибка в сцене: {this.state.error}
        </AbsoluteFill>
      );
    }
    return this.props.children;
  }
}


/** Маскот «говорит», пока звучат слова сцены: рот открывается по слогам, в паузах закрыт. */
function withLipSync(Raw: React.ComponentType<Record<string, unknown>>) {
  const Talking: React.FC<Record<string, unknown>> = (props) => {
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();
    const cues = React.useContext(SceneCues);
    const t = frame / fps;
    const speaking = cues.some((c) => c.words.some((w) => t >= w.s && t < w.e));
    const talk = speaking ? 0.25 + 0.75 * Math.abs(Math.sin(frame * 0.95)) : 0;
    return <Raw {...props} talk={typeof props.talk === "number" ? props.talk : talk} />;
  };
  return Talking;
}

/** Субтитры сцены: текущая фраза по времени; стиль — из настроек. Шрифт и цвета — бренд ОТК. */
const Subtitles: React.FC<{ cues: Cue[]; s: SubtitleSettings }> = ({ cues, s }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;
  const cue = cues.find((c) => t >= c.s && t < c.e) ?? (t >= (cues[cues.length - 1]?.s ?? Infinity) ? cues[cues.length - 1] : undefined);
  if (!cue) return null;
  const fontSize = Math.round(s.size * width);
  const maxW = s.w * width;
  const word = (w: string) => (s.uppercase ? w.toUpperCase() : w);
  const activeIdx = cue.words.findIndex((x) => t >= x.s && t < x.e);
  const base: React.CSSProperties = {
    position: "absolute",
    left: s.x * width - maxW / 2,
    width: maxW,
    top: s.y * height,
    transform: "translateY(-50%)",
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: `0 ${Math.round(fontSize * 0.28)}px`,
    fontFamily: "'Onest Variable', sans-serif",
    fontWeight: 800,
    fontSize,
    lineHeight: 1.18,
    textAlign: "center",
  };
  const outline = `0 0 ${Math.round(fontSize * 0.12)}px rgba(0,0,0,.55), ${Math.round(fontSize * 0.04)}px ${Math.round(fontSize * 0.04)}px 0 rgba(0,0,0,.65)`;

  if (s.preset === "box") {
    return (
      <AbsoluteFill style={{ pointerEvents: "none" }}>
        <div style={base}>
          <span style={{ background: "rgba(26,26,26,.86)", color: "#fff", padding: `${fontSize * 0.18}px ${fontSize * 0.45}px`, borderRadius: fontSize * 0.22, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>
            {cue.words.map((x) => word(x.w)).join(" ")}
          </span>
        </div>
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={base}>
        {cue.words.map((x, i) => {
          if (s.preset === "pop" && t < x.s) return null;
          const active = i === activeIdx;
          const pop = s.preset === "pop" ? spring({ frame: frame - Math.round(x.s * fps), fps, config: { damping: 12, stiffness: 220 } }) : 1;
          const karaoke = s.preset === "karaoke" && active;
          return (
            <span
              key={i}
              style={{
                color: "#fff",
                textShadow: karaoke ? "none" : outline,
                background: karaoke ? "#951817" : "transparent",
                borderRadius: fontSize * 0.14,
                padding: karaoke ? `0 ${fontSize * 0.14}px` : 0,
                margin: karaoke ? `0 -${fontSize * 0.14}px` : 0,
                transform: `scale(${s.preset === "pop" ? 0.6 + 0.4 * pop : 1})`,
                display: "inline-block",
              }}
            >
              {word(x.w)}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** Логотипы поверх сцены: x, y — центр в долях кадра, w — ширина в долях ширины кадра. */
/** Перемотка времени для картинки: кадр N ускоренного ролика показывает кадр N×speed исходного. */
const TimeScale: React.FC<{ speed: number; total: number; children: React.ReactNode }> = ({ speed, total, children }) => {
  const frame = useCurrentFrame();
  if (speed === 1) return <>{children}</>;
  return <Freeze frame={Math.min(total - 1, Math.floor(frame * speed))}>{children}</Freeze>;
};

type AutoTints = { step: number; byId: Record<string, ("original" | "white")[]> };

const Overlays: React.FC<{ items: OverlayItem[]; sources: ToSandbox["logoSources"]; offset: number; tints: AutoTints | null }> = ({ items, sources, offset, tints }) => {
  const { width, height } = useVideoConfig();
  const globalFrame = offset + useCurrentFrame();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {items.map((o) => {
        const src = sources[String(o.logoId)];
        if (!src) return null;
        const w = o.w * width;
        const h = w * src.aspect;
        // Вариант цвета без подложки: белый/чёрный силуэт логотипа сохраняет форму и прозрачность
        // «Контрастный»: цвет по замеру фона под логотипом (пока замер идёт — оригинал)
        const tint = o.tint === "auto" ? tints?.byId[o.id]?.[Math.floor(globalFrame / tints.step)] ?? "original" : o.tint;
        const filter = tint === "white" ? "brightness(0) invert(1)" : tint === "black" ? "brightness(0)" : undefined;
        return (
          <div
            key={o.id}
            style={{ position: "absolute", left: o.x * width - w / 2, top: o.y * height - h / 2, width: w, height: h, opacity: o.opacity, filter }}
          >
            {src.url ? (
              <Img src={src.url} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
            ) : (
              <div style={{ width: "100%", height: "100%" }}>
                <OtkLogo size={w} color="#951817" />
              </div>
            )}
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const Placeholder: React.FC<{ label: string }> = ({ label }) => (
  <AbsoluteFill style={{ background: "#F4F4F4", color: "#6E6E6E", justifyContent: "center", alignItems: "center", fontSize: 48, fontFamily: "'Onest Variable', sans-serif" }}>
    {label}
  </AbsoluteFill>
);

export function SandboxApp() {
  const [data, setData] = useState<ToSandbox | null>(null);
  const playerRef = useRef<PlayerRef>(null);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const msg = e.data as ToSandbox | ToSandboxRender | ToSandboxQa | ToSandboxSeek | ToSandboxStill;
      if (msg?.type === "seek") {
        playerRef.current?.seekTo(msg.frame);
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => send({ type: "seeked", requestId: msg.requestId, frame: msg.frame }), 60)));
        return;
      }
      if (msg?.type === "load") setData(msg);
      if (msg?.type === "render") void renderRef.current?.(msg);
      if (msg?.type === "qa") void qaRef.current?.(msg);
      if (msg?.type === "still") void stillRef.current?.(msg);
    };
    window.addEventListener("message", onMsg);
    send({ type: "ready" });
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const compiled = useMemo(() => {
    if (!data) return [];
    // Персонаж компилируется один раз и передаётся всем сценам
    let extra: Record<string, unknown> | undefined = data.kit === "comic" ? { Kit } : undefined;
    if (data.mascotCode) {
      const m = compileMascot(data.mascotCode);
      if (m.Component) extra = { ...extra, Mascot: withLipSync(m.Component) };
      else send({ type: "scene-error", sceneId: -1, kind: "compile", message: `Персонаж: ${m.error}` });
    }
    const list = data.focusSceneId ? data.scenes.filter((s) => s.id === data.focusSceneId) : data.scenes;
    return list.map((s) => {
      const res = s.code ? compileScene(s.code, extra) : { Component: null, error: null };
      return { ...s, ...res };
    });
  }, [data]);

  // Одна сплошная звуковая дорожка на весь ролик: отдельный <audio> на сцену запускается с задержкой
  // и съедает начало фразы. Склеиваем фрагменты по таймингу сцен в WAV и играем одним элементом.
  const speed = data?.speed && data.speed > 0.5 && data.speed < 2.5 ? data.speed : 1;
  const track = useVoiceTrack(compiled, data?.fps ?? 30, speed);

  useEffect(() => {
    for (const c of compiled) {
      if (c.error) send({ type: "scene-error", sceneId: c.id, kind: "compile", message: c.error });
    }
  }, [compiled]);

  // silent — «голые» сцены для снимков кадров (визуальная проверка, замер фона под логотипом):
  // без звука (его загрузка может держать рендер кадра), без логотипов и субтитров — их настраивает человек.
  const makeComposition = (silent: boolean, tints: AutoTints | null = null) => {
    const k = silent ? 1 : speed;
    const Comp: React.FC = () => (
      <AbsoluteFill data-qa-root={silent ? undefined : true} style={{ background: "#FFFFFF" }}>
        {/* Звук — вне перемотки времени: голосовая дорожка уже ускорена с сохранением тона */}
        {!silent && track ? <Audio src={track} /> : null}
        {!silent && data?.kit === "comic" && !data.focusSceneId ? <Audio src={kitFile("sfx/music.wav")} volume={0.08} loop /> : null}
        <TimeScale speed={k} total={sceneTotal}>
        <Series>
          {compiled.map((c, ci) => (
            <Series.Sequence key={`${c.id}-${c.code?.length}`} durationInFrames={Math.max(1, c.durationInFrames)} premountFor={data?.fps ?? 30}>
              {c.Component ? (
                <AbsoluteFill data-qa-scene={c.id}>
                  <SceneCues.Provider value={c.cues ?? []}>
                    <SceneBoundary sceneId={c.id}>
                      <c.Component />
                    </SceneBoundary>
                  </SceneCues.Provider>
                </AbsoluteFill>
              ) : (
                <Placeholder label={c.error ? "Ошибка компиляции" : `Сцена ${c.idx + 1}: код ещё не готов`} />
              )}
              {!silent && !track && k === 1 && c.audioUrl ? <Audio src={c.audioUrl} /> : null}
              {!silent && (
                <Overlays
                  items={(data?.overlays ?? []).filter((o) => o.scenes === "all" || o.scenes.includes(c.id))}
                  sources={data?.logoSources ?? {}}
                  offset={sceneStarts[ci]}
                  tints={tints}
                />
              )}
              {!silent && data?.subtitles?.enabled && c.cues?.length && (data.subtitles.scenes === "all" || data.subtitles.scenes.includes(c.id)) ? (
                <Subtitles cues={c.cues} s={data.subtitles} />
              ) : null}
            </Series.Sequence>
          ))}
        </Series>
        </TimeScale>
      </AbsoluteFill>
    );
    return Comp;
  };
  const sceneTotal = compiled.reduce((sum, c) => sum + Math.max(1, c.durationInFrames), 0);
  /** Длительность ролика с учётом скорости (кадров) */
  const outTotal = Math.max(1, Math.ceil(sceneTotal / speed));
  const sceneStarts = useMemo(() => {
    let acc = 0;
    return compiled.map((c) => {
      const st = acc;
      acc += Math.max(1, c.durationInFrames);
      return st;
    });
  }, [compiled]);

  /*
   * «Контрастный» логотип: раз в секунду снимаем голый кадр (без логотипов) в малом масштабе, меряем яркость
   * фона под каждым логотипом и выбираем цвет: светлый фон — оригинал, тёмный/бордовый — белый.
   */
  const [autoTints, setAutoTints] = useState<AutoTints | null>(null);
  const autoTintsReady = useRef<Promise<AutoTints | null>>(Promise.resolve(null));
  const autoKey = JSON.stringify((data?.overlays ?? []).filter((o) => o.tint === "auto").map((o) => [o.id, o.x, o.y, o.w, o.logoId]));
  useEffect(() => {
    const autos = (data?.overlays ?? []).filter((o) => o.tint === "auto");
    if (!data || !compiled.length || !autos.length) {
      setAutoTints(null);
      autoTintsReady.current = Promise.resolve(null);
      return;
    }
    let cancelled = false;
    const job = (async (): Promise<AutoTints | null> => {
      const total = compiled.reduce((sum, c) => sum + Math.max(1, c.durationInFrames), 0);
      const step = data.fps;
      const scale = 0.1;
      const byId: Record<string, ("original" | "white")[]> = {};
      for (const o of autos) byId[o.id] = [];
      for (let f = 0, i = 0; f < total; f += step, i++) {
        if (cancelled) return null;
        const still = await renderStillOnWeb({
          composition: { component: SilentComposition, id: "main", width: data.width, height: data.height, fps: data.fps, durationInFrames: total },
          frame: Math.min(total - 1, f + Math.floor(step / 2)),
          scale,
        });
        const cv = (await still.canvas()) as HTMLCanvasElement | OffscreenCanvas;
        const g = cv.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
        for (const o of autos) {
          const src = data.logoSources[String(o.logoId)];
          const w = o.w * cv.width;
          const h = w * (src?.aspect ?? 0.3);
          const x = Math.max(0, Math.round(o.x * cv.width - w / 2));
          const y = Math.max(0, Math.round(o.y * cv.height - h / 2));
          const px = g.getImageData(x, y, Math.max(1, Math.min(cv.width - x, Math.round(w))), Math.max(1, Math.min(cv.height - y, Math.round(h)))).data;
          let lum = 0;
          for (let k = 0; k < px.length; k += 4) lum += (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
          lum /= px.length / 4;
          byId[o.id][i] = lum >= 0.55 ? "original" : "white";
        }
      }
      return { step, byId };
    })().catch((e) => {
      console.error("auto tint", e);
      return null;
    });
    autoTintsReady.current = job;
    void job.then((t) => !cancelled && setAutoTints(t));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compiled, autoKey, data?.width, data?.height]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const Composition = useMemo(() => makeComposition(false, autoTints), [compiled, track, autoTints, speed]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const SilentComposition = useMemo(() => makeComposition(true), [compiled]);

  // Рендер MP4 прямо в браузере пользователя (WebCodecs). Результат уходит родителю, тот загружает на сервер.
  const renderRef = useRef<((req: ToSandboxRender) => Promise<void>) | null>(null);
  renderRef.current = async (req) => {
    try {
      if (!data) throw new Error("Композиция ещё не загружена");
      const total = outTotal;
      // «Контрастные» логотипы: дождаться замера фона, чтобы в MP4 цвет был тот же, что в превью
      const tints = await autoTintsReady.current;
      const RenderComp = tints === autoTints ? Composition : makeComposition(false, tints);
      const { getBlob } = await renderMediaOnWeb({
        composition: { component: RenderComp, id: "main", width: data.width, height: data.height, fps: data.fps, durationInFrames: total },
        container: "mp4",
        scale: req.scale ?? 1,
        onProgress: (p) => send({ type: "render-progress", requestId: req.requestId, progress: p.progress }),
      });
      const blob = await getBlob();
      // Контроль: кадр из середины не должен быть однотонным (пустой рендер — например, вкладка была в фоне)
      const still = await renderStillOnWeb({
        composition: { component: RenderComp, id: "main", width: data.width, height: data.height, fps: data.fps, durationInFrames: total },
        frame: Math.floor(total * 0.7),
        scale: 0.25,
      });
      const canvas = await still.canvas();
      const px = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
      let distinct = 0;
      const first = px[0] * 65536 + px[1] * 256 + px[2];
      for (let i = 0; i < px.length; i += 4 * 37) {
        if (px[i] * 65536 + px[i + 1] * 256 + px[i + 2] !== first && ++distinct > 20) break;
      }
      if (distinct <= 20) throw new Error("Рендер получился пустым (однотонный кадр) — видео не сохранено");
      const buffer = await blob.arrayBuffer();
      send({ type: "rendered", requestId: req.requestId, mime: blob.type || "video/mp4", buffer }, [buffer]);
    } catch (e) {
      send({ type: "render-error", requestId: req.requestId, message: e instanceof Error ? e.message : String(e) });
    }
  };

  /**
   * Автопроверка: перематываем каждую сцену на 35/65/92% длительности и меряем текст.
   * Проблема — текст за пределами кадра или обрезан предком с overflow:hidden.
   */
  /**
   * Полотно 2×2 из кадров сцены тем же движком, что рендерит MP4 (видно ровно то, что попадёт в ролик).
   * Над каждым кадром — подпись «номер · доля сцены · секунда», чтобы модель понимала порядок.
   */
  const captureSheet = async (start: number, dur: number, locals: number[]): Promise<ArrayBuffer> => {
    const total = compiled.reduce((sum, c) => sum + Math.max(1, c.durationInFrames), 0);
    const scale = 0.5;
    const cw = Math.round(data!.width * scale);
    const ch = Math.round(data!.height * scale);
    const label = 34;
    const gap = 8;
    const sheet = document.createElement("canvas");
    sheet.width = cw * 2 + gap;
    sheet.height = (ch + label) * 2 + gap;
    const g = sheet.getContext("2d")!;
    g.fillStyle = "#808080";
    g.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < locals.length; i++) {
      const local = locals[i];
      const t0 = performance.now();
      const frameCanvas = await withTimeout(
        (async () => {
          const still = await renderStillOnWeb({
            composition: { component: SilentComposition, id: "main", width: data!.width, height: data!.height, fps: data!.fps, durationInFrames: total },
            frame: start + local,
            scale,
          });
          return still.canvas();
        })(),
        30_000,
        `кадр ${i + 1} не отрисовался за 30 с`,
      );
      console.log(`[QA] кадр ${i + 1}: ${Math.round(performance.now() - t0)} мс`);
      const x = (i % 2) * (cw + gap);
      const y = Math.floor(i / 2) * (ch + label + gap);
      g.fillStyle = "#000000";
      g.fillRect(x, y, cw, label);
      g.fillStyle = "#FFFFFF";
      g.font = "bold 20px sans-serif";
      g.textBaseline = "middle";
      g.fillText(`КАДР ${i + 1} · ${Math.round((local / dur) * 100)}% сцены · ${(local / data!.fps).toFixed(1)} с`, x + 10, y + label / 2);
      g.drawImage(frameCanvas as CanvasImageSource, x, y + label, cw, ch);
    }
    const blob = await new Promise<Blob>((ok, fail) => sheet.toBlob((b) => (b ? ok(b) : fail(new Error("Не удалось собрать полотно кадров"))), "image/jpeg", 0.85));
    return blob.arrayBuffer();
  };

  const stillRef = useRef<((req: ToSandboxStill) => Promise<void>) | null>(null);
  stillRef.current = async (req) => {
    try {
      await document.fonts.ready;
      const total = compiled.reduce((sum, c) => sum + Math.max(1, c.durationInFrames), 0);
      const still = await withTimeout(
        renderStillOnWeb({
          composition: { component: SilentComposition, id: "main", width: data!.width, height: data!.height, fps: data!.fps, durationInFrames: total },
          frame: Math.min(total - 1, Math.max(0, Math.round(req.frame))),
          scale: req.scale ?? 0.5,
        }).then((s) => s.canvas()),
        30_000,
        "кадр не отрисовался за 30 с",
      );
      // Как в полотне проверки: переносим кадр на обычный canvas и сжимаем в JPEG
      const src = still as unknown as CanvasImageSource & { width: number; height: number };
      const out = document.createElement("canvas");
      out.width = src.width;
      out.height = src.height;
      out.getContext("2d")!.drawImage(src, 0, 0);
      const blob = await new Promise<Blob>((ok, fail) => out.toBlob((b) => (b ? ok(b) : fail(new Error("Пустой кадр"))), "image/jpeg", 0.82));
      const buffer = await blob.arrayBuffer();
      send({ type: "still-result", requestId: req.requestId, buffer }, [buffer]);
    } catch (e) {
      send({ type: "still-result", requestId: req.requestId, error: e instanceof Error ? e.message : String(e) });
    }
  };

  const qaRef = useRef<((req: ToSandboxQa) => Promise<void>) | null>(null);
  qaRef.current = async (req) => {
    const results: QaSceneResult[] = [];
    const transfer: ArrayBuffer[] = [];
    // rAF в невидимом iframe Chrome замораживает — страхуемся таймером, чтобы проверка не зависала
    const raf = () => new Promise<void>((ok) => { const t = setTimeout(ok, 120); requestAnimationFrame(() => (clearTimeout(t), ok())); });
    const nextFrame = async () => { await raf(); await raf(); await new Promise((ok) => setTimeout(ok, 40)); };
    try {
      await document.fonts.ready;
      let start = 0;
      for (const c of compiled) {
        const dur = Math.max(1, c.durationInFrames);
        if (req.sceneIds.includes(c.id) && c.Component) {
          const seekTo = async (local: number) => {
            playerRef.current?.seekTo(start + local);
            await nextFrame();
            await nextFrame();
          };
          // Кадр «спокойный», если надписи сцены не двигаются: положение и прозрачность на N и N+4 совпадают.
          // Кадры посреди анимации не проверяем вовсе — движение оценивает человек.
          const stableAt = async (local: number) => {
            if (local + 4 >= dur) return false;
            await seekTo(local);
            const a = textLayout(c.id);
            await seekTo(local + 4);
            return a !== "" && a === textLayout(c.id);
          };
          const findStable = async (k: number) => {
            for (const d of [0, 0.05, -0.05, 0.1, -0.1]) {
              const local = Math.floor(dur * Math.min(0.97, Math.max(0.05, k + d)));
              if (await stableAt(local)) return local;
            }
            return null;
          };
          const stable: number[] = [];
          for (const k of [0.3, 0.45, 0.6, 0.75, 0.9]) {
            const f = await findStable(k);
            if (f !== null && !stable.some((x) => Math.abs(x - f) < dur * 0.08)) stable.push(f);
          }
          // Текст на спокойных кадрах: обрезан хоть на одном — это уже не анимация, а ошибка
          const seen = new Map<string, QaIssue>();
          for (const local of stable) {
            await seekTo(local);
            for (const issue of measureText(c.id, local, data!.width)) {
              const prev = seen.get(issue.text);
              if (!prev || issue.overflowPx > prev.overflowPx) seen.set(issue.text, issue);
            }
          }
          const issues = [...seen.values()].filter((x) => x.overflowPx >= 8).sort((a, b) => b.overflowPx - a.overflowPx);
          // Наложения и контраст — тоже только на спокойных кадрах; дефект должен держаться хотя бы на двух кадрах
          // (или на единственном спокойном), иначе это мимолётный момент анимации
          const layoutSeen = new Map<string, { issue: LayoutIssue; n: number }>();
          for (const local of stable) {
            await seekTo(local);
            for (const li of layoutDefects(c.id, local, data!.width)) {
              const k = `${li.kind}|${li.text}|${li.detail.replace(/\d+[.,]\d+:1/, "")}`;
              const prev = layoutSeen.get(k);
              layoutSeen.set(k, { issue: prev?.issue ?? li, n: (prev?.n ?? 0) + 1 });
            }
          }
          const layoutAll = [...layoutSeen.values()].filter((x) => x.n >= Math.min(2, stable.length)).map((x) => x.issue);
          // covered — только подсказка модели со зрением; кадры всё равно снимаются
          const layout = [...layoutAll.filter((x) => x.kind !== "covered").slice(0, 6), ...layoutAll.filter((x) => x.kind === "covered").slice(0, 4)];
          const hard = layout.filter((x) => x.kind !== "covered");
          const r: QaSceneResult = { sceneId: c.id, issues: issues.slice(0, 6), layout, noStable: stable.length === 0 };
          console.log(`[QA] сцена ${c.id}: спокойных кадров ${stable.length}, текст — ${r.issues.length} проблем, раскладка — ${layout.length}`);
          // Текст в порядке — снимаем спокойные кадры для визуальной проверки (обрезанный текст и наложения сначала чинятся)
          if (!r.issues.length && !hard.length && stable.length) {
            const picks = pickFour(stable);
            try {
              r.sheetAt = picks.map((f) => f / dur);
              r.sheet = await captureSheet(start, dur, picks);
              transfer.push(r.sheet);
            } catch (e) {
              r.sheetError = e instanceof Error ? e.message : String(e);
              console.log(`[QA] сцена ${c.id}: кадры не сняты — ${r.sheetError}`);
            }
          }
          results.push(r);
        }
        start += dur;
      }
    } catch (e) {
      console.error("QA", e);
    }
    send({ type: "qa-result", requestId: req.requestId, results }, transfer);
  };

  if (!data || compiled.length === 0) {
    return <div style={{ width: "100vw", height: "100vh", background: "#1A1A1A" }} />;
  }

  // Скорость меняет длину ролика: плеер и рендер работают в ускоренном времени
  const total = outTotal;

  return (
    <div style={{ width: "100vw", height: "100vh", background: "#1A1A1A", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <Player
        ref={playerRef}
        // Звуки набора + озвучка + музыка: общий пул из 5 аудиотегов мал — каждый звук получает свой тег
        numberOfSharedAudioTags={0}
        component={Composition}
        durationInFrames={total}
        fps={data.fps}
        compositionWidth={data.width}
        compositionHeight={data.height}
        controls={data.player?.controls ?? true}
        loop
        autoPlay={data.player?.autoPlay ?? false}
        initialFrame={Math.min(total - 1, Math.max(0, data.player?.initialFrame ?? 0))}
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}

/** Измерение текста сцены в текущем кадре (координаты переводятся в пиксели композиции). */
function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((ok, fail) => {
    const t = setTimeout(() => fail(new Error(message)), ms);
    p.then((v) => (clearTimeout(t), ok(v)), (e) => (clearTimeout(t), fail(e)));
  });
}

/** До 4 спокойных кадров для полотна, равномерно по сцене */
function pickFour(frames: number[]): number[] {
  const f = [...frames].sort((a, b) => a - b);
  if (f.length <= 4) return f;
  return [0, 1, 2, 3].map((i) => f[Math.round((i * (f.length - 1)) / 3)]);
}

/** Доля площади элемента, видимая сквозь предков с overflow (маски «выезда» строк) */
function visibleFraction(el: HTMLElement, r: DOMRect, scene: HTMLElement): number {
  if (r.width <= 0 || r.height <= 0) return 0;
  let x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom;
  for (let e = el.parentElement; e && e !== scene.parentElement; e = e.parentElement) {
    const cs = getComputedStyle(e);
    if (cs.overflow === "visible" && cs.overflowX === "visible" && cs.overflowY === "visible" && cs.clipPath === "none") continue;
    const c = e.getBoundingClientRect();
    x1 = Math.max(x1, c.left); y1 = Math.max(y1, c.top); x2 = Math.min(x2, c.right); y2 = Math.min(y2, c.bottom);
  }
  return Math.max(0, x2 - x1) * Math.max(0, y2 - y1) / (r.width * r.height);
}

/** Отпечаток раскладки надписей сцены: положение, размер и видимость каждого текстового элемента */
function textLayout(sceneId: number): string {
  const scene = document.querySelector(`[data-qa-scene="${sceneId}"]`);
  if (!scene) return "";
  const parts: string[] = [];
  const walker = document.createTreeWalker(scene, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest("[data-qa-ignore]")) continue;
    const r = el.getBoundingClientRect();
    let op = 1;
    for (let e: HTMLElement | null = el; e && e !== scene; e = e.parentElement) op *= Number(getComputedStyle(e).opacity) || 0;
    // Надпись больше чем наполовину под маской — она ждёт выхода или уходит: кадр не спокойный
    const vis = visibleFraction(el, r, scene as HTMLElement);
    if (vis > 0 && vis < 0.6 && op > 0.05) return "";
    parts.push(`${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)},${op.toFixed(2)}`);
  }
  return parts.join("|");
}

function measureText(sceneId: number, frame: number, compWidth: number): QaIssue[] {
  const root = document.querySelector("[data-qa-root]") as HTMLElement | null;
  const scene = document.querySelector(`[data-qa-scene="${sceneId}"]`) as HTMLElement | null;
  if (!root || !scene) return [];
  const rootRect = root.getBoundingClientRect();
  const scale = rootRect.width / compWidth || 1;
  const tolerance = 4 * scale;
  const out: QaIssue[] = [];
  const walker = document.createTreeWalker(scene, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? "").trim();
    if (!text) continue;
    const el = n.parentElement;
    if (!el || !isVisible(el)) continue;
    // Декоративные фоны (бегущие слова и т. п.) намеренно уходят за край
    if (el.closest("[data-qa-ignore]")) continue;
    // Ближайшая обрезающая область: кадр ∩ предки с overflow hidden/clip
    let clip = { l: rootRect.left, t: rootRect.top, r: rootRect.right, b: rootRect.bottom };
    let where: QaIssue["where"] = "кадр";
    for (let a: HTMLElement | null = el; a && a !== root; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        const r = a.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.left > clip.l || r.top > clip.t || r.right < clip.r || r.bottom < clip.b)) {
          clip = { l: Math.max(clip.l, r.left), t: Math.max(clip.t, r.top), r: Math.min(clip.r, r.right), b: Math.min(clip.b, r.bottom) };
          where = "контейнер";
        }
      }
    }
    const range = document.createRange();
    range.selectNodeContents(n);
    // Ошибка — только ЧАСТИЧНО видимый текст. Полностью скрытый (уехал за край, ещё не появился) — это анимация.
    // По вертикали прощаем «маски строк», срезающие выносные элементы букв (до 30% высоты строки).
    let over = 0;
    for (const r of Array.from(range.getClientRects())) {
      if (r.width < 1 || r.height < 1) continue;
      const visW = Math.min(r.right, clip.r) - Math.max(r.left, clip.l);
      const visH = Math.min(r.bottom, clip.b) - Math.max(r.top, clip.t);
      if (visW <= 0 || visH <= 0) continue;
      const cutX = Math.max(0, clip.l - r.left, r.right - clip.r);
      const cutY = Math.max(0, clip.t - r.top, r.bottom - clip.b);
      if (cutX > tolerance) over = Math.max(over, cutX);
      if (cutY > Math.max(tolerance, r.height * 0.3)) over = Math.max(over, cutY);
    }
    if (over > tolerance) out.push({ text: text.slice(0, 48), frame, overflowPx: Math.round(over / scale), where });
  }
  return out;
}

/* ---------- Наложения и контраст (без модели) ---------- */

type RGBA = [number, number, number, number];
function parseColor(s: string): RGBA | null {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map((x) => (x.endsWith("%") ? (parseFloat(x) / 100) * 255 : parseFloat(x)));
  if (p.length < 3 || p.some((x) => Number.isNaN(x))) return null;
  const a = p.length > 3 ? (m[1].includes("%") && p[3] > 1 ? p[3] / 255 : p[3]) : 1;
  return [p[0], p[1], p[2], a];
}
const lum = ([r, g, b]: RGBA) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: RGBA, b: RGBA) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const blend = (fg: RGBA, bg: RGBA, a: number): RGBA => [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
const hex = (c: RGBA) => "#" + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase();

function chainOpacity(el: Element, stop: Element): number {
  let op = 1;
  for (let e: Element | null = el; e && e !== stop; e = e.parentElement) op *= Number(getComputedStyle(e).opacity || 1);
  return op;
}

/** Сплошной фон под точкой: верхний элемент стопки (кроме самой надписи) с непрозрачной заливкой. null — фон не определить (картинка, градиент) */
function backgroundAt(x: number, y: number, self: Element, scene: Element, minSize: number): RGBA | null {
  for (const e of document.elementsFromPoint(x, y)) {
    if (e !== self && self.contains(e)) continue; // свой фон надписи (плашка) считается, вложенные элементы — нет
    if (!scene.contains(e) && e !== scene) break;
    if (e instanceof HTMLImageElement || e instanceof HTMLCanvasElement || e instanceof HTMLVideoElement || e.tagName === "image") return null;
    // Тонкие элементы (линии, рамки, подчёркивания) — не фон надписи, а то, что проходит под ней
    const br = e.getBoundingClientRect();
    if (br.width < minSize || br.height < minSize) continue;
    const cs = getComputedStyle(e);
    if (cs.backgroundImage && cs.backgroundImage !== "none") return null;
    if (e instanceof SVGElement && e.tagName !== "svg" && e.tagName !== "g") {
      const fill = parseColor(cs.fill);
      if (fill && fill[3] * Number(cs.fillOpacity || 1) * chainOpacity(e, scene) > 0.85) return fill;
      if (cs.fill !== "none") return null; // url(#gradient) и пр.
      continue;
    }
    const bg = parseColor(cs.backgroundColor);
    if (bg && bg[3] * chainOpacity(e, scene) > 0.85) return bg;
  }
  return null;
}

/** Что лежит поверх надписи в точке: описание чужого закрашенного элемента или null (сверху сама надпись/её фон) */
function coverAt(x: number, y: number, self: Element, scene: Element): string | null {
  for (const e of document.elementsFromPoint(x, y)) {
    if (e === self || self.contains(e) || e.contains(self)) return null; // дошли до надписи или её подложки — ничего сверху
    if (!scene.contains(e)) return null;
    if (e.closest("[data-qa-ignore]")) continue;
    const cs = getComputedStyle(e);
    if (cs.visibility === "hidden" || chainOpacity(e, scene) < 0.35) continue;
    if (e instanceof SVGElement) {
      if (e.tagName === "svg" || e.tagName === "g" || e.tagName === "text" || e.tagName === "tspan") continue;
      const fill = parseColor(cs.fill);
      const stroke = parseColor(cs.stroke);
      if ((fill && fill[3] > 0.35) || (stroke && stroke[3] > 0.35 && parseFloat(cs.strokeWidth) > 0)) return "фигура поверх текста";
      continue;
    }
    if (e instanceof HTMLImageElement || e instanceof HTMLCanvasElement) return "картинка поверх текста";
    const bg = parseColor(cs.backgroundColor);
    if ((bg && bg[3] > 0.35) || (cs.backgroundImage && cs.backgroundImage !== "none")) {
      const t = (e.textContent ?? "").trim();
      return t ? `«${t.slice(0, 40)}»` : "плашка/фигура поверх текста";
    }
    // Рамка (штамп, кружок): точка попала в зону обводки
    const bw = parseFloat(cs.borderTopWidth) || 0;
    if (bw >= 2) {
      const r = e.getBoundingClientRect();
      const d = Math.min(x - r.left, r.right - x, y - r.top, r.bottom - y);
      if (d >= 0 && d <= bw + 1) {
        const t = (e.textContent ?? "").trim();
        return t ? `рамка «${t.slice(0, 40)}»` : "рамка поверх текста";
      }
    }
  }
  return null;
}

function layoutDefects(sceneId: number, frame: number, compWidth: number): LayoutIssue[] {
  const scene = document.querySelector(`[data-qa-scene="${sceneId}"]`) as HTMLElement | null;
  const root = document.querySelector("[data-qa-root]") as HTMLElement | null;
  if (!scene || !root) return [];
  const scale = root.getBoundingClientRect().width / compWidth || 1;
  // elementsFromPoint пропускает pointer-events:none — на время замера включаем всем
  const st = document.createElement("style");
  st.textContent = `[data-qa-scene="${sceneId}"] * { pointer-events: auto !important; }`;
  document.head.appendChild(st);
  const out: LayoutIssue[] = [];
  try {
    const items: { el: HTMLElement; text: string; rects: DOMRect[]; area: number }[] = [];
    const walker = document.createTreeWalker(scene, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? "").trim();
      const el = n.parentElement;
      if (!text || text.length < 2 || !el || el.closest("[data-qa-ignore]") || !isVisible(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const rects = Array.from(range.getClientRects()).filter((r) => r.width >= 2 && r.height >= 2);
      if (!rects.length || visibleFraction(el, rects[0], scene) < 0.9) continue;
      items.push({ el, text, rects, area: rects.reduce((s, r) => s + r.width * r.height, 0) });

      // Перекрытие фигурой: в сетке точек по надписи сверху лежит чужой закрашенный элемент (кружок выноски, линия, штамп)
      if (text.length >= 3) {
        let hits = 0, total = 0;
        let by = "";
        for (const r of rects) {
          for (let gx = 1; gx <= 8; gx++) {
            for (let gy = 1; gy <= 3; gy++) {
              total++;
              const cover = coverAt(r.left + (r.width * gx) / 9, r.top + (r.height * gy) / 4, el, scene);
              if (cover) {
                hits++;
                by ||= cover;
              }
            }
          }
        }
        if (total && hits / total >= 0.12) out.push({ kind: "covered", text: text.slice(0, 48), detail: by, frame });
      }

      // Контраст: цвет надписи (с учётом прозрачности) к сплошному фону под ней. Обводка/тень — значит контраст задан намеренно
      const cs = getComputedStyle(el);
      const stroke = parseFloat(cs.getPropertyValue("-webkit-text-stroke-width") || "0");
      if (stroke > 0 || (cs.textShadow && cs.textShadow !== "none")) continue;
      // -webkit-text-fill-color перекрывает color; прозрачная заливка (градиент через background-clip) — не судим
      const fg = parseColor(cs.getPropertyValue("-webkit-text-fill-color") || cs.color);
      if (fg && fg[3] < 0.05) continue;
      if (!fg) continue;
      const r0 = rects.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
      // Фон — по пяти точкам; дефект, только если большинство точек дают низкий контраст
      const pts = [[0.5, 0.5], [0.2, 0.3], [0.8, 0.3], [0.2, 0.75], [0.8, 0.75]];
      const op = fg[3] * chainOpacity(el, scene);
      // Полупрозрачная «тень»/призрак надписи — декоративный приём, а не текст для чтения
      if (op < 0.5) continue;
      let low = 0, known = 0, worst: { ratio: number; c: RGBA; bg: RGBA } | null = null;
      for (const [px, py] of pts) {
        const bg = backgroundAt(r0.left + r0.width * px, r0.top + r0.height * py, el, scene, r0.height * 0.9);
        if (!bg) continue;
        known++;
        const c = blend(fg, bg, op);
        const ratio = contrast(c, bg);
        if (ratio < 2.5) {
          low++;
          if (!worst || ratio < worst.ratio) worst = { ratio, c, bg };
        }
      }
      // Крупный жирный текст читается и при меньшем контрасте (фирменный бордовый на чёрном ≈2.2:1 — норма для заголовка)
      const px = parseFloat(cs.fontSize) / scale;
      const limit = px >= compWidth * 0.045 ? 1.7 : 2.5;
      if (worst && worst.ratio >= limit) worst = null;
      if (worst && known >= 3 && low / known > 0.6)
        out.push({ kind: "contrast", text: text.slice(0, 48), detail: `текст ${hex(worst.c)} на фоне ${hex(worst.bg)}, контраст ${worst.ratio.toFixed(1)}:1`, frame });
    }
    // Наложение: две разные надписи заметно перекрываются. Слои одной надписи (тень, «караоке»-подсветка) — одинаковый текст, их не считаем
    // Рамка строки у крупного шрифта заметно выше самих букв — сравниваем «тело» строки (без 20% сверху и снизу)
    const inter = (a: DOMRect, b: DOMRect) => {
      const at = a.top + a.height * 0.2, ab = a.bottom - a.height * 0.2, bt = b.top + b.height * 0.2, bb = b.bottom - b.height * 0.2;
      return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(ab, bb) - Math.max(at, bt));
    };
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const A = items[i], B = items[j];
        if (A.el === B.el || A.el.contains(B.el) || B.el.contains(A.el)) continue;
        const ta = A.text.toLowerCase(), tb = B.text.toLowerCase();
        if (ta.includes(tb) || tb.includes(ta)) continue;
        let s = 0;
        for (const ra of A.rects) for (const rb of B.rects) s += inter(ra, rb);
        if (s > 0.2 * 0.6 * Math.min(A.area, B.area)) out.push({ kind: "overlap", text: A.text.slice(0, 48), detail: B.text.slice(0, 48), frame });
      }
    }
  } finally {
    st.remove();
  }
  return out;
}

function isVisible(el: HTMLElement): boolean {
  let opacity = 1;
  for (let a: HTMLElement | null = el; a; a = a.parentElement) {
    const cs = getComputedStyle(a);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    opacity *= Number(cs.opacity || 1);
    if (opacity < 0.15) return false;
  }
  return true;
}

/** Склейка озвучки сцен в одну WAV-дорожку (Web Audio). null — пока не готово или звука нет. */
function useVoiceTrack(scenes: { audioUrl?: string | null; durationInFrames: number }[], fps: number, speed = 1): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const key = scenes.map((s) => `${s.audioUrl ?? ""}@${s.durationInFrames}`).join("|") + `x${speed}`;
  useEffect(() => {
    if (!scenes.some((s) => s.audioUrl)) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    let made: string | null = null;
    (async () => {
      const rate = 44100;
      const ctx = new OfflineAudioContext(1, rate, rate);
      const total = scenes.reduce((n, s) => n + Math.max(1, s.durationInFrames), 0) / fps;
      const out = new Float32Array(Math.ceil(total * rate));
      let start = 0;
      for (const s of scenes) {
        const dur = Math.max(1, s.durationInFrames) / fps;
        if (s.audioUrl) {
          const buf = await ctx.decodeAudioData(await (await fetch(s.audioUrl)).arrayBuffer());
          // Моно-сведение и ресемплинг через OfflineAudioContext
          const off = new OfflineAudioContext(1, Math.ceil(buf.duration * rate), rate);
          const src = off.createBufferSource();
          src.buffer = buf;
          src.connect(off.destination);
          src.start();
          const mono = (await off.startRendering()).getChannelData(0);
          const from = Math.round(start * rate);
          const len = Math.min(mono.length, Math.round(dur * rate), out.length - from);
          out.set(mono.subarray(0, len), from);
        }
        start += dur;
      }
      if (cancelled) return;
      made = URL.createObjectURL(encodeWav(speed === 1 ? out : timeStretch(out, rate, speed), rate));
      setUrl(made);
    })().catch((e) => {
      console.error("voice track: " + String(e));
      if (!cancelled) setUrl(null); // запасной вариант — звук по сценам
    });
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, fps]);
  return url;
}

/**
 * Ускорение/замедление речи без изменения тона (WSOLA): режем на перекрывающиеся окна 30 мс,
 * берём их из исходника с шагом hop×speed, подстраивая положение (±5 мс) по максимуму корреляции,
 * чтобы стыки совпадали по фазе, и складываем с окном Ханна.
 */
function timeStretch(input: Float32Array, rate: number, speed: number): Float32Array {
  const frame = Math.round(rate * 0.03);
  const hop = Math.floor(frame / 2);
  const tol = Math.round(rate * 0.005);
  const outLen = Math.ceil(input.length / speed);
  const out = new Float32Array(outLen + frame);
  const norm = new Float32Array(outLen + frame);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1));
  let prev = 0;
  for (let k = 0, outPos = 0; outPos < outLen; k++, outPos += hop) {
    const ideal = Math.round(k * hop * speed);
    if (ideal + frame + tol >= input.length) break;
    let best = ideal;
    if (k > 0) {
      const target = prev + hop; // естественное продолжение предыдущего окна
      let bestC = -Infinity;
      for (let d = -tol; d <= tol; d += 2) {
        const cand = ideal + d;
        if (cand < 0 || cand + frame >= input.length) continue;
        let c = 0;
        for (let i = 0; i < frame; i += 8) c += input[cand + i] * input[target + i];
        if (c > bestC) {
          bestC = c;
          best = cand;
        }
      }
    }
    for (let i = 0; i < frame; i++) {
      out[outPos + i] += input[best + i] * win[i];
      norm[outPos + i] += win[i];
    }
    prev = best;
  }
  for (let i = 0; i < outLen; i++) if (norm[i] > 1e-3) out[i] /= norm[i];
  return out.subarray(0, outLen);
}

function encodeWav(samples: Float32Array, rate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}
