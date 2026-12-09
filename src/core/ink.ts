/** 칠할 색을 이미 있는 픽셀과 섞는 방법. */

import { rgba, type Rgba } from "./color";

export const INK_MODES = ["simple", "blend", "lockAlpha"] as const;
/**
 * - `simple`: 픽셀을 칠할 색으로 바꾼다. 반투명 색이면 반투명 픽셀이 된다.
 * - `blend`: 칠할 색을 원래 픽셀 위에 겹친다(알파 합성).
 * - `lockAlpha`: 원래 픽셀의 알파는 두고 색만 바꾼다. 투명한 곳에는 칠하지 않는다.
 */
export type InkMode = (typeof INK_MODES)[number];

export interface Ink {
  readonly mode: InkMode;
  /** 칠할 색의 알파에 곱하는 불투명도(0~255). */
  readonly opacity: number;
}

export const MAX_OPACITY = 255;
export const SIMPLE_INK: Ink = { mode: "simple", opacity: MAX_OPACITY };

/** `before` 위에 `color`를 칠한 결과. 바꾸지 않을 때는 `null`. */
export function applyInk(before: Rgba, color: Rgba, ink: Ink): Rgba | null {
  const alpha = Math.round((color.a * ink.opacity) / MAX_OPACITY);
  switch (ink.mode) {
    case "simple":
      return { ...color, a: alpha };
    case "lockAlpha": {
      if (before.a === 0) return null;
      const t = alpha / 255;
      return rgba(
        mix(before.r, color.r, t),
        mix(before.g, color.g, t),
        mix(before.b, color.b, t),
        before.a,
      );
    }
    case "blend": {
      const sa = alpha / 255;
      const da = (before.a / 255) * (1 - sa);
      const outA = sa + da;
      if (outA === 0) return { r: 0, g: 0, b: 0, a: 0 };
      const channel = (src: number, dst: number) =>
        Math.round((src * sa + dst * da) / outA);
      return rgba(
        channel(color.r, before.r),
        channel(color.g, before.g),
        channel(color.b, before.b),
        Math.round(outA * 255),
      );
    }
  }
}

function mix(from: number, to: number, t: number): number {
  return Math.round(from + (to - from) * t);
}
