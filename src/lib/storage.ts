import fs from "node:fs";
import path from "node:path";
import { env } from "@/lib/env";

/**
 * Локальное хранилище файлов с квотой. Позже заменяется на S3 (Yandex Object Storage) с тем же интерфейсом.
 * Пути — относительные ключи вида "<videoId>/cover-<ts>.png".
 */
const root = () => path.join(env.dataDir, "files");

function dirSize(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? dirSize(p) : fs.statSync(p).size;
  }
  return total;
}

export function usedBytes() {
  return dirSize(root());
}

export function saveFile(key: string, data: Buffer) {
  if (usedBytes() + data.length > env.storageQuotaBytes) {
    throw new Error(
      `Превышена квота хранилища (${(env.storageQuotaBytes / 1024 ** 3).toFixed(1)} ГБ). Удалите старые черновики.`,
    );
  }
  const full = resolveKey(key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  return key;
}

export function readFile(key: string): Buffer | null {
  const full = resolveKey(key);
  return fs.existsSync(full) ? fs.readFileSync(full) : null;
}

/** Защита от выхода за пределы хранилища через ../ */
function resolveKey(key: string) {
  const full = path.resolve(/*turbopackIgnore: true*/ root(), key);
  if (!full.startsWith(path.resolve(root()) + path.sep)) throw new Error("Недопустимый путь");
  return full;
}

export const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
};

/** Перенести готовый файл (например, собранный из кусков загрузки) в хранилище без чтения в память. */
export function moveIntoStorage(key: string, srcPath: string) {
  const size = fs.statSync(srcPath).size;
  if (usedBytes() + size > env.storageQuotaBytes) {
    fs.rmSync(srcPath, { force: true });
    throw new Error(`Превышена квота хранилища (${(env.storageQuotaBytes / 1024 ** 3).toFixed(1)} ГБ). Удалите старые черновики.`);
  }
  const full = resolveKey(key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.renameSync(srcPath, full);
  return key;
}

/** Папка для временных файлов загрузки (внутри данных, вне хранилища) */
export function uploadsDir() {
  const dir = path.join(env.dataDir, "uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
