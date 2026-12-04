"use client";

import { useEffect, useRef, useState } from "react";
import type { OverlayItem } from "@/remotion/sandbox-protocol";
import { SUBTITLE_PRESETS, type SubtitleSettings } from "@/lib/subtitles";

export interface LogoOption {
  id: "otk" | number;
  name: string;
  thumbUrl: string | null;
  aspect: number;
}

/**
 * Слой поверх превью для перетаскивания и масштабирования логотипов.
 * Координаты — доли кадра, как в песочнице, поэтому превью и итоговый ролик совпадают.
 */
export function OverlayCanvas(props: {
  overlays: OverlayItem[];
  logos: LogoOption[];
  frameAspect: number; // высота/ширина кадра
  selectedId: string | null;
  focusSceneId: number | null;
  onSelect: (id: string | null) => void;
  onChange: (overlays: OverlayItem[], commit: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "resize"; sx: number; sy: number; o: OverlayItem } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      const box = ref.current?.getBoundingClientRect();
      if (!d || !box) return;
      const dx = (e.clientX - d.sx) / box.width;
      const dy = (e.clientY - d.sy) / box.height;
      const next = latest.current.overlays.map((o) => {
        if (o.id !== d.id) return o;
        if (d.mode === "move") {
          return { ...o, x: clamp(d.o.x + dx, 0, 1), y: clamp(d.o.y + dy, 0, 1) };
        }
        return { ...o, w: clamp(d.o.w + dx * 2, 0.03, 0.9) };
      });
      latest.current.onChange(next, false);
    };
    const up = () => {
      if (!drag.current) return;
      drag.current = null;
      latest.current.onChange(latest.current.overlays, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const visible = props.overlays.filter(
    (o) => props.focusSceneId === null || o.scenes === "all" || o.scenes.includes(props.focusSceneId),
  );

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0" onPointerDown={(e) => e.target === e.currentTarget && props.onSelect(null)}>
      {visible.map((o) => {
        const logo = props.logos.find((l) => String(l.id) === String(o.logoId));
        if (!logo) return null;
        const wPct = o.w * 100;
        const hPct = o.w * logo.aspect * (1 / props.frameAspect) * 100;
        const selected = props.selectedId === o.id;
        return (
          <div
            key={o.id}
            className={`pointer-events-auto absolute cursor-move rounded-[2px] ${selected ? "outline outline-2 outline-[#951817]" : "outline outline-1 outline-dashed outline-white/80"}`}
            style={{ left: `${o.x * 100 - wPct / 2}%`, top: `${o.y * 100 - hPct / 2}%`, width: `${wPct}%`, height: `${hPct}%`, boxShadow: "0 0 0 1px rgba(0,0,0,.35)" }}
            onPointerDown={(e) => {
              e.preventDefault();
              props.onSelect(o.id);
              drag.current = { id: o.id, mode: "move", sx: e.clientX, sy: e.clientY, o };
            }}
            title={logo.name}
          >
            {selected && (
              <button
                type="button"
                className="absolute -top-7 left-0 whitespace-nowrap rounded bg-[#1A1A1A] px-1.5 py-0.5 text-[10px] text-white"
                title="Цвет логотипа для контраста"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  const order = ["auto", "original", "white", "black"] as const;
                  const next = order[(order.indexOf(o.tint ?? "original") + 1) % order.length];
                  props.onChange(props.overlays.map((x) => (x.id === o.id ? { ...x, tint: next } : x)), true);
                }}
              >
                Цвет: {TINT_LABEL[o.tint ?? "original"]} ↻
              </button>
            )}
            <span
              className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#951817]"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                props.onSelect(o.id);
                drag.current = { id: o.id, mode: "resize", sx: e.clientX, sy: e.clientY, o };
              }}
            />
          </div>
        );
      })}
    </div>
  );
}

