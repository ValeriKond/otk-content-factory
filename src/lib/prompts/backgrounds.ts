/** Справочник фонов стилей (src/kits/backgrounds) для Opus. */
export const BG_SETS: Record<string, { title: string; items: Record<string, string> }> = {
  Ma: { title: "Японский минимализм", items: { Sun: "бордовое солнце растекается тушью на бумаге васи (x, y, r — доли кадра)", Waves: "полоса волн сэйгайха внизу (band — доля высоты)", Enso: "круг-энсо кистью рисует себя (x, y, r)" } },
  Manga: { title: "Манга", items: { Speed: "линии скорости к точке фокуса (cx, cy), мерцают", Tone: "растровый скринтон по диагонали + бордовая полоса-удар", Burst: "взрыв-звезда за центром (cx, cy), вращается" } },
  Riso: { title: "Ризограф", items: { Grain: "зерно + два цветовых слоя со сбитой приводкой", Halftone: "крупный растр бордовым и чёрным", Shapes: "наложенные формы, плывут" } },
  Swiss: { title: "Швейцарский стиль", items: { Grid: "модульная сетка прорисовывается, одна ячейка бордовая (cols, fill=[col,row])", Bars: "толстые плашки въезжают по сетке", Circle: "большой круг и четверть-круг" } },
  Brutal: { title: "Необрутализм", items: { Checker: "шахматка + карточки с жёсткой тенью", Stripes: "диагональные полосы и толстая рамка", Ticker: "бегущие ленты сверху и снизу (text)" } },
  Kinetic: { title: "Кинетическая типографика", items: { Wall: "стена огромных контурных слов, ряды едут (word)", Rings: "пульсирующие кольца (cx, cy)", Bars: "полосы-эквалайзер внизу «дышат»" } },
  Collage: { title: "Бумажный коллаж", items: { Paper: "слои рваной бумаги с тенью", Tape: "лист со скотчем по углам", Cutouts: "вырезки: бордовый клочок, растровая заплатка, каракуля маркером" } },
  Blueprint: { title: "Чертёж", items: { Grid: "инженерная сетка + штамп листа", Measure: "размерные линии со стрелками рисуются", Compass: "дуги циркуля и перекрестье (cx, cy)" } },
  Dossier: { title: "Досье", items: { Folder: "картонная папка, скрепка, штамп (stamp)", Board: "доска улик: карточки на булавках и бордовые нити", Typed: "машинописный лист с цензурными плашками" } },
};

/** Какой набор фонов у стартового стиля (по имени стиля). */
export const PRESET_BG: Record<string, string> = {
  "Японский минимализм (Ма)": "Ma",
  "Манга-панели": "Manga",
  "Ризограф": "Riso",
  "Швейцарский стиль": "Swiss",
  "Необрутализм": "Brutal",
  "Кинетическая типографика": "Kinetic",
  "Бумажный коллаж": "Collage",
  "Чертёж": "Blueprint",
  "Досье": "Dossier",
};

export function backgroundsRule(set: string | null | undefined, sceneIdx: number): string {
  const list = (key: string) =>
    Object.entries(BG_SETS[key].items)
      .map(([k, d]) => `<Bg.${key}.${k} /> — ${d}`)
      .join("\n  ");
  const common =
    "Props for every Bg: tone=\"light\"|\"dark\" (match the BACKGROUND rule), accent (default BRAND.accent). " +
    "Render the background as the FIRST child of the root AbsoluteFill; your content goes on top. Keep text readable: put text on calm areas of the background.";
  if (set && BG_SETS[set]) {
    const names = Object.keys(BG_SETS[set].items);
    return `## BACKGROUND OF THIS STYLE (MANDATORY)
This style has its own animated backgrounds — EVERY scene must stand on one of them (no plain flat backgrounds):
  ${list(set)}
For this scene prefer <Bg.${set}.${names[sceneIdx % names.length]} /> (rotate backgrounds between scenes). ${common}`;
  }
  return `## READY ANIMATED BACKGROUNDS (optional)
You may use one of the style backgrounds as the base layer if it fits: ${Object.entries(BG_SETS)
    .map(([k, v]) => `Bg.${k}.{${Object.keys(v.items).join(",")}} (${v.title})`)
    .join("; ")}. ${common}`;
}
