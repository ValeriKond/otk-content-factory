import React from "react";
import type { Cue } from "@/lib/subtitles";

/** Тайминги слов текущей сцены (секунды от начала сцены) — для лип-синка маскота и набора «Комикс». */
export const SceneCues = React.createContext<Cue[]>([]);
