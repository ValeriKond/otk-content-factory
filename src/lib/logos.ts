import { db } from "@/lib/db";
import type { Overlay } from "@/lib/types";

export interface LogoRow {
  id: number;
  name: string;
  key: string;
  mime: string;
  width: number;
  height: number;
  created_by: number;
  created_at: string;
  /** Основной логотип: показывается в шапке кабинета и на странице входа */
  is_main: number;
}

/** Встроенный щит ОТК — всегда есть в библиотеке, рисуется компонентом OtkLogo (SVG). */
export const BUILTIN_LOGO = { id: "otk" as const, name: "Щит ОТК (встроенный)", aspect: 110 / 100 };

export function listLogos(): LogoRow[] {
  return db().prepare("SELECT * FROM logos ORDER BY id DESC").all() as LogoRow[];
}

export function getLogo(id: number): LogoRow | undefined {
  return db().prepare("SELECT * FROM logos WHERE id = ?").get(id) as LogoRow | undefined;
}

export function createLogo(l: Omit<LogoRow, "id" | "created_at" | "is_main">): number {
  const r = db()
    .prepare("INSERT INTO logos (name, key, mime, width, height, created_by) VALUES (?, ?, ?, ?, ?, ?)")
    .run(l.name, l.key, l.mime, l.width, l.height, l.created_by);
  return Number(r.lastInsertRowid);
}

export function getMainLogo(): LogoRow | undefined {
  return db().prepare("SELECT * FROM logos WHERE is_main = 1 LIMIT 1").get() as LogoRow | undefined;
}

export function setMainLogo(id: number) {
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE logos SET is_main = 0").run();
    d.prepare("UPDATE logos SET is_main = 1 WHERE id = ?").run(id);
  })();
}

export function deleteLogo(id: number) {
  db().prepare("DELETE FROM logos WHERE id = ?").run(id);
}

/** Стартовые позиции для выбранных при создании ролика логотипов: по углам. */
const SLOTS = [
  { x: 0.88, y: 0.075 },
  { x: 0.12, y: 0.075 },
  { x: 0.88, y: 0.925 },
  { x: 0.12, y: 0.925 },
];
export function defaultOverlays(logoIds: ("otk" | number)[], tint: Overlay["tint"] = "auto"): Overlay[] {
  return logoIds.map((logoId, i) => ({
    tint,
    id: `ov-${Date.now()}-${i}`,
    logoId,
    ...SLOTS[i % SLOTS.length],
    w: 0.1,
    opacity: 1,
    scenes: "all" as const,
  }));
}

/** Проверка и нормализация присланных из браузера наложений. */
export function sanitizeOverlays(raw: unknown, sceneIds: number[]): Overlay[] {
  if (!Array.isArray(raw)) return [];
  const logoIds = new Set<number>(listLogos().map((l) => l.id));
  const clamp = (v: unknown, lo: number, hi: number, d: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  return raw.slice(0, 12).flatMap((o: Record<string, unknown>, i) => {
    const logoId = o.logoId === "otk" ? "otk" : Number(o.logoId);
    if (logoId !== "otk" && !logoIds.has(logoId)) return [];
    const scenes = Array.isArray(o.scenes) ? (o.scenes as unknown[]).map(Number).filter((n) => sceneIds.includes(n)) : "all";
    return [
      {
        id: typeof o.id === "string" ? o.id.slice(0, 40) : `ov-${i}`,
        logoId,
        x: clamp(o.x, 0, 1, 0.5),
        y: clamp(o.y, 0, 1, 0.5),
        w: clamp(o.w, 0.02, 0.9, 0.1),
        opacity: clamp(o.opacity, 0.05, 1, 0.6),
        tint: o.tint === "white" || o.tint === "black" || o.tint === "auto" ? o.tint : "original",
        scenes: Array.isArray(scenes) && scenes.length === 0 ? "all" : scenes,
      } as Overlay,
    ];
  });
}
