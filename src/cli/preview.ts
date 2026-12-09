/**
 * 에이전트가 결과를 눈으로 확인할 그림과 글자 격자.
 * - 미리보기: 확대하고 투명한 곳에 체크무늬를 깐 PNG. 여러 프레임은 한 장(시트)에 왼쪽 → 오른쪽으로 늘어놓는다.
 * - 덤프: 픽셀을 글자 하나씩으로 적은 격자. `grid` 명령의 입력과 같은 모양이라 그대로 고쳐 다시 그릴 수 있다.
 */

import {
  compositeFrame,
  type Document,
  PixelImage,
  type Rgba,
  toHex,
} from "../core";

/**
 * 미리보기(시트 전체) 긴 변의 목표 크기(px). 확대 배율을 따로 주지 않으면 여기에 맞춘다.
 * 에이전트가 그림을 읽을 때 줄어들지 않을 만한 크기로 잡았다.
 */
const TARGET_PREVIEW_SIDE = 1536;
/** 저장할 수 있는 그림 한 변의 최대 크기. Rust 쪽 `MAX_IMAGE_SIDE`와 같다. */
const MAX_OUTPUT_SIDE = 4096;
const MAX_SCALE = 32;
const CHECKER_LIGHT: Rgba = { r: 204, g: 204, b: 204, a: 255 };
const CHECKER_DARK: Rgba = { r: 153, g: 153, b: 153, a: 255 };
/** 체크무늬 칸 크기(미리보기 px). */
const CHECKER_CELL = 8;
const SHEET_GAP_COLOR: Rgba = { r: 32, g: 32, b: 32, a: 255 };
/** 덤프에서 투명 픽셀에 쓰는 글자. `grid` 명령이 건너뛰는 글자와 같다. */
export const TRANSPARENT_SYMBOL = ".";
/** 덤프 색 글자. 팔레트 번호 순서로 쓰고, 팔레트 밖 색은 남은 글자를 쓴다. */
const SYMBOLS =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ" +
  "!#$%&*+-/:;<=>?@^_~|";

export interface PreviewOptions {
  /** 확대 배율. 없으면 시트 긴 변이 약 1536px이 되게 고른다. */
  scale?: number;
  checker?: boolean;
}

export function autoScale(width: number, height: number): number {
  const side = Math.max(width, height);
  return Math.max(
    1,
    Math.min(MAX_SCALE, Math.floor(TARGET_PREVIEW_SIDE / side)),
  );
}

/** 프레임들을 확대해 한 장에 늘어놓는다. `columns`마다 줄을 바꾼다. */
export function renderSheet(
  document: Document,
  frames: readonly number[],
  options: PreviewOptions & { columns?: number } = {},
): PixelImage {
  const checker = options.checker ?? true;
  const columns = Math.max(1, Math.min(options.columns ?? 8, frames.length));
  const rows = Math.ceil(frames.length / columns);
  let scale =
    options.scale ??
    autoScale(document.width * columns, document.height * rows);
  const gapFor = (s: number) =>
    frames.length > 1 ? Math.max(2, Math.floor(s / 2)) : 0;
  const sheetSide = (s: number) =>
    Math.max(
      columns * document.width * s + (columns - 1) * gapFor(s),
      rows * document.height * s + (rows - 1) * gapFor(s),
    );
  while (scale > 1 && sheetSide(scale) > MAX_OUTPUT_SIDE) scale--;
  if (sheetSide(scale) > MAX_OUTPUT_SIDE) {
    throw new Error(
      "the preview sheet would be too large; use --frame or --columns",
    );
  }
  const gap = gapFor(scale);
  const tileWidth = document.width * scale;
  const tileHeight = document.height * scale;
  const out = new PixelImage(
    columns * tileWidth + (columns - 1) * gap,
    rows * tileHeight + (rows - 1) * gap,
  );
  for (let i = 0; i < out.width * out.height; i++)
    out.setAt(i, SHEET_GAP_COLOR);

  frames.forEach((frame, n) => {
    const image = compositeFrame(document, frame);
    const left = (n % columns) * (tileWidth + gap);
    const top = Math.floor(n / columns) * (tileHeight + gap);
    for (let y = 0; y < tileHeight; y++) {
      for (let x = 0; x < tileWidth; x++) {
        const source = image.at(
          Math.floor(y / scale) * image.width + Math.floor(x / scale),
        );
        const base = checker
          ? (Math.floor(x / CHECKER_CELL) + Math.floor(y / CHECKER_CELL)) % 2
            ? CHECKER_DARK
            : CHECKER_LIGHT
          : { r: 0, g: 0, b: 0, a: 0 };
        out.setAt((top + y) * out.width + left + x, over(source, base));
      }
    }
  });
  return out;
}

/** `top`을 `bottom` 위에 얹는다(straight alpha). */
function over(top: Rgba, bottom: Rgba): Rgba {
  if (top.a === 255 || bottom.a === 0) return top;
  if (top.a === 0) return bottom;
  const a = top.a / 255;
  const outA = a + (bottom.a / 255) * (1 - a);
  const mix = (t: number, b: number) =>
    Math.round((t * a + b * (bottom.a / 255) * (1 - a)) / outA);
  return {
    r: mix(top.r, bottom.r),
    g: mix(top.g, bottom.g),
    b: mix(top.b, bottom.b),
    a: Math.round(outA * 255),
  };
}

export interface Dump {
  /** 글자 → 색(`#rrggbb` 또는 `#rrggbbaa`). 투명(`.`)은 넣지 않는다. */
  legend: Record<string, string>;
  rows: string[];
}

/** 그림을 글자 격자로 적는다. 팔레트에 있는 색은 팔레트 번호 순서의 글자를 쓴다. */
export function dumpImage(image: PixelImage, palette: readonly Rgba[]): Dump {
  const symbolOf = new Map<string, string>();
  const legend: Record<string, string> = {};
  palette.forEach((color, index) => {
    const symbol = SYMBOLS[index];
    if (symbol && !symbolOf.has(toHex(color)))
      symbolOf.set(toHex(color), symbol);
  });
  let next = palette.length;
  const rows: string[] = [];
  for (let y = 0; y < image.height; y++) {
    let row = "";
    for (let x = 0; x < image.width; x++) {
      const color = image.at(y * image.width + x);
      if (color.a === 0) {
        row += TRANSPARENT_SYMBOL;
        continue;
      }
      const hex = toHex(color);
      let symbol = symbolOf.get(hex);
      if (!symbol) {
        symbol = SYMBOLS[next++];
        if (!symbol) {
          throw new Error(
            `the image has more than ${SYMBOLS.length} colors; use render instead`,
          );
        }
        symbolOf.set(hex, symbol);
      }
      legend[symbol] = hex;
      row += symbol;
    }
    rows.push(row);
  }
  return { legend: sortLegend(legend), rows };
}

function sortLegend(legend: Record<string, string>): Record<string, string> {
  const order = (symbol: string) => SYMBOLS.indexOf(symbol);
  return Object.fromEntries(
    Object.entries(legend).sort(([a], [b]) => order(a) - order(b)),
  );
}
