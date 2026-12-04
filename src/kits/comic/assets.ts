/** Ресурсы набора «Комикс ОТК» лежат рядом с песочницей: /sandbox/kits/comic/… */
export function kitFile(path: string): string {
  const base = typeof location !== "undefined" ? new URL("kits/comic/", location.href).href : "/sandbox/kits/comic/";
  return base + path.replace(/^\/+/, "");
}
