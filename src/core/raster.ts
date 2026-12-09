/** 도형과 채우기 영역 계산. 모두 캔버스 픽셀 좌표 목록이나 `Mask`를 돌려준다. */

import { line, type PixelPos } from "./geometry";
import { type PixelImage } from "./image";
import { Mask } from "./mask";

/**
 * 각도 맞춤이 고르는 방향(가로 칸 수, 세로 칸 수). 2:1과 1:2는 쿼터뷰(아이소) 타일의 변이다.
 * 가로·세로·45도만 쓰면 아이소 선을 그릴 수 없어서 넣었다.
 */
const LINE_DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [2, 1],
  [1, 1],
  [1, 2],
  [0, 1],
];

/** 각도를 맞춘 직선: 가로·2:1·45도·1:2·세로 중 가장 가까운 방향으로 끝점을 옮긴다. */
export function constrainLine(from: PixelPos, to: PixelPos): PixelPos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const angle = Math.atan2(Math.abs(dy), Math.abs(dx));
  let best = LINE_DIRECTIONS[0]!;
  for (const direction of LINE_DIRECTIONS) {
    const difference = Math.abs(Math.atan2(direction[1], direction[0]) - angle);
    if (difference < Math.abs(Math.atan2(best[1], best[0]) - angle)) {
      best = direction;
    }
  }
  const [stepX, stepY] = best;
  // 방향 한 칸을 몇 번 갈지. 마우스가 간 거리를 가로·세로 중 먼 쪽으로 잰다.
  const count = Math.round(
    Math.max(
      stepX ? Math.abs(dx) / stepX : 0,
      stepY ? Math.abs(dy) / stepY : 0,
    ),
  );
  return {
    x: from.x + (Math.sign(dx) || 1) * stepX * count,
    y: from.y + (Math.sign(dy) || 1) * stepY * count,
  };
}

/** Shift를 누른 사각형·타원: 정사각형 범위로 맞춘다. */
export function constrainSquare(from: PixelPos, to: PixelPos): PixelPos {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const size = Math.max(Math.abs(dx), Math.abs(dy));
  return {
    x: from.x + (Math.sign(dx) || 1) * size,
    y: from.y + (Math.sign(dy) || 1) * size,
  };
}

/**
 * 직선 도구와 Shift 직선이 찍는 점. 2:1·3:1처럼 정수 비율이면 시작점부터 같은 길이 토막으로 고르게 찍는다.
 * 브레젠험은 2:1에서 양 끝이 1픽셀 토막이 되어(1-2-2-…-1) 아이소 타일 변이 맞물리지 않는다.
 */
export function linePoints(from: PixelPos, to: PixelPos): PixelPos[] {
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const long = Math.max(dx, dy);
  const short = Math.min(dx, dy);
  if (short === 0 || long % short !== 0 || long === short) {
    return line(from, to);
  }
  const run = long / short;
  const signX = Math.sign(to.x - from.x);
  const signY = Math.sign(to.y - from.y);
  const points: PixelPos[] = [];
  for (let i = 0; i <= long; i++) {
    const across = Math.floor(i / run);
    points.push(
      dx > dy
        ? { x: from.x + signX * i, y: from.y + signY * across }
        : { x: from.x + signX * across, y: from.y + signY * i },
    );
  }
  return points;
}

/** 두 모서리 픽셀(포함)로 정한 사각형. */
export function rectanglePoints(
  a: PixelPos,
  b: PixelPos,
  filled: boolean,
): PixelPos[] {
  const left = Math.min(a.x, b.x);
  const right = Math.max(a.x, b.x);
  const top = Math.min(a.y, b.y);
  const bottom = Math.max(a.y, b.y);
  const points: PixelPos[] = [];
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      if (filled || y === top || y === bottom || x === left || x === right) {
        points.push({ x, y });
      }
    }
  }
  return points;
}

/**
 * 두 모서리 픽셀(포함)로 정한 사각형에 내접하는 타원. 정수 연산 래스터화(오차 누적 방식)로
 * 짝수 크기에서도 좌우·상하가 대칭이 되게 한다.
 */
