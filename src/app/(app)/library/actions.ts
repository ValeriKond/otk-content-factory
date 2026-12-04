"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  createCharacter,
  enqueueCharacterJob,
  getCharacter,
  logCharacterEvent,
  updateCharacter,
  type CharacterStatus,
} from "@/lib/characters";
import { voiceOptions } from "@/lib/voices";
import { deleteLogo, getLogo, setMainLogo } from "@/lib/logos";
import { attachPendingRefs } from "@/lib/refs";
import { createStyle, deleteStyle, enqueueStyleJob, getStyle, listStyles, updateStyle } from "@/lib/styles";
import { synthesize } from "@/lib/tts";

/** Персонаж общий для компании: менять может создатель или админ. Этап проверяется — прошлое не меняем. */
async function editableCharacter(id: number, statuses?: CharacterStatus[]) {
  const user = await requireUser();
  const c = getCharacter(id);
  if (!c) throw new Error("Персонаж не найден");
  if (user.role !== "admin" && user.id !== c.created_by) throw new Error("Недостаточно прав");
  if (statuses && !statuses.includes(c.status)) throw new Error("Этот шаг уже пройден");
  return { user, c };
}

const done = (id: number) => {
  revalidatePath(`/library/characters/${id}`);
  revalidatePath("/library");
};

export async function createCharacterAction(formData: FormData) {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  if (name.length < 2 || description.length < 10) throw new Error("Заполните имя и описание");
  const id = createCharacter(name, description, user.id);
  logCharacterEvent(id, user.name, "Персонаж создан");
  enqueueCharacterJob(id, "character.concepts");
  redirect(`/library/characters/${id}`);
}

export async function chooseConceptAction(id: number, key: string) {
  const { user, c } = await editableCharacter(id, ["choose"]);
  const concepts = JSON.parse(c.concepts_json) as string[];
  if (!concepts.includes(key)) throw new Error("Концепт не найден");
  updateCharacter(id, { chosen_concept: key, status: "coding" });
  logCharacterEvent(id, user.name, `Выбран концепт №${concepts.indexOf(key) + 1}`);
  enqueueCharacterJob(id, "character.code");
  done(id);
}

export async function redrawConceptsAction(id: number) {
  const { user } = await editableCharacter(id, ["choose"]);
  logCharacterEvent(id, user.name, "Запрошены новые концепты");
  updateCharacter(id, { status: "concepts" });
  enqueueCharacterJob(id, "character.concepts");
  done(id);
}

export async function requestCharacterChangesAction(id: number, feedback: string) {
  const { user } = await editableCharacter(id, ["review"]);
  if (!feedback.trim()) return;
  logCharacterEvent(id, user.name, `Правки: «${feedback.trim().slice(0, 200)}»`);
  updateCharacter(id, { status: "coding" });
  enqueueCharacterJob(id, "character.code", { feedback: feedback.trim() });
  done(id);
}

export async function approveCharacterAction(id: number) {
  const { user } = await editableCharacter(id, ["review"]);
  updateCharacter(id, { status: "ready" });
  logCharacterEvent(id, user.name, "Персонаж утверждён и добавлен в бренд-кит");
  done(id);
}

/** Голос персонажа можно менять в любой момент — это настройка, а не результат генерации. */
export async function setCharacterVoiceAction(id: number, voiceId: string) {
  const { user } = await editableCharacter(id);
  const v = voiceOptions().find((x) => x.id === voiceId);
  updateCharacter(id, { voice_id: v ? v.id : null });
  logCharacterEvent(id, user.name, v ? `Голос: ${v.name}` : "Голос не задан");
  done(id);
}

