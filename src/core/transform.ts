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

/** `degrees`(시계 방향)가 90도의 배수면 그 횟수(0~3), 아니면 `null`. */
function quarterTurnsOf(degrees: number): 0 | QuarterTurns | null {
  const turns = degrees / 90;
  if (Math.abs(turns - Math.round(turns)) > 1e-9) return null;
  return (((Math.round(turns) % 4) + 4) % 4) as 0 | QuarterTurns;
}

/** 각도를 (-180, 180]으로. */
export function normalizeAngle(degrees: number): number {
  const wrapped = (((degrees % 360) + 360) % 360) as number;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

/** 임의 각도 회전 방식. `fast`는 최근접 픽셀, `rotsprite`는 8배로 키워 경계를 다듬은 뒤 돌린다. */
export const ROTATION_ALGORITHMS = ["fast", "rotsprite"] as const;
export type RotationAlgorithm = (typeof ROTATION_ALGORITHMS)[number];

/** RotSprite가 그림을 키우는 배율. Scale2x를 세 번 건다. */
const ROTSPRITE_SCALE = 8;
/** 선택하지 않은 칸. 색 값(0 이상)과 겹치지 않는다. */
const EMPTY_KEY = -1;
/**
 * RotSprite로 키운 그림. 키우기는 각도와 상관없어서, 같은 그림을 여러 각도로 돌리는 동안(핸들 회전)
 * 한 번만 만든다. 그림 객체가 사라지면 함께 사라진다.
 */
const upscaled = new WeakMap<Shaped, Float64Array>();

/**
 * 시계 방향으로 `degrees`만큼 돌린다. 결과는 돌린 그림을 담는 크기로 커지고, 가운데가 원본 가운데와
 * 같은 자리에 오도록 너비·높이의 홀짝을 원본과 맞춘다. 90도 배수는 손실 없는 `rotateShaped`를 쓴다.
 * 어느 방식이든 원본에 있던 색만 쓴다.
 */
export function rotateFreeShaped(
  source: Shaped,
  degrees: number,
  algorithm: RotationAlgorithm = "fast",
): Shaped {
  const turns = quarterTurnsOf(degrees);
  if (turns === 0) return source;
  if (turns !== null) return rotateShaped(source, turns);
  const sw = source.image.width;
  const sh = source.image.height;
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const fit = (size: number, original: number) =>
    size + ((size - original) % 2 === 0 ? 0 : 1);
  const width = fit(
    Math.ceil(Math.abs(sw * cos) + Math.abs(sh * sin) - 1e-9),
    sw,
  );
  const height = fit(
    Math.ceil(Math.abs(sw * sin) + Math.abs(sh * cos) - 1e-9),
    sh,
  );
  // 키운 그림에서 고르면 결과 칸마다 8×8 칸의 가운데를 고르는 것과 같다(돌린 뒤 줄이기).
  const scale = algorithm === "rotsprite" ? ROTSPRITE_SCALE : 1;
  let keys = scale === 1 ? colorKeys(source) : upscaled.get(source);
  if (!keys) {
    keys = upscale(source, scale);
    upscaled.set(source, keys);
  }
  const kw = sw * scale;
  const kh = sh * scale;
  const image = new PixelImage(width, height);
  const shape = new Mask(width, height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // 결과 칸 가운데를 원본 좌표로 되돌려 고른다.
      const dx = x + 0.5 - width / 2;
      const dy = y + 0.5 - height / 2;
      const kx = Math.floor((dx * cos + dy * sin + sw / 2) * scale + 1e-9);
      const ky = Math.floor((-dx * sin + dy * cos + sh / 2) * scale + 1e-9);
      if (kx < 0 || ky < 0 || kx >= kw || ky >= kh) continue;
      const key = keys[ky * kw + kx];
      if (key === EMPTY_KEY) continue;
      const to = y * width + x;
      image.data[to * 4] = (key >>> 24) & 0xff;
      image.data[to * 4 + 1] = (key >>> 16) & 0xff;
      image.data[to * 4 + 2] = (key >>> 8) & 0xff;
      image.data[to * 4 + 3] = key & 0xff;
      shape.bits[to] = 1;
    }
  }
  return { image, shape };
}

/** 칸마다 RGBA를 한 숫자로. 선택하지 않은 칸은 `EMPTY_KEY`. */
function colorKeys(source: Shaped): Float64Array {
  const { data } = source.image;
  const bits = source.shape.bits;
  const keys = new Float64Array(bits.length);
  for (let i = 0; i < bits.length; i++) {
    keys[i] = bits[i]
      ? ((data[i * 4] << 24) |
          (data[i * 4 + 1] << 16) |
          (data[i * 4 + 2] << 8) |
          data[i * 4 + 3]) >>>
        0
      : EMPTY_KEY;
  }
  return keys;
}

/** Scale2x를 거듭 걸어 `scale`(2의 거듭제곱)배로 키운다. 계단을 대각선으로 다듬고 새 색은 만들지 않는다. */
function upscale(source: Shaped, scale: number): Float64Array {
  let keys = colorKeys(source);
  let width = source.image.width;
  let height = source.image.height;
  for (let s = 1; s < scale; s *= 2) {
    keys = scale2x(keys, width, height);
    width *= 2;
    height *= 2;
  }
  return keys;
}

/**
 * Scale2x(EPX 계열, 공개 알고리즘). 칸마다 위·왼쪽·오른쪽·아래 이웃을 보고, 두 이웃이 같고 반대쪽과 다르면
 * 그 모서리 칸을 이웃 색으로 채워 계단을 대각선으로 바꾼다. 바깥은 빈 칸으로 본다.
 */
function scale2x(
  keys: Float64Array,
  width: number,
  height: number,
): Float64Array {
  const out = new Float64Array(width * height * 4);
  const ow = width * 2;
  const at = (x: number, y: number) =>
    x < 0 || y < 0 || x >= width || y >= height
      ? EMPTY_KEY
      : keys[y * width + x];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = keys[y * width + x];
      const up = at(x, y - 1);
      const left = at(x - 1, y);
      const right = at(x + 1, y);
      const down = at(x, y + 1);
      let topLeft = p;
      let topRight = p;
      let bottomLeft = p;
      let bottomRight = p;
      if (up !== down && left !== right) {
        if (left === up) topLeft = up;
        if (up === right) topRight = right;
        if (left === down) bottomLeft = left;
        if (down === right) bottomRight = down;
      }
      const o = y * 2 * ow + x * 2;
      out[o] = topLeft;
      out[o + 1] = topRight;
      out[o + ow] = bottomLeft;
      out[o + ow + 1] = bottomRight;
    }
  }
  return out;
}

/** `point`를 `center` 둘레로 시계 방향(화면 좌표, y가 아래) `degrees`만큼 돌린다. */
export function rotatePoint(
  point: { x: number; y: number },
  center: { x: number; y: number },
  degrees: number,
): { x: number; y: number } {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}
