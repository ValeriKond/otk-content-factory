"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { requestMetricsSync, setPublicationVideo } from "@/lib/metrics";
import { getVideo } from "@/lib/repo";

export async function requestSyncAction() {
  await requireUser();
  requestMetricsSync();
  revalidatePath("/metrics");
}

/** Привязать публикацию к ролику завода (подтвердить предложение или выбрать вручную); null — отвязать. */
export async function linkPublicationAction(pubId: number, videoId: number | null) {
  await requireUser();
  if (videoId !== null && !getVideo(videoId)) throw new Error("Ролик не найден");
  setPublicationVideo(pubId, videoId, videoId === null ? "rejected" : "confirmed");
  revalidatePath("/metrics");
}