export function ellipsePoints(
  a: PixelPos,
  b: PixelPos,
  filled: boolean,
): PixelPos[] {
  let x0 = Math.min(a.x, b.x);
  let x1 = Math.max(a.x, b.x);
  let y0 = Math.min(a.y, b.y);
  let y1 = Math.max(a.y, b.y);
  const width = x1 - x0;
  const height = y1 - y0;
  const outline: PixelPos[] = [];
  const plot = (x: number, y: number) => outline.push({ x, y });

  let b1 = height & 1;
  let dx = 4 * (1 - width) * height * height;
  let dy = 4 * (b1 + 1) * width * width;
  let err = dx + dy + b1 * width * width;
  y0 += (height + 1) >> 1;
  y1 = y0 - b1;
  const aStep = 8 * width * width;
  b1 = 8 * height * height;
  do {
    plot(x1, y0);
    plot(x0, y0);
    plot(x0, y1);
    plot(x1, y1);
    const e2 = 2 * err;
    if (e2 <= dy) {
      y0++;
      y1--;
      dy += aStep;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      x0++;
      x1--;
      dx += b1;
      err += dx;
    }
  } while (x0 <= x1);
  // 아주 납작한 타원은 위 반복이 일찍 끝나므로 양 끝을 채운다.
  while (y0 - y1 <= height) {
    plot(x0 - 1, y0);
    plot(x1 + 1, y0++);
    plot(x0 - 1, y1);
    plot(x1 + 1, y1--);
  }
  return filled ? fillRows(outline) : unique(outline);
}

/** 줄마다 가장 왼쪽과 오른쪽 사이를 채운다. 볼록한 도형에만 맞다. */
function fillRows(points: readonly PixelPos[]): PixelPos[] {
  const rows = new Map<number, { min: number; max: number }>();
  for (const { x, y } of points) {
    const row = rows.get(y);
    if (row) {
      row.min = Math.min(row.min, x);
      row.max = Math.max(row.max, x);
    } else {
      rows.set(y, { min: x, max: x });
    }
  }
  const filled: PixelPos[] = [];
  for (const [y, { min, max }] of rows) {
    for (let x = min; x <= max; x++) filled.push({ x, y });
  }
  return filled;
}

function unique(points: readonly PixelPos[]): PixelPos[] {
  const seen = new Set<string>();
  return points.filter(({ x, y }) => {
    const key = `${x},${y}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 채우기·자동 선택이 같은 색 영역을 고르는 방법. */
export interface RegionOptions {
  /** 이어진 부분만(아니면 캔버스 전체에서 같은 색). */
  contiguous: boolean;
  /** 허용 오차: 채널(R·G·B·A)마다 차이가 이 값 이하면 같은 색으로 본다. 0이면 정확히 같은 색만. */
  tolerance?: number;
  /** 이어짐 판단: 4는 상하좌우, 8은 대각선까지. */
  connectivity?: 4 | 8;
}

export const MAX_TOLERANCE = 255;

/**
 * `start`와 색이 같은(허용 오차 안) 픽셀 영역. `image`가 `null`이면 빈(투명) 이미지로 본다.
 * 완전히 투명한 픽셀끼리는 RGB 값과 상관없이 같은 색으로 본다.
 */
export function sameColorRegion(
  image: PixelImage | null,
  width: number,
  height: number,
  start: PixelPos,
  options: RegionOptions,
): Mask {
  const mask = new Mask(width, height);
  if (start.x < 0 || start.y < 0 || start.x >= width || start.y >= height) {
    return mask;
  }
  const tolerance = options.tolerance ?? 0;
  const data = image?.data ?? null;
  const startIndex = start.y * width + start.x;
  const s = startIndex * 4;
  const [tr, tg, tb, ta] = data
    ? [data[s], data[s + 1], data[s + 2], data[s + 3]]
    : [0, 0, 0, 0];
  // 큰 캔버스에서 픽셀마다 불리므로 배열을 만들지 않고 바로 읽는다.
  const matches = (index: number) => {
    if (!data) return true;
    const i = index * 4;
    const a = data[i + 3];
    if (a === 0 && ta === 0) return true;
    return (
      Math.abs(data[i] - tr) <= tolerance &&
      Math.abs(data[i + 1] - tg) <= tolerance &&
      Math.abs(data[i + 2] - tb) <= tolerance &&
      Math.abs(a - ta) <= tolerance
    );
  };
  if (!options.contiguous) {
    for (let i = 0; i < width * height; i++) {
      if (matches(i)) mask.bits[i] = 1;
    }
    return mask;
  }
  const steps =
    options.connectivity === 8
      ? [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]
      : [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ];
  const stack = [startIndex];
  mask.bits[startIndex] = 1;
  while (stack.length > 0) {
    const index = stack.pop()!;
    const x = index % width;
    const y = (index - x) / width;
    for (const [dx, dy] of steps) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (!mask.bits[next] && matches(next)) {
        mask.bits[next] = 1;
        stack.push(next);
      }
    }
  }
  return mask;
}
