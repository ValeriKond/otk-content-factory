import { env } from "@/lib/env";
import { complete } from "@/lib/llm";
import { sceneCodeSystem, sceneCodeUser, sanitizeSceneCode, formatSize, FPS } from "@/lib/prompts/scene-code";
import { getScenes, getVideo } from "@/lib/repo";
(async () => {
  const v = getVideo(Number(process.argv[2]))!;
  const scenes = getScenes(v.id);
  const s = scenes[0];
  const { width, height } = formatSize(v.format);
  const r = await complete({ model: env.modelCode, system: sceneCodeSystem(), user: sceneCodeUser(v, scenes, s, { fps: FPS, width, height }), maxTokens: 10000, reasoningEffort: "low" });
  console.log("COST", r.cost, "USAGE", JSON.stringify(r.usage), "SEC", r.durationMs/1000);
  console.log("RAW_LEN", r.value.length);
  console.log("RAW_HEAD>>>\n" + r.value.slice(0, 1500));
  console.log("<<<RAW_TAIL>>>\n" + r.value.slice(-400));
  const c = sanitizeSceneCode(r.value);
  console.log("SANITIZED_HEAD>>>\n" + c.slice(0, 600));
})();
