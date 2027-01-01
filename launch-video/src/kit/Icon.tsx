import { createElement } from "react";
import { type IconName, ICONS } from "./icons";

export const Icon = ({ name, size = 20, color = "currentColor", width = 2, style }: {
  name: IconName; size?: number; color?: string; width?: number; style?: React.CSSProperties;
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }}>
    {ICONS[name].map(([tag, attributes], i) => createElement(tag, { key: i, ...attributes }))}
  </svg>
);
