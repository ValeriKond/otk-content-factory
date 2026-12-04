import React from "react";

/** Тонкие линейные иконки 16–20px, один набор на всё приложение. */
type P = { size?: number; className?: string };
const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
});

export const IconPlay = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><path d="M7 5v14l11-7z" /></svg>
);
export const IconClock = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
export const IconChart = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><path d="M5 20V10M12 20V4M19 20v-7" /></svg>
);
export const IconFolder = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
);
export const IconGear = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
);
export const IconHelp = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17h.01" /></svg>
);
export const IconPlusCircle = ({ size = 18, className }: P) => (
  <svg {...base(size)} className={className}><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></svg>
);
export const IconCheck = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);
export const IconWarn = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4M12 17h.01" /></svg>
);
export const IconChevronRight = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><path d="M9 6l6 6-6 6" /></svg>
);
export const IconArrowLeft = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
);
export const IconSpinner = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={`animate-spin ${className ?? ""}`}><path d="M12 3a9 9 0 1 0 9 9" /></svg>
);
export const IconLogout = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" /></svg>
);
export const IconImage = ({ size = 16, className }: P) => (
  <svg {...base(size)} className={className}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 16l-5-5-9 9" /></svg>
);

/** Логотип в шапке: основной логотип из библиотеки, если он задан; иначе — щит с надписью. */
export const BrandMark = ({ mainLogoUrl }: { mainLogoUrl?: string | null }) =>
  mainLogoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={mainLogoUrl} alt="ОТК" className="h-9 max-w-[200px] object-contain object-left" />
  ) : (
    <ShieldMark />
  );

const ShieldMark = () => (
  <div className="flex items-center gap-2.5">
    <svg width="34" height="37" viewBox="0 0 100 110" aria-hidden>
      <path d="M50 2 L94 14 C94 60 80 88 50 108 C20 88 6 60 6 14 Z" fill="#951817" />
      <text x="50" y="66" textAnchor="middle" fontWeight={800} fontSize={30} fill="#fff">ОТК</text>
    </svg>
    <div className="text-[9.5px] font-bold uppercase leading-[1.15] tracking-wide text-ink">
      Объединенная
      <br />
      технологическая
      <br />
      компания
    </div>
  </div>
);