/** Сэмпл голоса от лица персонажа. Кешируется: повторное прослушивание бесплатно. */
export async function previewCharacterVoiceAction(id: number, voiceId: string): Promise<{ url: string }> {
  const user = await requireUser();
  const c = getCharacter(id);
  if (!c) throw new Error("Персонаж не найден");
  const v = voiceOptions().find((x) => x.id === voiceId);
  if (!v) throw new Error("Голос не найден");
  const phrase = `Привет! Я ${c.name}. Проверю перевозчика до того, как вы отправите предоплату.`;
  const r = await synthesize(phrase, v.id);
  if (!r.cached) logCharacterEvent(id, user.name, `Прослушан голос: ${v.name}`, r.cost);
  return { url: `/api/files/${r.key}` };
}

export async function setMainLogoAction(id: number) {
  const user = await requireUser();
  if (user.role !== "admin") throw new Error("Основной логотип меняет админ");
  if (!getLogo(id)) return;
  setMainLogo(id);
  revalidatePath("/", "layout");
}

/* ---------- Стили ---------- */

export async function createStyleFromRefsAction(formData: FormData) {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) throw new Error("Укажите название стиля");
  let refIds: number[] = [];
  try {
    refIds = (JSON.parse(String(formData.get("refIds") ?? "[]")) as unknown[]).map(Number).filter(Number.isFinite);
  } catch {
    /* пусто */
  }
  if (!refIds.length) throw new Error("Приложите хотя бы один референс");
  const id = createStyle({ name, description: String(formData.get("description") ?? "").trim(), source: "refs", createdBy: user.id });
  attachPendingRefs(refIds, user.id, "style", id);
  enqueueStyleJob(id);
  redirect(`/library/styles/${id}`);
}

export async function generateStyleDemoAction(id: number) {
  await requireUser();
  const s = getStyle(id);
  if (!s || s.status !== "ready" || s.demo_status === "generating") return;
  updateStyle(id, { demo_status: "generating", demo_note: "" });
  enqueueStyleJob(id, "demo");
  revalidatePath(`/library/styles/${id}`);
  revalidatePath("/library");
}

/** Примеры для всех стилей без примера (≈8–10 ₽ за стиль). */
export async function generateMissingDemosAction() {
  await requireUser();
  for (const s of listStyles()) {
    if (s.status === "ready" && (s.demo_status === "none" || s.demo_status === "error")) {
      updateStyle(s.id, { demo_status: "generating", demo_note: "" });
      enqueueStyleJob(s.id, "demo");
    }
  }
  revalidatePath("/library");
}

export async function restartStyleAction(id: number) {
  const user = await requireUser();
  const s = getStyle(id);
  if (!s || s.status !== "error") return;
  if (user.role !== "admin" && user.id !== s.created_by) throw new Error("Недостаточно прав");
  updateStyle(id, { status: "analyzing", status_note: "" });
  enqueueStyleJob(id);
  revalidatePath(`/library/styles/${id}`);
}

export async function deleteStyleAction(id: number) {
  const user = await requireUser();
  const s = getStyle(id);
  if (!s) return;
  if (user.role !== "admin" && user.id !== s.created_by) throw new Error("Недостаточно прав");
  deleteStyle(id);
  redirect("/library?tab=styles");
}

/** Удаление логотипа из библиотеки. На роликах, где он стоял, он просто перестанет показываться. */
export async function deleteLogoAction(id: number) {
  const user = await requireUser();
  const logo = getLogo(id);
  if (!logo) return;
  if (user.role !== "admin" && user.id !== logo.created_by) throw new Error("Недостаточно прав");
  deleteLogo(id);
  revalidatePath("/library");
}

export async function restartCharacterAction(id: number) {
  const { user, c } = await editableCharacter(id, ["error"]);
  logCharacterEvent(id, user.name, "Шаг перезапущен вручную");
  if (!c.chosen_concept) {
    updateCharacter(id, { status: "concepts", status_note: "" });
    enqueueCharacterJob(id, "character.concepts");
  } else {
    updateCharacter(id, { status: "coding", status_note: "" });
    enqueueCharacterJob(id, "character.code");
  }
  done(id);
}
