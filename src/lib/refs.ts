import { db } from "@/lib/db";

/** Референсы: картинки и кадры из видео (кадры нарезает браузер пользователя). */
export interface RefAsset {
  id: number;
  owner_type: "pending" | "video" | "style";
  owner_id: number;
  key: string;
  source_name: string;
  kind: "image" | "frame";
  t_sec: number | null;
}

export const MAX_REFS = 16;

export function createRef(r: Omit<RefAsset, "id">): number {
  const res = db()
    .prepare("INSERT INTO ref_assets (owner_type, owner_id, key, source_name, kind, t_sec) VALUES (?, ?, ?, ?, ?, ?)")
    .run(r.owner_type, r.owner_id, r.key, r.source_name, r.kind, r.t_sec);
  return Number(res.lastInsertRowid);
}

export function listRefs(ownerType: RefAsset["owner_type"], ownerId: number): RefAsset[] {
  return db().prepare("SELECT * FROM ref_assets WHERE owner_type = ? AND owner_id = ? ORDER BY id").all(ownerType, ownerId) as RefAsset[];
}

/** Загруженные до создания ролика/стиля референсы (owner = пользователь) привязываем к владельцу. */
export function attachPendingRefs(ids: number[], userId: number, ownerType: "video" | "style", ownerId: number): number {
  if (!ids.length) return 0;
  const stmt = db().prepare(
    "UPDATE ref_assets SET owner_type = ?, owner_id = ? WHERE id = ? AND owner_type = 'pending' AND owner_id = ?",
  );
  let n = 0;
  db().transaction(() => {
    for (const id of ids.slice(0, MAX_REFS)) n += stmt.run(ownerType, ownerId, id, userId).changes;
  })();
  return n;
}

/** Копия ссылок на кадры стиля к ролику не нужна: при генерации берём и свои, и стилевые. */
export function refsForGeneration(videoId: number, styleId: number | null): RefAsset[] {
  const own = listRefs("video", videoId);
  const fromStyle = styleId ? listRefs("style", styleId) : [];
  return [...own, ...fromStyle].slice(0, 10);
}
