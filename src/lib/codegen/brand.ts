/**
 * Бренд-кит ОТК для сгенерированных сцен. Передаётся в код сцены как глобальная константа BRAND.
 * Единственный цвет — бордовый, остальное ЧБ (см. CLAUDE.md).
 */
export const BRAND = {
  accent: "#951817",
  accentDark: "#6E100F",
  accentSoft: "#F6E8E8",
  black: "#1A1A1A",
  white: "#FFFFFF",
  gray: "#6E6E6E",
  grayLight: "#E5E5E5",
  page: "#F4F4F4",
  font: "'Onest Variable', 'Onest', system-ui, sans-serif",
  mono: "'JetBrains Mono', ui-monospace, monospace",
} as const;

/** Имена, доступные коду сцены без импортов. Список должен совпадать с compiler.ts. */
export const INJECTED_NAMES = [
  "React",
  "useState",
  "useEffect",
  "useMemo",
  "useRef",
  "AbsoluteFill",
  "Sequence",
  "Series",
  "Img",
  "interpolate",
  "interpolateColors",
  "spring",
  "Easing",
  "useCurrentFrame",
  "useVideoConfig",
  "TransitionSeries",
  "linearTiming",
  "springTiming",
  "fade",
  "slide",
  "wipe",
  "Rect",
  "Circle",
  "Triangle",
  "Ellipse",
  "Star",
  "OtkLogo",
  "BRAND",
  "Bg",
] as const;
