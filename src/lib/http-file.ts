/**
 * Отдача файла с поддержкой Range (частичная загрузка). Без неё браузер не может перематывать аудио/видео:
 * плеер ждёт полной загрузки на каждом переходе сцены — звук «подвисает».
 */
export function fileResponse(req: Request, data: Buffer, headers: Record<string, string>): Response {
  const size = data.length;
  const range = req.headers.get("range");
  const base = { ...headers, "Accept-Ranges": "bytes" };
  if (range) {
    const m = range.match(/bytes=(\d*)-(\d*)/);
    if (m) {
      let start = m[1] ? Number(m[1]) : NaN;
      let end = m[2] ? Number(m[2]) : NaN;
      if (Number.isNaN(start)) {
        // bytes=-N — последние N байт
        start = Math.max(0, size - (Number.isNaN(end) ? 0 : end));
        end = size - 1;
      } else if (Number.isNaN(end) || end >= size) {
        end = size - 1;
      }
      if (start >= size || start > end) {
        return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${size}` } });
      }
      return new Response(new Uint8Array(data.subarray(start, end + 1)), {
        status: 206,
        headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
      });
    }
  }
  return new Response(new Uint8Array(data), { headers: { ...base, "Content-Length": String(size) } });
}
