/**
 * Песочница работает без allow-same-origin: обращение к localStorage/sessionStorage бросает SecurityError,
 * а @remotion/web-renderer их читает. Подставляем хранилище в памяти — изоляция сохраняется,
 * доступа к хранилищу кабинета у сгенерированного кода нет. Импортируется ПЕРВЫМ в entry.
 */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}

for (const name of ["localStorage", "sessionStorage"] as const) {
  try {
    void window[name];
  } catch {
    Object.defineProperty(window, name, { value: memoryStorage(), configurable: true });
  }
}

export {};
