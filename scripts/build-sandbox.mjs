/**
 * Сборка песочницы превью: src/sandbox/entry.tsx → public/sandbox/app.js (+ шрифты и index.html).
 *   node scripts/build-sandbox.mjs          — разовая сборка (минифицированная)
 *   node scripts/build-sandbox.mjs --watch  — пересборка при изменениях (для разработки)
 */
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

const watch = process.argv.includes("--watch");
const out = path.resolve("public/sandbox");
fs.mkdirSync(path.join(out, "fonts"), { recursive: true });

const fonts = [
  ["@fontsource-variable/onest/files/onest-cyrillic-wght-normal.woff2", "onest-cyrillic.woff2"],
  ["@fontsource-variable/onest/files/onest-latin-wght-normal.woff2", "onest-latin.woff2"],
  ["@fontsource/jetbrains-mono/files/jetbrains-mono-cyrillic-400-normal.woff2", "jbm-cyrillic.woff2"],
  ["@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2", "jbm-latin.woff2"],
  // набор «Комикс ОТК»
  ["@fontsource/unbounded/files/unbounded-cyrillic-900-normal.woff2", "unbounded-cyr-900.woff2"],
  ["@fontsource/unbounded/files/unbounded-latin-900-normal.woff2", "unbounded-lat-900.woff2"],
  ["@fontsource/rubik/files/rubik-cyrillic-700-normal.woff2", "rubik-cyr-700.woff2"],
  ["@fontsource/rubik/files/rubik-latin-700-normal.woff2", "rubik-lat-700.woff2"],
  ["@fontsource/rubik/files/rubik-cyrillic-900-normal.woff2", "rubik-cyr-900.woff2"],
  ["@fontsource/rubik/files/rubik-latin-900-normal.woff2", "rubik-lat-900.woff2"],
  ["@fontsource/press-start-2p/files/press-start-2p-cyrillic-400-normal.woff2", "ps2p-cyr.woff2"],
  ["@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2", "ps2p-lat.woff2"],
  ...[400, 500, 600, 700, 800].flatMap((w) => [
    [`@fontsource/manrope/files/manrope-cyrillic-${w}-normal.woff2`, `manrope-cyr-${w}.woff2`],
    [`@fontsource/manrope/files/manrope-latin-${w}-normal.woff2`, `manrope-lat-${w}.woff2`],
  ]),
];
for (const [src, dst] of fonts) fs.copyFileSync(path.resolve("node_modules", src), path.join(out, "fonts", dst));

// Ресурсы наборов (спрайты, звуки) — рядом с песочницей: /sandbox/kits/<kit>/…
fs.cpSync(path.resolve("assets/kits"), path.join(out, "kits"), { recursive: true });

const CYR = "U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116";
const face = (family, weight, cyr, lat) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; font-display: block; src: url(fonts/${cyr}) format("woff2"); unicode-range: ${CYR}; }\n` +
  `@font-face { font-family: "${family}"; font-weight: ${weight}; font-display: block; src: url(fonts/${lat}) format("woff2"); }`;
const kitFaces = [
  face("Unbounded", 900, "unbounded-cyr-900.woff2", "unbounded-lat-900.woff2"),
  face("Rubik", 700, "rubik-cyr-700.woff2", "rubik-lat-700.woff2"),
  face("Rubik", 900, "rubik-cyr-900.woff2", "rubik-lat-900.woff2"),
  face("Press Start 2P", 400, "ps2p-cyr.woff2", "ps2p-lat.woff2"),
  ...[400, 500, 600, 700, 800].map((w) => face("Manrope", w, `manrope-cyr-${w}.woff2`, `manrope-lat-${w}.woff2`)),
].join("\n");

fs.writeFileSync(
  path.join(out, "index.html"),
  `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Превью</title>
<style>
@font-face { font-family: "Onest Variable"; font-weight: 100 900; font-display: block; src: url(fonts/onest-cyrillic.woff2) format("woff2"); unicode-range: U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116; }
@font-face { font-family: "Onest Variable"; font-weight: 100 900; font-display: block; src: url(fonts/onest-latin.woff2) format("woff2"); }
@font-face { font-family: "JetBrains Mono"; font-weight: 400; font-display: block; src: url(fonts/jbm-cyrillic.woff2) format("woff2"); unicode-range: U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2116; }
@font-face { font-family: "JetBrains Mono"; font-weight: 400; font-display: block; src: url(fonts/jbm-latin.woff2) format("woff2"); }
${kitFaces}
html, body, #root { margin: 0; height: 100%; overflow: hidden; background: #1A1A1A; }
</style>
</head>
<body>
<div id="root"></div>
<script src="app.js"></script>
</body>
</html>
`,
);

const options = {
  entryPoints: ["src/sandbox/entry.tsx"],
  bundle: true,
  outfile: path.join(out, "app.js"),
  format: "iife",
  platform: "browser",
  target: "es2020",
  jsx: "automatic",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  define: { "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production") },
  logLevel: "info",
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
} else {
  await esbuild.build(options);
}
