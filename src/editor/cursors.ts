import type { ToolId } from "./tools";

/**
 * 캔버스 커서 그림. 운영체제 십자 커서는 가늘어 어두운 픽셀 위에서 안 보이고 도구를 구분하지 못해,
 * 검은 테두리를 두른 흰 십자를 직접 그리고 오른쪽 아래에 도구 표시를 붙인다.
 * 찍히는 점(hotspot)은 늘 십자 가운데다.
 */

/** 커서 그림 한 변(CSS 픽셀). */
const SIZE = 32;
/** 십자 가운데. 픽셀 경계에 맞춰 1px 선이 흐려지지 않게 .5를 더한다. */
const CENTER = 10.5;
/** 십자 가운데의 빈 칸 반지름과 팔 끝. 가운데를 비워 찍을 픽셀을 가리지 않는다. */
const GAP = 3;
const ARM = 8;
/** 도구 표시를 그리는 14×14 칸의 왼쪽 위. */
const BADGE = 17;

/** 도구 표시 모양. `filled`는 안을 흰색으로 채운다. */
interface Glyph {
  readonly d: string;
  readonly filled?: boolean;
  readonly dashed?: boolean;
}

const GLYPHS = {
  pencil: [{ d: "M2 12l1-3 7-7 2 2-7 7z", filled: true }],
  eraser: [
    { d: "M1.5 8.5l6-6 4.5 4.5-6 6h-1z", filled: true },
    { d: "M4 6l4.5 4.5" },
  ],
  fill: [
    {
      d: "M7 1.5S2.5 7 2.5 9.3a4.5 4.5 0 0 0 9 0C11.5 7 7 1.5 7 1.5z",
      filled: true,
    },
  ],
  eyedropper: [
    { d: "M2 12l7-7" },
    { d: "M8 2.5l3.5 3.5M10 1.5a1.8 1.8 0 0 1 2.5 2.5" },
  ],
  select: [{ d: "M2 2h10v10H2z", dashed: true }],
  lasso: [
    {
      d: "M7 2c3 0 5.5 1.5 5.5 3.5S10 9 7 9 1.5 7.5 1.5 5.5 4 2 7 2zM4 8.5c-1 1.5 0 3.5 2 3.5",
    },
  ],
  magicWand: [{ d: "M2 12l7-7" }, { d: "M11 1v4M9 3h4" }],
  line: [{ d: "M2 12L12 2" }],
  rectangle: [{ d: "M2 2.5h10v9H2z" }],
  ellipse: [{ d: "M7 2a5 5 0 1 1 0 10A5 5 0 0 1 7 2z" }],
  add: [{ d: "M7 2v10M2 7h10" }],
  subtract: [{ d: "M2 7h10" }],
} satisfies Record<string, Glyph[]>;

export type CursorBadge = keyof typeof GLYPHS;

/** 같은 모양을 굵은 검은 선 위에 가는 흰 선으로 두 번 그려, 어떤 배경에서도 보이게 한다. */
function outlined(paths: readonly Glyph[], offset = 0): string {
  const pass = (color: string, width: number) =>
    paths
      .map(
        (glyph) =>
          `<path d="${glyph.d}" stroke="${color}" stroke-width="${width}" fill="${glyph.filled ? color : "none"}"` +
          (glyph.dashed && color === "#fff" ? ' stroke-dasharray="2 2"' : "") +
          (offset ? ` transform="translate(${offset} ${offset})"` : "") +
          "/>",
      )
      .join("");
  return pass("#000", 3) + pass("#fff", 1.25);
}

const CROSSHAIR: Glyph[] = [
  {
    d:
      `M${CENTER} ${CENTER - ARM}V${CENTER - GAP}M${CENTER} ${CENTER + GAP}V${CENTER + ARM}` +
      `M${CENTER - ARM} ${CENTER}H${CENTER - GAP}M${CENTER + GAP} ${CENTER}H${CENTER + ARM}`,
  },
];

function svgCursor(body: string, hotspot: number, fallback: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 ${SIZE} ${SIZE}"` +
    ` stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hotspot} ${hotspot}, ${fallback}`;
}

const cache = new Map<CursorBadge | null, string>();

/** 십자와 도구 표시. 표시가 없으면 십자만 그린다. */
export function crosshairCursor(badge: CursorBadge | null): string {
  let cursor = cache.get(badge);
  if (!cursor) {
    const body =
      outlined(CROSSHAIR) + (badge ? outlined(GLYPHS[badge], BADGE) : "");
    cursor = svgCursor(body, Math.floor(CENTER), "crosshair");
    cache.set(badge, cursor);
  }
  return cursor;
}

/** 도구에 붙일 표시. 표시가 따로 없는 도구는 `null`. */
export function toolBadge(tool: ToolId): CursorBadge | null {
  return tool in GLYPHS ? (tool as CursorBadge) : null;
}

/** 회전 커서. CSS에 회전 커서가 없어 둥근 화살표를 그려 쓴다. */
export const ROTATE_CURSOR = svgCursor(
  outlined([{ d: "M23 16a7 7 0 1 1-2.05-4.95" }, { d: "M23 8v4h-4" }]),
  16,
  "alias",
);
