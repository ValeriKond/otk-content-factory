"use client";

import { useRef, useState } from "react";
import { IconSpinner } from "@/components/icons";

/**
 * Референсы: картинки и видео. Видео на сервер не грузим — браузер нарезает из него кадры
 * (ресурсы пользователя), картинки уменьшаем. На сервер уходят только JPEG-кадры.
 * Значение для формы — скрытое поле name="refIds" (JSON массива id).
 */
const FRAMES_PER_VIDEO = 8;
const MAX_SIDE = 1024;
const MAX_TOTAL = 16;

interface Uploaded {
  id: number;
  key: string;
  source: string;
  t?: number;
}

export function ReferencePicker({ name = "refIds" }: { name?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Uploaded[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: FileList) => {
    setError(null);
    try {
      for (const file of Array.from(files)) {
        if (items.length >= MAX_TOTAL) break;
        setBusy(file.name);
        const frames = file.type.startsWith("video/") ? await videoFrames(file) : file.type.startsWith("image/") ? [await imageToJpeg(file)] : [];
        if (!frames.length) continue;
        const fd = new FormData();
        const meta = frames.map((f) => ({ source: file.name, kind: file.type.startsWith("video/") ? "frame" : "image", t: f.t }));
        frames.forEach((f, i) => fd.append("files", new File([f.blob], `${i}.jpg`, { type: "image/jpeg" })));
        fd.append("meta", JSON.stringify(meta));
        const res = await fetch("/api/refs", { method: "POST", body: fd });
        const json = (await res.json()) as { refs?: { id: number; key: string }[]; error?: string };
        if (!res.ok || !json.refs) throw new Error(json.error ?? "Не удалось загрузить");
        setItems((prev) => [...prev, ...json.refs!.map((r, i) => ({ ...r, source: file.name, t: frames[i]?.t }))].slice(0, MAX_TOTAL));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div>
      <input type="hidden" name={name} value={JSON.stringify(items.map((i) => i.id))} />
      <input ref={input} type="file" multiple accept="image/*,video/*" className="hidden" onChange={(e) => e.target.files && add(e.target.files)} />
      <div
        className="flex min-h-[88px] cursor-pointer flex-wrap items-center gap-2 rounded-[8px] border border-dashed border-line p-3 hover:border-ink-3"
        onClick={() => !busy && input.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) void add(e.dataTransfer.files);
        }}
      >
        {items.map((it) => (
          <div key={it.id} className="group relative h-16 w-16 overflow-hidden rounded border border-line bg-page" title={`${it.source}${it.t !== undefined ? ` · ${it.t.toFixed(1)} с` : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${it.key}`} alt="" className="h-full w-full object-cover" />
            <button
              type="button"
              className="absolute right-0.5 top-0.5 hidden h-5 w-5 rounded bg-white/90 text-[11px] group-hover:block"
              onClick={(e) => {
                e.stopPropagation();
                setItems((prev) => prev.filter((x) => x.id !== it.id));
              }}
            >
              ✕
            </button>
          </div>
        ))}
        <span className="flex items-center gap-2 px-2 text-[13px] text-ink-2">
          {busy ? (
            <>
              <IconSpinner /> {busy}…
            </>
          ) : items.length ? (
            "+ ещё"
          ) : (
            "Перетащите фото или видео-референсы, или нажмите. Из видео браузер возьмёт 8 кадров."
          )}
        </span>
      </div>
      {error && <p className="mt-1 text-[12px] text-accent">{error}</p>}
    </div>
  );
}

async function imageToJpeg(file: File): Promise<{ blob: Blob; t?: number }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error(`Не открывается картинка ${file.name}`));
      i.src = url;
    });
    return { blob: await draw(img, img.naturalWidth, img.naturalHeight) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function videoFrames(file: File): Promise<{ blob: Blob; t: number }[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "auto";
  video.src = url;
  try {
    await new Promise<void>((ok, fail) => {
      video.onloadedmetadata = () => ok();
      video.onerror = () => fail(new Error(`Браузер не открыл видео ${file.name} — попробуйте MP4`));
    });
    const d = video.duration;
    if (!Number.isFinite(d) || d <= 0) throw new Error(`Не удалось прочитать длительность ${file.name}`);
    const out: { blob: Blob; t: number }[] = [];
    for (let i = 0; i < FRAMES_PER_VIDEO; i++) {
      const t = (d * (i + 0.5)) / FRAMES_PER_VIDEO;
      await new Promise<void>((ok) => {
        video.onseeked = () => ok();
        video.currentTime = t;
      });
      out.push({ blob: await draw(video, video.videoWidth, video.videoHeight), t: Math.round(t * 10) / 10 });
    }
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  canvas.getContext("2d")!.drawImage(src, 0, 0, canvas.width, canvas.height);
  return new Promise((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("Не удалось сохранить кадр"))), "image/jpeg", 0.82));
}
