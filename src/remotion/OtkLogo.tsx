import React from "react";

/** Логотип ОТК: щит с буквами «ОТК». Доступен коду сцен как <OtkLogo size color />. */
export const OtkLogo: React.FC<{ size?: number; color?: string; textColor?: string }> = ({
  size = 120,
  color = "#951817",
  textColor = "#FFFFFF",
}) => (
  <svg width={size} height={size * 1.1} viewBox="0 0 100 110" aria-label="ОТК">
    <path
      d="M50 2 L94 14 C94 60 80 88 50 108 C20 88 6 60 6 14 Z"
      fill={color}
    />
    <path
      d="M50 10 L86 20 C86 58 74 82 50 99 C26 82 14 58 14 20 Z"
      fill="none"
      stroke={textColor}
      strokeOpacity={0.35}
      strokeWidth={2}
    />
    <text
      x="50"
      y="66"
      textAnchor="middle"
      fontFamily="'Onest Variable', 'Onest', system-ui, sans-serif"
      fontWeight={800}
      fontSize={30}
      fill={textColor}
      letterSpacing={1}
    >
      ОТК
    </text>
  </svg>
);
