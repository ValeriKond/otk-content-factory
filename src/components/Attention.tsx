"use client";

import { useEffect, useRef, useState } from "react";

/* ---------- Звук: короткий колокольчик через Web Audio (без файлов) ---------- */
let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    return ctx;
  } catch {
    return null;
  }
}
// Браузер разрешает звук только после действия пользователя на странице — «будим» звук при первом клике
if (typeof window !== "undefined") {
  const unlock = () => void audio()?.resume();
  window.addEventListener("pointerdown", unlock, { once: true });
  window.addEventListener("keydown", unlock, { once: true });
}

export function playBell() {
  const a = audio();
  if (!a) return;
  void a.resume();
  const t0 = a.currentTime + 0.02;
  // Два удара колокольчика: основной тон + обертон, мягкое затухание
  for (const [freq, at, vol] of [
    [1318.5, 0, 0.22],
    [1975.5, 0, 0.08],
    [1568, 0.18, 0.18],
    [2349, 0.18, 0.06],
  ] as const) {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = "sine";
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + at);
    g.gain.linearRampToValueAtTime(vol, t0 + at + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 1.2);
    o.connect(g).connect(a.destination);
    o.start(t0 + at);
    o.stop(t0 + at + 1.3);
  }
}

/** Мигающий заголовок вкладки, пока человек не вернётся на неё */
function flashTitle(text: string) {
  const base = document.title;
  let on = false;
  const id = setInterval(() => {
    on = !on;
    document.title = on ? text : base;
  }, 1000);
  const stop = () => {
    if (document.visibilityState !== "visible") return;
    clearInterval(id);
    document.title = base;
    document.removeEventListener("visibilitychange", stop);
    window.removeEventListener("focus", stop);
  };
  document.addEventListener("visibilitychange", stop);
  window.addEventListener("focus", stop);
  // Если вкладка и так на виду — помигать пару секунд и вернуть
  if (document.visibilityState === "visible") setTimeout(stop, 4000);
}

/**
 * Нужен человек (human-in-the-loop): колокольчик + мигающий заголовок, когда `trigger` сменился на новое значение.
 * null — ничего не ждём. Первое значение при открытии страницы не звенит (человек и так здесь).
 */
export function AttentionBell({ trigger, title }: { trigger: string | null; title: string }) {
  const prev = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (prev.current !== undefined && trigger && trigger !== prev.current) {
      playBell();
      flashTitle(`🔔 ${title}`);
    }
    prev.current = trigger;
  }, [trigger, title]);
  return null;
}

/**
 * Работа идёт в браузере (автопроверка сцен, сборка MP4): браузер останавливает её на скрытой вкладке.
 * Плашка поверх страницы, пометка в заголовке вкладки, а после возврата — сообщение, что всё стояло.
 */
export function KeepTabOpen({ active, what, guardUnload = false }: { active: boolean; what: string; guardUnload?: boolean }) {
  const [paused, setPaused] = useState(false);
  const wasHidden = useRef(false);

  useEffect(() => {
    if (!active) return;
    const base = document.title.replace(/^⏸ Не сворачивайте · /, "");
    document.title = `⏸ Не сворачивайте · ${base}`;
    const onVis = () => {
      if (document.visibilityState === "hidden") wasHidden.current = true;
      else if (wasHidden.current) {
        wasHidden.current = false;
        setPaused(true);
        setTimeout(() => setPaused(false), 7000);
      }
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onVis);
    if (guardUnload) window.addEventListener("beforeunload", onUnload);
    return () => {
      document.title = base;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [active, guardUnload]);

  if (!active && !paused) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex justify-center px-4">
      <div className="pointer-events-auto max-w-[680px] rounded-[10px] bg-accent px-4 py-2.5 text-center text-[14px] leading-snug text-white shadow-lg">
        {paused ? (
          <>
            <b>Пока вкладка была скрыта, {what} стояла.</b> Продолжаю — оставайтесь на этой вкладке.
          </>
        ) : (
          <>
            <b>Не сворачивайте и не уходите с этой вкладки</b> — {what} идёт в вашем браузере и на скрытой вкладке останавливается.
          </>
        )}
      </div>
    </div>
  );
}