export function OverlayPanel(props: {
  overlays: OverlayItem[];
  logos: LogoOption[];
  scenes: { id: number; idx: number }[];
  selectedId: string | null;
  editable: boolean;
  onSelect: (id: string | null) => void;
  onChange: (overlays: OverlayItem[], commit: boolean) => void;
}) {
  const [adding, setAdding] = useState<string>("");
  const update = (id: string, patch: Partial<OverlayItem>, commit = true) =>
    props.onChange(props.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)), commit);

  return (
    <div className="text-[13px]">
      <div className="flex items-center justify-between">
        <h3 className="text-[15px] font-normal">Логотипы</h3>
        {props.editable && (
          <div className="flex gap-2">
            <select value={adding} onChange={(e) => setAdding(e.target.value)} className="input h-8 w-[170px] py-0 text-[12px]">
              <option value="">Добавить логотип…</option>
              {props.logos.map((l) => (
                <option key={String(l.id)} value={String(l.id)}>{l.name}</option>
              ))}
            </select>
            <button
              className="btn-secondary h-8 px-3 text-[12px]"
              disabled={!adding}
              onClick={() => {
                const id = `ov-${Date.now()}`;
                const logoId = adding === "otk" ? "otk" : Number(adding);
                props.onChange([...props.overlays, { id, logoId, x: 0.85, y: 0.1, w: 0.12, opacity: 1, scenes: "all", tint: "auto" }], true);
                props.onSelect(id);
                setAdding("");
              }}
            >
              +
            </button>
          </div>
        )}
      </div>
      {props.overlays.length === 0 && <p className="mt-2 text-ink-2">Логотипов нет.</p>}
      <ul className="mt-2 space-y-2">
        {props.overlays.map((o) => {
          const logo = props.logos.find((l) => String(l.id) === String(o.logoId));
          const selected = props.selectedId === o.id;
          return (
            <li
              key={o.id}
              className={`rounded-[8px] border p-2.5 ${selected ? "border-accent" : "border-line"}`}
              onClick={() => props.onSelect(o.id)}
            >
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded bg-page">
                  {logo?.thumbUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={logo.thumbUrl} alt="" className="max-h-full max-w-full" />
                  ) : (
                    <span className="text-[9px] font-bold text-accent">ОТК</span>
                  )}
                </span>
                <span className="flex-1 truncate">{logo?.name ?? "Удалён из библиотеки"}</span>
                {props.editable && (
                  <button
                    className="text-ink-3 hover:text-accent"
                    title="Убрать с ролика"
                    onClick={(e) => {
                      e.stopPropagation();
                      props.onChange(props.overlays.filter((x) => x.id !== o.id), true);
                    }}
                  >
                    ✕
                  </button>
                )}
              </div>
              {selected && (
                <div className="mt-2 space-y-2">
                  <Slider label="Размер" value={o.w} min={0.03} max={0.6} step={0.005} disabled={!props.editable}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v, c) => update(o.id, { w: v }, c)} />
                  <div className="flex flex-wrap items-center gap-2" title="Контрастный — цвет подбирается сам под фон в каждый момент ролика: на светлом оригинал, на тёмном белый">
                    <span className="w-24 text-ink-2">Цвет</span>
                    {([["auto", "контрастный"], ["original", "оригинал"], ["white", "белый"], ["black", "чёрный"]] as const).map(([v, l]) => (
                      <button
                        key={v}
                        disabled={!props.editable}
                        className={`btn h-7 px-2 text-[12px] ${(o.tint ?? "original") === v ? "bg-accent text-white" : "border border-line"}`}
                        onClick={() => update(o.id, { tint: v })}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                  <Slider label="Прозрачность" value={o.opacity} min={0.05} max={1} step={0.05} disabled={!props.editable}
                    format={(v) => `${Math.round(v * 100)}%`}
                    onChange={(v, c) => update(o.id, { opacity: v }, c)} />
                  <div>
                    <div className="mb-1 text-ink-2">Сцены</div>
                    <div className="flex flex-wrap gap-1">
                      <button
                        disabled={!props.editable}
                        className={`btn h-7 px-2 text-[12px] ${o.scenes === "all" ? "bg-accent text-white" : "border border-line"}`}
                        onClick={() => update(o.id, { scenes: "all" })}
                      >
                        Все
                      </button>
                      {props.scenes.map((s) => {
                        const on = o.scenes !== "all" && o.scenes.includes(s.id);
                        return (
                          <button
                            key={s.id}
                            disabled={!props.editable}
                            className={`btn h-7 w-7 px-0 text-[12px] ${on ? "bg-ink text-white" : "border border-line"}`}
                            onClick={() => {
                              const cur = o.scenes === "all" ? [] : o.scenes;
                              const next = on ? cur.filter((x) => x !== s.id) : [...cur, s.id];
                              update(o.id, { scenes: next.length === 0 ? "all" : next });
                            }}
                          >
                            {s.idx + 1}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {props.editable && props.overlays.length > 0 && (
        <p className="mt-2 text-[12px] text-ink-3">Тащите логотип на превью, уголок — размер.</p>
      )}
    </div>
  );
}

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  format: (v: number) => string;
  onChange: (v: number, commit: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2">
      <span className="w-24 text-ink-2">{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value), false)}
        onPointerUp={(e) => props.onChange(Number((e.target as HTMLInputElement).value), true)}
        onKeyUp={(e) => props.onChange(Number((e.target as HTMLInputElement).value), true)}
        className="flex-1 accent-[#951817]"
      />
      <span className="num w-10 text-right">{props.format(props.value)}</span>
    </label>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/* ---------- Субтитры: перетаскивание блока и размер шрифта на превью ---------- */


export function SubtitleBox(props: {
  s: SubtitleSettings;
  frameAspect: number;
  selected: boolean;
  onSelect: () => void;
  onChange: (s: SubtitleSettings, commit: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "move" | "resize"; sx: number; sy: number; s: SubtitleSettings } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      const box = ref.current?.parentElement?.getBoundingClientRect();
      if (!d || !box) return;
      const dx = (e.clientX - d.sx) / box.width;
      const dy = (e.clientY - d.sy) / box.height;
      const next =
        d.mode === "move"
          ? { ...d.s, x: clamp(d.s.x + dx, 0.05, 0.95), y: clamp(d.s.y + dy, 0.03, 0.97) }
          : { ...d.s, size: clamp(d.s.size * (1 + dy * 4), 0.025, 0.14), w: clamp(d.s.w + dx * 2, 0.3, 1) };
      latest.current.onChange(next, false);
    };
    const up = () => {
      if (!drag.current) return;
      drag.current = null;
      latest.current.onChange(latest.current.s, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
  }, []);

  const { s } = props;
  // Высота блока ≈ две строки текста
  const hPct = s.size * 2 * 1.2 * (1 / props.frameAspect) * 100;
  return (
    <div
      ref={ref}
      className={`pointer-events-auto absolute flex cursor-move items-center justify-center rounded-[2px] text-[10px] text-white/90 ${props.selected ? "outline outline-2 outline-[#951817]" : "outline outline-1 outline-dashed outline-white/80"}`}
      style={{ left: `${(s.x - s.w / 2) * 100}%`, top: `${s.y * 100 - hPct / 2}%`, width: `${s.w * 100}%`, height: `${hPct}%`, background: "rgba(149,24,23,.12)" }}
      onPointerDown={(e) => {
        e.preventDefault();
        props.onSelect();
        drag.current = { mode: "move", sx: e.clientX, sy: e.clientY, s };
      }}
      title="Субтитры: тащите — позиция, уголок — размер"
    >
      субтитры
      <span
        className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-[#951817]"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          props.onSelect();
          drag.current = { mode: "resize", sx: e.clientX, sy: e.clientY, s };
        }}
      />
    </div>
  );
}

export function SubtitlePanel(props: {
  s: SubtitleSettings;
  scenes: { id: number; idx: number }[];
  editable: boolean;
  hasAudio: boolean;
  onChange: (s: SubtitleSettings, commit: boolean) => void;
}) {
  const { s } = props;
  const set = (patch: Partial<SubtitleSettings>, commit = true) => props.onChange({ ...s, ...patch }, commit);
  return (
    <div className="mt-4 border-t border-line pt-4 text-[13px]">
      <div className="flex items-center justify-between">
        <h3 className="text-[15px] font-normal">Субтитры</h3>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-[#951817]" checked={s.enabled} disabled={!props.editable} onChange={(e) => set({ enabled: e.target.checked })} />
          {s.enabled ? "Включены" : "Выключены"}
        </label>
      </div>
      {!props.hasAudio && s.enabled && (
        <p className="mt-1 text-[12px] text-ink-3">Тайминг по длительности сцен — у ролика нет озвучки.</p>
      )}
      {s.enabled && (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap gap-1">
            {SUBTITLE_PRESETS.map((p) => (
              <button
                key={p.key}
                disabled={!props.editable}
                className={`btn h-7 px-2.5 text-[12px] ${s.preset === p.key ? "bg-accent text-white" : "border border-line"}`}
                onClick={() => set({ preset: p.key })}
              >
                {p.label}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1.5">
              <input type="checkbox" className="accent-[#951817]" checked={s.uppercase} disabled={!props.editable} onChange={(e) => set({ uppercase: e.target.checked })} />
              КАПС
            </label>
          </div>
          <Slider label="Размер" value={s.size} min={0.025} max={0.14} step={0.002} disabled={!props.editable}
            format={(v) => `${Math.round(v * 1000) / 10}%`} onChange={(v, c) => set({ size: v }, c)} />
          <Slider label="Ширина" value={s.w} min={0.3} max={1} step={0.01} disabled={!props.editable}
            format={(v) => `${Math.round(v * 100)}%`} onChange={(v, c) => set({ w: v }, c)} />
          <div>
            <div className="mb-1 text-ink-2">Сцены</div>
            <div className="flex flex-wrap gap-1">
              <button disabled={!props.editable} className={`btn h-7 px-2 text-[12px] ${s.scenes === "all" ? "bg-accent text-white" : "border border-line"}`} onClick={() => set({ scenes: "all" })}>
                Все
              </button>
              {props.scenes.map((sc) => {
                const on = s.scenes !== "all" && s.scenes.includes(sc.id);
                return (
                  <button
                    key={sc.id}
                    disabled={!props.editable}
                    className={`btn h-7 w-7 px-0 text-[12px] ${on ? "bg-ink text-white" : "border border-line"}`}
                    onClick={() => {
                      const cur = s.scenes === "all" ? [] : s.scenes;
                      const next = on ? cur.filter((x) => x !== sc.id) : [...cur, sc.id];
                      set({ scenes: next.length ? next : "all" });
                    }}
                  >
                    {sc.idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const TINT_LABEL: Record<"auto" | "original" | "white" | "black", string> = {
  auto: "контрастный",
  original: "оригинал",
  white: "белый",
  black: "чёрный",
};
