import { createHash } from "node:crypto";

/** Отпечаток кода демо-сцены стиля: превью-картинка действительна, пока код не поменялся */
export const demoHash = (code: string, kit: string | null) => createHash("sha1").update(`${kit ?? ""}|${code}`).digest("hex").slice(0, 16);
