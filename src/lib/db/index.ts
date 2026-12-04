import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { env } from "@/lib/env";
import { KIT_STYLES, PRESET_STYLES } from "@/lib/preset-styles";
import { PRESET_BG } from "@/lib/prompts/backgrounds";

/**
 * SQLite в WAL-режиме: веб-приложение и воркер работают с одним файлом параллельно.
 * Схема создаётся идемпотентно при первом подключении.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','smm','training')),
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS videos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK (type IN ('marketing','training')),
  rubric TEXT NOT NULL DEFAULT '',
  format TEXT NOT NULL DEFAULT '9:16' CHECK (format IN ('9:16','16:9')),
  author_id INTEGER NOT NULL REFERENCES users(id),
  idea TEXT NOT NULL,
  materials TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT 'script',
  status TEXT NOT NULL DEFAULT 'generating',
  status_note TEXT NOT NULL DEFAULT '',
  hooks_json TEXT NOT NULL DEFAULT '[]',
  selected_hook INTEGER,
  checks_json TEXT NOT NULL DEFAULT '{}',
  script_version INTEGER NOT NULL DEFAULT 0,
  cover_path TEXT,
  total_cost REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS scenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  text TEXT NOT NULL,
  visual TEXT NOT NULL DEFAULT '',
  duration_sec REAL NOT NULL DEFAULT 5,
  code TEXT,
  code_version INTEGER NOT NULL DEFAULT 0,
  code_status TEXT NOT NULL DEFAULT 'none',
  code_error TEXT,
  autofix_attempts INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS scenes_video ON scenes(video_id, idx);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  stage TEXT NOT NULL,
  actor TEXT NOT NULL,
  message TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  data TEXT
);
CREATE INDEX IF NOT EXISTS events_video ON events(video_id, id);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','done','failed')),
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS jobs_status ON jobs(status, id);
`;

let instance: Database.Database | null = null;

export function db(): Database.Database {
  if (instance) return instance;
  fs.mkdirSync(env.dataDir, { recursive: true });
  const d = new Database(path.join(env.dataDir, "factory.db"));
  d.pragma("journal_mode = WAL");
  d.pragma("busy_timeout = 5000");
  d.pragma("foreign_keys = ON");
  d.exec(SCHEMA);
  migrate(d);
  seedAdmin(d);
  seedPresetStyles(d);
  seedKitStyles(d);
  instance = d;
  return d;
}

/** Идемпотентные миграции: добавляем колонки, которых нет в существующей базе. */
function migrate(d: Database.Database) {
  const addColumn = (table: string, column: string, ddl: string) => {
    const cols = d.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
    if (!cols.some((c) => c.name === column)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${ddl}`);
  };
  addColumn("videos", "voice_id", "TEXT");
  addColumn("videos", "voice_samples_json", "TEXT NOT NULL DEFAULT '[]'");
  addColumn("scenes", "audio_key", "TEXT");
  addColumn("scenes", "audio_text", "TEXT");
  addColumn("scenes", "audio_duration", "REAL");
  addColumn("scenes", "audio_status", "TEXT NOT NULL DEFAULT 'none'");
  addColumn("scenes", "audio_error", "TEXT");
  addColumn("scenes", "audio_cached", "INTEGER NOT NULL DEFAULT 0");
  addColumn("videos", "logo_mode", "TEXT NOT NULL DEFAULT 'corner'");

  // Логотипы — наложения поверх ролика. Колонка добавляется один раз с переносом старого флага logo_mode.
  const videoCols = d.prepare("PRAGMA table_info(videos)").all() as { name: string }[];
  if (!videoCols.some((c) => c.name === "overlays_json")) {
    d.exec("ALTER TABLE videos ADD COLUMN overlays_json TEXT NOT NULL DEFAULT '[]'");
    d.prepare("UPDATE videos SET overlays_json = ? WHERE logo_mode = 'corner'").run(
      JSON.stringify([{ id: "otk-corner", logoId: "otk", x: 0.88, y: 0.075, w: 0.1, opacity: 0.55, scenes: "all" }]),
    );
  }
  d.exec(`CREATE TABLE IF NOT EXISTS logos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    key TEXT NOT NULL,
    mime TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  addColumn("videos", "target_sec", "INTEGER");
  addColumn("styles", "demo_code", "TEXT");
  addColumn("styles", "demo_status", "TEXT NOT NULL DEFAULT 'none'");
  addColumn("styles", "demo_note", "TEXT NOT NULL DEFAULT ''");
  addColumn("styles", "demo_video_key", "TEXT");
  addColumn("styles", "demo_thumb_key", "TEXT");
  addColumn("styles", "demo_thumb_hash", "TEXT");
  addColumn("logos", "is_main", "INTEGER NOT NULL DEFAULT 0");
  addColumn("videos", "subtitles_json", "TEXT NOT NULL DEFAULT ''");
  addColumn("videos", "bg_tone", "TEXT NOT NULL DEFAULT 'light'");
  addColumn("videos", "character_id", "INTEGER");
  addColumn("styles", "kit", "TEXT");
  addColumn("styles", "bg_set", "TEXT");
  for (const [name, set] of Object.entries(PRESET_BG)) {
    d.prepare("UPDATE styles SET bg_set = ? WHERE source = 'preset' AND name = ? AND bg_set IS NULL").run(set, name);
  }
  addColumn("scenes", "qa_status", "TEXT NOT NULL DEFAULT 'none'");
  addColumn("scenes", "qa_rounds", "INTEGER NOT NULL DEFAULT 0");
  addColumn("scenes", "qa_notes", "TEXT NOT NULL DEFAULT ''");
  addColumn("scenes", "qa_visual", "TEXT NOT NULL DEFAULT ''");
  addColumn("scenes", "voice_text", "TEXT NOT NULL DEFAULT ''");
  addColumn("videos", "speed", "REAL NOT NULL DEFAULT 1");
  addColumn("videos", "final_key", "TEXT");
  addColumn("videos", "final_meta", "TEXT NOT NULL DEFAULT ''");
  addColumn("videos", "light_key", "TEXT");
  // Корзина: удалённый ролик скрыт, восстанавливается 30 дней, потом очищается вместе с файлами
  addColumn("videos", "deleted_at", "TEXT");
  addColumn("videos", "deleted_by", "INTEGER");
  addColumn("videos", "light_meta", "TEXT NOT NULL DEFAULT ''");

  // Референсы и стили
  addColumn("videos", "style_id", "INTEGER");
  addColumn("videos", "passport_json", "TEXT NOT NULL DEFAULT ''");
  addColumn("videos", "refs_status", "TEXT NOT NULL DEFAULT 'none'");
  d.exec(`CREATE TABLE IF NOT EXISTS ref_assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_type TEXT NOT NULL CHECK (owner_type IN ('pending','video','style')),
    owner_id INTEGER NOT NULL,
    key TEXT NOT NULL,
    source_name TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'image',
    t_sec REAL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  d.exec("CREATE INDEX IF NOT EXISTS ref_owner ON ref_assets(owner_type, owner_id)");
  d.exec(`CREATE TABLE IF NOT EXISTS styles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source TEXT NOT NULL DEFAULT 'refs',
    source_video_id INTEGER,
    passport_json TEXT NOT NULL DEFAULT '',
    examples_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'analyzing',
    status_note TEXT NOT NULL DEFAULT '',
    created_by INTEGER NOT NULL REFERENCES users(id),
    total_cost REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  d.exec(`CREATE TABLE IF NOT EXISTS style_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    style_id INTEGER NOT NULL REFERENCES styles(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued',
    error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    started_at TEXT,
    finished_at TEXT
  )`);

  addColumn("style_jobs", "kind", "TEXT NOT NULL DEFAULT 'analyze'");

  // Персонажи (маскоты): создаются один раз, дальше переиспользуются без затрат на генерацию.
  d.exec(`CREATE TABLE IF NOT EXISTS characters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    created_by INTEGER NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'concepts',
    status_note TEXT NOT NULL DEFAULT '',
    concepts_json TEXT NOT NULL DEFAULT '[]',
    chosen_concept TEXT,
    code TEXT,
    code_version INTEGER NOT NULL DEFAULT 0,
    voice_id TEXT,
    total_cost REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  d.exec(`CREATE TABLE IF NOT EXISTS character_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'queued',
    error TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    started_at TEXT,
    finished_at TEXT
  )`);
  d.exec(`CREATE TABLE IF NOT EXISTS character_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    character_id INTEGER NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
    ts TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    actor TEXT NOT NULL,
    message TEXT NOT NULL,
    cost REAL NOT NULL DEFAULT 0
  )`);
  // Метрики каналов: публикации (найденные сборщиком или привязанные вручную) и история цифр
  d.exec(`CREATE TABLE IF NOT EXISTS channels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL CHECK (platform IN ('youtube','rutube','vk','telegram','max')),
    handle TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    external_id TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    last_sync TEXT,
    last_error TEXT,
    UNIQUE (platform, handle)
  )`);
  d.exec(`CREATE TABLE IF NOT EXISTS publications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel_id INTEGER NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
    platform TEXT NOT NULL,
    external_id TEXT NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'video' CHECK (kind IN ('clip','video','post')),
    published_at TEXT,
    duration_sec REAL,
    video_id INTEGER REFERENCES videos(id) ON DELETE SET NULL,
    match_status TEXT NOT NULL DEFAULT 'none' CHECK (match_status IN ('none','suggested','confirmed','rejected')),
    views INTEGER,
    likes INTEGER,
    comments INTEGER,
    shares INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (platform, external_id)
  )`);
  d.exec("CREATE INDEX IF NOT EXISTS pub_video ON publications(video_id)");
  d.exec(`CREATE TABLE IF NOT EXISTS metric_snapshots (
    publication_id INTEGER NOT NULL REFERENCES publications(id) ON DELETE CASCADE,
    ts TEXT NOT NULL DEFAULT (datetime('now')),
    views INTEGER,
    likes INTEGER,
    comments INTEGER,
    shares INTEGER
  )`);
  d.exec("CREATE INDEX IF NOT EXISTS snap_pub ON metric_snapshots(publication_id, ts)");
  // Расчёты из DWH (marts.dim_social_publications): сравнение с каналом считает dbt, завод только показывает
  for (const [c, t] of [
    ["index_vs_channel", "REAL"], ["percentile_in_channel", "REAL"], ["is_preliminary", "INTEGER"], ["channel_median_views", "REAL"],
    ["channel_peers_n", "INTEGER"], ["engagement_rate", "REAL"], ["views_last_24h", "INTEGER"], ["age_days", "REAL"], ["dwh_synced_at", "TEXT"],
    ["likes_last_24h", "INTEGER"], ["comments_last_24h", "INTEGER"], ["reactions_breakdown", "TEXT"],
  ] as const) addColumn("publications", c, t);
  addColumn("channels", "subscribers", "INTEGER");
  d.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)");
  // Роли: admin / smm (ведёт каналы) / training (команда обучения). Старые author/expert → training.
  const usersSql = (d.prepare("SELECT sql FROM sqlite_master WHERE name = 'users'").get() as { sql: string }).sql;
  if (!usersSql.includes("'smm'")) {
    d.pragma("foreign_keys = OFF");
    // legacy_alter_table: при переименовании НЕ переписывать ссылки других таблиц на users (иначе они укажут на users_old)
    d.pragma("legacy_alter_table = ON");
    d.transaction(() => {
      d.exec("ALTER TABLE users RENAME TO users_old");
      d.exec(usersSql.replace(/CHECK \(role IN \([^)]*\)\)/, "CHECK (role IN ('admin','smm','training'))"));
      d.exec("INSERT INTO users SELECT id, login, name, CASE WHEN role = 'admin' THEN 'admin' ELSE 'training' END, password_hash, created_at FROM users_old");
      d.exec("DROP TABLE users_old");
    })();
    d.pragma("legacy_alter_table = OFF");
    d.pragma("foreign_keys = ON");
  }
  addColumn("users", "disabled", "INTEGER NOT NULL DEFAULT 0");
  // Приглашения по ссылке: в базе только хеш токена, ссылка показывается один раз
  d.exec(`CREATE TABLE IF NOT EXISTS invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    role TEXT NOT NULL CHECK (role IN ('admin','smm','training')),
    note TEXT NOT NULL DEFAULT '',
    created_by INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL,
    used_by INTEGER,
    used_at TEXT,
    revoked INTEGER NOT NULL DEFAULT 0
  )`);
  // Журнал для администратора: сбои роликов, библиотеки, сбора метрик, сайта и браузера — в одном месте
  d.exec(`CREATE TABLE IF NOT EXISTS app_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL DEFAULT (datetime('now')),
    level TEXT NOT NULL CHECK (level IN ('error','warn','info')),
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    ref TEXT,
    data TEXT
  )`);
  d.exec("CREATE INDEX IF NOT EXISTS app_logs_ts ON app_logs(ts)");
  // Повторы одной и той же записи не плодят строки — счётчик и время последнего раза
  addColumn("app_logs", "repeat", "INTEGER NOT NULL DEFAULT 1");
  addColumn("app_logs", "last_ts", "TEXT");

  // Идемпотентность очередей: одинаковая задача (тот же объект, тип и параметры) не ставится второй раз,
  // пока первая в очереди или выполняется. Уникальный частичный индекс закрывает и гонку двух запросов.
  addColumn("jobs", "dedupe_key", "TEXT");
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS jobs_active_dedupe ON jobs(dedupe_key) WHERE status IN ('queued','running') AND dedupe_key IS NOT NULL");
  addColumn("style_jobs", "dedupe_key", "TEXT");
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS style_jobs_active_dedupe ON style_jobs(dedupe_key) WHERE status IN ('queued','running') AND dedupe_key IS NOT NULL");
  addColumn("character_jobs", "dedupe_key", "TEXT");
  d.exec("CREATE UNIQUE INDEX IF NOT EXISTS character_jobs_active_dedupe ON character_jobs(dedupe_key) WHERE status IN ('queued','running') AND dedupe_key IS NOT NULL");
  // Один раз: перенести упавшие задачи из истории, чтобы журнал не начинался с пустого листа
  if (!d.prepare("SELECT 1 FROM kv WHERE k = 'app_logs_backfill'").get()) {
    d.transaction(() => {
      d.exec(`INSERT INTO app_logs (ts, level, source, message, ref)
        SELECT COALESCE(finished_at, created_at), 'error', 'video', kind || ': ' || error, 'video:' || video_id
        FROM jobs WHERE status = 'failed' AND error IS NOT NULL
          AND error NOT LIKE 'Остановлено%' AND error NOT LIKE 'Прервано%' AND error != 'Ролик остановлен'`);
      d.exec(`INSERT INTO app_logs (ts, level, source, message, ref)
        SELECT COALESCE(finished_at, created_at), 'error', 'library', 'Стиль: ' || error, 'style:' || style_id
        FROM style_jobs WHERE status = 'failed' AND error IS NOT NULL`);
      d.exec(`INSERT INTO app_logs (ts, level, source, message, ref)
        SELECT COALESCE(finished_at, created_at), 'error', 'library', 'Персонаж: ' || error, 'character:' || character_id
        FROM character_jobs WHERE status = 'failed' AND error IS NOT NULL AND error != 'Персонаж остановлен'`);
      d.prepare("INSERT INTO kv (k, v) VALUES ('app_logs_backfill', datetime('now'))").run();
    })();
  }
  // Каналы ОТК (ссылки дал Валерий 2026-11-24)
  const ch = d.prepare("INSERT OR IGNORE INTO channels (platform, handle, url, title, external_id) VALUES (?, ?, ?, ?, ?)");
  ch.run("youtube", "@OTK_SB", "https://www.youtube.com/@OTK_SB", "YouTube · OTK_SB", "UCnWUwm4ShHFzwYtJg5BkJew");
  ch.run("rutube", "43348801", "https://rutube.ru/channel/43348801/", "Rutube · ОТК", "43348801");
  ch.run("vk", "club229108333", "https://vk.ru/club229108333", "VK · ОТК", "-229108333");
  ch.run("telegram", "otknews", "https://t.me/otknews", "Telegram · @otknews", "otknews");
  ch.run("max", "id7726458040_biz", "https://max.ru/id7726458040_biz", "MAX · ОТК", null);

  // Выкладка: план публикации ролика на каждую площадку (подпись, время, статус, ссылка на вышедший пост)
  d.exec(`CREATE TABLE IF NOT EXISTS posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
    platform TEXT NOT NULL CHECK (platform IN ('youtube','rutube','vk','telegram','max')),
    enabled INTEGER NOT NULL DEFAULT 1,
    format TEXT NOT NULL DEFAULT 'clip' CHECK (format IN ('clip','video','post')),
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL DEFAULT '',
    scheduled_at TEXT,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','scheduled','publishing','published','failed','cancelled')),
    url TEXT,
    publication_id INTEGER REFERENCES publications(id) ON DELETE SET NULL,
    error TEXT,
    updated_by INTEGER,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (video_id, platform)
  )`);
  d.exec("CREATE INDEX IF NOT EXISTS posts_sched ON posts(scheduled_at)");
  addColumn("posts", "review_note", "TEXT");
  // Выкладка стала необязательной: ролики на этапе «Выкладка» — готовы (план публикаций у них сохраняется)
  d.exec("UPDATE videos SET stage = 'done', status = 'done', status_note = 'Ролик готов' WHERE stage = 'publish'");
  // Формат «пост с видео» (Telegram, MAX) добавлен позже: пересобрать таблицу со старой проверкой формата
  const postsSql = (d.prepare("SELECT sql FROM sqlite_master WHERE name = 'posts'").get() as { sql: string }).sql;
  if (!postsSql.includes("'post'") || !postsSql.includes("'review'")) {
    d.transaction(() => {
      d.exec("ALTER TABLE posts RENAME TO posts_old");
      d.exec(
        postsSql
          .replace("('clip','video')", "('clip','video','post')")
          .replace("('draft','scheduled',", "('draft','review','scheduled',"),
      );
      d.exec("INSERT INTO posts SELECT * FROM posts_old");
      d.exec("DROP TABLE posts_old");
      d.exec("UPDATE posts SET format = 'post' WHERE platform IN ('telegram','max')");
      d.exec("CREATE INDEX IF NOT EXISTS posts_sched ON posts(scheduled_at)");
    })();
  }

  d.exec(`CREATE TABLE IF NOT EXISTS tts_cache (
    hash TEXT PRIMARY KEY,
    key TEXT NOT NULL,
    duration REAL NOT NULL,
    chars INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

/** Стартовые стили «не как ИИ» — один раз, если их ещё нет (паспорта написаны вручную, генерация не нужна). */
function seedPresetStyles(d: Database.Database) {
  if (d.prepare("SELECT 1 FROM styles WHERE source = 'preset' LIMIT 1").get()) return;
  const owner = d.prepare("SELECT id FROM users ORDER BY id LIMIT 1").get() as { id: number } | undefined;
  if (!owner) return;
  const ins = d.prepare(
    "INSERT INTO styles (name, description, source, passport_json, status, created_by) VALUES (?, ?, 'preset', ?, 'ready', ?)",
  );
  d.transaction(() => {
    for (const s of PRESET_STYLES) ins.run(s.name, s.description, JSON.stringify(s.passport), owner.id);
  })();
}

/** Стили с набором деталей (kit): добавляются один раз, по имени. */
function seedKitStyles(d: Database.Database) {
  const owner = d.prepare("SELECT id FROM users ORDER BY id LIMIT 1").get() as { id: number } | undefined;
  if (!owner) return;
  for (const s of KIT_STYLES) {
    if (d.prepare("SELECT 1 FROM styles WHERE kit = ? LIMIT 1").get(s.kit)) continue;
    d.prepare(
      "INSERT INTO styles (name, description, source, passport_json, status, created_by, kit, demo_code, demo_status) VALUES (?, ?, 'preset', ?, 'ready', ?, ?, ?, 'ready')",
    ).run(s.name, s.description, JSON.stringify(s.passport), owner.id, s.kit, s.demoCode);
  }
}

function seedAdmin(d: Database.Database) {
  const { login, password, name } = env.admin;
  if (!login || !password) return;
  const exists = d.prepare("SELECT 1 FROM users WHERE login = ?").get(login);
  if (exists) return;
  d.prepare("INSERT INTO users (login, name, role, password_hash) VALUES (?, ?, 'admin', ?)").run(
    login,
    name,
    bcrypt.hashSync(password, 10),
  );
}
