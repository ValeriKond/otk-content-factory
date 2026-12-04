import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Внутреннее динамическое приложение: всё рендерится на запрос, кеш компонентов не нужен.
  cacheComponents: false,
  output: "standalone",
  serverExternalPackages: ["better-sqlite3", "pg"],
  // Полотно ключевых кадров сцены для визуальной проверки уходит через server action (base64 JPEG)
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // Песочница превью — непрозрачный origin: её картинкам и звукам нужен CORS (рендер MP4 в браузере читает пиксели)
  async headers() {
    return [{ source: "/sandbox/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
