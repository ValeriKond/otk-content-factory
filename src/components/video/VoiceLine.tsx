import { sameWords } from "@/lib/voice-tags";

/** Подача голоса: текст с аудиотегами, теги — серыми метками. Если текст сцены правили — подача не применяется. */
export function VoiceLine({ voice, text }: { voice: string; text: string }) {
  const v = voice.trim();
  if (!v) return null;
  if (!sameWords(v, text)) {
    return <p className="mt-1 text-[12px] text-ink-3">Подача голоса сброшена: текст сцены изменён — озвучится ровно</p>;
  }
  const parts = v.split(/(\[[^\]\n]{1,40}\])/g).filter(Boolean);
  return (
    <p className="mt-1 text-[12px] leading-relaxed text-ink-2" title="Как ElevenLabs прочитает текст: теги задают интонацию и паузы, они не произносятся">
      <span className="mr-1 text-ink-3">Подача:</span>
      {parts.map((p, i) =>
        /^\[.*\]$/.test(p) ? (
          <span key={i} className="mx-0.5 rounded-[4px] border border-line px-1 py-px font-mono text-[11px] text-accent">
            {p.slice(1, -1)}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </p>
  );
}
