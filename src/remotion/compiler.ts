import * as Babel from "@babel/standalone";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  Series,
  interpolate,
  interpolateColors,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { TransitionSeries, linearTiming, springTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { Circle, Ellipse, Rect, Star, Triangle } from "@remotion/shapes";
import { BRAND, INJECTED_NAMES } from "@/lib/codegen/brand";
import { OtkLogo } from "./OtkLogo";
import { Bg } from "@/kits/backgrounds";

/**
 * JIT-компиляция кода сцены, сгенерированного LLM.
 * По образцу remotion-dev/remotion: packages/template-prompt-to-motion-graphics/src/remotion/compiler.ts
 * Выполняется ТОЛЬКО внутри изолированного iframe (/sandbox) без доступа к сессии пользователя.
 */
const SCOPE: Record<(typeof INJECTED_NAMES)[number], unknown> = {
  React,
  useState,
  useEffect,
  useMemo,
  useRef,
  AbsoluteFill,
  Sequence,
  Series,
  Img,
  interpolate,
  interpolateColors,
  spring,
  Easing,
  useCurrentFrame,
  useVideoConfig,
  TransitionSeries,
  linearTiming,
  springTiming,
  fade,
  slide,
  wipe,
  Rect,
  Circle,
  Triangle,
  Ellipse,
  Star,
  OtkLogo,
  BRAND,
  Bg,
};

export interface CompileResult {
  Component: React.ComponentType | null;
  error: string | null;
}

function stripImports(code: string) {
  return code
    .replace(/import\s+type\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?/g, "")
    .replace(/import\s+\w+\s*,\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?/g, "")
    .replace(/import\s*\{[\s\S]*?\}\s*from\s*["'][^"']+["'];?/g, "")
    .replace(/import\s+\*\s+as\s+\w+\s+from\s*["'][^"']+["'];?/g, "")
    .replace(/import\s+\w+\s+from\s*["'][^"']+["'];?/g, "")
    .replace(/import\s*["'][^"']+["'];?/g, "")
    .trim();
}

function compileExport(code: string, exportName: string, extra: Record<string, unknown> = {}): CompileResult {
  if (!code?.trim()) return { Component: null, error: `Пустой код ${exportName}` };
  try {
    // export const X = ... → const X = ...
    const source = stripImports(code).replace(new RegExp(`export\\s+(const|function)\\s+${exportName}`), `$1 ${exportName}`);
    const transpiled = Babel.transform(source, { presets: ["react", "typescript"], filename: `${exportName}.tsx` });
    if (!transpiled.code) return { Component: null, error: "Транспиляция не удалась" };
    const scope: Record<string, unknown> = { ...SCOPE, ...extra };
    const names = Object.keys(scope);
    const factory = new Function(...names, `"use strict";\n${transpiled.code}\nreturn ${exportName};`);
    const Component = factory(...names.map((n) => scope[n]));
    if (typeof Component !== "function") return { Component: null, error: `Код не вернул компонент ${exportName}` };
    return { Component, error: null };
  } catch (e) {
    return { Component: null, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Код сцены. extra — дополнительные имена в области видимости (например, Mascot выбранного персонажа). */
export function compileScene(code: string, extra?: Record<string, unknown>): CompileResult {
  return compileExport(code, "Scene", extra);
}

/** Код персонажа: export const Mascot = ({ pose, talk, size }) => ... */
export function compileMascot(code: string): CompileResult {
  return compileExport(code, "Mascot");
}
