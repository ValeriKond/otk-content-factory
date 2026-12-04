/**
 * Демо-ролик для проверки превью без обращения к LLM: две сцены с кодом, написанным вручную.
 * Запуск: npx tsx --env-file=.env.local scripts/seed-demo.ts
 */
import { db } from "@/lib/db";
import { createVideo, logEvent, replaceScenes, setVideoState, getScenes, updateScene, updateVideo } from "@/lib/repo";

const SCENE_1 = `
export const Scene = () => {
  // Хук: крупный текст на чёрном фоне с бордовой плашкой.
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const TITLE = "Предоплату отдали —";
  const SUB = "перевозчик исчез.";
  const enter = spring({ frame, fps, config: { damping: 200 } });
  const subIn = spring({ frame: frame - 8, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.black, justifyContent: "center", padding: width * 0.08, fontFamily: BRAND.font }}>
      <div style={{ color: BRAND.white, fontSize: Math.round(width * 0.085), fontWeight: 800, lineHeight: 1.1, opacity: enter, translate: \`0 \${(1 - enter) * 40}px\` }}>{TITLE}</div>
      <div style={{ marginTop: 24, alignSelf: "flex-start", background: BRAND.accent, color: BRAND.white, padding: "12px 24px", fontSize: Math.round(width * 0.075), fontWeight: 800, opacity: subIn, scale: String(0.9 + subIn * 0.1) }}>{SUB}</div>
      <div style={{ position: "absolute", bottom: height * 0.12, left: width * 0.08, opacity: interpolate(frame, [20, 35], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
        <OtkLogo size={Math.round(width * 0.12)} color={BRAND.accent} />
      </div>
    </AbsoluteFill>
  );
};`;

const SCENE_2 = `
export const Scene = () => {
  // Карточка компании с подсвеченной датой регистрации.
  const frame = useCurrentFrame();
  const { width, fps } = useVideoConfig();
  const ROWS = [["Компания", "ООО «Быстрый груз»"], ["ИНН", "7700000000"], ["Дата регистрации", "9 дней назад"]];
  const card = spring({ frame, fps, config: { damping: 200 } });
  return (
    <AbsoluteFill style={{ backgroundColor: BRAND.page, justifyContent: "center", alignItems: "center", fontFamily: BRAND.font }}>
      <div style={{ width: width * 0.82, background: BRAND.white, borderRadius: 24, border: \`2px solid \${BRAND.grayLight}\`, padding: 48, opacity: card, translate: \`0 \${(1 - card) * 60}px\` }}>
        {ROWS.map(([k, v], i) => {
          const on = spring({ frame: frame - 10 - i * 6, fps, config: { damping: 200 } });
          const hot = i === 2;
          return (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "22px 0", borderBottom: i < 2 ? \`2px solid \${BRAND.grayLight}\` : "none", opacity: on }}>
              <span style={{ color: BRAND.gray, fontSize: width * 0.035 }}>{k}</span>
              <span style={{ color: hot ? BRAND.accent : BRAND.black, fontWeight: hot ? 800 : 600, fontSize: width * 0.038, fontFamily: i === 1 ? BRAND.mono : BRAND.font }}>{v}</span>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};`;

const admin = db().prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: number };
const id = createVideo({
  type: "marketing",
  rubric: "Факт дня",
  format: "9:16",
  idea: "Демо: перевозчик взял предоплату и пропал",
  materials: "",
  authorId: admin.id,
  logoMode: "corner",
});
replaceScenes(id, [
  { text: "Предоплату отдали — перевозчик исчез. Знакомо?", visual: "Крупный текст на чёрном, бордовая плашка", durationSec: 3 },
  { text: "Первый признак — компания моложе трёх месяцев.", visual: "Карточка компании, дата регистрации подсвечена", durationSec: 4 },
]);
updateVideo(id, {
  title: "Демо: признаки ненадёжного перевозчика",
  hooks_json: JSON.stringify([{ text: "Предоплату отдали — перевозчик исчез. Знакомо?", score: 90 }]),
  selected_hook: 0,
  script_version: 1,
});
const [s1, s2] = getScenes(id);
updateScene(s1.id, { code: SCENE_1, code_status: "ready", code_version: 1 });
updateScene(s2.id, { code: SCENE_2, code_status: "ready", code_version: 1 });
setVideoState(id, "visual", "awaiting_approval");
logEvent({ videoId: id, stage: "visual", actor: "Система", message: "Демо-ролик создан вручную" });
console.log(`Создан демо-ролик ${id}`);
