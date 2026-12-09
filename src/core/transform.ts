/** 떠 있는 픽셀의 뒤집기·회전·크기 조절. 그림과 선택 모양(같은 크기의 지역 `Mask`)을 함께 바꾼다. */

import { type PixelRect } from "./geometry";
import { PixelImage } from "./image";
import { Mask } from "./mask";

export type FlipAxis = "horizontal" | "vertical";

/** 시계 방향 90도 회전 횟수. */
export type QuarterTurns = 1 | 2 | 3;

/** 그림과 그 선택 모양. `shape`는 `image`와 크기가 같고, 그림 왼쪽 위가 (0, 0)이다. */
export interface Shaped {
  readonly image: PixelImage;
  readonly shape: Mask;
}

/** 새 크기의 칸마다 원본 칸 하나를 골라 옮긴다. */
function remap(
  source: Shaped,
  width: number,
  height: number,
  sourceOf: (x: number, y: number) => number,
): Shaped {
  const image = new PixelImage(width, height);
  const shape = new Mask(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = sourceOf(x, y);
      const to = y * width + x;
      image.data.set(
        source.image.data.subarray(from * 4, from * 4 + 4),
        to * 4,
      );
      shape.bits[to] = source.shape.bits[from];
    }
  }
  return { image, shape };
}

export function flipShaped(source: Shaped, axis: FlipAxis): Shaped {
  const { width, height } = source.image;
  return remap(source, width, height, (x, y) =>
    axis === "horizontal"
      ? y * width + (width - 1 - x)
      : (height - 1 - y) * width + x,
  );
}

export function rotateShaped(source: Shaped, turns: QuarterTurns): Shaped {
  const { width, height } = source.image;
  switch (turns) {
    case 1:
      // 새 (x, y)는 원본의 (y, height - 1 - x)에서 온다.
      return remap(
        source,
        height,
        width,
        (x, y) => (height - 1 - x) * width + y,
      );
    case 2:
      return remap(
        source,
        width,
        height,
        (x, y) => (height - 1 - y) * width + (width - 1 - x),
      );
    case 3:
      return remap(
        source,
        height,
        width,
        (x, y) => x * width + (width - 1 - y),
      );
  }
}

/** 최근접 픽셀로 크기를 바꾼다. 픽셀이 흐려지지 않는다. */
export function scaleShaped(
  source: Shaped,
  width: number,
  height: number,
): Shaped {
  const sw = source.image.width;
  const sh = source.image.height;
  if (sw === width && sh === height) {
    return source;
  }
  return remap(source, width, height, (x, y) => {
    // 칸 가운데를 원본 좌표로 옮겨 고른다.
    const sx = Math.min(sw - 1, Math.floor(((x + 0.5) * sw) / width));
    const sy = Math.min(sh - 1, Math.floor(((y + 0.5) * sh) / height));
    return sy * sw + sx;
  });
}

/** 90도 돌린 사각형. 가운데를 지키고, 두 번 돌리면 정확히 제자리로 온다. */
export function rotateRect(rect: PixelRect, turns: QuarterTurns): PixelRect {
  if (turns === 2) {
    return rect;
  }
  return {
    x: rect.x + Math.trunc((rect.width - rect.height) / 2),
    y: rect.y + Math.trunc((rect.height - rect.width) / 2),
    width: rect.height,
    height: rect.width,
  };
}

/** 캔버스 크기 `mask`에서 `rect` 부분을 지역 마스크로 잘라 낸다. */
export function cropMask(mask: Mask, rect: PixelRect): Mask {
  const local = new Mask(rect.width, rect.height);
  for (let y = 0; y < rect.height; y++) {
    for (let x = 0; x < rect.width; x++) {
      if (mask.has(rect.x + x, rect.y + y)) {
        local.bits[y * rect.width + x] = 1;
      }
    }
  }
  return local;
}

/** 지역 마스크를 캔버스 크기 마스크의 (`x`, `y`)에 놓는다. 캔버스 밖은 버린다. */
export function placeMask(
  local: Mask,
  width: number,
  height: number,
  x: number,
  y: number,
): Mask {
  const mask = new Mask(width, height);
  for (let ly = 0; ly < local.height; ly++) {
    const cy = y + ly;
    if (cy < 0 || cy >= height) continue;
    for (let lx = 0; lx < local.width; lx++) {
      const cx = x + lx;
      if (cx >= 0 && cx < width && local.bits[ly * local.width + lx]) {
        mask.bits[cy * width + cx] = 1;
      }
    }
  }
  return mask;
}

/** 크기 조절 핸들. `sx`·`sy`는 끄는 변(-1 왼쪽·위, 1 오른쪽·아래, 0 그 축은 그대로). */
export interface Handle {
  readonly sx: -1 | 0 | 1;
  readonly sy: -1 | 0 | 1;
}

/** 모서리 넷, 변 가운데 넷. 모서리가 먼저라 겹치면 모서리를 잡는다. */
export const HANDLES: readonly Handle[] = [
  { sx: -1, sy: -1 },
  { sx: 1, sy: -1 },
  { sx: -1, sy: 1 },
  { sx: 1, sy: 1 },
  { sx: 0, sy: -1 },
  { sx: 1, sy: 0 },
  { sx: 0, sy: 1 },
  { sx: -1, sy: 0 },
];

/**
 * `handle`을 픽셀 모서리 좌표 (`edgeX`, `edgeY`)로 끌었을 때의 사각형. 반대쪽 변은 그 자리에 두고,
 * 한 변이 1픽셀보다 작아지지 않는다(넘겨 끌어도 뒤집지 않는다). `keepRatio`면 모서리 핸들이 처음 비율을 지킨다.
 */
export function resizeRect(
  start: PixelRect,
  handle: Handle,
  edgeX: number,
  edgeY: number,
  keepRatio: boolean,
): PixelRect {
  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  if (handle.sx < 0) left = Math.min(edgeX, right - 1);
  if (handle.sx > 0) right = Math.max(edgeX, left + 1);
  if (handle.sy < 0) top = Math.min(edgeY, bottom - 1);
  if (handle.sy > 0) bottom = Math.max(edgeY, top + 1);
  if (keepRatio && handle.sx !== 0 && handle.sy !== 0) {
    const factor = Math.max(
      (right - left) / start.width,
      (bottom - top) / start.height,
    );
    const width = Math.max(1, Math.round(start.width * factor));
    const height = Math.max(1, Math.round(start.height * factor));
    if (handle.sx < 0) left = right - width;
    else right = left + width;
    if (handle.sy < 0) top = bottom - height;
    else bottom = top + height;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** 핸들이 놓인 픽셀 모서리 좌표. `side`가 0이면 변의 가운데. */
export function handleEdge(
  start: number,
  length: number,
  side: number,
): number {
  return side < 0 ? start : side > 0 ? start + length : start + length / 2;
}
