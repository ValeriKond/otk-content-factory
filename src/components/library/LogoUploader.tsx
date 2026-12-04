"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { deleteLogoAction } from "@/app/(app)/library/actions";
import { IconSpinner } from "@/components/icons";

/** Загрузка логотипа: размеры считаем в браузере, чтобы на превью сохранялись пропорции. */
export function LogoUploader() {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setError(null);
    setBusy(true);
    try {
      const url = URL.createObjectURL(file);
      const dims = await new Promise<{ w: number; h: number }>((ok) => {
        const img = new Image();
        img.onload = () => ok({ w: img.naturalWidth || 100, h: img.naturalHeight || 100 });
        img.onerror = () => ok({ w: 100, h: 100 });
        img.src = url;
      });
      URL.revokeObjectURL(url);
      const name = window.prompt("Название логотипа", file.name.replace(/\.[^.]+$/, "")) ?? file.name;
      const fd = new FormData();
      fd.append("file", file);
      fd.append("name", name);
      fd.append("width", String(dims.w));
      fd.append("height", String(dims.h));
      const res = await fetch("/api/logos", { method: "POST", body: fd });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Не удалось загрузить");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось загрузить");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="flex shrink-0 items-center gap-3">
      {error && <span className="text-[12px] text-accent">{error}</span>}
      <input
        ref={input}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/jpeg"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}
      />
      <button className="btn-primary" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <IconSpinner /> : null} Загрузить логотип
      </button>
    </div>
  );
}

export function DeleteLogoButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button
      className="text-ink-3 hover:text-accent"
      title="Удалить из библиотеки"
      disabled={pending}
      onClick={() => {
        if (window.confirm("Удалить логотип из библиотеки? На роликах он перестанет показываться.")) start(() => deleteLogoAction(id));
      }}
    >
      ✕
    </button>
  );
}
